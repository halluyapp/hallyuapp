import type { Drama, Post } from './model';

/**
 * Resolves a human-readable duration or fallback badge label for Short cards so
 * guest or unmeasured clips never render an awkward `"0s"` stamp.
 */
export function formatShortBadge(durationSec: number | null | undefined): string {
  const clean = typeof durationSec === 'number' && Number.isFinite(durationSec) ? Math.round(durationSec) : 0;
  if (clean <= 0) return 'Clip';
  if (clean < 60) return `${clean}s`;
  const mins = Math.floor(clean / 60);
  const secs = clean % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

/**
 * Picks the strongest cover image URL for a Short card: explicit video poster first,
 * then the first attached still image, then the tagged drama poster.
 */
export function resolveShortCoverUri(
  post: Pick<Post, 'video' | 'images'>,
  drama?: Pick<Drama, 'posterUrl'> | null,
): string | null {
  const poster = typeof post.video?.poster === 'string' && post.video.poster.trim() ? post.video.poster.trim() : null;
  if (poster) return poster;
  const img = Array.isArray(post.images) && typeof post.images[0] === 'string' && post.images[0].trim()
    ? post.images[0].trim()
    : null;
  if (img) return img;
  const dramaPoster = typeof drama?.posterUrl === 'string' && drama.posterUrl.trim() ? drama.posterUrl.trim() : null;
  return dramaPoster;
}
