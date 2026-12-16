import { fandomById, formatFandomOf, isFandomId } from './fandoms';
import type { Drama, FandomId, Post } from './model';

export interface FeedSnooze {
  id: string;
  kind: 'world' | 'category';
  label: string;
  /** ISO expiry timestamp, or null when muted indefinitely */
  until: string | null;
}

export type HomeFeedCategoryKey =
  | 'cat:bl'
  | 'cat:gl'
  | 'cat:cartoons'
  | 'cat:documentaries'
  | 'cat:movies'
  | 'cat:series';

export type HomeFeedFilterKey = 'all' | FandomId | HomeFeedCategoryKey;

export interface HomeFeedCategoryMeta {
  id: HomeFeedCategoryKey;
  label: string;
  subtitle: string;
}

export const HOME_FEED_CATEGORIES: readonly HomeFeedCategoryMeta[] = [
  { id: 'cat:bl', label: 'Boys Love', subtitle: 'BL across Korean, Thai, Japanese, Taiwanese & Pinoy dramas' },
  { id: 'cat:gl', label: 'Girls Love', subtitle: 'GL & sapphic romance across every industry' },
  { id: 'cat:cartoons', label: 'Cartoons & Animation', subtitle: 'Animated series, anime & family cartoons' },
  { id: 'cat:documentaries', label: 'Documentaries', subtitle: 'Docuseries, music films & true stories' },
  { id: 'cat:movies', label: 'Movies', subtitle: 'Feature films across every cinema world' },
  { id: 'cat:series', label: 'Series', subtitle: 'Ongoing & completed episodic dramas and shows' },
] as const;

export function homeFeedFilterLabel(key: HomeFeedFilterKey): string {
  if (key === 'all') return 'All';
  if (isFandomId(key)) {
    const f = fandomById(key);
    return `${f.flag} ${f.short}`;
  }
  return HOME_FEED_CATEGORIES.find((c) => c.id === key)?.label ?? 'All';
}

export function isSnoozeActive(snooze: FeedSnooze, nowMs = Date.now()): boolean {
  if (!snooze.until) return true;
  const ts = Date.parse(snooze.until);
  return Number.isFinite(ts) && ts > nowMs;
}

export function dramaMatchesCategory(
  drama: Drama | undefined,
  post: Pick<Post, 'title' | 'body' | 'hashtags'> | undefined,
  categoryKey: HomeFeedCategoryKey,
): boolean {
  const genres = new Set((drama?.genres ?? []).map((g) => g.toLowerCase()));
  const tags = new Set((drama?.tags ?? []).map((t) => t.toLowerCase()));
  const text = `${post?.title ?? ''} ${post?.body ?? ''} ${(post?.hashtags ?? []).join(' ')} ${(drama?.title ?? '')}`.toLowerCase();

  switch (categoryKey) {
    case 'cat:bl':
      return (
        genres.has('boys love') ||
        tags.has('boys love') ||
        tags.has('bl') ||
        /\b(boys love|bl drama|thai bl|kbl|jbl|taiwanese bl)\b/i.test(text)
      );
    case 'cat:gl':
      return (
        genres.has('girls love') ||
        tags.has('girls love') ||
        tags.has('gl') ||
        /\b(girls love|gl drama|sapphic|yuri)\b/i.test(text)
      );
    case 'cat:cartoons':
      return (
        genres.has('animation') ||
        drama?.format === 'anime' ||
        tags.has('cartoon') ||
        tags.has('animation') ||
        /\b(cartoon|cartoons|animated|anime|animation)\b/i.test(text)
      );
    case 'cat:documentaries':
      return (
        genres.has('documentary') ||
        tags.has('documentary') ||
        tags.has('docuseries') ||
        /\b(documentary|documentaries|docuseries|docu)\b/i.test(text)
      );
    case 'cat:movies':
      if (!drama) return /\b(movie|film|cinema|theatrical)\b/i.test(text);
      return drama.mediaType === 'movie' || drama.format?.endsWith('-movie') === true;
    case 'cat:series':
      if (!drama) return /\b(series|episode|ep\s?\d|season)\b/i.test(text);
      return drama.mediaType !== 'movie' && !drama.format?.endsWith('-movie');
  }
}

export function matchesHomeFeedFilter(
  post: Post,
  filterKey: HomeFeedFilterKey,
  resolveDrama: (id?: string) => Drama | undefined,
): boolean {
  if (filterKey === 'all') return true;
  const drama = resolveDrama(post.context?.dramaId);
  if (isFandomId(filterKey)) {
    return !!drama && formatFandomOf(drama) === filterKey;
  }
  return dramaMatchesCategory(drama, post, filterKey);
}

export function isPostSnoozed(
  post: Post,
  snoozes: readonly FeedSnooze[] | undefined,
  resolveDrama: (id?: string) => Drama | undefined,
  nowMs = Date.now(),
): boolean {
  if (!snoozes?.length) return false;
  const active = snoozes.filter((s) => isSnoozeActive(s, nowMs));
  if (!active.length) return false;
  const drama = resolveDrama(post.context?.dramaId);
  const world = drama ? formatFandomOf(drama) : null;
  for (const s of active) {
    if (s.kind === 'world' && world && s.id === world) return true;
    if (s.kind === 'category' && dramaMatchesCategory(drama, post, s.id as HomeFeedCategoryKey)) {
      return true;
    }
  }
  return false;
}
