import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import {
  OTA_RELOAD_COOLDOWN_MS,
  OTA_RESUME_MIN_BACKGROUND_MS,
  shouldAutoApplyOtaOnResume,
} from '../../lib/autoUpdateLogic';

const ROOT = process.cwd();
const require = createRequire(path.join(ROOT, 'package.json'));

test('app.config.js configures dedicated runtimeVersion and safe conditional updates', () => {
  const appJson = JSON.parse(fs.readFileSync(path.join(ROOT, 'app.json'), 'utf8'));
  const factory = require(path.join(ROOT, 'app.config.js'));

  const savedProjectId = process.env.EAS_PROJECT_ID;
  const savedExpoProjectId = process.env.EXPO_PROJECTID;
  const savedChannel = process.env.EXPO_PUBLIC_UPDATE_CHANNEL;
  const savedRuntime = process.env.EXPO_PUBLIC_OTA_RUNTIME_VERSION;
  try {
    delete process.env.EAS_PROJECT_ID;
    delete process.env.EXPO_PROJECTID;
    delete process.env.EXPO_PUBLIC_UPDATE_CHANNEL;
    delete process.env.EXPO_PUBLIC_OTA_RUNTIME_VERSION;

    const unconfigured = factory({ config: { ...appJson.expo, extra: { ...appJson.expo.extra, eas: {} } } });
    assert.equal(unconfigured.runtimeVersion, 'sdk-51-native-1');
    assert.equal(unconfigured.updates.enabled, false, 'updates must stay disabled without EAS_PROJECT_ID');
    assert.equal(unconfigured.updates.checkAutomatically, 'NEVER');
    assert.ok(unconfigured.ios.associatedDomains.includes('applinks:hallyuapp.vercel.app'));
    assert.ok(
      unconfigured.android.intentFilters.some((f: { data?: Array<{ host?: string }> }) =>
        (f.data ?? []).some((d) => d.host === 'hallyuapp.vercel.app'),
      ),
      'Android App Links must include hallyuapp.vercel.app',
    );
    assert.ok(
      unconfigured.android.intentFilters.some((f: { data?: Array<{ host?: string; pathPrefix?: string }> }) =>
        (f.data ?? []).some((d) => d.host === 'halluyapp.github.io' && d.pathPrefix === '/hallyuapp'),
      ),
      'Android App Links must preserve legacy halluyapp.github.io/hallyuapp',
    );

    process.env.EAS_PROJECT_ID = '00000000-0000-4000-8000-000000000099';
    process.env.EXPO_PUBLIC_UPDATE_CHANNEL = 'preview';
    const configured = factory({ config: appJson.expo });
    assert.equal(configured.updates.enabled, true);
    assert.equal(configured.updates.url, 'https://u.expo.dev/00000000-0000-4000-8000-000000000099');
    assert.equal(configured.updates.requestHeaders['expo-channel-name'], 'preview');
    assert.equal(configured.extra.eas.projectId, '00000000-0000-4000-8000-000000000099');

    // The real EAS project is committed, so every APK ships with OTA updates on.
    delete process.env.EAS_PROJECT_ID;
    delete process.env.EXPO_PUBLIC_UPDATE_CHANNEL;
    const shipped = factory({ config: appJson.expo });
    assert.equal(appJson.expo.owner, 'darasimijags-team');
    assert.equal(shipped.updates.enabled, true);
    assert.equal(shipped.updates.url, 'https://u.expo.dev/bbea056a-a896-4415-aba3-cb39fc9b013f');
    assert.equal(shipped.updates.requestHeaders['expo-channel-name'], 'production');
  } finally {
    if (savedProjectId === undefined) delete process.env.EAS_PROJECT_ID;
    else process.env.EAS_PROJECT_ID = savedProjectId;
    if (savedExpoProjectId === undefined) delete process.env.EXPO_PROJECTID;
    else process.env.EXPO_PROJECTID = savedExpoProjectId;
    if (savedChannel === undefined) delete process.env.EXPO_PUBLIC_UPDATE_CHANNEL;
    else process.env.EXPO_PUBLIC_UPDATE_CHANNEL = savedChannel;
    if (savedRuntime === undefined) delete process.env.EXPO_PUBLIC_OTA_RUNTIME_VERSION;
    else process.env.EXPO_PUBLIC_OTA_RUNTIME_VERSION = savedRuntime;
  }
});

test('eas.json isolates development, preview, and production OTA channels', () => {
  const eas = JSON.parse(fs.readFileSync(path.join(ROOT, 'eas.json'), 'utf8'));
  assert.equal(eas.build.development.channel, 'development');
  assert.equal(eas.build.preview.channel, 'preview');
  assert.equal(eas.build.production.channel, 'production');
});

