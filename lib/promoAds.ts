/**
 * HALLYU GLOBAL ADVERTISING CAMPAIGN — Deterministic Storyboards & Deliverables Engine
 *
 * Production A: HALLYU BRAND ADVERTISEMENT ("ENTERTAINMENT IS BETTER TOGETHER.")
 * Production B: HALLYU FANS CHOICE AWARDS ("THE FANS DECIDE.")
 *
 * Supports all 7 deliverables:
 *  - Full Flagship (36s), 15s Cutdown (15s), 6s Bumper (6s)
 *  - Formats: 9:16 vertical (720x1280), 16:9 landscape (1280x720), 1:1 square (1080x1080)
 *
 * Real Official 2026 Nominee Slate matches `supabase/migrations/20261218000000_128_awards_2026_official_slate.sql`.
 */

export type PromoAdId = 'hallyu-brand' | 'awards-2026';
export type PromoCutId = 'full' | 'cut15' | 'bumper6';
export type PromoAspect = '9:16' | '16:9' | '1:1';

export type PromoMotionMode =
  // Production A — Brand Advertisement
  | 'brand-opening'
  | 'brand-world'
  | 'brand-reveal'
  | 'brand-experience'
  | 'brand-connection'
  | 'brand-finale'
  // Production B — Fans Choice Awards
  | 'awards-opening'
  | 'awards-reveal'
  | 'awards-nominees'
  | 'awards-competition'
  | 'awards-participation'
  | 'awards-finale';

export interface PromoOfficialNominee {
  id: string;
  categoryTitle: string;
  displayName: string;
  subtitle: string;
  world: 'K' | 'C' | 'J';
  imageUrl: string;
}

/** Authentic 2026 Official Slate nominees (zero invented titles or performers). */
export const OFFICIAL_2026_NOMINEES_SHOWCASE: readonly PromoOfficialNominee[] = [
  {
    id: 'k-grand-prize:00',
    categoryTitle: 'Grand Prize (Daesang)',
    displayName: 'Agent Kim Reactivated',
    subtitle: 'K-Drama · Grand Honor',
    world: 'K',
    imageUrl: 'https://image.tmdb.org/t/p/w500/mxa7YxVln3Rwnd2Va82PoclTznj.jpg',
  },
  {
    id: 'k-best-drama:00',
    categoryTitle: 'Best Drama',
    displayName: '100 Days of Deception',
    subtitle: 'K-Drama · Best Series',
    world: 'K',
    imageUrl: 'https://image.tmdb.org/t/p/w500/b1g5Swp1QsRwrx0AoHUkZvdam1m.jpg',
  },
  {
    id: 'k-best-actor:00',
    categoryTitle: 'Best Actor',
    displayName: 'So Ji-sub',
    subtitle: 'Agent Kim Reactivated',
    world: 'K',
    imageUrl: 'https://image.tmdb.org/t/p/w500/bj8YIJd7kXnIoemM0GDqelon3kX.jpg',
  },
  {
    id: 'k-best-actress:01',
    categoryTitle: 'Best Actress',
    displayName: 'Kim Go-eun',
    subtitle: 'You and Everything Else',
    world: 'K',
    imageUrl: 'https://image.tmdb.org/t/p/w500/p7wuD6eX0YcZ5LXWhx0XjvEYZKz.jpg',
  },
  {
    id: 'k-grand-prize:02',
    categoryTitle: 'Grand Prize (Daesang)',
    displayName: 'Our Unwritten Seoul',
    subtitle: 'K-Drama · Grand Honor',
    world: 'K',
    imageUrl: 'https://image.tmdb.org/t/p/w500/4wnCkk4HmIzBuyyFGpcGxPKsyjI.jpg',
  },
];

export interface PromoAdScene {
  id: string;
  title: string;
  motionMode: PromoMotionMode;
  eyebrow: string;
  headline: string;
  subline: string;
  accentHex: string;
  bgTopHex: string;
  bgBottomHex: string;
  badgeText: string;
  startSec: number;
  endSec: number;
  ctaLines?: readonly string[];
  ctaText?: string;
  cueTimesSec?: readonly number[];
}

export interface PromoAdSpec {
  id: PromoAdId;
  cut: PromoCutId;
  label: string;
  tagline: string;
  subtitle: string;
  durationSec: number;
  scenes: readonly PromoAdScene[];
}

