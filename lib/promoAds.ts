/**
 * Deterministic Motion Ad Storyboards & Kinetic Choreography Engine for:
 *  1) Hallyu Awards 2026 Official Motion Ad (18s)
 *  2) Hallyu · World of Entertainment Flagship Ad (18s)
 *
 * Pure module (zero React Native / DOM imports) so 60fps live canvas previews,
 * offline WebCodecs MP4 exports, and unit tests share one timing & interaction truth.
 */

export type PromoAdId = 'awards-2026' | 'hallyu-app';
export type PromoAspect = '9:16' | '16:9';

export type PromoMotionMode =
  | 'title-crest'
  | 'year-transition'
  | 'interactive-world'
  | 'interactive-vote'
  | 'world-intro'
  | 'phone-home'
  | 'phone-shorts'
  | 'studio-timeline'
  | 'finale-lockup';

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
  showPoster?: boolean;
  chips?: string[];
  ctaText?: string;
  /** Exact timestamps (in seconds from 0) when UI tap / impact sound cues trigger. */
  cueTimesSec?: readonly number[];
}

export interface PromoAdSpec {
  id: PromoAdId;
  label: string;
  subtitle: string;
  durationSec: number;
  scenes: readonly PromoAdScene[];
}

export const PROMO_ADS: Record<PromoAdId, PromoAdSpec> = {
  'awards-2026': {
    id: 'awards-2026',
    label: 'Hallyu Awards 2026 Ad',
    subtitle: 'Cinematic motion reel showcasing 2026 finale & live fan voting flow',
    durationSec: 18,
    scenes: [
      {
        id: 'aw-1',
        title: '2026 Stage',
        motionMode: 'title-crest',
        eyebrow: 'WORLD OF ENTERTAINMENT',
        headline: 'HALLYU AWARDS',
        subline: '2026',
        accentHex: '#D9B25F',
        bgTopHex: '#330813',
        bgBottomHex: '#040406',
        badgeText: 'OFFICIAL EVENT · 2026',
        startSec: 0,
        endSec: 3.4,
        showPoster: true,
        chips: ['48 HONORS', 'K-DRAMA', 'C-DRAMA', 'ANIME'],
        cueTimesSec: [0.35],
      },
      {
        id: 'aw-2',
        title: '2026 Finale',
        motionMode: 'year-transition',
        eyebrow: '2026 COUNTDOWN CLOSES',
        headline: 'Time to Decide 2026',
        subline: 'Nominees locked. Final voting open on Mobile & Web.',
        accentHex: '#F3D58C',
        bgTopHex: '#241407',
        bgBottomHex: '#040406',
        badgeText: 'FINAL BALLOT WINDOW',
        startSec: 3.4,
        endSec: 6.8,
        showPoster: true,
        cueTimesSec: [3.6, 5.2],
      },
      {
        id: 'aw-3',
        title: 'Pick World',
        motionMode: 'interactive-world',
        eyebrow: 'STEP 01 · SELECT WORLD',
        headline: 'Choose Your Universe',
        subline: 'Tap K-Drama, C-Drama, Anime or Cinema.',
        accentHex: '#E11D48',
        bgTopHex: '#210A16',
        bgBottomHex: '#050508',
        badgeText: 'SYNCED MOBILE & WEB',
        startSec: 6.8,
        endSec: 10.6,
        cueTimesSec: [8.45],
      },
      {
        id: 'aw-4',
        title: 'Tap to Vote',
        motionMode: 'interactive-vote',
        eyebrow: 'STEP 02 · CAST YOUR VOTE',
        headline: 'Tap. Vote. Surge Live.',
        subline: 'Vote daily and watch live race bars climb.',
        accentHex: '#D9B25F',
        bgTopHex: '#2B0914',
        bgBottomHex: '#040407',
        badgeText: 'LIVE VERIFIED RACE',
        startSec: 10.6,
        endSec: 14.8,
        cueTimesSec: [12.35, 13.0],
      },
      {
        id: 'aw-5',
        title: 'Vote Now',
        motionMode: 'finale-lockup',
        eyebrow: 'FANS CROWN THE WINNERS',
        headline: 'Vote For Your Favorite',
        subline: 'Every daily ballot counts toward the 2026 ceremony.',
        accentHex: '#D9B25F',
        bgTopHex: '#3B0D1D',
        bgBottomHex: '#040406',
        badgeText: 'HALLYU AWARDS 2026',
        startSec: 14.8,
        endSec: 18,
        showPoster: true,
        ctaText: 'GO VOTE NOW · 2026',
        cueTimesSec: [15.0],
      },
    ],
  },
  'hallyu-app': {
    id: 'hallyu-app',
    label: 'World of Entertainment Ad',
    subtitle: 'Cinematic motion tour across Home interactions, Shorts & Hallyu Cut',
    durationSec: 18,
    scenes: [
      {
        id: 'app-1',
        title: 'Hallyu Opening',
        motionMode: 'world-intro',
        eyebrow: 'WORLD OF ENTERTAINMENT',
        headline: 'HALLYU',
        subline: 'K-Drama · C-Drama · Anime · Global Cinema',
        accentHex: '#E11D48',
        bgTopHex: '#2D0714',
        bgBottomHex: '#040406',
        badgeText: 'PREMIERE EXPERIENCE',
        startSec: 0,
        endSec: 3.2,
        chips: ['K-DRAMA', 'C-DRAMA', 'ANIME', 'CINEMA'],
        cueTimesSec: [0.3],
      },
      {
        id: 'app-2',
        title: 'Home Interactions',
        motionMode: 'phone-home',
        eyebrow: 'LIVE HOME TIMELINE',
        headline: 'Swap to Home. React Live.',
        subline: 'Scroll premiere nights and lock Spoiler Shield.',
        accentHex: '#38BDF8',
        bgTopHex: '#0A192B',
        bgBottomHex: '#040508',
        badgeText: 'HOME · SPOILER SHIELD',
        startSec: 3.2,
        endSec: 7.4,
        cueTimesSec: [4.85, 6.1],
      },
      {
        id: 'app-3',
        title: 'Shorts & Parties',
        motionMode: 'phone-shorts',
        eyebrow: 'VERTICAL SHORTS & LIVE ROOMS',
        headline: 'Watch Together. Save Fast.',
        subline: 'Vertical Shorts, Live Rooms & one-tap saves.',
        accentHex: '#F43F5E',
        bgTopHex: '#26081B',
        bgBottomHex: '#050508',
        badgeText: 'SHORTS · LIVE ROOMS',
        startSec: 7.4,
        endSec: 11.4,
        cueTimesSec: [9.45],
      },
      {
        id: 'app-4',
        title: 'Hallyu Cut',
        motionMode: 'studio-timeline',
        eyebrow: 'CREATOR EDIT SUITE',
        headline: 'Cut. Beat-Sync. Export.',
        subline: 'Multi-track timeline, yellow subtitles & MP4.',
        accentHex: '#FACC15',
        bgTopHex: '#251B05',
        bgBottomHex: '#040406',
        badgeText: 'HALLYU CUT STUDIO',
        startSec: 11.4,
        endSec: 14.8,
        cueTimesSec: [12.9],
      },
      {
        id: 'app-5',
        title: 'Join Hallyu',
        motionMode: 'finale-lockup',
        eyebrow: 'WORLD OF ENTERTAINMENT',
        headline: 'Your Screen Starts Here',
        subline: 'Synced seamlessly on Android, iOS & Web.',
        accentHex: '#E11D48',
        bgTopHex: '#310913',
        bgBottomHex: '#040406',
        badgeText: 'HALLYU · AVAILABLE NOW',
        startSec: 14.8,
        endSec: 18,
        ctaText: 'ENTER HALLYU · VOTE 2026',
        cueTimesSec: [15.0],
      },
    ],
  },
};

export interface ActivePromoFrameState {
  ad: PromoAdSpec;
  scene: PromoAdScene;
  sceneIndex: number;
  sceneProgress: number;
  totalProgress: number;
  elapsedSec: number;
}

export function getPromoAdStateAt(adId: PromoAdId, elapsedSec: number): ActivePromoFrameState {
  const ad = PROMO_ADS[adId];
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
  return aspect === '9:16' ? { width: 720, height: 1280 } : { width: 1280, height: 720 };
}
