import type { AwardCategory, AwardNominee, AwardRecognition } from './api/awards';

/** Dec 31, 2026 at 8:00 PM WAT (19:00 UTC) — official launch of Hallyu 2026 Wrapped & Ceremony. */
export const WRAPPED_2026_LAUNCH_ISO = '2026-12-31T19:00:00Z';
export const WRAPPED_2026_SEEN_PREFIX = 'hallyu.wrapped2026.seen.';

export function wrapped2026SeenKey(userId: string): string {
  return `${WRAPPED_2026_SEEN_PREFIX}${userId}`;
}

export function isWrapped2026Live(nowMs = Date.now()): boolean {
  return nowMs >= Date.parse(WRAPPED_2026_LAUNCH_ISO);
}

const SKIP_AUTO_PREFIXES = ['/wrapped', '/awards/ceremony', '/(auth)', '/(onboarding)', '/create', '/tour', '/admin'];

export interface AutoOpenWrappedInput {
  signedIn: boolean;
  hydrated: boolean;
  userId?: string | null;
  alreadySeen: boolean;
  pathname: string;
  nowMs?: number;
}

/**
 * Pure check for auto-presenting the 2026 Wrapped screen when any member opens Hallyu
 * starting December 31, 2026 at 8:00 PM WAT (once per user on the device).
 */
export function shouldAutoOpenWrapped2026(input: AutoOpenWrappedInput): boolean {
  if (!input.signedIn || !input.hydrated || !input.userId) return false;
  if (input.alreadySeen) return false;
  if (!isWrapped2026Live(input.nowMs)) return false;
  const path = input.pathname || '/';
  if (SKIP_AUTO_PREFIXES.some((prefix) => path.startsWith(prefix))) return false;
  return true;
}

export interface WrappedSummaryInput {
  displayName?: string | null;
  handle?: string | null;
  joinedAt?: string | null;
  foundingCount?: number | null;
  worlds?: string[];
  watchlistCount: number;
  completedCount: number;
  postCount: number;
  ballotPickCount: number;
  matchedWinnersCount: number;
  publishedWinnersCount: number;
}

export interface WrappedSummary {
  firstName: string;
  handleLabel: string;
  memberSince: string;
  foundingCount: number;
  foundingBadge: string;
  foundingBody: string;
  worldsSummary: string;
  tasteBody: string;
  ballotHeadline: string;
  ballotBody: string;
  moraleHeadline: string;
  moraleBody: string;
  shareCaption: string;
  feedPostBody: string;
}

function formatMemberMonth(iso?: string | null): string {
  if (!iso) return '2026';
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return '2026';
  try {
    return new Intl.DateTimeFormat('en-US', { month: 'long', year: 'numeric' }).format(new Date(ms));
  } catch {
    return '2026';
  }
}

export function buildWrappedSummary(input: WrappedSummaryInput): WrappedSummary {
  const cleanName = (input.displayName ?? '').trim() || 'Friend';
  const firstName = cleanName.split(/\s+/)[0] || cleanName;
  const handleLabel = input.handle ? `@${input.handle}` : '';
  const memberSince = formatMemberMonth(input.joinedAt);
  const foundingCount = input.foundingCount && input.foundingCount > 0 ? input.foundingCount : 66;
  const worlds = (input.worlds ?? []).filter(Boolean);

  const foundingBadge = `Top ${foundingCount} Founding Member`;
  const foundingBody =
    `You joined in ${memberSince} as one of the very first ${foundingCount} people to help build Hallyu from day one. Every community starts with its pioneers — thank you for being here early.`;

  const worldsSummary = worlds.length > 0 ? worlds.slice(0, 3).join(' · ') : 'Global Drama & Cinema';
  const tasteBody =
    input.completedCount > 0
      ? `You finished ${input.completedCount} title${input.completedCount === 1 ? '' : 's'} and saved ${input.watchlistCount} on your watchlist across ${worldsSummary}.`
      : input.watchlistCount > 0
        ? `You started curating ${input.watchlistCount} title${input.watchlistCount === 1 ? '' : 's'} in ${worldsSummary} — your 2027 binge list is already warming up.`
        : `Your canvas in ${worldsSummary} is wide open. Save your favorites, drop reactions, and make 2027 your biggest watch year yet.`;

  const ballotHeadline =
    input.publishedWinnersCount > 0 && input.ballotPickCount > 0
      ? `You matched ${input.matchedWinnersCount} winner${input.matchedWinnersCount === 1 ? '' : 's'}`
      : input.ballotPickCount > 0
        ? `${input.ballotPickCount} award vote${input.ballotPickCount === 1 ? '' : 's'} cast`
        : 'Ready for the 2026 Ceremony';

  const ballotBody =
    input.publishedWinnersCount > 0 && input.ballotPickCount > 0
      ? `Out of ${input.ballotPickCount} categor${input.ballotPickCount === 1 ? 'y' : 'ies'} you backed, ${input.matchedWinnersCount} took home a Hallyu Awards 2026 crown. Let's reveal the winners!`
      : input.ballotPickCount > 0
        ? `Your voice helped shape the Hallyu Awards 2026. Tap through to celebrate the winners chosen by the founding community.`
        : `Even if you missed voting this round, the Hallyu Awards 2026 Ceremony is about to begin — see who won and react with everyone.`;

  const moraleHeadline = input.postCount > 0 ? 'Keep that energy going in 2027' : 'You can go even bigger in 2027';
  const moraleBody =
    input.postCount > 0
      ? `You already put ${input.postCount} post${input.postCount === 1 ? '' : 's'} on the board in 2026. In 2027, videos & Shorts are open to everyone — your best moments are still ahead.`
      : `2026 was just chapter one. Videos & Shorts are now open to everyone — share your first reaction, review, or edit and let 2027 be your breakout year on Hallyu.`;

  const shareCaption =
    `My Hallyu 2026 Wrapped ✨ I'm one of the first ${foundingCount} Founding Members! ${input.ballotPickCount > 0 ? `Voted in ${input.ballotPickCount} Hallyu Awards categories. ` : ''}Here's to going even bigger in 2027! https://hallyuapp.vercel.app/wrapped`;

  const feedPostBody =
    `✨ My Hallyu 2026 Wrapped is in — proud to be one of the first ${foundingCount} Founding Members (${worldsSummary})! ${input.ballotPickCount > 0 ? `Cast ${input.ballotPickCount} vote${input.ballotPickCount === 1 ? '' : 's'} in the Hallyu Awards 2026.` : 'Watching the Hallyu Awards 2026 ceremony unfold!'} Ready to go even bigger in 2027 🎬 #HallyuWrapped2026`;

  return {
    firstName,
    handleLabel,
    memberSince,
    foundingCount,
    foundingBadge,
    foundingBody,
    worldsSummary,
    tasteBody,
    ballotHeadline,
    ballotBody,
    moraleHeadline,
    moraleBody,
    shareCaption,
    feedPostBody,
  };
}