const BRAND_SCENES_FULL: readonly PromoAdScene[] = [
  {
    id: 'br-1-open',
    title: 'Opening',
    motionMode: 'brand-opening',
    eyebrow: 'HALLYU GLOBAL PREMIERE',
    headline: 'HALLYU',
    subline: 'Light, Depth & Identity',
    accentHex: '#38BDF8',
    bgTopHex: '#031226',
    bgBottomHex: '#000000',
    badgeText: 'ENTERTAINMENT TECHNOLOGY',
    startSec: 0,
    endSec: 5.5,
    cueTimesSec: [0.4, 2.8],
  },
  {
    id: 'br-2-world',
    title: 'The World',
    motionMode: 'brand-world',
    eyebrow: 'MILLIONS CONNECTED BY STORY',
    headline: 'ENTERTAINMENT IS BETTER TOGETHER.',
    subline: 'K-Drama · C-Drama · Anime · Global Cinema',
    accentHex: '#60A5FA',
    bgTopHex: '#051A36',
    bgBottomHex: '#010308',
    badgeText: 'ONE GLOBAL COMMUNITY',
    startSec: 5.5,
    endSec: 11.0,
    cueTimesSec: [5.8],
  },
  {
    id: 'br-3-reveal',
    title: 'Product',
    motionMode: 'brand-reveal',
    eyebrow: 'THE HALLYU PLATFORM',
    headline: 'Built For Every Frame',
    subline: 'Live feed · Explore · Spoiler Shield · Instant Saves',
    accentHex: '#38BDF8',
    bgTopHex: '#041429',
    bgBottomHex: '#000000',
    badgeText: 'HALLYU APP',
    startSec: 11.0,
    endSec: 16.5,
    cueTimesSec: [11.6, 13.8],
  },
  {
    id: 'br-4-experience',
    title: 'Experience',
    motionMode: 'brand-experience',
    eyebrow: 'SEAMLESS UI CHOREOGRAPHY',
    headline: 'Explore. Create. Rate. Poll.',
    subline: 'Home Feed · Explore · Create Posts · Reviews · Polls · Profiles',
    accentHex: '#38BDF8',
    bgTopHex: '#071B34',
    bgBottomHex: '#000205',
    badgeText: 'REAL APPLICATION UI',
    startSec: 16.5,
    endSec: 24.5,
    cueTimesSec: [18.0, 20.2, 22.4],
  },
  {
    id: 'br-5-connect',
    title: 'Connection',
    motionMode: 'brand-connection',
    eyebrow: 'SHARED EPISODE NIGHTS',
    headline: 'Every Reaction Shared Live',
    subline: 'Comments, episode discussions, communities & watch rooms.',
    accentHex: '#38BDF8',
    bgTopHex: '#06152B',
    bgBottomHex: '#000000',
    badgeText: 'COMMUNITIES & DISCUSSIONS',
    startSec: 24.5,
    endSec: 30.5,
    cueTimesSec: [26.2, 28.4],
  },
  {
    id: 'br-6-finale',
    title: 'Finale',
    motionMode: 'brand-finale',
    eyebrow: 'HALLYU',
    headline: 'YOUR HALLYU.',
    subline: 'ENTERTAINMENT IS BETTER TOGETHER.',
    ctaLines: ['YOUR ENTERTAINMENT WORLD.', 'YOUR PEOPLE.', 'YOUR HALLYU.'],
    ctaText: 'JOIN HALLYU',
    accentHex: '#38BDF8',
    bgTopHex: '#071D3B',
    bgBottomHex: '#000000',
    badgeText: 'IOS · ANDROID · WEB',
    startSec: 30.5,
    endSec: 36.0,
    cueTimesSec: [30.7, 32.8],
  },
];

