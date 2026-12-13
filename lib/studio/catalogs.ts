/**
 * Hallyu Cut catalogs — every transition, filter, effect, text preset and template the
 * studio ships, as pure data. The preview and both export engines render from these ids;
 * anything a given engine cannot render is reported through `ExportEngine.supports`.
 */

import type { GradeParams, StudioProject } from './project';
import { emptyProject, uid } from './project';

/* ── Transitions ─────────────────────────────────────────────────────────── */

export interface TransitionDef {
  id: string;
  label: string;
  icon: string;
  /** Default length when first applied. */
  defaultMs: number;
}

export const TRANSITIONS: TransitionDef[] = [
  { id: 'cut', label: 'Cut', icon: 'flash-outline', defaultMs: 0 },
  { id: 'crossfade', label: 'Crossfade', icon: 'swap-horizontal-outline', defaultMs: 500 },
  { id: 'fade-black', label: 'Fade to black', icon: 'moon-outline', defaultMs: 500 },
  { id: 'fade-white', label: 'Dip to white', icon: 'sunny-outline', defaultMs: 350 },
  { id: 'slide-left', label: 'Slide left', icon: 'arrow-forward-outline', defaultMs: 450 },
  { id: 'slide-right', label: 'Slide right', icon: 'arrow-back-outline', defaultMs: 450 },
  { id: 'slide-up', label: 'Slide up', icon: 'arrow-up-outline', defaultMs: 450 },
  { id: 'push-left', label: 'Push left', icon: 'chevron-forward-outline', defaultMs: 450 },
  { id: 'zoom-in', label: 'Zoom in', icon: 'expand-outline', defaultMs: 500 },
  { id: 'zoom-out', label: 'Zoom out', icon: 'contract-outline', defaultMs: 500 },
  { id: 'spin', label: 'Spin', icon: 'refresh-outline', defaultMs: 600 },
  { id: 'wipe', label: 'Wipe', icon: 'play-skip-forward-outline', defaultMs: 500 },
  { id: 'glitch', label: 'Glitch', icon: 'pulse-outline', defaultMs: 400 },
  { id: 'film-burn', label: 'Film burn', icon: 'flame-outline', defaultMs: 500 },
  { id: 'vhs', label: 'VHS rewind', icon: 'tv-outline', defaultMs: 450 },
  { id: 'heart-iris', label: 'Heart iris', icon: 'heart-outline', defaultMs: 600 },
  { id: 'star-iris', label: 'Star wipe', icon: 'star-outline', defaultMs: 600 },
  { id: 'blinds', label: 'Blinds', icon: 'reorder-three-outline', defaultMs: 500 },
  { id: 'shake', label: 'Shake cut', icon: 'shake-outline', defaultMs: 300 },
];

/* ── Filters & grades ────────────────────────────────────────────────────── */

export interface FilterDef {
  id: string;
  label: string;
  /** Base grade the preset applies (sliders start here). */
  grade: GradeParams;
}

const g = (partial: Partial<GradeParams>): GradeParams => ({
  exposure: 0,
  contrast: 0,
  saturation: 0,
  temperature: 0,
  tint: 0,
  vignette: 0,
  grain: 0,
  fade: 0,
  ...partial,
});

export const FILTERS: FilterDef[] = [
  { id: 'none', label: 'Original', grade: g({}) },
  { id: 'hallyu-rose', label: 'Hallyu Rose', grade: g({ saturation: 18, temperature: 16, tint: 12, contrast: 8 }) },
  { id: 'seoul-nights', label: 'Seoul Nights', grade: g({ contrast: 22, saturation: 24, temperature: -18, exposure: -8 }) },
  { id: 'drama-warm', label: 'Drama Warm', grade: g({ temperature: 30, exposure: 6, contrast: 6, saturation: 10 }) },
  { id: 'melodrama', label: 'Melodrama', grade: g({ saturation: -30, temperature: -14, fade: 22, contrast: -6 }) },
  { id: 'thriller', label: 'Thriller Green', grade: g({ tint: -30, saturation: -12, contrast: 18, exposure: -6 }) },
  { id: 'nostalgia', label: 'Nostalgia', grade: g({ fade: 34, grain: 40, temperature: 14, saturation: -16 }) },
  { id: 'vhs', label: 'VHS', grade: g({ fade: 26, grain: 55, saturation: 26, contrast: -8, tint: 10 }) },
  { id: 'noir', label: 'Film Noir', grade: g({ saturation: -100, contrast: 46, grain: 30, vignette: 40 }) },
  { id: 'bw', label: 'Pure B&W', grade: g({ saturation: -100, contrast: 12 }) },
  { id: 'pastel', label: 'Pastel Dream', grade: g({ fade: 30, saturation: -14, exposure: 10, tint: 8 }) },
  { id: 'neon', label: 'Neon Pop', grade: g({ saturation: 48, contrast: 18, tint: 14, exposure: -4 }) },
  { id: 'kodak', label: 'Vintage Kodak', grade: g({ temperature: 24, fade: 18, grain: 26, saturation: -8 }) },
  { id: 'cold-blue', label: 'Cold Blue', grade: g({ temperature: -34, contrast: 10, saturation: -6 }) },
  { id: 'golden-hour', label: 'Golden Hour', grade: g({ temperature: 42, exposure: 8, saturation: 16, vignette: 18 }) },
  { id: 'bloom', label: 'Bloom', grade: g({ exposure: 14, fade: 16, contrast: -8, saturation: 8 }) },
];

