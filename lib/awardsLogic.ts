export const AWARDS_PROGRAMS = [
  { slug: 'drama-of-the-month', family: 'monthly', title: 'Drama of the Month' },
  { slug: 'annual-awards', family: 'annual', title: 'Annual Awards' },
  { slug: 'fans-choice', family: 'fans_choice', title: "Hallyu Fans' Choice Awards" },
] as const;

/** Campaign display timezone (spec §7). Storage stays UTC. */
export const AWARDS_TZ = 'Africa/Lagos';

/** Default closing deadline configured by the admin at activation (spec §7). */
export const AWARDS_DEFAULT_CLOSE_ISO = '2026-12-25T21:00:00+01:00';

export function formatWAT(iso: string | null | undefined): string {
  if (!iso) return 'To be scheduled';
  try {
    return (
      new Intl.DateTimeFormat('en-GB', {
        dateStyle: 'medium',
        timeStyle: 'short',
        timeZone: AWARDS_TZ,
      }).format(new Date(iso)) + ' WAT'
    );
  } catch {
    return new Date(iso).toISOString();
  }
}

export type CountdownParts = { d: string; h: string; m: string; s: string; done: boolean };

export function countdownParts(iso: string | null | undefined, now = Date.now()): CountdownParts {
  const empty = { d: '00', h: '00', m: '00', s: '00', done: true };
  if (!iso) return empty;
  const diff = new Date(iso).getTime() - now;
  if (!Number.isFinite(diff)) return empty;
  if (diff <= 0) return { ...empty, done: true };
  const s = Math.floor(diff / 1000);
  const pad = (n: number) => String(n).padStart(2, '0');
  return {
    d: pad(Math.floor(s / 86400)),
    h: pad(Math.floor((s % 86400) / 3600)),
    m: pad(Math.floor((s % 3600) / 60)),
    s: pad(s % 60),
    done: false,
  };
}

/** Derived public state for a category given its status + window (spec §7 states). */
export function categoryPhase(
  status: string,
  opensAt: string | null,
  closesAt: string | null,
  now = Date.now(),
): 'draft' | 'scheduled' | 'open' | 'closing_soon' | 'closed' | 'verifying' | 'published' | 'archived' {
  if (status === 'draft' || status === 'archived' || status === 'published' || status === 'verifying') {
    return status as never;
  }
  if (status === 'closed') return 'closed';
  const t = now;
  if (opensAt && t < new Date(opensAt).getTime()) return 'scheduled';
  if (closesAt && t >= new Date(closesAt).getTime()) return 'closed';
  if (closesAt && new Date(closesAt).getTime() - t < 48 * 3600 * 1000) return 'closing_soon';
  return 'open';
}

export type AwardsWorldFilter = 'all' | 'K' | 'C' | 'Global';

export function normalizeRomanizedName(name: string | null | undefined): string {
  if (!name) return '';
  let clean = name
    .normalize('NFD')
    .replace(/([A-Za-z])[\u0300-\u036f]+/g, '$1')
    .normalize('NFC')
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/\s*\((?:K|C|Global)\)\s*$/i, '')
    .replace(/\s*\[(?:pending[^\]]*|confirm credit[^\]]*)\]\s*/gi, ' ')
    .replace(/\s*&\s*/g, ' & ')
    .replace(/\s+/g, ' ')
    .trim();
  clean = clean.replace(/\s+([,.;:!?])/g, '$1');
  return clean;
}

export function inferCategoryWorld(
  category:
    | {
        slug?: string | null;
        title?: string | null;
        scope?: string | null;
        nominees?: Array<{ world?: string | null }> | null;
      }
    | null
    | undefined,
): 'K' | 'C' | 'Global' {
  if (!category) return 'Global';
  const slug = (category.slug ?? '').toLowerCase();
  const title = (category.title ?? '').toLowerCase();
  const scope = (category.scope ?? '').toLowerCase();

  if (slug.startsWith('fans-choice') || slug.includes('fans-choice') || title.includes("fans' choice")) {
    return 'Global';
  }
  if (slug.startsWith('k-') || slug.startsWith('korean-') || /\bk-drama\b|\bkorean\b/.test(scope) || /\bk-drama\b|\bkorean\b/.test(title)) {
    return 'K';
  }
  if (slug.startsWith('c-') || slug.startsWith('chinese-') || /\bc-drama\b|\bchinese\b/.test(scope) || /\bc-drama\b|\bchinese\b/.test(title)) {
    return 'C';
  }

  const worlds = new Set(
    (category.nominees ?? [])
      .map((n) => n?.world)
      .filter((w): w is 'K' | 'C' | 'Global' => w === 'K' || w === 'C' || w === 'Global'),
  );
  if (worlds.size === 1) {
    return Array.from(worlds)[0] ?? 'Global';
  }
  return 'Global';
}

export function isPendingEligibility(name: string | null | undefined, subtitle: string | null | undefined): boolean {
  const combined = `${name ?? ''} ${subtitle ?? ''}`;
  return /\[[^\]]*\bpending\b[^\]]*\]|\([^)]*\bpending\b[^)]*\)|\bpending verification\b|\bpending eligibility\b|\bstill airing\b|\b25 dec\b|\bdecember 25\b/i.test(
    combined,
  );
}

export function needsCreditConfirmation(subtitle: string | null | undefined): boolean {
  if (!subtitle) return false;
  return /\[?\s*(?:confirm credit|credit pending|artist pending|performer pending|credit tba)\s*\]?|\btba\b/i.test(
    subtitle,
  );
}

export function formatAwardSubtitle(subtitle: string | null | undefined): string | null {
  if (!subtitle) return null;
  let clean = subtitle
    .replace(/\s*\[[^\]]*(?:confirm credit|pending|slot|verified|tba)[^\]]*\]/gi, '')
    .replace(/\s*\([^)]*(?:slot|only|pending|confirm credit|tba)[^)]*\)/gi, '')
    .replace(/;\s*[^;]*(?:pending|slot|verified|framing|partially|confirm credit)[^;]*/gi, '')
    .replace(/\s*;\s*/g, ' · ')
    .replace(/\s*·\s*·\s*/g, ' · ')
    .replace(/\s+/g, ' ')
    .replace(/^[·,\-–—\s]+|[·,\-–—\s]+$/g, '')
    .trim();
  return clean.length > 0 ? clean : null;
}

export function nomineeCrestLabel(world?: string | null, rank?: number | null): string {
  const base =
    world === 'K'
      ? 'K-DRAMA'
      : world === 'C'
        ? 'C-DRAMA'
        : world === 'Global'
          ? 'GLOBAL'
          : world?.trim()
            ? world.trim().toUpperCase()
            : '';
  const hasRank = typeof rank === 'number' && Number.isFinite(rank) && rank > 0;
  if (base && hasRank) return `${base} · #${Math.floor(rank)}`;
  if (hasRank) return `#${Math.floor(rank)}`;
  return base || 'NOMINEE';
}
