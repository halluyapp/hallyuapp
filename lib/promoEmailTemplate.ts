/**
 * Pure promo email HTML builder, recipient parser, member-email filter,
 * and RFC 2822 MIME encoder. Zero React Native or browser-only imports so
 * it runs identically in Web, Metro, and `node:test`.
 */

export const PROMO_EMAIL_SCOPES = ['https://www.googleapis.com/auth/gmail.send'] as const;

export const PROMO_EMAIL_DEFAULT_SUBJECT =
  'Welcome to Hallyu — Everything Inside, App Guide, Awards 2026 & Updates';

export const PROMO_EMAIL_TEST_RECIPIENT = 'jgdevv10@gmail.com';
export const PROMO_APP_URL = 'https://hallyuapp.vercel.app';
export const PROMO_AWARDS_URL = 'https://hallyuapp.vercel.app/awards';
export const PROMO_APK_URL =
  'https://ltyymanoidagwsapgiql.supabase.co/storage/v1/object/public/app-releases/hallyu-universal-latest.apk';
export const PROMO_WHATSAPP_URL = 'https://wa.me/2349031112483';
export const PROMO_WHATSAPP_SHARE_URL =
  'https://wa.me/?text=' +
  encodeURIComponent(
    'Join me on Hallyu — the home for K-Drama, C-Drama, Anime & Asian cinema fans! Live rooms, spoiler shields, tracker & Hallyu Awards 2026: https://hallyuapp.vercel.app',
  );
export const PROMO_WHATSAPP_DISPLAY = '+234 903 111 2483';
export const PROMO_SUPPORT_EMAIL = 'fixhallyu@gmail.com';
export const PROMO_BATCH_SIZE = 40;

const EMAIL_PATTERN = /^[^\s@,;<>"]+@[^\s@,;<>"]+\.[^\s@,;<>"]{2,}$/;

export interface ParsedRecipients {
  valid: string[];
  invalid: string[];
  duplicateCount: number;
}

/**
 * Filter out synthetic/QA test addresses stored in Supabase so promotional
 * campaigns only target real member accounts.
 */
export function isRealMemberEmail(email: string | null | undefined): boolean {
  if (!email) return false;
  const clean = email.trim().toLowerCase();
  if (!EMAIL_PATTERN.test(clean)) return false;
  if (clean.endsWith('@example.invalid')) return false;
  if (clean.endsWith('@test.invalid')) return false;
  if (clean.endsWith('@example.com')) return false;
  if (clean.startsWith('pw.')) return false;
  if (clean.startsWith('hallyu.verify.')) return false;
  return true;
}

/**
 * Parse comma, semicolon, whitespace, or newline-separated emails into
 * deduplicated valid addresses, invalid tokens, and duplicate count.
 */
export function parseRecipientEmails(raw: string): ParsedRecipients {
  const chunks = raw
    .split(/[,;\r\n]+/)
    .map((part) => part.trim())
    .filter(Boolean);

  const tokens: string[] = [];
  for (const chunk of chunks) {
    const angleMatch = chunk.match(/<([^<>]+)>/);
    if (angleMatch) {
      tokens.push(angleMatch[1].trim());
    } else {
      for (const word of chunk.split(/\s+/)) {
        const clean = word.trim();
        if (clean) tokens.push(clean);
      }
    }
  }

  const seen = new Set<string>();
  const valid: string[] = [];
  const invalid: string[] = [];
  let duplicateCount = 0;

  for (const token of tokens) {
    const angleMatch = token.match(/<([^<>]+)>/);
    const candidate = (angleMatch ? angleMatch[1] : token).trim().toLowerCase();
    if (!EMAIL_PATTERN.test(candidate)) {
      invalid.push(token);
      continue;
    }
    if (seen.has(candidate)) {
      duplicateCount += 1;
      continue;
    }
    seen.add(candidate);
    valid.push(candidate);
  }

  return { valid, invalid, duplicateCount };
}

/**
 * Split recipients into safe BCC batches for Gmail API sending.
 */
export function chunkRecipients(
  recipients: string[],
  batchSize = PROMO_BATCH_SIZE,
): string[][] {
  const size = Math.max(1, Math.floor(batchSize));
  const batches: string[][] = [];
  for (let i = 0; i < recipients.length; i += size) {
    batches.push(recipients.slice(i, i + size));
  }
  return batches;
}

/**
 * Translate Firebase/Google OAuth error codes into honest, actionable messages
 * instead of blaming pop-up blockers for unrelated errors like unauthorized domains.
 */
export function formatGmailAuthError(err: unknown, currentHost?: string): string {
  const host = currentHost || 'this site';
  const obj =
    typeof err === 'object' && err !== null
      ? (err as { code?: unknown; message?: unknown })
      : null;
  const code = typeof obj?.code === 'string' ? obj.code : '';
  const message =
    err instanceof Error
      ? err.message
      : typeof obj?.message === 'string'
        ? obj.message
        : 'Unknown sign-in error.';

  switch (code) {
    case 'auth/unauthorized-domain':
      return `Google blocked sign-in because "${host}" is not in Firebase Authorized Domains yet (${code}). Use the "Send in Normal Gmail (Zero Sign-In)" buttons above right now—or add "${host}" in Firebase Console → Authentication → Settings → Authorized domains.`;
    case 'auth/popup-blocked':
      return `Your browser blocked the Google pop-up window (${code}). Allow pop-ups for ${host} and try again, or use the "Send in Normal Gmail (Zero Sign-In)" buttons above.`;
    case 'auth/popup-closed-by-user':
      return `The Google sign-in window closed before finishing (${code}). Click the button once to try again, or use the "Send in Normal Gmail (Zero Sign-In)" buttons above.`;
    case 'auth/cancelled-popup-request':
      return `A previous Google sign-in request was cancelled (${code}). Wait a moment and click Sign in with Google once.`;
    case 'auth/operation-not-allowed':
      return `Google sign-in is disabled for this project (${code}). Use the "Send in Normal Gmail (Zero Sign-In)" buttons above.`;
    case 'auth/network-request-failed':
      return `Could not reach Google (${code}). Check your internet connection and try again.`;
    case 'auth/internal-error':
      return `Google sign-in hit an internal browser error (${code}): ${message}. Try opening in a normal browser tab or use the "Send in Normal Gmail (Zero Sign-In)" buttons above.`;
    default:
      return code ? `Google sign-in failed (${code}): ${message}` : message;
  }
}

/**
 * Strip CR/LF control characters from MIME header values to prevent header injection.
 */
export function sanitizeHeaderValue(value: string): string {
  return value.replace(/[\r\n]+/g, ' ').trim();
}

/**
 * UTF-8 safe base64 encoder that works identically in browsers and Node.js.
 */
export function toBase64(input: string): string {
  const bytes = new TextEncoder().encode(input);
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    const slice = bytes.subarray(i, i + chunk);
    binary += String.fromCharCode(...slice);
  }
  if (typeof globalThis.btoa === 'function') {
    return globalThis.btoa(binary);
  }
  return Buffer.from(bytes).toString('base64');
}

