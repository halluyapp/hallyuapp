import type { Notification, Post } from './model';

/**
 * Builds clean preview and unclipped full-body text for a notification so Activity rows stay
 * compact while the notification detail sheet always reveals the complete, uncut message or post.
 */
export function buildFullPostExcerpt(post?: Post | null): { preview?: string; full?: string } {
  if (!post) return {};
  const title = (post.title ?? '').trim();
  const verdict = (post.verdict ?? '').trim();
  const body = (post.body ?? '').trim();
  const primary = title || verdict || body;
  if (!primary) return {};

  const parts: string[] = [];
  if (title) parts.push(title);
  if (verdict && verdict !== title) parts.push(verdict);
  if (body && body !== title && body !== verdict) parts.push(body);
  const full = parts.join('\n\n');

  const previewSource = title && body ? `${title} — ${body}` : primary;
  const normalized = previewSource.replace(/\s+/g, ' ').trim();
  const preview = normalized.length > 140 ? `${normalized.slice(0, 139).trimEnd()}…` : normalized;
  return { preview, full };
}

export function resolveNotificationFullBody(
  n: Pick<Notification, 'body'>,
  sub?: string,
  fullSub?: string,
): string | undefined {
  const candidates = [n.body?.trim(), fullSub?.trim(), sub?.trim()].filter(
    (v): v is string => Boolean(v && v.length > 0),
  );
  if (!candidates.length) return undefined;
  // Prefer the richest/unclipped candidate so nothing is ever cut off in the reader sheet.
  return candidates.reduce((best, cur) => (cur.length > best.length ? cur : best));
}