/** Grade → CSS/canvas filter string (web preview + web export share this). */
export function gradeToFilter(grade: GradeParams): string {
  const parts: string[] = [];
  if (grade.exposure !== 0) parts.push(`brightness(${(1 + grade.exposure / 160).toFixed(3)})`);
  if (grade.contrast !== 0) parts.push(`contrast(${(1 + grade.contrast / 130).toFixed(3)})`);
  if (grade.saturation !== 0) parts.push(`saturate(${Math.max(0, 1 + grade.saturation / 100).toFixed(3)})`);
  if (grade.temperature > 0) parts.push(`sepia(${(grade.temperature / 160).toFixed(3)})`);
  if (grade.temperature < 0) parts.push(`hue-rotate(${(grade.temperature / 4).toFixed(1)}deg)`);
  if (grade.tint !== 0) parts.push(`hue-rotate(${(grade.tint / 3).toFixed(1)}deg)`);
  if (grade.fade > 0) parts.push(`opacity(${(1 - grade.fade / 400).toFixed(3)})`);
  return parts.length ? parts.join(' ') : 'none';
}

/** Resolve a clip's effective grade (manual overrides beat the preset). */
export function effectiveGrade(presetId: string, manual: GradeParams | null): GradeParams {
  const preset = FILTERS.find((f) => f.id === presetId)?.grade ?? FILTERS[0]!.grade;
  return manual ?? preset;
}

/* ── Visual effects ──────────────────────────────────────────────────────── */

export interface EffectDef {
  id: string;
  label: string;
  icon: string;
  /** Where the engine draws it: over the frame (overlay) or as a frame transform. */
  kind: 'overlay' | 'transform';
}

export const EFFECTS: EffectDef[] = [
  { id: 'grain', label: 'Film grain', icon: 'contrast-outline', kind: 'overlay' },
  { id: 'scanlines', label: 'Scanlines', icon: 'reorder-two-outline', kind: 'overlay' },
  { id: 'rgb-split', label: 'RGB split', icon: 'color-filter-outline', kind: 'overlay' },
  { id: 'chromatic', label: 'Chromatic aberration', icon: 'aperture-outline', kind: 'overlay' },
  { id: 'light-leak', label: 'Light leak', icon: 'flashlight-outline', kind: 'overlay' },
  { id: 'sparkle', label: 'Sparkle dust', icon: 'sparkles-outline', kind: 'overlay' },
  { id: 'rain', label: 'Rain', icon: 'rainy-outline', kind: 'overlay' },
  { id: 'snow', label: 'Snow', icon: 'snow-outline', kind: 'overlay' },
  { id: 'petals', label: 'Petals', icon: 'flower-outline', kind: 'overlay' },
  { id: 'hearts', label: 'Heart particles', icon: 'heart-circle-outline', kind: 'overlay' },
  { id: 'bokeh', label: 'Bokeh lights', icon: 'bulb-outline', kind: 'overlay' },
  { id: 'flare', label: 'Lens flare', icon: 'sunny-outline', kind: 'overlay' },
  { id: 'blur-focus', label: 'Focus blur', icon: 'ellipse-outline', kind: 'overlay' },
  { id: 'mosaic', label: 'Mosaic', icon: 'grid-outline', kind: 'overlay' },
  { id: 'mirror', label: 'Mirror', icon: 'flip-outline', kind: 'transform' },
  { id: 'echo', label: 'Echo trail', icon: 'copy-outline', kind: 'overlay' },
  { id: 'strobe', label: 'Strobe', icon: 'bulb-outline', kind: 'overlay' },
  { id: 'vhs-tracking', label: 'VHS tracking', icon: 'tv-outline', kind: 'overlay' },
  { id: 'burn-flash', label: 'Burn flash', icon: 'flame-outline', kind: 'overlay' },
  { id: 'jitter', label: 'Jitter', icon: 'pulse-outline', kind: 'transform' },
  { id: 'duotone', label: 'Duotone', icon: 'brush-outline', kind: 'overlay' },
  { id: 'posterize', label: 'Posterize', icon: 'color-palette-outline', kind: 'overlay' },
  { id: 'speed-lines', label: 'Speed lines', icon: 'radio-outline', kind: 'overlay' },
  { id: 'tilt-shift', label: 'Tilt-shift', icon: 'remove-outline', kind: 'overlay' },
];

