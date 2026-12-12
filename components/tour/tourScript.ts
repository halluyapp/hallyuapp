/**
 * The choreography bible for Hallyu's cinematic product introduction.
 *
 * One continuous, automatically playing film in 11 scenes. Every scene declares:
 *   • a fixed duration
 *   • a deterministic cue list (absolute ms offsets from the scene's start)
 *   • an optional narration line (caption-synced; audio clips register in ./narration.ts)
 *   • an optional camera push (scale interpolation driven by the master clock)
 *
 * Scenes never schedule their own timers. The central clock (./tourClock.tsx) walks this
 * script frame by frame, flips cues on and off, and pauses/resumes/seeks deterministically.
 * Cue ids are plain strings that scene components test with `on('cue-id')`.
 */

export interface TourCue {
  readonly id: string;
  readonly at: number;
}

export interface TourNarration {
  readonly text: string;
  /** Caption + voiceover start (ms, scene-relative). */
  readonly at: number;
  /** Caption + voiceover end (ms, scene-relative). */
  readonly end: number;
}

export interface TourScene {
  readonly id: string;
  /** Human label used by the progress bar's accessibility labels. */
  readonly label: string;
  /** Script length. Playback may run this faster (see `speed`), never slower. */
  readonly durationMs: number;
  /**
   * Playback speed for the current quality tier. All cue times below stay in script time, so a
   * scene played at 1.35 shows exactly the same moments, just sooner. 1 = the full film.
   */
  readonly speed?: number;
  readonly narration?: TourNarration;
  readonly cues: readonly TourCue[];
  /** Local ms from which the stage allows pointer events (the finale CTA). */
  readonly interactiveFrom?: number;
  /** Cinematic push: scale interpolates from → to between fromMs → toMs. */
  readonly camera?: { from: number; to: number; fromMs: number; toMs: number };
}

/** ~70ms per character ≈ premium product-film pacing (≈14 chars/sec). */
const cap = (text: string, at: number, msPerChar = 70, pad = 600): TourNarration => ({
  text,
  at,
  end: at + text.length * msPerChar + pad,
});

export type TourQuality = 'lite' | 'standard' | 'full';

/**
 * The film, in script time. Quality tiers pick a subset and a playback speed, so a weak phone
 * gets a short film without any scene losing its choreography.
 *
 *   lite     6 scenes · ~76 s · low-end phones
 *   standard 8 scenes · ~1 min 45 s · most phones, web
 *   full     11 scenes · ~3 min · tablets, desktop, "Watch full film"
 */