const AWARDS_SCENES_FULL: readonly PromoAdScene[] = [
  {
    id: 'aw-1-open',
    title: 'Opening',
    motionMode: 'awards-opening',
    eyebrow: 'HALLYU PRESENTS',
    headline: 'THE STORIES THAT DEFINED US.',
    subline: 'An international celebration of screen & fan devotion.',
    accentHex: '#E8C677',
    bgTopHex: '#1F1506',
    bgBottomHex: '#000000',
    badgeText: 'PRESTIGE EDITION · 2026',
    startSec: 0,
    endSec: 5.5,
    cueTimesSec: [0.45, 3.0],
  },
  {
    id: 'aw-2-reveal',
    title: 'The Reveal',
    motionMode: 'awards-reveal',
    eyebrow: 'THE FANS DECIDE',
    headline: 'HALLYU FANS CHOICE AWARDS',
    subline: '2026',
    accentHex: '#E8C677',
    bgTopHex: '#241806',
    bgBottomHex: '#020202',
    badgeText: '48 OFFICIAL CATEGORIES',
    startSec: 5.5,
    endSec: 10.5,
    cueTimesSec: [5.8, 8.2],
  },
  {
    id: 'aw-3-nominees',
    title: 'Nominees',
    motionMode: 'awards-nominees',
    eyebrow: 'OFFICIAL 2026 SLATE',
    headline: 'Iconic Works & Performers',
    subline: 'Daesang · Best Drama · Best Actor · Best Actress',
    accentHex: '#E8C677',
    bgTopHex: '#1D1405',
    bgBottomHex: '#000000',
    badgeText: 'OFFICIAL NOMINEES',
    startSec: 10.5,
    endSec: 18.0,
    cueTimesSec: [12.0, 14.5, 16.5],
  },
  {
    id: 'aw-4-compete',
    title: 'Competition',
    motionMode: 'awards-competition',
    eyebrow: 'OFFICIAL BALLOT INTERFACE',
    headline: 'Select. Lock. Confirm.',
    subline: 'Live 0.001% race standings unlock inside Hallyu after voting.',
    accentHex: '#E8C677',
    bgTopHex: '#261B07',
    bgBottomHex: '#000000',
    badgeText: 'LIVE VERIFIED RACE',
    startSec: 18.0,
    endSec: 25.5,
    cueTimesSec: [20.1, 22.0, 22.6],
  },
  {
    id: 'aw-5-participate',
    title: 'Participation',
    motionMode: 'awards-participation',
    eyebrow: 'GLOBAL FAN VOICE',
    headline: 'Every Daily Vote Counts',
    subline: 'Vote once daily per category across K-Drama, C-Drama & Anime.',
    accentHex: '#F3D58C',
    bgTopHex: '#221807',
    bgBottomHex: '#000000',
    badgeText: 'YOUR VOICE MATTERS',
    startSec: 25.5,
    endSec: 30.5,
    cueTimesSec: [27.2],
  },
  {
    id: 'aw-6-finale',
    title: 'Finale',
    motionMode: 'awards-finale',
    eyebrow: 'THE HALLYU FANS CHOICE AWARDS',
    headline: 'THE FANS DECIDE.',
    subline: 'THE HALLYU FANS CHOICE AWARDS',
    ctaLines: ['YOUR FAVOURITES.', 'YOUR VOICE.', 'YOUR VOTE.'],
    ctaText: 'JOIN HALLYU. CAST YOUR VOTE.',
    accentHex: '#E8C677',
    bgTopHex: '#2A1D07',
    bgBottomHex: '#000000',
    badgeText: 'HALLYU AWARDS 2026',
    startSec: 30.5,
    endSec: 36.0,
    cueTimesSec: [30.7, 33.2],
  },
];

function remapScenes(
  scenes: readonly PromoAdScene[],
  ranges: readonly { idx: number; dur: number }[],
): PromoAdScene[] {
  let cursor = 0;
  return ranges.map(({ idx, dur }) => {
    const base = scenes[idx]!;
    const startSec = Number(cursor.toFixed(2));
    const endSec = Number((cursor + dur).toFixed(2));
    cursor = endSec;
    const origDur = Math.max(0.1, base.endSec - base.startSec);
    const cueTimesSec = (base.cueTimesSec ?? []).map((t) => {
      const frac = Math.max(0, Math.min(1, (t - base.startSec) / origDur));
      return Number((startSec + frac * dur).toFixed(2));
    });
    return { ...base, startSec, endSec, cueTimesSec };
  });
}

export function normalizePromoAdId(id: string): PromoAdId {
  return id === 'awards-2026' ? 'awards-2026' : 'hallyu-brand';
}