/* ── Text ────────────────────────────────────────────────────────────────── */

export interface TextPreset {
  id: string;
  label: string;
  color: string;
  fontSize: number;
  weight: '400' | '500' | '600' | '700' | '800';
  stroke?: string;
  strokeWidth?: number;
  shadow?: boolean;
  boxColor?: string | null;
  y: number;
}

export const TEXT_PRESETS: TextPreset[] = [
  { id: 'drama-sub', label: 'Drama Sub', color: '#FFFFFF', fontSize: 30, weight: '600', shadow: true, y: 0.86 },
  { id: 'variety-pop', label: 'Bold Pop', color: '#FFD84D', fontSize: 34, weight: '800', stroke: '#000000', strokeWidth: 4, y: 0.24 },
  { id: 'caption-bold', label: 'Caption', color: '#FFFFFF', fontSize: 26, weight: '700', boxColor: 'rgba(0,0,0,0.55)', y: 0.78 },
  { id: 'title', label: 'Title', color: '#FFFFFF', fontSize: 44, weight: '800', shadow: true, y: 0.42 },
  { id: 'credit', label: 'Credit', color: '#FFFFFF', fontSize: 20, weight: '500', y: 0.08 },
  { id: 'neon', label: 'Neon Sign', color: '#FF4D8D', fontSize: 32, weight: '700', shadow: true, y: 0.5 },
  { id: 'stamp', label: 'Stamp', color: '#E11D48', fontSize: 30, weight: '800', stroke: '#FFFFFF', strokeWidth: 2, y: 0.35 },
  { id: 'karaoke', label: 'Karaoke', color: '#FFE24D', fontSize: 32, weight: '800', stroke: '#1A1A1C', strokeWidth: 5, y: 0.84 },
  { id: 'typewriter', label: 'Typewriter', color: '#E8E8ED', fontSize: 26, weight: '500', y: 0.5 },
];

export const ENTRANCES = [
  { id: 'none', label: 'None' },
  { id: 'fade', label: 'Fade' },
  { id: 'slide-up', label: 'Slide up' },
  { id: 'slide-down', label: 'Slide down' },
  { id: 'pop', label: 'Pop' },
  { id: 'typewriter', label: 'Typewriter' },
  { id: 'blur', label: 'Blur in' },
  { id: 'zoom', label: 'Zoom' },
  { id: 'bounce', label: 'Bounce' },
] as const;

export const EXITS = [
  { id: 'none', label: 'None' },
  { id: 'fade', label: 'Fade' },
  { id: 'slide-up', label: 'Slide up' },
  { id: 'slide-down', label: 'Slide down' },
  { id: 'zoom', label: 'Zoom out' },
] as const;

/* ── Stickers ────────────────────────────────────────────────────────────── */

export const STICKER_EMOJI = [
  '❤️', '🔥', '😭', '😂', '😍', '🥺', '✨', '💫', '🌸', '❄️',
  '🌧️', '⚡', '🌙', '⭐', '🎉', '💯', '🎬', '📺', '🎧', '🎤',
  '👑', '💎', '🌹', '🦋', '🐰', '🐻', '😢', '😅', '🤯', '🫶',
];

export const STICKER_BADGES = ['K-DRAMA', 'C-DRAMA', 'ANIME', 'HOLLYWOOD', 'HALLYU', 'OTP', 'SHIP IT', 'MAIN CHARACTER', 'NO SPOILERS', 'OST'];

/* ── Templates (Nari Cut seeds) ──────────────────────────────────────────── */

export interface CutTemplate {
  id: string;
  label: string;
  blurb: string;
  icon: string;
  /** Applied on top of whatever clips are loaded. */
  apply: (p: StudioProject) => StudioProject;
}

