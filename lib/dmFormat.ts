/**
 * Pure Direct Message formatting helpers — zero React/RN imports so they can be
 * verified directly under `node:test`.
 */

export interface DmQuote {
  senderLabel: string;
  excerpt: string;
}

export interface ParsedDmBody {
  quote: DmQuote | null;
  text: string;
}

const QUOTE_PATTERN = /^>\s*([^:\n]{1,48}):\s*([^\n]+)\n+(.*)$/s;

/** Encode a quoted reply into a backward-compatible plain-text DM body. */
export function formatQuotedDm(replyTo: DmQuote | null | undefined, body: string): string {
  const cleanBody = body.trim();
  if (!replyTo) return cleanBody;
  const sender = replyTo.senderLabel.replace(/[\r\n:]+/g, ' ').trim().slice(0, 40);
  const excerpt = replyTo.excerpt.replace(/\s+/g, ' ').trim().slice(0, 120);
  if (!sender || !excerpt) return cleanBody;
  return cleanBody ? `> ${sender}: ${excerpt}\n\n${cleanBody}` : `> ${sender}: ${excerpt}`;
}

/** Parse a DM body for a leading quoted reply block. */
export function parseQuotedDm(raw: string | null | undefined): ParsedDmBody {
  const text = (raw ?? '').trim();
  if (!text.startsWith('>')) return { quote: null, text: raw ?? '' };
  const match = QUOTE_PATTERN.exec(text);
  if (!match) return { quote: null, text: raw ?? '' };
  const senderLabel = match[1].trim();
  const excerpt = match[2].trim();
  const replyText = match[3].trim();
  if (!senderLabel || !excerpt) return { quote: null, text: raw ?? '' };
  return {
    quote: { senderLabel, excerpt },
    text: replyText,
  };
}

/** Build a clean 1-line inbox preview string (strips quote markup & normalizes photo placeholders). */
export function previewDmBody(
  raw: string | null | undefined,
  opts?: { messageType?: 'text' | 'image'; sharedDramaId?: string; sharedPostId?: string },
): string {
  const parsed = parseQuotedDm(raw);
  const body = parsed.text.trim();
  if (opts?.messageType === 'image' || body === '📷 Photo') {
    if (!body || body === '📷 Photo') return 'Sent a photo';
    return `Photo · ${body}`;
  }
  if (!body && parsed.quote) {
    return parsed.quote.excerpt;
  }
  if (!body && opts?.sharedDramaId) return 'Shared a title';
  if (!body && opts?.sharedPostId) return 'Shared a post';
  return body;
}

/** Local calendar day key (YYYY-MM-DD) for grouping messages by day. */
export function dayKeyFromIso(iso: string | null | undefined): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/** Whether a date separator should appear before `currIso` given `prevIso`. */
export function shouldShowDaySeparator(prevIso: string | undefined, currIso: string): boolean {
  const currKey = dayKeyFromIso(currIso);
  if (!currKey) return false;
  if (!prevIso) return true;
  return dayKeyFromIso(prevIso) !== currKey;
}

/** Human-friendly centered date separator label ('Today', 'Yesterday', or 'Mon, Dec 11'). */
export function formatDaySeparator(iso: string, now: Date = new Date()): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const todayKey = dayKeyFromIso(now.toISOString());
  const yest = new Date(now.getTime() - 86_400_000);
  const yestKey = dayKeyFromIso(yest.toISOString());
  const key = dayKeyFromIso(iso);
  if (key === todayKey) return 'Today';
  if (key === yestKey) return 'Yesterday';
  const sameYear = d.getFullYear() === now.getFullYear();
  return d.toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    ...(sameYear ? {} : { year: 'numeric' }),
  });
}

/** Convert upload byte counters into a clamped 0..100 integer percentage. */
export function formatUploadPercent(sent: number, total: number): number | null {
  if (!Number.isFinite(sent) || !Number.isFinite(total) || total <= 0) return null;
  const pct = Math.round((sent / total) * 100);
  return Math.max(0, Math.min(100, pct));
}