export const TOUR_SCENES: readonly TourScene[] = [
  {
    id: 'opening',
    label: 'The Hallyu Opening',
    durationMs: 16_000,
    narration: cap(
      'Every story creates a connection. Every episode gives us something to talk about. Welcome to Hallyu — one community for every drama you love.',
      900,
    ),
    camera: { from: 1, to: 1.04, fromMs: 0, toMs: 16_000 },
    cues: [
      { id: 'rise', at: 0 },
      { id: 'wordmark', at: 1_400 },
      { id: 'world-1', at: 3_600 },
      { id: 'world-2', at: 4_300 },
      { id: 'world-3', at: 5_000 },
      { id: 'world-4', at: 5_700 },
      { id: 'tagline', at: 7_200 },
      { id: 'mosaic', at: 8_800 },
      { id: 'sweep', at: 11_500 },
      { id: 'push', at: 13_200 },
    ],
  },
  {
    id: 'app-open',
    label: 'Opening the application',
    durationMs: 15_000,
    narration: cap(
      'Getting started is simple. Create your account and enter a community built around the stories you love.',
      700,
    ),
    camera: { from: 1.03, to: 1, fromMs: 0, toMs: 900 },
    cues: [
      { id: 'welcome', at: 0 },
      { id: 'tap-create', at: 2_400 },
      { id: 'signup', at: 3_000 },
      { id: 'type-name', at: 3_400 },
      { id: 'type-email', at: 4_500 },
      { id: 'type-pass', at: 5_800 },
      { id: 'type-confirm', at: 6_700 },
      { id: 'submit', at: 7_600 },
      { id: 'loading', at: 7_700 },
      { id: 'success', at: 9_400 },
      { id: 'onboard', at: 10_800 },
    ],
  },
  {
    id: 'onboarding',
    label: 'Personalizing the experience',
    durationMs: 15_000,
    narration: cap(
      'Choose the worlds you love, discover stories that match your taste, and make Hallyu your own.',
      700,
    ),
    camera: { from: 1.03, to: 1, fromMs: 0, toMs: 900 },
    cues: [
      { id: 'step-worlds', at: 0 },
      { id: 'world-k', at: 1_000 },
      { id: 'world-a', at: 1_700 },
      { id: 'mood-rom', at: 2_300 },
      { id: 'mood-thr', at: 2_900 },
      { id: 'continue-1', at: 3_800 },
      { id: 'step-deck', at: 4_600 },
      { id: 'swipe-watched', at: 6_400 },
      { id: 'deck-next', at: 7_100 },
      { id: 'swipe-watching', at: 8_600 },
      { id: 'deck-toast', at: 8_900 },
      { id: 'continue-2', at: 10_400 },
      { id: 'step-people', at: 11_100 },
      { id: 'follow-1', at: 11_800 },
      { id: 'follow-2', at: 12_400 },
      { id: 'step-notif', at: 13_100 },
      { id: 'notif-on', at: 13_700 },
      { id: 'enter', at: 14_500 },
    ],
  },
  {
    id: 'feed',
    label: 'Entering the Hallyu feed',
    durationMs: 17_000,
    narration: cap(
      'This is where the community comes alive. Share your thoughts, react to unforgettable moments, and discover what other fans are talking about.',
      700,
    ),
    camera: { from: 1, to: 1.03, fromMs: 0, toMs: 17_000 },
    cues: [
      { id: 'home', at: 0 },
      { id: 'scroll', at: 800 },
      { id: 'react', at: 6_400 },
      { id: 'focus', at: 7_800 },
      { id: 'comment-tap', at: 10_400 },
      { id: 'push', at: 11_600 },
    ],
  },
  {
    id: 'create',
    label: 'Creating a post',
    durationMs: 17_000,
    narration: cap(
      'Have something to share? Start a discussion, post a review, share a moment, and bring your perspective into the conversation.',
      700,
    ),
    camera: { from: 1.03, to: 1, fromMs: 0, toMs: 900 },
    cues: [
      { id: 'sheet', at: 0 },
      { id: 'pick-post', at: 1_800 },
      { id: 'composer', at: 2_400 },
      { id: 'type-body', at: 3_000 },
      { id: 'attach', at: 8_800 },
      { id: 'picker', at: 9_400 },
      { id: 'pick-photo', at: 10_200 },
      { id: 'tagged', at: 11_400 },
      { id: 'publish', at: 12_800 },
      { id: 'stage-upload', at: 13_100 },
      { id: 'stage-publish', at: 13_700 },
      { id: 'stage-confirm', at: 14_300 },
      { id: 'done', at: 15_000 },
    ],
  },
  {
    id: 'comments',
    label: 'Comments and community',
    durationMs: 16_000,
    narration: cap(
      "Great conversations don't stop at a post. Join discussions, exchange opinions, and connect with people who understand your interests.",
      700,
    ),
    camera: { from: 1.03, to: 1, fromMs: 0, toMs: 900 },
    cues: [
      { id: 'detail', at: 0 },
      { id: 'c1', at: 1_600 },
      { id: 'c2', at: 3_000 },
      { id: 'c3', at: 4_400 },
      { id: 'typing', at: 5_600 },
      { id: 'send', at: 8_800 },
      { id: 'sent', at: 9_000 },
      { id: 'react-comment', at: 10_600 },
      { id: 'scroll', at: 11_800 },
    ],
  },
  {
    id: 'explore',
    label: 'Explore and discover',
    durationMs: 16_000,
    narration: cap(
      "There's always another story waiting. Explore different worlds, discover new titles, and find your next obsession.",
      700,
    ),
    camera: { from: 1.03, to: 1, fromMs: 0, toMs: 900 },
    cues: [
      { id: 'explore', at: 0 },
      { id: 'search-tap', at: 1_800 },
      { id: 'search-screen', at: 2_300 },
      { id: 'type-query', at: 2_500 },
      { id: 'results', at: 3_600 },
      { id: 'open-drama', at: 4_800 },
      { id: 'drama', at: 5_400 },
      { id: 'follow', at: 7_200 },
      { id: 'episodes', at: 8_600 },
      { id: 'ep-scroll', at: 10_000 },
    ],
  },
  {
    id: 'profile',
    label: 'Profiles and connections',
    durationMs: 14_000,
    narration: cap(
      'Every member brings a different perspective. Find people who share your interests and build connections around the stories you love.',
      700,
    ),
    camera: { from: 1.03, to: 1, fromMs: 0, toMs: 900 },
    cues: [
      { id: 'profile', at: 0 },
      { id: 'scroll', at: 1_200 },
      { id: 'follow', at: 6_000 },
      { id: 'message', at: 7_600 },
    ],
  },
  {
    id: 'messages',
    label: 'Direct messages and notifications',
    durationMs: 17_000,
    narration: cap(
      'Take the conversation beyond the feed. Connect privately, share moments, and stay updated when your community interacts with you.',
      700,
    ),
    camera: { from: 1.03, to: 1, fromMs: 0, toMs: 900 },
    cues: [
      { id: 'list', at: 0 },
      { id: 'open-chat', at: 1_800 },
      { id: 'chat', at: 2_400 },
      { id: 'type-msg', at: 3_400 },
      { id: 'send', at: 6_000 },
      { id: 'sent', at: 6_300 },
      { id: 'peer-typing', at: 7_600 },
      { id: 'reply', at: 9_600 },
      { id: 'photo', at: 11_000 },
      { id: 'photo-sheet', at: 11_600 },
      { id: 'back', at: 12_800 },
      { id: 'activity', at: 13_600 },
      { id: 'notify', at: 14_400 },
      { id: 'notify-pulse', at: 15_200 },
    ],
  },
  {
    id: 'nari-studio',
    label: 'Nari and Hallyu Studio',
    durationMs: 17_000,
    narration: cap(
      'From discovering stories to creating and sharing your own moments, Hallyu gives entertainment lovers more ways to participate.',
      700,
    ),
    camera: { from: 1.03, to: 1, fromMs: 0, toMs: 900 },
    cues: [
      { id: 'nari', at: 0 },
      { id: 'ask', at: 2_200 },
      { id: 'thinking', at: 3_200 },
      { id: 'answer', at: 4_200 },
      { id: 'studio', at: 10_800 },
      { id: 'filter', at: 11_600 },
      { id: 'subtitle', at: 12_400 },
      { id: 'stamp', at: 14_400 },
      { id: 'export', at: 15_200 },
      { id: 'saved', at: 16_300 },
    ],
  },
  {
    id: 'finale',
    label: 'The final Hallyu experience',
    durationMs: 20_000,
    narration: cap('Every genre. Every story. One community. Your stories, your people, your Hallyu.', 1_000),
    camera: { from: 1, to: 1.02, fromMs: 0, toMs: 20_000 },
    interactiveFrom: 8_200,
    cues: [
      { id: 'm1', at: 0 },
      { id: 'm2', at: 900 },
      { id: 'm3', at: 1_800 },
      { id: 'm4', at: 2_700 },
      { id: 'm5', at: 3_600 },
      { id: 'converge', at: 4_800 },
      { id: 'wordmark', at: 5_600 },
      { id: 'identity', at: 6_400 },
      { id: 'cta', at: 8_200 },
    ],
  },
] as const;

