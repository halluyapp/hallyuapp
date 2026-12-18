// Regression coverage for Vercel's production web-update artifacts.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const config = JSON.parse(fs.readFileSync(path.join(root, 'vercel.json'), 'utf8'));
const enhancer = path.join(root, 'scripts/ci/enhance-web-html.mjs');
const commit = '1234567890abcdef1234567890abcdef12345678';
const env = { ...process.env, VERCEL_GIT_COMMIT_SHA: commit, EXPO_PUBLIC_BUILT_AT: '2026-12-18T12:00:00.000Z', EXPO_PUBLIC_BASE_PATH: '' };
delete env.GITHUB_SHA;
delete env.EXPO_PUBLIC_GIT_COMMIT;
delete env.EXPO_PUBLIC_GIT_SHORT;
delete env.EXPO_PUBLIC_APP_VERSION;

function fixture(includeSw = true) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hallyu-web-update-'));
  fs.mkdirSync(path.join(dir, '_expo/static/js/web'), { recursive: true });
  fs.writeFileSync(path.join(dir, '_expo/static/js/web/index-abc.js'), '/* bundle */');
  fs.writeFileSync(path.join(dir, 'index.html'), '<html><head><title>Hallyu</title></head><body></body></html>');
  fs.writeFileSync(path.join(dir, 'manifest.json'), JSON.stringify({ icons: [] }));
  if (includeSw) fs.copyFileSync(path.join(root, 'public/sw.js'), path.join(dir, 'sw.js'));
  return dir;
}

test('Vercel runs the enhancer and disables caching of version and worker', () => {
  assert.match(config.buildCommand, /expo export.*&&\s*node scripts\/ci\/enhance-web-html\.mjs dist/);
  for (const route of ['/version.json', '/sw.js', '/index.html']) {
    const header = config.headers.find((entry) => entry.source === route)?.headers.find((item) => item.key.toLowerCase() === 'cache-control');
    assert.match(header?.value ?? '', /no-cache|no-store/);
  }
});

test('export has matching commit, version, bundle and stamped worker metadata', (t) => {
  const dir = fixture();
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  execFileSync(process.execPath, [enhancer, dir], { cwd: root, env });
  const manifest = JSON.parse(fs.readFileSync(path.join(dir, 'version.json'), 'utf8'));
  const html = fs.readFileSync(path.join(dir, 'index.html'), 'utf8');
  const worker = fs.readFileSync(path.join(dir, 'sw.js'), 'utf8');
  const app = JSON.parse(fs.readFileSync(path.join(root, 'app.json'), 'utf8'));
  assert.equal(manifest.commit, commit);
  assert.equal(manifest.version, app.expo.version);
  assert.deepEqual(manifest.entryBundles, ['index-abc.js']);
  assert.ok(html.includes(commit));
  assert.ok(worker.includes(`const SW_BUILD_ID = '${manifest.swBuildId}'`));
  assert.ok(!worker.includes('__HALLYU_SW_BUILD_ID__'));
});

test('missing worker fails the deployment instead of silently shipping a broken updater', (t) => {
  const dir = fixture(false);
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const result = spawnSync(process.execPath, [enhancer, dir], { cwd: root, env, encoding: 'utf8' });
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /Missing service worker/);
});
