import type { CutLut, CutSubtitle, CutTransition } from './hallyuCut';

export type StudioMood = 'heartbreak' | 'cliffhanger' | 'confession' | 'comedy' | 'hype';

export interface NariHookSuggestion {
  label: string;
  headline: string;
  body: string;
  spoilerSafe: boolean;
}

export interface NariBeatCutTemplate {
  mood: StudioMood;
  label: string;
  beatSec: number;
  lut: CutLut;
  transition: CutTransition;
  songQuery: string;
  cards: { title: string; color: string }[];
  subtitles: CutSubtitle[];
}

export const STUDIO_MOODS: readonly { key: StudioMood; label: string; songQuery: string }[] = [
  { key: 'cliffhanger', label: 'Cliffhanger', songQuery: 'Korean Drama Suspense OST' },
  { key: 'heartbreak', label: 'Heartbreak', songQuery: 'Korean Drama Ballad OST' },
  { key: 'confession', label: 'Confession', songQuery: 'Lovely Runner OST' },
  { key: 'hype', label: 'Hype Edit', songQuery: 'K-Pop Stray Kids NewJeans' },
  { key: 'comedy', label: 'Rom-Com', songQuery: 'Pop upbeat K-Drama' },
] as const;

/**
 * Generates spoiler-safe opening hooks, discussion prompts, and bold lead sentences
 * from the active drama, episode number, and creative mood.
 */
export function buildNariHookSuggestions(input: {
  dramaTitle?: string;
  episode?: number;
  mood: StudioMood;
}): NariHookSuggestion[] {
  const cleanTitle = input.dramaTitle?.trim();
  const ep = input.episode ? `Episode ${input.episode}` : 'this episode';
  const subject = cleanTitle
    ? input.episode
      ? `${cleanTitle} (Ep ${input.episode})`
      : cleanTitle
    : input.episode
      ? `Episode ${input.episode}`
      : 'tonight’s episode';
  const shortTitle = cleanTitle || 'tonight’s episode';

  switch (input.mood) {
    case 'cliffhanger':
      return [
        {
          label: 'Theory starter',
          headline: `Nobody saw that final minute of ${ep} coming`,
          body: `**${subject}** really ended right there without warning. Without spoiling the twist — did anyone else catch the background clue in the hallway scene?`,
          spoilerSafe: true,
        },
        {
          label: 'Hot take',
          headline: `That cliffhanger changes everything for next week`,
          body: `Still pacing around my room after **${shortTitle}**. Rewatching the last two minutes frame by frame because the writing just leveled up.`,
          spoilerSafe: true,
        },
      ];
    case 'heartbreak':
      return [
        {
          label: 'OST tears',
          headline: `When the soundtrack dropped in ${ep}`,
          body: `I was holding it together during **${subject}** until the OST kicked in at the exact moment they looked back. Instant tears.`,
          spoilerSafe: true,
        },
        {
          label: 'Character study',
          headline: `The quiet acting carried that whole scene`,
          body: `You do not even need dialogue when the framing in **${shortTitle}** says everything in one glance.`,
          spoilerSafe: true,
        },
      ];
    case 'confession':
      return [
        {
          label: 'Romance peak',
          headline: `We waited all season for this moment`,
          body: `The chemistry in **${subject}** has been unmatched all year, and that lighting made every second feel like cinema.`,
          spoilerSafe: true,
        },
        {
          label: 'Dual verdict',
          headline: `Top romance scene of 2026 so far`,
          body: `Soft yellow subtitles + rain + the swell of the chorus — **${shortTitle}** knows exactly how to make a classic.`,
          spoilerSafe: true,
        },
      ];
    case 'hype':
      return [
        {
          label: 'Velocity edit',
          headline: `Pure adrenaline from start to finish`,
          body: `Zero filler in **${subject}**. Every transition snapped right on the beat.`,
          spoilerSafe: true,
        },
        {
          label: 'Community poll prompt',
          headline: `Best sequence of the entire series?`,
          body: cleanTitle
            ? `Rank **${ep}** of **${cleanTitle}** right now — are we witnessing peak television this season?`
            : `Rank **${ep}** right now — are we witnessing peak television this season?`,
          spoilerSafe: true,
        },
      ];
    case 'comedy':
      return [
        {
          label: 'Chaotic energy',
          headline: `I had to pause because I could not stop laughing`,
          body: `The comedic timing in **${subject}** is undefeated. Every side character understood the assignment.`,
          spoilerSafe: true,
        },
        {
          label: 'Comfort watch',
          headline: `Instant serotonin boost`,
          body: `If you need a bright watch tonight, start **${shortTitle}** immediately — zero stress, pure charm.`,
          spoilerSafe: true,
        },
      ];
  }
}

