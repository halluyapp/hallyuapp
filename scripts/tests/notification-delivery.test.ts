import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { resolveNotificationGateView } from '../../lib/notificationOnboarding';

test('onboarding notification gate hides casual bypass before explicit prompt attempt', () => {
  const view = resolveNotificationGateView({
    platform: 'android',
    permissionStatus: 'undetermined',
    canAskAgain: true,
  });
  assert.equal(view.phase, 'prompt');
  assert.equal(view.showContinueOff, false);
  assert.equal(view.primaryAction, 'request');
});

test('onboarding notification gate offers retry when Android allows re-prompting', () => {
  const view = resolveNotificationGateView({
    platform: 'android',
    permissionStatus: 'denied',
    canAskAgain: true,
  });
  assert.equal(view.phase, 'denied');
  assert.equal(view.primaryAction, 'retry');
  assert.equal(view.showContinueOff, true);
  assert.ok(view.noticeTitle);
});

test('onboarding notification gate directs permanently denied Android users to OS Settings', () => {
  const view = resolveNotificationGateView({
    platform: 'android',
    permissionStatus: 'denied',
    canAskAgain: false,
  });
  assert.equal(view.phase, 'settings_required');
  assert.equal(view.primaryAction, 'open_settings');
  assert.equal(view.showContinueOff, true);
});

test('onboarding notification gate does not soft-lock unsupported browsers', () => {
  const view = resolveNotificationGateView({
    platform: 'web',
    permissionStatus: 'unsupported',
  });
  assert.equal(view.phase, 'unsupported');
  assert.equal(view.showContinueOff, true);
});

test('migration 131 enforces backlog guard, stale recovery, vault lookup, and service_role grants', () => {
  const sql = fs.readFileSync(
    path.join(process.cwd(), 'supabase/migrations/20261219090000_131_notification_push_dispatch_and_recovery.sql'),
    'utf8',
  );
  assert.ok(sql.includes("interval '24 hours'"), 'fanout_due_notifications must enforce 24h recency guard');
  assert.ok(sql.includes('recover_stale_notification_deliveries'), 'must include stale lease recovery');
  assert.ok(sql.includes('skip_stale_queued_notifications'), 'must include historical backlog skipper');
  assert.ok(sql.includes('notification_delivery_health'), 'must include aggregate health RPC');
  assert.ok(sql.includes('vault.decrypted_secrets'), 'must read service role key from Vault');
  assert.ok(sql.includes("hallyu-push-dispatch"), 'must schedule idempotent pg_cron job');
  assert.ok(!/eyJ[A-Za-z0-9_-]{20,}/.test(sql), 'migration must never contain hardcoded JWTs');
});
