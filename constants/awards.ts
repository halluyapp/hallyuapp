/**
 * Hallyu Awards — identity tokens and program constants.
 *
 * Visual system extends constants/theme.ts (true-black OLED canvas, one crimson accent) with
 * restrained metallic gold reserved for award recognition only (spec §4.1 / §18).
 */
import { palette } from './theme';

export const awards = {
  /** Restrained metallic gold — winners, seals, rules. Never surfaces. */
  gold: palette.amber500,
  goldSoft: palette.amber400,
  /** Hallyu crimson accent reused for live/campaign glow. */
  crimson: palette.glow,
  crimsonDeep: palette.rose600,
  canvas: palette.ink1000,
  surface: palette.ink900,
  surface2: palette.ink850,
  line: 'rgba(255,255,255,0.08)',
  glass: 'rgba(255,255,255,0.04)',
  text: palette.white,
  textDim: palette.gray500,
  live: palette.liveGreen,
} as const;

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
    return new Intl.DateTimeFormat('en-GB', {
      dateStyle: 'medium',
      timeStyle: 'short',
      timeZone: AWARDS_TZ,
    }).format(new Date(iso)) + ' WAT';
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
  now = Date.now()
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