const presetText = (p: StudioProject, text: string, startMs: number, endMs: number, presetId: string, y?: number): StudioProject => ({
  ...p,
  overlays: [
    ...p.overlays,
    {
      id: uid('o'),
      kind: 'text',
      startMs,
      endMs,
      x: 0.5,
      y: y ?? 0.86,
      scale: 1,
      rotation: 0,
      opacity: 1,
      text,
      style: {
        color: TEXT_PRESETS.find((t) => t.id === presetId)!.color,
        fontSize: TEXT_PRESETS.find((t) => t.id === presetId)!.fontSize,
        weight: TEXT_PRESETS.find((t) => t.id === presetId)!.weight,
        shadow: TEXT_PRESETS.find((t) => t.id === presetId)!.shadow,
        align: 'center',
      },
      entrance: { type: 'fade', durationMs: 300 },
      exit: { type: 'fade', durationMs: 300 },
    },
  ],
});

export const CUT_TEMPLATES: CutTemplate[] = [
  {
    id: 'reaction',
    label: 'Reaction Edit',
    blurb: 'Fast cuts, punch-ins, Variety Pop captions.',
    icon: 'flash-outline',
    apply: (p) => ({ ...p, overlays: [] }),
  },
  {
    id: 'ship-moment',
    label: 'Ship Moment',
    blurb: 'Heart iris, warm grade, soft subtitles.',
    icon: 'heart-outline',
    apply: (p) => ({
      ...p,
      clips: p.clips.map((c, i) => ({
        ...c,
        filterId: i % 2 ? 'drama-warm' : 'hallyu-rose',
        transitionOut: i < p.clips.length - 1 ? { id: 'heart-iris', durationMs: 600 } : c.transitionOut,
      })),
    }),
  },
  {
    id: 'glitch-intro',
    label: 'Glitch Intro',
    blurb: 'RGB split, shake cuts, neon captions.',
    icon: 'pulse-outline',
    apply: (p) => ({
      ...p,
      clips: p.clips.map((c, i) => ({
        ...c,
        filterId: 'neon',
        effects: Array.from(new Set([...c.effects, 'rgb-split'])),
        transitionOut: i < p.clips.length - 1 ? { id: 'glitch', durationMs: 400 } : c.transitionOut,
      })),
    }),
  },
  {
    id: 'drama-recap',
    label: 'Drama Recap',
    blurb: 'Chapter captions and a clean crossfade flow.',
    icon: 'film-outline',
    apply: (p) => presetText({ ...p, clips: p.clips.map((c) => ({ ...c, filterId: c.filterId === 'none' ? 'drama-warm' : c.filterId, transitionOut: { id: 'crossfade', durationMs: 500 } })) }, '다음 회 예고', 0, Math.min(3000, p.clips.length ? 3000 : 1), 'drama-sub', 0.1),
  },
  {
    id: 'ost-fanmv',
    label: 'OST Fan MV',
    blurb: 'Nostalgia grade, lyric captions, slow crossfades.',
    icon: 'musical-notes-outline',
    apply: (p) => ({
      ...p,
      clips: p.clips.map((c) => ({ ...c, filterId: 'nostalgia', transitionOut: { id: 'crossfade', durationMs: 700 } })),
    }),
  },
  {
    id: 'idol-cam',
    label: 'Idol Cam',
    blurb: 'Sparkles, zoom pulses, punchy captions.',
    icon: 'star-outline',
    apply: (p) => ({
      ...p,
      clips: p.clips.map((c, i) => ({
        ...c,
        filterId: 'pastel',
        effects: Array.from(new Set([...c.effects, 'sparkle'])),
        kenBurns: { from: 1, to: i % 2 ? 1.12 : 1.06 },
        transitionOut: i < p.clips.length - 1 ? { id: 'zoom-in', durationMs: 450 } : c.transitionOut,
      })),
    }),
  },
];

export const SPEED_LABELS: Record<number, string> = {
  0.25: '0.25×',
  0.5: '0.5×',
  0.75: '0.75×',
  1: '1×',
  1.5: '1.5×',
  2: '2×',
  3: '3×',
  4: '4×',
};

export function filterById(id: string): FilterDef {
  return FILTERS.find((f) => f.id === id) ?? FILTERS[0]!;
}

export function transitionById(id: string): TransitionDef {
  return TRANSITIONS.find((t) => t.id === id) ?? TRANSITIONS[0]!;
}

export function templateProject(): StudioProject {
  return emptyProject();
}
