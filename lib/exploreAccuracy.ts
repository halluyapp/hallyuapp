import type { Drama } from './model';

const DAY_MS = 86_400_000;

export function getCatalogYears(nowMs = Date.now()): { currentYear: number; lastYear: number } {
  const currentYear = new Date(nowMs).getUTCFullYear();
  return { currentYear, lastYear: currentYear - 1 };
}

/**
 * Determines whether a drama is genuinely airing new episodes right now.
 * Prevents completed catalog titles or decades-old legacy shows (e.g. 2006 classics)
 * from falsely displaying an "Airing" badge when their TMDB status went stale.
 */
export function isGenuinelyAiring(drama: Pick<Drama, 'status' | 'year' | 'nextEpisodeAt'>, nowMs = Date.now()): boolean {
  if (drama.status !== 'airing') return false;
  const { currentYear } = getCatalogYears(nowMs);

  if (drama.nextEpisodeAt) {
    const nextMs = Date.parse(drama.nextEpisodeAt);
    if (Number.isFinite(nextMs)) {
      const diffDays = (nextMs - nowMs) / DAY_MS;
      return diffDays >= -14 && diffDays <= 45;
    }
  }

  // Without a confirmed upcoming episode timestamp, never treat shows older than last year as airing.
  if (typeof drama.year === 'number' && drama.year > 0) {
    return drama.year >= currentYear - 1;
  }

  return false;
}

export function effectiveDramaStatus(
  drama: Pick<Drama, 'status' | 'year' | 'nextEpisodeAt'>,
  nowMs = Date.now(),
): Drama['status'] {
  if (drama.status === 'airing' && !isGenuinelyAiring(drama, nowMs)) {
    return 'completed';
  }
  return drama.status;
}

export function formatDramaStatusLabel(
  drama: Pick<Drama, 'status' | 'year' | 'nextEpisodeAt'>,
  nowMs = Date.now(),
): string {
  const status = effectiveDramaStatus(drama, nowMs);
  if (status === 'airing') return 'Airing';
  if (status === 'upcoming') return 'Upcoming';
  return drama.year ? String(drama.year) : 'Completed';
}

/**
 * Strictly filters catalog titles by exact premiere year while preserving ranking order
 * and removing duplicates.
 */
export function filterByReleaseYear(dramas: Drama[] | null | undefined, targetYear: number): Drama[] {
  if (!dramas?.length) return [];
  const seen = new Set<string>();
  const out: Drama[] = [];
  for (const d of dramas) {
    if (!d?.id || seen.has(d.id)) continue;
    if (d.year !== targetYear) continue;
    seen.add(d.id);
    out.push(d);
  }
  return out;
}

/**
 * Score adjustment for the Top 10 Watching Now billboard so fresh current/last-year releases
 * naturally lead over legacy classics unless the community is actively discussing an older title.
 */
export function recencyAdjustmentForBillboard(
  drama: Pick<Drama, 'status' | 'year' | 'nextEpisodeAt'>,
  communityBuzzCount: number,
  nowMs = Date.now(),
): number {
  const { currentYear, lastYear } = getCatalogYears(nowMs);
  const year = drama.year;
  if (!year || year <= 0) return -18;

  if (year >= currentYear) return 28;
  if (year === lastYear) return 16;
  if (year === currentYear - 2) return 4;

  // Allow older dramas to rise if members are actively posting/watching them right now
  if (communityBuzzCount >= 2 || isGenuinelyAiring(drama, nowMs)) {
    return 0;
  }

  const age = currentYear - year;
  if (age >= 6) return -54;
  return -24;
}
