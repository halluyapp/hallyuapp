import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildMimeRawEmail,
  buildPromoEmailHtml,
  chunkRecipients,
  encodeMimeSubject,
  formatGmailAuthError,
  isRealMemberEmail,
  parseRecipientEmails,
  PROMO_APK_URL,
  PROMO_EMAIL_DEFAULT_SUBJECT,
  PROMO_EMAIL_HTML,
  PROMO_EMAIL_SCOPES,
  PROMO_WHATSAPP_SHARE_URL,
  PROMO_WHATSAPP_URL,
  sanitizeHeaderValue,
} from '../../lib/promoEmailTemplate.ts';

function decodeBase64Url(encoded: string): string {
  const padded = encoded.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (padded.length % 4)) % 4;
  return Buffer.from(padded + '='.repeat(padLen), 'base64').toString('utf8');
}

test('PROMO_EMAIL_SCOPES enforces least-privilege gmail.send only', () => {
  assert.deepEqual([...PROMO_EMAIL_SCOPES], ['https://www.googleapis.com/auth/gmail.send']);
});

test('isRealMemberEmail excludes synthetic QA and invalid addresses', () => {
  assert.equal(isRealMemberEmail('real.fan@gmail.com'), true);
  assert.equal(isRealMemberEmail('pw.check@hallyu.app'), false);
  assert.equal(isRealMemberEmail('hallyu.verify.1@gmail.com'), false);
  assert.equal(isRealMemberEmail('bot@example.invalid'), false);
  assert.equal(isRealMemberEmail('qa@test.invalid'), false);
  assert.equal(isRealMemberEmail('demo@example.com'), false);
  assert.equal(isRealMemberEmail(''), false);
  assert.equal(isRealMemberEmail(null), false);
});

test('parseRecipientEmails dedupes, normalizes, extracts angle brackets, and flags invalid', () => {
  const parsed = parseRecipientEmails(
    'Alice <Alice@Example.com>, bob@example.com\nALICE@example.com; bad-email; user@domain',
  );
  assert.deepEqual(parsed.valid, ['alice@example.com', 'bob@example.com']);
  assert.equal(parsed.duplicateCount, 1);
  assert.deepEqual(parsed.invalid, ['bad-email', 'user@domain']);
});

test('chunkRecipients splits safely into BCC batches', () => {
  const list = Array.from({ length: 85 }, (_, i) => `user${i}@example.com`);
  const batches = chunkRecipients(list, 40);
  assert.equal(batches.length, 3);
  assert.equal(batches[0].length, 40);
  assert.equal(batches[1].length, 40);
  assert.equal(batches[2].length, 5);
});

test('sanitizeHeaderValue prevents CRLF header injection', () => {
  assert.equal(sanitizeHeaderValue('Hello\r\nBcc: evil@example.com'), 'Hello Bcc: evil@example.com');
});

test('encodeMimeSubject preserves ASCII and RFC-2047 encodes Unicode em-dash', () => {
  assert.equal(encodeMimeSubject('Welcome to Hallyu'), 'Welcome to Hallyu');
  const encoded = encodeMimeSubject(PROMO_EMAIL_DEFAULT_SUBJECT);
  assert.match(encoded, /^=\?UTF-8\?B\?[A-Za-z0-9+/=]+\?=$/);
});

test('buildPromoEmailHtml includes real screenshots, all sections, share CTA, and WhatsApp support', () => {
  const preview = buildPromoEmailHtml('http://localhost:3000');
  assert.ok(preview.includes('http://localhost:3000/promo/hallyu-welcome-desktop.png'));
  assert.ok(preview.includes('http://localhost:3000/promo/hallyu-inside-phones.png'));
  assert.ok(preview.includes('http://localhost:3000/promo/hallyu-awards-live.png'));
  assert.ok(preview.includes('http://localhost:3000/hallyu-awards-2026-official-poster.png'));
  assert.ok(PROMO_EMAIL_HTML.includes('https://hallyuapp.vercel.app/promo/hallyu-welcome-desktop.png'));
  assert.ok(PROMO_EMAIL_HTML.includes(PROMO_APK_URL));
  assert.ok(PROMO_EMAIL_HTML.includes(PROMO_WHATSAPP_URL));
  assert.ok(PROMO_EMAIL_HTML.includes(PROMO_WHATSAPP_SHARE_URL));
  assert.ok(PROMO_EMAIL_HTML.includes('Publish Your First Post'));
  assert.ok(PROMO_EMAIL_HTML.includes('Settings &rarr; App Updates'));
  assert.ok(PROMO_EMAIL_HTML.includes('Facing an issue, bug, or have a suggestion?'));
});

test('buildMimeRawEmail builds valid base64url RFC 2822 HTML message with BCC', () => {
  const raw = buildMimeRawEmail({
    from: 'jgdevv10@gmail.com',
    to: 'jgdevv10@gmail.com',
    bcc: ['fan1@example.com', 'fan2@example.com'],
    subject: PROMO_EMAIL_DEFAULT_SUBJECT,
    html: PROMO_EMAIL_HTML,
  });

  assert.doesNotMatch(raw, /[+/=]/);

  const decoded = decodeBase64Url(raw);
  assert.match(decoded, /^From: jgdevv10@gmail\.com\r\n/);
  assert.match(decoded, /\r\nTo: jgdevv10@gmail\.com\r\n/);
  assert.match(decoded, /\r\nBcc: fan1@example\.com, fan2@example\.com\r\n/);
  assert.match(decoded, /\r\nContent-Type: text\/html; charset=UTF-8\r\n/);
  assert.ok(decoded.includes(PROMO_WHATSAPP_URL));
  assert.ok(decoded.includes('Welcome to Hallyu'));
});

test('formatGmailAuthError reports real error codes honestly', () => {
  const unauth = formatGmailAuthError({ code: 'auth/unauthorized-domain' }, 'hallyuapp.vercel.app');
  assert.ok(unauth.includes('hallyuapp.vercel.app'));
  assert.ok(unauth.includes('auth/unauthorized-domain'));
  assert.ok(unauth.includes('Zero Sign-In'));

  const blocked = formatGmailAuthError({ code: 'auth/popup-blocked' }, 'hallyuapp.vercel.app');
  assert.ok(blocked.includes('auth/popup-blocked'));

  const unknown = formatGmailAuthError({ code: 'auth/custom-err', message: 'Boom' });
  assert.ok(unknown.includes('auth/custom-err'));
  assert.ok(unknown.includes('Boom'));
});