/**
 * UTF-8 safe RFC 4648 base64url encoder required by Gmail's `messages.send`.
 */
export function toBase64Url(input: string): string {
  return toBase64(input).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/**
 * RFC 2047 UTF-8 Base64 encoded-word for email subjects containing non-ASCII characters.
 */
export function encodeMimeSubject(subject: string): string {
  const clean = sanitizeHeaderValue(subject);
  if (/^[\x20-\x7E]*$/.test(clean)) {
    return clean;
  }
  return `=?UTF-8?B?${toBase64(clean)}?=`;
}

export interface BuildMimeEmailOptions {
  from: string;
  to: string;
  bcc?: string[];
  subject: string;
  html: string;
}

/**
 * Build a base64url-encoded RFC 2822 HTML message for Gmail API `users.me.messages.send`.
 */
export function buildMimeRawEmail(options: BuildMimeEmailOptions): string {
  const from = sanitizeHeaderValue(options.from);
  const to = sanitizeHeaderValue(options.to);
  const subject = encodeMimeSubject(options.subject);
  const bcc = (options.bcc ?? [])
    .map((addr) => sanitizeHeaderValue(addr))
    .filter(Boolean);

  const headers: string[] = [
    `From: ${from}`,
    `To: ${to}`,
    ...(bcc.length > 0 ? [`Bcc: ${bcc.join(', ')}`] : []),
    `Subject: ${subject}`,
    'MIME-Version: 1.0',
    'Content-Type: text/html; charset=UTF-8',
    'Content-Transfer-Encoding: 8bit',
  ];

  const message = `${headers.join('\r\n')}\r\n\r\n${options.html}`;
  return toBase64Url(message);
}

/**
 * Build the complete responsive 600px promotional welcome email HTML.
 * `promoAssetOrigin` lets the Admin live preview render freshly captured
 * screenshots from the current origin while sent emails always use
 * `https://hallyuapp.vercel.app`.
 */
export function buildPromoEmailHtml(promoAssetOrigin = PROMO_APP_URL): string {
  const base = promoAssetOrigin.replace(/\/+$/, '');
  const iconUrl = `${base}/apple-touch-icon.png`;
  const heroShotUrl = `${base}/promo/hallyu-welcome-desktop.png`;
  const phonesShotUrl = `${base}/promo/hallyu-inside-phones.png`;
  const awardsPosterUrl = `${base}/hallyu-awards-2026-official-poster.png`;
  const awardsLiveUrl = `${base}/promo/hallyu-awards-live.png`;

  return `<!DOCTYPE html>
<html lang="en" xmlns="http://www.w3.org/1999/xhtml">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <meta http-equiv="X-UA-Compatible" content="IE=edge" />
  <title>Welcome to Hallyu — Everything Inside, App Guide &amp; Updates</title>
  <!--[if mso]>
  <style type="text/css">
    body, table, td { font-family: Arial, Helvetica, sans-serif !important; }
  </style>
  <![endif]-->
</head>
<body style="margin:0; padding:0; background-color:#050507; font-family:-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; color:#F4F4F6; -webkit-font-smoothing:antialiased;">

  <!-- Inbox preview text -->
  <div style="display:none; font-size:1px; color:#050507; line-height:1px; max-height:0; max-width:0; opacity:0; overflow:hidden;">
    Welcome to Hallyu! Explore every feature, see real app screenshots, post your first post, vote in Hallyu Awards 2026, update your app, share with friends, and message us on WhatsApp.
  </div>

  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color:#050507; width:100%;">
    <tr>
      <td align="center" style="padding:20px 10px 44px 10px;">

        <!-- Main 600px Email Container -->
        <table role="presentation" width="600" cellspacing="0" cellpadding="0" border="0" style="width:100%; max-width:600px; background-color:#0E0E12; border:1px solid #23232C; border-radius:20px; overflow:hidden;">

          <!-- Brand Top Accent Strip -->
          <tr>
            <td style="height:4px; background:linear-gradient(90deg, #1DB954 0%, #E11D48 50%, #F59E0B 100%); background-color:#1DB954; font-size:0; line-height:0;">&nbsp;</td>
          </tr>

          <!-- Top App Identity Row -->
          <tr>
            <td style="padding:22px 24px 16px 24px; border-bottom:1px solid #1E1E26;">
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0">
                <tr>
                  <td width="46" valign="middle" style="width:46px; padding-right:12px;">
                    <img src="${iconUrl}" width="44" height="44" alt="Hallyu" style="display:block; width:44px; height:44px; border-radius:11px; border:1px solid #2E2E38;" />
                  </td>
                  <td valign="middle">
                    <div style="font-size:18px; font-weight:800; color:#FFFFFF; letter-spacing:-0.3px;">Hallyu<span style="color:#E11D48;">.</span></div>
                    <div style="font-size:11px; font-weight:600; color:#8E8E9E; letter-spacing:1.2px; text-transform:uppercase;">K-Drama &middot; C-Drama &middot; Anime &middot; Asian Cinema</div>
                  </td>
                  <td align="right" valign="middle">
                    <a href="${PROMO_APP_URL}" target="_blank" style="display:inline-block; padding:8px 14px; border-radius:9px; background-color:#1DB954; color:#04150B; font-size:12px; font-weight:800; text-decoration:none;">Open App</a>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Hero Welcome Message -->
          <tr>
            <td style="padding:26px 24px 18px 24px; text-align:center;">
              <p style="margin:0 0 8px 0; font-size:11px; font-weight:700; letter-spacing:2px; text-transform:uppercase; color:#22C55E;">
                &bull;&nbsp; WELCOME TO HALLYU &middot; FULL GUIDE
              </p>
              <h1 style="margin:0 0 12px 0; font-size:30px; line-height:1.15; font-weight:800; color:#FFFFFF; letter-spacing:-0.6px;">
                Every Episode Night.<br />Together. Zero Spoilers.
              </h1>
              <p style="margin:0 auto 18px auto; max-width:480px; font-size:15px; line-height:1.58; color:#C4C4D0;">
                Welcome to <strong style="color:#FFFFFF;">Hallyu</strong> — the social home built for real <strong style="color:#FFFFFF;">K-Drama, C-Drama, Anime, and Asian cinema</strong> fans. One free account keeps your feed, watchlist, episode tracker, community rooms, live watch parties, and Awards votes synced across <strong style="color:#FFFFFF;">Android, iPhone, and Web</strong>.
              </p>
              <table role="presentation" cellspacing="0" cellpadding="0" border="0" align="center">
                <tr>
                  <td align="center" bgcolor="#1DB954" style="border-radius:11px; background-color:#1DB954; padding:0 4px;">
                    <a href="${PROMO_APP_URL}" target="_blank" style="display:inline-block; padding:13px 22px; font-size:14px; font-weight:800; color:#04150B; text-decoration:none;">
                      Open Hallyu &amp; Post Now &rarr;
                    </a>
                  </td>
                  <td width="10">&nbsp;</td>
                  <td align="center" style="border-radius:11px; border:1px solid #353544; background-color:#181820;">
                    <a href="${PROMO_APK_URL}" target="_blank" style="display:inline-block; padding:12px 18px; font-size:14px; font-weight:700; color:#FFFFFF; text-decoration:none;">
                      Download Android APK
                    </a>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- REAL SCREENSHOT #1: Hero App Landing -->
          <tr>
            <td style="padding:0 20px 18px 20px;">
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="border-radius:14px; overflow:hidden; border:1px solid #262632; background-color:#09090C;">
                <tr>
                  <td>
                    <a href="${PROMO_APP_URL}" target="_blank" style="display:block; text-decoration:none;">
                      <img src="${heroShotUrl}" width="560" alt="Hallyu App Welcome Screen — Live Watch Rooms, Zero Spoilers, K-Drama, C-Drama, Anime and Cinema" style="display:block; width:100%; max-width:560px; height:auto; border:0;" />
                    </a>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Play-Store-Style App Card -->
          <tr>
            <td style="padding:0 20px 24px 20px;">
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color:#15151C; border:1px solid #282834; border-radius:16px;">
                <tr>
                  <td style="padding:18px;">
                    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0">
                      <tr>
                        <td width="64" valign="middle" style="width:64px; padding-right:14px;">
                          <img src="${iconUrl}" width="60" height="60" alt="Hallyu App Icon" style="display:block; width:60px; height:60px; border-radius:14px; border:1px solid #353545;" />
                        </td>
                        <td valign="middle">
                          <div style="font-size:18px; font-weight:800; color:#FFFFFF;">Hallyu — Asian Drama Community</div>
                          <div style="font-size:13px; color:#22C55E; font-weight:600; margin-top:2px;">Social Feed &middot; Watch Parties &middot; Tracker &middot; Awards</div>
                          <div style="font-size:12px; color:#9A9AAA; margin-top:3px;">Free &middot; Android Universal APK &middot; iPhone/iPad Safari &middot; Web</div>
                        </td>
                      </tr>
                    </table>
                    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="margin-top:14px; border-top:1px solid #242430; padding-top:12px;">
                      <tr>
                        <td align="center" width="25%" style="border-right:1px solid #242430;">
                          <div style="font-size:13px; font-weight:800; color:#FFFFFF;">4 Worlds</div>
                          <div style="font-size:11px; color:#8E8E9E;">K &middot; C &middot; Anime &middot; Film</div>
                        </td>
                        <td align="center" width="25%" style="border-right:1px solid #242430;">
                          <div style="font-size:13px; font-weight:800; color:#FFFFFF;">Zero Spoilers</div>
                          <div style="font-size:11px; color:#8E8E9E;">Episode shields</div>
                        </td>
                        <td align="center" width="25%" style="border-right:1px solid #242430;">
                          <div style="font-size:13px; font-weight:800; color:#FFFFFF;">Live Rooms</div>
                          <div style="font-size:11px; color:#8E8E9E;">Parties &amp; polls</div>
                        </td>
                        <td align="center" width="25%">
                          <div style="font-size:13px; font-weight:800; color:#FFFFFF;">Auto-Update</div>
                          <div style="font-size:11px; color:#8E8E9E;">Always latest</div>
                        </td>
                      </tr>
                    </table>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- REAL SCREENSHOT #2: Inside Hallyu Phones -->
          <tr>
            <td style="padding:0 20px 24px 20px;">
              <p style="margin:0 0 10px 4px; font-size:11px; font-weight:700; letter-spacing:1.8px; text-transform:uppercase; color:#22C55E;">
                Real Screenshots &middot; Inside Hallyu
              </p>
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="border-radius:14px; overflow:hidden; border:1px solid #262632; background-color:#09090C;">
                <tr>
                  <td>
                    <a href="${PROMO_APP_URL}" target="_blank" style="display:block; text-decoration:none;">
                      <img src="${phonesShotUrl}" width="560" alt="Inside Hallyu screenshots: Social-First Timeline with Spoiler Shield, Live Watch Parties and Polls, and Pure Live Rankings" style="display:block; width:100%; max-width:560px; height:auto; border:0;" />
                    </a>
                  </td>
                </tr>
              </table>
              <p style="margin:8px 4px 0 4px; font-size:12px; color:#9A9AAA; line-height:1.45;">
                Real screens from Hallyu: <strong style="color:#FFFFFF;">01</strong> Social feed with automatic spoiler shields &middot; <strong style="color:#FFFFFF;">02</strong> Synchronized Watch Parties &amp; live prediction polls &middot; <strong style="color:#FFFFFF;">03</strong> Live K-Drama, C-Drama, Anime &amp; Film rankings.
              </p>
            </td>
          </tr>

          <!-- FULL FEATURE LIST (EVERY CURRENT FEATURE) -->
          <tr>
            <td style="padding:0 20px 24px 20px;">
              <p style="margin:0 0 4px 4px; font-size:11px; font-weight:700; letter-spacing:1.8px; text-transform:uppercase; color:#FB7185;">
                What Hallyu Does &middot; All Features Live Right Now
              </p>
              <h2 style="margin:0 0 14px 4px; font-size:21px; font-weight:800; color:#FFFFFF; letter-spacing:-0.3px;">
                Everything built into your app today
              </h2>

              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0">
                <tr>
                  <td style="padding:13px 15px; background-color:#15151C; border:1px solid #242430; border-radius:12px;">
                    <strong style="color:#FFFFFF; font-size:14px;">&#9679; Social Feed &amp; Posts</strong><br />
                    <span style="color:#B4B4C2; font-size:13px; line-height:1.5;">Share reactions, photo posts, episode reviews, theories, polls, and saved drafts. Like, reply, repost, bookmark, and join threads with fans worldwide.</span>
                  </td>
                </tr>
                <tr><td style="height:8px; font-size:0; line-height:0;">&nbsp;</td></tr>
                <tr>
                  <td style="padding:13px 15px; background-color:#15151C; border:1px solid #242430; border-radius:12px;">
                    <strong style="color:#FFFFFF; font-size:14px;">&#9679; Episode-Safe Spoiler Shield</strong><br />
                    <span style="color:#B4B4C2; font-size:13px; line-height:1.5;">Tag posts with the show and episode number. Fans who haven&rsquo;t reached that episode yet see a clean spoiler blur instead of having the twist ruined.</span>
                  </td>
                </tr>
                <tr><td style="height:8px; font-size:0; line-height:0;">&nbsp;</td></tr>
                <tr>
                  <td style="padding:13px 15px; background-color:#15151C; border:1px solid #242430; border-radius:12px;">
                    <strong style="color:#FFFFFF; font-size:14px;">&#9679; Community Rooms &amp; Live Watch Parties</strong><br />
                    <span style="color:#B4B4C2; font-size:13px; line-height:1.5;">Join fandom rooms by world or show. RSVP to episode-night events, vote in live prediction polls, and react together in real time as episodes drop.</span>
                  </td>
                </tr>
                <tr><td style="height:8px; font-size:0; line-height:0;">&nbsp;</td></tr>
                <tr>
                  <td style="padding:13px 15px; background-color:#15151C; border:1px solid #242430; border-radius:12px;">
                    <strong style="color:#FFFFFF; font-size:14px;">&#9679; Explore, Trending &amp; Airing Schedule</strong><br />
                    <span style="color:#B4B4C2; font-size:13px; line-height:1.5;">Browse trending K-Dramas, C-Dramas, Anime, and Asian films. Open any title page for full synopsis, cast profiles, episode guides, release schedule, and community threads.</span>
                  </td>
                </tr>
                <tr><td style="height:8px; font-size:0; line-height:0;">&nbsp;</td></tr>
                <tr>
                  <td style="padding:13px 15px; background-color:#15151C; border:1px solid #242430; border-radius:12px;">
                    <strong style="color:#FFFFFF; font-size:14px;">&#9679; Watchlist, Episode Tracker &amp; Diary</strong><br />
                    <span style="color:#B4B4C2; font-size:13px; line-height:1.5;">Track every episode you watch, log ratings and memories in your Diary, build custom Collections, and sync your full Library across all your devices.</span>
                  </td>
                </tr>
                <tr><td style="height:8px; font-size:0; line-height:0;">&nbsp;</td></tr>
                <tr>
                  <td style="padding:13px 15px; background-color:#15151C; border:1px solid #242430; border-radius:12px;">
                    <strong style="color:#FFFFFF; font-size:14px;">&#9679; Shorts &amp; Hallyu Cut Video Studio</strong><br />
                    <span style="color:#B4B4C2; font-size:13px; line-height:1.5;">Watch vertical drama edits in Shorts and create your own edits inside Hallyu Studio / Hallyu Cut with trimming, captions, music, filters, and effects.</span>
                  </td>
                </tr>
                <tr><td style="height:8px; font-size:0; line-height:0;">&nbsp;</td></tr>
                <tr>
                  <td style="padding:13px 15px; background-color:#15151C; border:1px solid #242430; border-radius:12px;">
                    <strong style="color:#FFFFFF; font-size:14px;">&#9679; Direct Messages, Push Alerts &amp; Nari Guide</strong><br />
                    <span style="color:#B4B4C2; font-size:13px; line-height:1.5;">Message friends directly in DMs, get real-time notifications for replies, likes, follows, and events, and open <strong style="color:#FFFFFF;">Nari</strong> anytime for guided discovery and help.</span>
                  </td>
                </tr>
                <tr><td style="height:8px; font-size:0; line-height:0;">&nbsp;</td></tr>
                <tr>
                  <td style="padding:13px 15px; background-color:#15151C; border:1px solid #242430; border-radius:12px;">
                    <strong style="color:#FFFFFF; font-size:14px;">&#9679; Fan Profiles, Pinned Dramas, Badges &amp; Verification</strong><br />
                    <span style="color:#B4B4C2; font-size:13px; line-height:1.5;">Customize your profile photo, bio, and favorite worlds. Pin your all-time favorite dramas, collect early-member badges, and grow your community following.</span>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- HOW TO USE HALLYU + POST YOUR FIRST POST CTA -->
          <tr>
            <td style="padding:0 20px 24px 20px;">
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color:#111B16; border:1px solid #1F4E35; border-radius:16px;">
                <tr>
                  <td style="padding:20px 18px;">
                    <p style="margin:0 0 4px 0; font-size:11px; font-weight:700; letter-spacing:1.8px; text-transform:uppercase; color:#22C55E;">
                      Quick Start &middot; How to Use Hallyu
                    </p>
                    <h2 style="margin:0 0 12px 0; font-size:20px; font-weight:800; color:#FFFFFF;">
                      Start in 4 easy steps (and drop your first post!)
                    </h2>
                    <p style="margin:0 0 9px 0; font-size:13px; line-height:1.55; color:#D1E3D8;">
                      <strong style="color:#22C55E;">Step 1 &mdash; Set up your profile:</strong> Open the <em>You</em> tab &rarr; tap <em>Edit Profile</em>, add a photo, write your bio, and pick your favorite drama worlds.
                    </p>
                    <p style="margin:0 0 9px 0; font-size:13px; line-height:1.55; color:#D1E3D8;">
                      <strong style="color:#22C55E;">Step 2 &mdash; Post your first post!</strong> Tap the <strong>+ Create</strong> button in the middle of the bar. Tell everyone what drama, anime, or film you&rsquo;re watching right now — or ask for a recommendation! Tag the show and toggle Spoiler Shield if needed.
                    </p>
                    <p style="margin:0 0 9px 0; font-size:13px; line-height:1.55; color:#D1E3D8;">
                      <strong style="color:#22C55E;">Step 3 &mdash; Join a room &amp; follow fans:</strong> Head to <em>Explore</em> or <em>Communities</em>, join a drama room, vote in a live poll, and follow 3&ndash;5 fans who love the same shows.
                    </p>
                    <p style="margin:0 0 16px 0; font-size:13px; line-height:1.55; color:#D1E3D8;">
                      <strong style="color:#22C55E;">Step 4 &mdash; Track your shows &amp; turn on alerts:</strong> Add titles to your Watchlist so your progress syncs everywhere, and enable notifications under <em>Settings &rarr; Notifications</em> so you never miss replies or watch parties.
                    </p>
                    <a href="${PROMO_APP_URL}/create" target="_blank" style="display:inline-block; padding:11px 18px; border-radius:10px; background-color:#22C55E; color:#04150B; font-size:13px; font-weight:800; text-decoration:none;">
                      Publish Your First Post &rarr;
                    </a>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- HALLYU AWARDS 2026 SPOTLIGHT + LIVE SCREENSHOT -->
          <tr>
            <td style="padding:0 20px 24px 20px;">
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color:#17130C; border:1px solid #5F461E; border-radius:16px; overflow:hidden;">
                <tr>
                  <td>
                    <a href="${PROMO_AWARDS_URL}" target="_blank" style="display:block; text-decoration:none;">
                      <img src="${awardsPosterUrl}" width="560" alt="Hallyu Awards 2026 Official Poster" style="display:block; width:100%; max-width:560px; height:auto; border:0;" />
                    </a>
                  </td>
                </tr>
                <tr>
                  <td style="padding:18px;">
                    <p style="margin:0 0 4px 0; font-size:11px; font-weight:700; letter-spacing:1.8px; text-transform:uppercase; color:#F59E0B;">
                      LIVE NOW &middot; ANNUAL GLOBAL HONORS
                    </p>
                    <h2 style="margin:0 0 8px 0; font-size:21px; font-weight:800; color:#FFFFFF;">
                      Vote in the Hallyu Awards 2026
                    </h2>
                    <p style="margin:0 0 14px 0; font-size:13px; line-height:1.55; color:#DED2BE;">
                      Choose your ballot world across <strong style="color:#FFFFFF;">K-Drama, C-Drama, Anime, BL &amp; Film</strong>, cast your daily vote in every category, unlock the live vote count race, and share your official ballot card with friends!
                    </p>
                    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="margin-bottom:14px; border-radius:12px; overflow:hidden; border:1px solid #3E2E14;">
                      <tr>
                        <td>
                          <img src="${awardsLiveUrl}" width="524" alt="Hallyu Awards 2026 live voting screen" style="display:block; width:100%; max-width:524px; height:auto; border:0;" />
                        </td>
                      </tr>
                    </table>
                    <a href="${PROMO_AWARDS_URL}" target="_blank" style="display:inline-block; padding:11px 20px; border-radius:10px; background-color:#F59E0B; color:#0B0905; font-size:13px; font-weight:800; text-decoration:none;">
                      Cast Your Votes Now &rarr;
                    </a>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- HOW TO DOWNLOAD & UPDATE THE APP -->
          <tr>
            <td style="padding:0 20px 24px 20px;">
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color:#15151C; border:1px solid #282834; border-radius:16px;">
                <tr>
                  <td style="padding:18px;">
                    <p style="margin:0 0 4px 0; font-size:11px; font-weight:700; letter-spacing:1.8px; text-transform:uppercase; color:#FB7185;">
                      Download &amp; Updates
                    </p>
                    <h2 style="margin:0 0 12px 0; font-size:19px; font-weight:800; color:#FFFFFF;">
                      How to install &amp; keep Hallyu up to date
                    </h2>
                    <p style="margin:0 0 10px 0; font-size:13px; line-height:1.55; color:#C4C4D0;">
                      <strong style="color:#FFFFFF;">&#128241; Android Phones:</strong> Download the <a href="${PROMO_APK_URL}" target="_blank" style="color:#22C55E; font-weight:700; text-decoration:underline;">Hallyu Universal APK</a> (works on every 64-bit &amp; 32-bit Android phone). When updating, simply install it right over your existing app — you will <strong style="color:#FFFFFF;">keep your login, posts, and watchlist</strong>.
                    </p>
                    <p style="margin:0 0 10px 0; font-size:13px; line-height:1.55; color:#C4C4D0;">
                      <strong style="color:#FFFFFF;">&#127822; iPhone &amp; iPad:</strong> Open <a href="${PROMO_APP_URL}" target="_blank" style="color:#22C55E; font-weight:700; text-decoration:underline;">hallyuapp.vercel.app</a> in Safari, tap the <em>Share</em> icon, then choose <strong>Add to Home Screen</strong>. Launch it from your Home Screen for the full-screen app experience and push alerts.
                    </p>
                    <p style="margin:0 0 10px 0; font-size:13px; line-height:1.55; color:#C4C4D0;">
                      <strong style="color:#FFFFFF;">&#128260; How Updates Work:</strong><br />
                      &bull; <strong>Web / iPhone:</strong> Updates automatically every time you open or refresh the app.<br />
                      &bull; <strong>Android quick updates:</strong> Feature and fix updates download quietly in the background and apply automatically the next time you reopen Hallyu.<br />
                      &bull; <strong>Full Android upgrades:</strong> Open <strong>Settings &rarr; App Updates</strong> inside Hallyu to check, download, and install the newest Universal APK directly.
                    </p>
                    <p style="margin:0; font-size:12px; color:#8E8E9E; line-height:1.45;">
                      Tip: If your Android app is from an older build and feels slow or misses notifications, grab the latest Universal APK above once — it brings in all speed upgrades and automatic background updates.
                    </p>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- SHARE HALLYU WITH FRIENDS -->
          <tr>
            <td style="padding:0 20px 24px 20px;">
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color:#19121A; border:1px solid #4A2444; border-radius:16px;">
                <tr>
                  <td style="padding:18px; text-align:center;">
                    <p style="margin:0 0 4px 0; font-size:11px; font-weight:700; letter-spacing:1.8px; text-transform:uppercase; color:#F472B6;">
                      Grow the Community
                    </p>
                    <h2 style="margin:0 0 8px 0; font-size:19px; font-weight:800; color:#FFFFFF;">
                      Share Hallyu with your drama friends!
                    </h2>
                    <p style="margin:0 auto 14px auto; max-width:460px; font-size:13px; line-height:1.55; color:#D8C8D6;">
                      Every episode night is better when your friends are in the room with you. Forward this link to your K-Drama, C-Drama, or Anime group chat so they can create their profile, follow you, and vote in the Awards 2026!
                    </p>
                    <a href="${PROMO_WHATSAPP_SHARE_URL}" target="_blank" style="display:inline-block; padding:11px 20px; border-radius:10px; background-color:#E11D48; color:#FFFFFF; font-size:13px; font-weight:800; text-decoration:none;">
                      Share Hallyu on WhatsApp &rarr;
                    </a>
                    <p style="margin:10px 0 0 0; font-size:12px; color:#A898A6;">
                      Or copy &amp; share: <a href="${PROMO_APP_URL}" target="_blank" style="color:#FFFFFF; text-decoration:underline;">hallyuapp.vercel.app</a>
                    </p>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- WHATSAPP DIRECT SUPPORT, BUGS & SUGGESTIONS -->
          <tr>
            <td style="padding:0 20px 26px 20px;">
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" border="0" style="background-color:#0D1C15; border:1px solid #1E5438; border-radius:16px;">
                <tr>
                  <td style="padding:20px 18px; text-align:center;">
                    <p style="margin:0 0 4px 0; font-size:11px; font-weight:700; letter-spacing:1.8px; text-transform:uppercase; color:#22C55E;">
                      Direct Support &amp; Feedback
                    </p>
                    <h2 style="margin:0 0 8px 0; font-size:19px; font-weight:800; color:#FFFFFF;">
                      Facing an issue, bug, or have a suggestion?
                    </h2>
                    <p style="margin:0 auto 14px auto; max-width:460px; font-size:13px; line-height:1.55; color:#B6D1C2;">
                      Whether you spotted a bug, can&rsquo;t find your favorite show, have an idea to improve Hallyu, or need help with updates or your account — message us directly on WhatsApp or inside the app at <em>Settings &rarr; Report a Bug</em>. We read every single message!
                    </p>
                    <a href="${PROMO_WHATSAPP_URL}" target="_blank" style="display:inline-block; padding:12px 22px; border-radius:10px; background-color:#22C55E; color:#04150B; font-size:14px; font-weight:800; text-decoration:none;">
                      Chat on WhatsApp (${PROMO_WHATSAPP_DISPLAY})
                    </a>
                    <p style="margin:10px 0 0 0; font-size:12px; color:#8FB39E;">
                      Email support: <a href="mailto:${PROMO_SUPPORT_EMAIL}" style="color:#FFFFFF; text-decoration:underline;">${PROMO_SUPPORT_EMAIL}</a>
                    </p>
                  </td>
                </tr>
              </table>
            </td>
          </tr>

          <!-- Footer -->
          <tr>
            <td style="padding:18px 24px 24px 24px; background-color:#09090C; border-top:1px solid #1E1E26; text-align:center;">
              <p style="margin:0 0 6px 0; font-size:12px; color:#9A9AAA;">
                <strong style="color:#FFFFFF;">Hallyu</strong> &middot; Your dramas. Your people. Your world.<br />
                <a href="${PROMO_APP_URL}" target="_blank" style="color:#C4C4D0; text-decoration:none;">hallyuapp.vercel.app</a> &middot; <a href="${PROMO_AWARDS_URL}" target="_blank" style="color:#C4C4D0; text-decoration:none;">Awards 2026</a> &middot; <a href="mailto:${PROMO_SUPPORT_EMAIL}" style="color:#C4C4D0; text-decoration:none;">${PROMO_SUPPORT_EMAIL}</a>
              </p>
              <p style="margin:0; font-size:11px; color:#666674; line-height:1.45;">
                You received this welcome &amp; community update because you created an account on Hallyu. Reply &ldquo;unsubscribe&rdquo; if you prefer not to receive future announcements.
              </p>
            </td>
          </tr>

        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

/**
 * Default production email HTML with canonical `https://hallyuapp.vercel.app` image URLs.
 */
export const PROMO_EMAIL_HTML = buildPromoEmailHtml(PROMO_APP_URL);