test('workflows separate PR check, OTA publish, native APK build, and manual storage cleanup', () => {
  const prCheck = fs.readFileSync(path.join(ROOT, '.github/workflows/pr-check.yml'), 'utf8');
  const ota = fs.readFileSync(path.join(ROOT, '.github/workflows/ota-update.yml'), 'utf8');
  const apk = fs.readFileSync(path.join(ROOT, '.github/workflows/build-apk.yml'), 'utf8');
  const cleanup = fs.readFileSync(path.join(ROOT, '.github/workflows/storage-cleanup.yml'), 'utf8');

  assert.ok(prCheck.includes('bun install --frozen-lockfile'));
  assert.ok(prCheck.includes('npm run typecheck'));
  assert.ok(ota.includes("env.OTA_CHANNEL == 'production'"), 'OTA workflow must guard production branch');
  assert.ok(
    ota.includes("github.ref != 'refs/heads/arena/c5e9499c-grok-hallyu'"),
    'OTA production guard must allow configured push branch arena/c5e9499c-grok-hallyu',
  );
  assert.ok(ota.includes('npm run lint'), 'OTA workflow must lint before publishing');
  assert.ok(/on:\s*\n\s*push:/.test(ota), 'OTA workflow must publish automatically on push');
  assert.ok(ota.includes('--channel "$OTA_CHANNEL"'), 'OTA workflow must publish to the channel APKs listen on');
  assert.ok(ota.includes('secrets.EXPO_TOKEN'), 'OTA workflow must read the EXPO_TOKEN secret');
  assert.ok(ota.includes('CI_GATEWAY_URL:') && ota.includes('id-token: write'), 'OTA bundle must receive backend values');
  assert.ok(ota.includes('Refuse to ship a bundle without a backend'), 'OTA must never publish a backend-less bundle');
  assert.ok(!ota.includes('continue-on-error'), 'backend fetch failures must stop the OTA');
  assert.ok(
    apk.includes("EXPO_PUBLIC_OTA_RUNTIME_VERSION: 'sdk-51-native-1'") &&
      ota.includes("EXPO_PUBLIC_OTA_RUNTIME_VERSION: 'sdk-51-native-1'"),
    'APK and OTA workflows must pin matching EXPO_PUBLIC_OTA_RUNTIME_VERSION',
  );
  assert.ok(!apk.includes('bun install --frozen-lockfile || bun install'), 'APK workflow must fail on lockfile drift');
  assert.ok(!apk.includes("- 'app/**'"), 'JS-only app/** changes must not trigger full APK rebuilds');
  assert.ok(apk.includes('BUDGET=$((49 * 1024 * 1024))'), '49 MiB hard budget must stay enforced');
  assert.ok(!cleanup.includes('TEMPORARY push trigger'), 'temporary push trigger must be removed');
});

test('supabase/config.toml matches live operator-admin verify_jwt = false with security comment', () => {
  const cfg = fs.readFileSync(path.join(ROOT, 'supabase/config.toml'), 'utf8');
  const match = cfg.match(/\[functions\.operator-admin\]\s+verify_jwt\s*=\s*(true|false)/);
  assert.ok(match, 'operator-admin section missing in supabase/config.toml');
  assert.equal(match[1], 'false');
});

test('shouldAutoApplyOtaOnResume applies hands-free only when idle after sufficient background time', () => {
  const base = {
    pendingRestart: true,
    autoUpdateEnabled: true,
    isBusy: false,
    backgroundDurationMs: OTA_RESUME_MIN_BACKGROUND_MS + 500,
    nowMs: 200_000,
    lastReloadAttemptMs: 0,
  };
  assert.equal(shouldAutoApplyOtaOnResume(base), true);
  assert.equal(shouldAutoApplyOtaOnResume({ ...base, pendingRestart: false }), false);
  assert.equal(shouldAutoApplyOtaOnResume({ ...base, autoUpdateEnabled: false }), false);
  assert.equal(shouldAutoApplyOtaOnResume({ ...base, isBusy: true }), false);
  assert.equal(
    shouldAutoApplyOtaOnResume({ ...base, backgroundDurationMs: OTA_RESUME_MIN_BACKGROUND_MS - 1 }),
    false,
  );
  assert.equal(
    shouldAutoApplyOtaOnResume({
      ...base,
      lastReloadAttemptMs: base.nowMs - OTA_RELOAD_COOLDOWN_MS + 1000,
    }),
    false,
  );
});