export function getPromoAdSpec(adId: PromoAdId | 'hallyu-app', cut: PromoCutId = 'full'): PromoAdSpec {
  const norm = normalizePromoAdId(adId);
  if (norm === 'hallyu-brand') {
    if (cut === 'cut15') {
      return {
        id: 'hallyu-brand',
        cut,
        label: 'Hallyu Brand · 15s Cut',
        tagline: 'ENTERTAINMENT IS BETTER TOGETHER.',
        subtitle: '15-second vertical/landscape social cutdown',
        durationSec: 15,
        scenes: remapScenes(BRAND_SCENES_FULL, [
          { idx: 0, dur: 2.5 },
          { idx: 2, dur: 4.0 },
          { idx: 3, dur: 4.5 },
          { idx: 5, dur: 4.0 },
        ]),
      };
    }
    if (cut === 'bumper6') {
      return {
        id: 'hallyu-brand',
        cut,
        label: 'Hallyu Brand · 6s Bumper',
        tagline: 'ENTERTAINMENT IS BETTER TOGETHER.',
        subtitle: '6-second high-impact pre-roll bumper',
        durationSec: 6,
        scenes: remapScenes(BRAND_SCENES_FULL, [
          { idx: 0, dur: 2.2 },
          { idx: 5, dur: 3.8 },
        ]),
      };
    }
    return {
      id: 'hallyu-brand',
      cut: 'full',
      label: 'Hallyu Brand Film (36s)',
      tagline: 'ENTERTAINMENT IS BETTER TOGETHER.',
      subtitle: 'Flagship global brand launch with liquid-glass & real UI',
      durationSec: 36,
      scenes: BRAND_SCENES_FULL,
    };
  }

  if (cut === 'cut15') {
    return {
      id: 'awards-2026',
      cut,
      label: 'Fans Choice · 15s Cut',
      tagline: 'THE FANS DECIDE.',
      subtitle: '15-second champagne gold event cutdown',
      durationSec: 15,
      scenes: remapScenes(AWARDS_SCENES_FULL, [
        { idx: 1, dur: 3.0 },
        { idx: 2, dur: 4.0 },
        { idx: 3, dur: 4.2 },
        { idx: 5, dur: 3.8 },
      ]),
    };
  }
  if (cut === 'bumper6') {
    return {
      id: 'awards-2026',
      cut,
      label: 'Fans Choice · 6s Bumper',
      tagline: 'THE FANS DECIDE.',
      subtitle: '6-second champagne gold countdown bumper',
      durationSec: 6,
      scenes: remapScenes(AWARDS_SCENES_FULL, [
        { idx: 1, dur: 2.4 },
        { idx: 5, dur: 3.6 },
      ]),
    };
  }
  return {
    id: 'awards-2026',
    cut: 'full',
    label: 'Fans Choice Awards (36s)',
    tagline: 'THE FANS DECIDE.',
    subtitle: 'Full champagne gold ceremony film with official 2026 nominees',
    durationSec: 36,
    scenes: AWARDS_SCENES_FULL,
  };
}

/** Backwards-compatible default dictionary for full flagship reels. */
export const PROMO_ADS: Record<PromoAdId, PromoAdSpec> = {
  'hallyu-brand': getPromoAdSpec('hallyu-brand', 'full'),
  'awards-2026': getPromoAdSpec('awards-2026', 'full'),
};

export interface ActivePromoFrameState {
  ad: PromoAdSpec;
  scene: PromoAdScene;
  sceneIndex: number;
  sceneProgress: number;
  totalProgress: number;
  elapsedSec: number;
}

export function getPromoAdStateAt(
  adId: PromoAdId | 'hallyu-app',
  elapsedSec: number,
  cut: PromoCutId = 'full',
): ActivePromoFrameState {
  const ad = getPromoAdSpec(adId, cut);
  const clamped = Math.max(0, Math.min(ad.durationSec, elapsedSec));
  let sceneIndex = ad.scenes.length - 1;
  for (let i = 0; i < ad.scenes.length; i += 1) {
    const s = ad.scenes[i]!;
    if (clamped >= s.startSec && (clamped < s.endSec || i === ad.scenes.length - 1)) {
      sceneIndex = i;
      break;
    }
  }
  const scene = ad.scenes[sceneIndex]!;
  const sceneDur = Math.max(0.1, scene.endSec - scene.startSec);
  const sceneProgress = Math.max(0, Math.min(1, (clamped - scene.startSec) / sceneDur));
  const totalProgress = Math.max(0, Math.min(1, clamped / ad.durationSec));
  return { ad, scene, sceneIndex, sceneProgress, totalProgress, elapsedSec: clamped };
}

export function promoCanvasDimensions(aspect: PromoAspect): { width: number; height: number } {
  if (aspect === '9:16') return { width: 720, height: 1280 };
  if (aspect === '1:1') return { width: 1080, height: 1080 };
  return { width: 1280, height: 720 };
}