export interface CeremonySlideItem {
  categoryId: string;
  categoryTitle: string;
  categorySubtitle: string;
  winnerName: string;
  winnerSubtitle: string | null;
  imagePath: string | null;
  tmdbId: number | null;
  tmdbMediaType: 'movie' | 'tv' | 'person' | null;
  isHeadline: boolean;
  isPreview: boolean;
}

const HEADLINE_SLUGS = new Set([
  'drama-of-the-year',
  'actor-of-the-year',
  'actress-of-the-year',
  'global-drama-of-the-year',
  'fans-choice-drama-of-the-year',
]);

/**
 * Orders revealed winners so supporting categories open the show and headline awards close it.
 * When `previewMode` is true (admin-only!) and no winners are published yet, samples up to 6
 * real categories with `isPreview: true` so the founder can inspect the full reveal experience.
 */
export function buildCeremonySlides(
  categories: (AwardCategory & { nominees: AwardNominee[] })[],
  winners: Record<string, AwardRecognition>,
  previewMode = false,
): CeremonySlideItem[] {
  const sorted = [...categories].sort((a, b) => {
    const aHead = HEADLINE_SLUGS.has(a.slug) ? 1 : 0;
    const bHead = HEADLINE_SLUGS.has(b.slug) ? 1 : 0;
    if (aHead !== bHead) return aHead - bHead;
    return (a.reveal_order ?? 99) - (b.reveal_order ?? 99);
  });

  const published: CeremonySlideItem[] = [];
  for (const c of sorted) {
    const res = winners[c.id];
    if (!res?.nominee) continue;
    published.push({
      categoryId: c.id,
      categoryTitle: c.title,
      categorySubtitle: c.description || 'Official Hallyu Awards 2026 Honoree',
      winnerName: res.nominee.display_name,
      winnerSubtitle: res.nominee.subtitle ?? null,
      imagePath: res.nominee.image_path ?? null,
      tmdbId: res.nominee.tmdb_id ?? null,
      tmdbMediaType: (res.nominee.tmdb_media_type as 'movie' | 'tv' | 'person' | null) ?? null,
      isHeadline: HEADLINE_SLUGS.has(c.slug),
      isPreview: false,
    });
  }

  if (published.length > 0 || !previewMode) {
    return published;
  }

  const withNominees = sorted.filter((c) => c.nominees.length > 0);
  const support = withNominees.filter((c) => !HEADLINE_SLUGS.has(c.slug)).slice(0, 3);
  const headlines = withNominees.filter((c) => HEADLINE_SLUGS.has(c.slug)).slice(-3);
  return [...support, ...headlines].map((c) => {
    const sample = c.nominees[0]!;
    return {
      categoryId: c.id,
      categoryTitle: c.title,
      categorySubtitle: 'Admin Preview · Live votes stay sealed until Dec 31',
      winnerName: sample.display_name,
      winnerSubtitle: sample.subtitle ?? null,
      imagePath: sample.image_path ?? null,
      tmdbId: sample.tmdb_id ?? null,
      tmdbMediaType: (sample.tmdb_media_type as 'movie' | 'tv' | 'person' | null) ?? null,
      isHeadline: HEADLINE_SLUGS.has(c.slug),
      isPreview: true,
    };
  });
}