/** Cumulative scene start offsets (ms). */
export const SCENE_STARTS: readonly number[] = TOUR_SCENES.reduce<number[]>((acc, s, i) => {
  acc.push(i === 0 ? 0 : acc[i - 1]! + TOUR_SCENES[i - 1]!.durationMs);
  return acc;
}, []);

export const TOTAL_DURATION_MS: number = SCENE_STARTS[SCENE_STARTS.length - 1]! + TOUR_SCENES[TOUR_SCENES.length - 1]!.durationMs;

/** Which chapters each quality tier plays, in order. */
export const TOUR_QUALITY_SCENES: Record<TourQuality, readonly string[]> = {
  lite: ['opening', 'feed', 'create', 'comments', 'explore', 'finale'],
  standard: ['opening', 'onboarding', 'feed', 'create', 'comments', 'explore', 'profile', 'finale'],
  full: TOUR_SCENES.map((s) => s.id),
};

/** Playback speed per tier. Cue times stay in script time, so nothing is skipped. */
export const TOUR_QUALITY_SPEED: Record<TourQuality, number> = { lite: 1.35, standard: 1.2, full: 1 };

/** The chapters for a tier, each carrying its tier speed. */
export function tourScenesFor(quality: TourQuality): TourScene[] {
  const keep = TOUR_QUALITY_SCENES[quality];
  const speed = TOUR_QUALITY_SPEED[quality];
  return TOUR_SCENES.filter((s) => keep.includes(s.id)).map((s) => ({ ...s, speed }));
}

/** Real time a scene takes on screen. */
export function realDurationMs(scene: TourScene): number {
  return scene.durationMs / (scene.speed ?? 1);
}

export function sceneIndexAt(elapsedMs: number): number {
  const t = Math.max(0, elapsedMs);
  for (let i = TOUR_SCENES.length - 1; i >= 0; i--) {
    if (t >= SCENE_STARTS[i]!) return i;
  }
  return 0;
}

/** Real start offsets for a chosen set of chapters (quality tiers play a subset). */
export function realStartsFor(scenes: readonly TourScene[]): number[] {
  let acc = 0;
  return scenes.map((s) => {
    const start = acc;
    acc += realDurationMs(s);
    return start;
  });
}

/** Total real length of a chosen set of chapters. */
export function realTotalMs(scenes: readonly TourScene[]): number {
  return scenes.reduce((sum, s) => sum + realDurationMs(s), 0);
}

/** How many cues of a scene are active at its local time (cues are written in ascending order). */
export function cueCountAt(scene: TourScene, localMs: number): number {
  let n = 0;
  for (const c of scene.cues) {
    if (c.at <= localMs) n++;
    else break;
  }
  return n;
}

/** 0 → 1 progress across [from, to], clamped. */
export function progress(localMs: number, from: number, to: number): number {
  if (to <= from) return localMs >= to ? 1 : 0;
  return Math.min(1, Math.max(0, (localMs - from) / (to - from)));
}

export const clamp01 = (v: number): number => Math.min(1, Math.max(0, v));

export const easeOutCubic = (t: number): number => 1 - Math.pow(1 - t, 3);
export const easeInOutCubic = (t: number): number =>
  t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