/**
 * Produces a ready-to-play 4-beat Hallyu Cut timeline + bilingual yellow subtitles + recommended music query.
 */
export function buildNariBeatCutTemplate(input: {
  dramaTitle?: string;
  mood: StudioMood;
}): NariBeatCutTemplate {
  const title = input.dramaTitle?.trim() || 'Tonight’s Drama';
  const moodInfo = STUDIO_MOODS.find((m) => m.key === input.mood) ?? STUDIO_MOODS[0];

  if (input.mood === 'heartbreak') {
    return {
      mood: input.mood,
      label: 'Slow OST Fade Edit',
      beatSec: 3,
      lut: 'seoul_noir',
      transition: 'fade',
      songQuery: moodInfo.songQuery,
      cards: [
        { title: `${title}`, color: '#1E1B4B' },
        { title: 'Why did you turn around?', color: '#0F172A' },
        { title: 'Every memory stayed.', color: '#3B0D1D' },
      ],
      subtitles: [
        {
          id: 'nari_sub_1',
          startSec: 0.4,
          endSec: 2.8,
          text: 'The moment the soundtrack hit…',
          koSub: '그 노래가 흘러나온 순간…',
          style: 'kdrama_yellow',
        },
        {
          id: 'nari_sub_2',
          startSec: 3.3,
          endSec: 5.8,
          text: 'Even silence had its own script.',
          koSub: '침묵마저 대사가 되었어.',
          style: 'kdrama_yellow',
        },
      ],
    };
  }

  if (input.mood === 'hype') {
    return {
      mood: input.mood,
      label: 'Fast Flash Beat-Cut',
      beatSec: 1.5,
      lut: 'kdrama_warm',
      transition: 'flash',
      songQuery: moodInfo.songQuery,
      cards: [
        { title: `${title}`, color: '#7F1D1D' },
        { title: 'ZERO FILLER', color: '#450A0A' },
        { title: 'PURE CINEMA', color: '#18181B' },
        { title: 'WATCH NOW', color: '#831843' },
      ],
      subtitles: [
        {
          id: 'nari_sub_1',
          startSec: 0.2,
          endSec: 2.6,
          text: 'Every frame hit harder than expected.',
          style: 'bold_white',
        },
      ],
    };
  }

  return {
    mood: input.mood,
    label: 'Cinematic Subtitle Reel',
    beatSec: 2.2,
    lut: input.mood === 'confession' ? 'dreamy' : 'kdrama_warm',
    transition: input.mood === 'confession' ? 'fade' : 'flash',
    songQuery: moodInfo.songQuery,
    cards: [
      { title: `${title}`, color: '#3B0D1D' },
      { title: 'Don’t blink.', color: '#1E293B' },
      { title: 'Peak 2026 Drama', color: '#31102F' },
    ],
    subtitles: [
      {
        id: 'nari_sub_1',
        startSec: 0.3,
        endSec: 2.2,
        text: 'Nobody was ready for this scene.',
        koSub: '아무도 이 장면을 예상 못 했어.',
        style: 'kdrama_yellow',
      },
      {
        id: 'nari_sub_2',
        startSec: 2.6,
        endSec: 4.5,
        text: 'Save this for your rewatch tonight.',
        style: 'kdrama_yellow',
      },
    ],
  };
}
