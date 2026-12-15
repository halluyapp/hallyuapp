/**
 * Hallyu Cut catalogs — sourced directly from `registry.ts` so UI pickers,
 * preview renderers, Nari validators, and export engines never drift apart.
 *
 * Includes:
 *   • All 46 Transitions (from TRANSITION_REGISTRY)
 *   • All 25 Filters & Color Grades (§10)
 *   • All 80+ Effects (from EFFECT_REGISTRY)
 *   • All 14 Text Presets (§12) + 13 Entrances + 9 Exits (§11)
 *   • Stickers, Shapes, Badges, and all 20 Editable Cut Templates (§19)
 */

import { uid, HSL_CHANNELS, NEUTRAL_GRADE, type GradeParams, type HslChannel, type HslChannelAdjust, type StudioProject, emptyProject } from './project';
import {
  EFFECT_REGISTRY,
  MASK_REGISTRY,
  BLEND_MODES,
  SPEED_CURVE_PRESETS,
  TRANSITION_REGISTRY,
  type EffectRegistryEntry,
  type TransitionRegistryEntry,
} from './registry';

/* ── Transitions (backed by TRANSITION_REGISTRY) ─────────────────────────── */

export interface TransitionDef {
  id: string;
  label: string;
  category: string;
  icon: string;
  defaultMs: number;
  cost: 'low' | 'medium' | 'high';
  exportNative: TransitionRegistryEntry['support']['exportNative'];
}

export const TRANSITIONS: TransitionDef[] = TRANSITION_REGISTRY.map((t) => ({
  id: t.id,
  label: t.label,
  category: t.category,
  icon: t.icon,
  defaultMs: t.defaultMs,
  cost: t.cost,
  exportNative: t.support.exportNative,
}));

/* ── Filters & grades (§10 — all 25 presets) ─────────────────────────────── */

export interface FilterDef {
  id: string;
  label: string;
  /** Base grade the preset applies (sliders start here). */
  grade: GradeParams;
}

const g = (partial: Partial<GradeParams>): GradeParams => ({
  exposure: 0,
  brightness: 0,
  contrast: 0,
  saturation: 0,
  temperature: 0,
  tint: 0,
  highlights: 0,
  shadows: 0,
  whites: 0,
  blacks: 0,
  sharpen: 0,
  vignette: 0,
  grain: 0,
  fade: 0,
  hslShift: 0,
  ...partial,
});

export const FILTERS: FilterDef[] = [
  { id: 'none', label: 'Original', grade: g({}) },
  { id: 'hallyu-rose', label: 'Hallyu Rose', grade: g({ saturation: 18, temperature: 16, tint: 12, contrast: 8, highlights: 10 }) },
  { id: 'seoul-nights', label: 'Seoul Nights', grade: g({ contrast: 22, saturation: 24, temperature: -18, exposure: -8, shadows: -12 }) },
  { id: 'drama-warm', label: 'Drama Warm', grade: g({ temperature: 30, exposure: 6, contrast: 6, saturation: 10 }) },
  { id: 'melodrama', label: 'Melodrama', grade: g({ saturation: -30, temperature: -14, fade: 22, contrast: -6 }) },
  { id: 'thriller', label: 'Thriller Green', grade: g({ tint: -30, saturation: -12, contrast: 18, exposure: -6, blacks: -12 }) },
  { id: 'nostalgia', label: 'Nostalgia', grade: g({ fade: 34, grain: 40, temperature: 14, saturation: -16 }) },
  { id: 'vhs', label: 'VHS', grade: g({ fade: 26, grain: 55, saturation: 26, contrast: -8, tint: 10 }) },
  { id: 'noir', label: 'Film Noir', grade: g({ saturation: -100, contrast: 46, grain: 30, vignette: 40 }) },
  { id: 'bw', label: 'Black & White', grade: g({ saturation: -100, contrast: 12 }) },
  { id: 'pastel', label: 'Pastel', grade: g({ fade: 30, saturation: -14, exposure: 10, tint: 8, highlights: 14 }) },
  { id: 'neon', label: 'Neon', grade: g({ saturation: 48, contrast: 18, tint: 14, exposure: -4, blacks: -8 }) },
  { id: 'kodak', label: 'Kodak Film', grade: g({ temperature: 24, fade: 18, grain: 26, saturation: -8, contrast: 10 }) },
  { id: 'cold-blue', label: 'Cold Blue', grade: g({ temperature: -34, contrast: 10, saturation: -6 }) },
  { id: 'golden-hour', label: 'Golden Hour', grade: g({ temperature: 42, exposure: 8, saturation: 16, vignette: 18, highlights: 12 }) },
  { id: 'bloom', label: 'Bloom', grade: g({ exposure: 14, fade: 16, contrast: -8, saturation: 8, shadows: 14 }) },
  { id: 'cinematic-teal', label: 'Cinematic Teal', grade: g({ temperature: -22, tint: -16, contrast: 20, saturation: 12, highlights: 8 }) },
  { id: 'warm-skin', label: 'Warm Skin', grade: g({ temperature: 18, tint: 8, exposure: 6, highlights: -6, shadows: 12 }) },
  { id: 'cool-shadow', label: 'Cool Shadow', grade: g({ temperature: -16, shadows: -18, blacks: -10, contrast: 14 }) },
  { id: 'desaturated-drama', label: 'Desaturated Drama', grade: g({ saturation: -42, contrast: 16, fade: 14, vignette: 20 }) },
  { id: 'high-contrast', label: 'High Contrast', grade: g({ contrast: 38, whites: 16, blacks: -18, sharpen: 20 }) },
  { id: 'soft-contrast', label: 'Soft Contrast', grade: g({ contrast: -16, fade: 18, shadows: 18, highlights: -10 }) },
  { id: 'vintage-fade', label: 'Vintage Fade', grade: g({ fade: 44, blacks: 16, temperature: 20, grain: 30, saturation: -20 }) },
  { id: 'night-scene', label: 'Night Scene', grade: g({ exposure: -16, brightness: -10, temperature: -24, contrast: 22, vignette: 32 }) },
  { id: 'anime-pop', label: 'Anime Pop', grade: g({ saturation: 42, contrast: 20, sharpen: 25, brightness: 8, whites: 10 }) },
];

/** Grade → CSS/canvas filter string (shared by preview and web export). */
export function gradeToFilter(grade: GradeParams): string {
  const parts: string[] = [];
  const brightnessDelta = (grade.exposure ?? 0) + (grade.brightness ?? 0) * 0.75 + (grade.whites ?? 0) * 0.18;
  const contrastDelta = (grade.contrast ?? 0) + ((grade.highlights ?? 0) - (grade.blacks ?? 0)) * 0.15;
  if (brightnessDelta !== 0) parts.push(`brightness(${Math.max(0.2, 1 + brightnessDelta / 160).toFixed(3)})`);
  if (contrastDelta !== 0) parts.push(`contrast(${Math.max(0.2, 1 + contrastDelta / 130).toFixed(3)})`);
  if (grade.saturation !== 0) parts.push(`saturate(${Math.max(0, 1 + grade.saturation / 100).toFixed(3)})`);
  if (grade.temperature > 0) parts.push(`sepia(${Math.min(1, grade.temperature / 160).toFixed(3)})`);
  if (grade.temperature < 0) parts.push(`hue-rotate(${(grade.temperature / 4).toFixed(1)}deg)`);
  const hue = (grade.tint ?? 0) / 3 + (grade.hslShift ?? 0);
  if (hue !== 0) parts.push(`hue-rotate(${hue.toFixed(1)}deg)`);
  if (grade.fade > 0) parts.push(`opacity(${Math.max(0.5, 1 - grade.fade / 400).toFixed(3)})`);
  return parts.length ? parts.join(' ') : 'none';
}

/** Resolve a clip's effective grade (scaled filter preset intensity + manual slider overrides). */
export function effectiveGrade(presetId: string, manual: GradeParams | null, filterIntensity = 1): GradeParams {
  const k = Number.isFinite(filterIntensity) ? Math.max(0, Math.min(1, filterIntensity)) : 1;
  const rawPreset = FILTERS.find((f) => f.id === presetId)?.grade ?? FILTERS[0]!.grade;
  const scaledPreset: GradeParams =
    k === 1
      ? rawPreset
      : {
          exposure: Math.round((rawPreset.exposure ?? 0) * k) || 0,
          brightness: Math.round((rawPreset.brightness ?? 0) * k) || 0,
          contrast: Math.round((rawPreset.contrast ?? 0) * k) || 0,
          saturation: Math.round((rawPreset.saturation ?? 0) * k) || 0,
          temperature: Math.round((rawPreset.temperature ?? 0) * k) || 0,
          tint: Math.round((rawPreset.tint ?? 0) * k) || 0,
          highlights: Math.round((rawPreset.highlights ?? 0) * k) || 0,
          shadows: Math.round((rawPreset.shadows ?? 0) * k) || 0,
          whites: Math.round((rawPreset.whites ?? 0) * k) || 0,
          blacks: Math.round((rawPreset.blacks ?? 0) * k) || 0,
          sharpen: Math.round((rawPreset.sharpen ?? 0) * k) || 0,
          vignette: Math.round((rawPreset.vignette ?? 0) * k) || 0,
          grain: Math.round((rawPreset.grain ?? 0) * k) || 0,
          fade: Math.round((rawPreset.fade ?? 0) * k) || 0,
          hslShift: Math.round((rawPreset.hslShift ?? 0) * k) || 0,
        };
  if (!manual) return scaledPreset;
  return {
    ...NEUTRAL_GRADE,
    ...scaledPreset,
    ...manual,
    hsl: manual.hsl ? { ...manual.hsl } : undefined,
  };
}

export function hasSelectiveHsl(grade: GradeParams): boolean {
  if (!grade.hsl) return false;
  for (const ch of HSL_CHANNELS) {
    const a = grade.hsl[ch.id];
    if (a && (a.h !== 0 || a.s !== 0 || a.l !== 0)) return true;
  }
  return false;
}

export function adjustRgbSelectiveHsl(
  rIn: number,
  gIn: number,
  bIn: number,
  hsl: Partial<Record<HslChannel, HslChannelAdjust>>,
): [number, number, number] {
  const rn = rIn / 255;
  const gn = gIn / 255;
  const bn = bIn / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const d = max - min;
  if (d < 1e-4) return [rIn, gIn, bIn];

  let h = 0;
  if (max === rn) h = ((gn - bn) / d) % 6;
  else if (max === gn) h = (bn - rn) / d + 2;
  else h = (rn - gn) / d + 4;
  h = (h * 60 + 360) % 360;

  let l = (max + min) / 2;
  let s = d / (1 - Math.abs(2 * l - 1) || 1e-5);

  let dh = 0;
  let ds = 0;
  let dl = 0;
  for (const ch of HSL_CHANNELS) {
    const adj = hsl[ch.id];
    if (!adj || (adj.h === 0 && adj.s === 0 && adj.l === 0)) continue;
    let dist = Math.abs(h - ch.hueCenter);
    if (dist > 180) dist = 360 - dist;
    const w = Math.max(0, 1 - dist / 46);
    if (w > 0) {
      dh += (adj.h / 100) * 32 * w;
      ds += (adj.s / 100) * w;
      dl += (adj.l / 100) * 0.35 * w;
    }
  }
  if (dh === 0 && ds === 0 && dl === 0) return [rIn, gIn, bIn];

  h = (h + dh + 360) % 360;
  s = Math.max(0, Math.min(1, s * (1 + ds)));
  l = Math.max(0, Math.min(1, l + dl));

  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = l - c / 2;
  let ro = 0;
  let go = 0;
  let bo = 0;
  if (h < 60) [ro, go, bo] = [c, x, 0];
  else if (h < 120) [ro, go, bo] = [x, c, 0];
  else if (h < 180) [ro, go, bo] = [0, c, x];
  else if (h < 240) [ro, go, bo] = [0, x, c];
  else if (h < 300) [ro, go, bo] = [x, 0, c];
  else [ro, go, bo] = [c, 0, x];

  return [
    Math.max(0, Math.min(255, Math.round((ro + m) * 255))),
    Math.max(0, Math.min(255, Math.round((go + m) * 255))),
    Math.max(0, Math.min(255, Math.round((bo + m) * 255))),
  ];
}

/* ── Visual effects (backed by EFFECT_REGISTRY) ──────────────────────────── */

export interface EffectDef {
  id: string;
  label: string;
  category: string;
  icon: string;
  kind: 'overlay' | 'transform';
  cost: 'low' | 'medium' | 'high';
  exportNative: EffectRegistryEntry['support']['exportNative'];
}

export const EFFECTS: EffectDef[] = EFFECT_REGISTRY.map((e) => ({
  id: e.id,
  label: e.label,
  category: e.category,
  icon: e.icon,
  kind: e.kind,
  cost: e.cost,
  exportNative: e.support.exportNative,
}));

export { MASK_REGISTRY, BLEND_MODES, SPEED_CURVE_PRESETS };

/* ── Text (§12) & Motion Presets (§11) ───────────────────────────────────── */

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
  gradientTo?: string;
  letterSpacing?: number;
  italic?: boolean;
  y: number;
}

export const TEXT_PRESETS: TextPreset[] = [
  { id: 'drama-sub', label: 'Drama Sub', color: '#FFFFFF', fontSize: 30, weight: '600', shadow: true, y: 0.86 },
  { id: 'variety-pop', label: 'Bold Pop', color: '#FFD84D', fontSize: 34, weight: '800', stroke: '#000000', strokeWidth: 4, y: 0.24 },
  { id: 'caption-bold', label: 'Caption', color: '#FFFFFF', fontSize: 26, weight: '700', boxColor: 'rgba(0,0,0,0.62)', y: 0.78 },
  { id: 'title', label: 'Title', color: '#FFFFFF', fontSize: 44, weight: '800', shadow: true, y: 0.42 },
  { id: 'credit', label: 'Credit', color: '#FFFFFF', fontSize: 20, weight: '500', letterSpacing: 1.5, y: 0.08 },
  { id: 'neon', label: 'Neon Sign', color: '#FF4D8D', fontSize: 32, weight: '700', shadow: true, y: 0.5 },
  { id: 'stamp', label: 'Stamp', color: '#E11D48', fontSize: 30, weight: '800', stroke: '#FFFFFF', strokeWidth: 2, y: 0.35 },
  { id: 'karaoke', label: 'Karaoke', color: '#FFE24D', fontSize: 32, weight: '800', stroke: '#1A1A1C', strokeWidth: 5, y: 0.84 },
  { id: 'typewriter', label: 'Typewriter', color: '#E8E8ED', fontSize: 26, weight: '500', y: 0.5 },
  { id: 'cinematic-minimal', label: 'Cinematic Minimal', color: '#F4F4F5', fontSize: 22, weight: '500', letterSpacing: 3, shadow: true, y: 0.82 },
  { id: 'retro-subtitle', label: 'Retro Subtitle', color: '#FDE047', fontSize: 28, weight: '700', stroke: '#111827', strokeWidth: 3, italic: true, y: 0.86 },
  { id: 'impact-caption', label: 'Impact Caption', color: '#FFFFFF', fontSize: 36, weight: '800', stroke: '#000000', strokeWidth: 5, y: 0.28 },
  { id: 'soft-romance', label: 'Soft Romance', color: '#FFE4E6', fontSize: 28, weight: '500', italic: true, shadow: true, y: 0.76 },
  { id: 'thriller-title', label: 'Thriller Title', color: '#E2E8F0', fontSize: 40, weight: '800', letterSpacing: 4, stroke: '#09090B', strokeWidth: 4, y: 0.46 },
];

export const ENTRANCES = [
  { id: 'none', label: 'None' },
  { id: 'fade', label: 'Fade' },
  { id: 'slide-up', label: 'Slide up' },
  { id: 'slide-down', label: 'Slide down' },
  { id: 'slide-left', label: 'Slide left' },
  { id: 'slide-right', label: 'Slide right' },
  { id: 'pop', label: 'Pop' },
  { id: 'typewriter', label: 'Typewriter' },
  { id: 'blur', label: 'Blur in' },
  { id: 'zoom', label: 'Zoom' },
  { id: 'bounce', label: 'Bounce' },
  { id: 'spin', label: 'Spin' },
  { id: 'reveal', label: 'Reveal' },
] as const;

export const EXITS = [
  { id: 'none', label: 'None' },
  { id: 'fade', label: 'Fade' },
  { id: 'slide-up', label: 'Slide up' },
  { id: 'slide-down', label: 'Slide down' },
  { id: 'slide-left', label: 'Slide left' },
  { id: 'slide-right', label: 'Slide right' },
  { id: 'zoom', label: 'Zoom out' },
  { id: 'blur', label: 'Blur out' },
  { id: 'spin', label: 'Spin out' },
  { id: 'shrink', label: 'Shrink' },
  { id: 'dissolve', label: 'Dissolve' },
] as const;

/* ── Stickers & Graphic Shapes ───────────────────────────────────────────── */

export const STICKER_EMOJI = [
  '❤️', '🔥', '😭', '😂', '😍', '🥺', '✨', '💫', '🌸', '❄️',
  '🌧️', '⚡', '🌙', '⭐', '🎉', '💯', '🎬', '📺', '🎧', '🎤',
  '👑', '💎', '🌹', '🦋', '🐰', '🐻', '😢', '😅', '🤯', '🫶',
];

export const STICKER_BADGES = [
  'K-DRAMA', 'C-DRAMA', 'ANIME', 'HOLLYWOOD', 'HALLYU', 'OTP',
  'SHIP IT', 'MAIN CHARACTER', 'NO SPOILERS', 'OST', 'SEASON FINALE', 'DIRECTOR CUT',
];

export const GRAPHIC_SHAPES: { id: 'rect' | 'circle' | 'pill' | 'arrow' | 'bubble' | 'frame'; label: string; icon: string }[] = [
  { id: 'rect', label: 'Card Box', icon: 'square-outline' },
  { id: 'circle', label: 'Spotlight Circle', icon: 'ellipse-outline' },
  { id: 'pill', label: 'Label Pill', icon: 'tablet-landscape-outline' },
  { id: 'arrow', label: 'Pointer Arrow', icon: 'arrow-forward-circle-outline' },
  { id: 'bubble', label: 'Speech Bubble', icon: 'chatbubble-outline' },
  { id: 'frame', label: 'Cinema Frame', icon: 'scan-outline' },
];

/* ── Sound Effects Categories (§16) ──────────────────────────────────────── */

export const SFX_CATEGORIES = ['Impact', 'Transition', 'UI & Variety', 'Atmosphere', 'Comedy'] as const;

/* ── Templates (§19 — All 20 Editable Entertainment Templates) ────────────── */

export interface CutTemplate {
  id: string;
  label: string;
  blurb: string;
  icon: string;
  category: 'Drama' | 'Action' | 'Music' | 'Social';
  /** Applied on top of loaded clips while keeping everything editable. */
  apply: (p: StudioProject) => StudioProject;
}

const presetText = (
  p: StudioProject,
  text: string,
  startMs: number,
  endMs: number,
  presetId: string,
  y?: number,
  entrance = 'fade',
): StudioProject => {
  const preset = TEXT_PRESETS.find((t) => t.id === presetId) ?? TEXT_PRESETS[0]!;
  return {
    ...p,
    overlays: [
      ...p.overlays,
      {
        id: uid('o'),
        kind: 'text',
        startMs,
        endMs,
        x: 0.5,
        y: y ?? preset.y,
        scale: 1,
        rotation: 0,
        opacity: 1,
        text,
        style: {
          color: preset.color,
          fontSize: preset.fontSize,
          weight: preset.weight,
          stroke: preset.stroke,
          strokeWidth: preset.strokeWidth,
          shadow: preset.shadow,
          boxColor: preset.boxColor ?? null,
          letterSpacing: preset.letterSpacing,
          italic: preset.italic,
          align: 'center',
        },
        entrance: { type: entrance, durationMs: 320 },
        exit: { type: 'fade', durationMs: 280 },
      },
    ],
  };
};

const safeEnd = (p: StudioProject, fallback = 3200) =>
  Math.max(1200, Math.min(fallback, p.clips.reduce((s, c) => s + (c.outMs - c.inMs) / c.speed, 0) || fallback));

export const CUT_TEMPLATES: CutTemplate[] = [
  {
    id: 'reaction',
    label: 'Reaction Edit',
    blurb: 'Fast cuts, punch-ins, Variety Pop captions.',
    icon: 'flash-outline',
    category: 'Social',
    apply: (p) => presetText({ ...p, templateId: 'reaction', clips: p.clips.map((c, i) => ({ ...c, speed: i === 0 ? 1 : 1.5, transitionOut: i < p.clips.length - 1 ? { id: 'shake', durationMs: 300 } : null })) }, 'WAIT FOR IT', 0, safeEnd(p, 2400), 'variety-pop', 0.22, 'pop'),
  },
  {
    id: 'ship-moment',
    label: 'Ship Moment',
    blurb: 'Heart iris, warm grade, soft subtitles.',
    icon: 'heart-outline',
    category: 'Drama',
    apply: (p) => presetText({
      ...p,
      templateId: 'ship-moment',
      clips: p.clips.map((c, i) => ({
        ...c,
        filterId: i % 2 ? 'drama-warm' : 'hallyu-rose',
        effects: Array.from(new Set([...c.effects, 'soft-glow'])),
        transitionOut: i < p.clips.length - 1 ? { id: 'heart-iris', durationMs: 600 } : null,
      })),
    }, 'MY COMFORT COUPLE', 0, safeEnd(p), 'soft-romance', 0.84, 'fade'),
  },
  {
    id: 'glitch-intro',
    label: 'Glitch Intro',
    blurb: 'RGB split, shake cuts, neon captions.',
    icon: 'pulse-outline',
    category: 'Action',
    apply: (p) => presetText({
      ...p,
      templateId: 'glitch-intro',
      clips: p.clips.map((c, i) => ({
        ...c,
        filterId: 'neon',
        effects: Array.from(new Set([...c.effects, 'rgb-split', 'scanlines'])),
        transitionOut: i < p.clips.length - 1 ? { id: 'glitch', durationMs: 400 } : null,
      })),
    }, 'MAIN EVENT', 0, safeEnd(p, 2600), 'neon', 0.45, 'zoom'),
  },
  {
    id: 'drama-recap',
    label: 'Drama Recap',
    blurb: 'Chapter captions and a clean crossfade flow.',
    icon: 'film-outline',
    category: 'Drama',
    apply: (p) => presetText({
      ...p,
      templateId: 'drama-recap',
      clips: p.clips.map((c, i) => ({
        ...c,
        filterId: c.filterId === 'none' ? 'drama-warm' : c.filterId,
        transitionOut: i < p.clips.length - 1 ? { id: 'crossfade', durationMs: 500 } : null,
      })),
    }, 'EPISODE RECAP', 0, safeEnd(p, 3000), 'drama-sub', 0.14, 'slide-down'),
  },
  {
    id: 'ost-fanmv',
    label: 'OST Fan MV',
    blurb: 'Nostalgia grade, lyric captions, slow crossfades.',
    icon: 'musical-notes-outline',
    category: 'Music',
    apply: (p) => presetText({
      ...p,
      templateId: 'ost-fanmv',
      clips: p.clips.map((c, i) => ({
        ...c,
        filterId: 'nostalgia',
        transitionOut: i < p.clips.length - 1 ? { id: 'dissolve', durationMs: 650 } : null,
      })),
    }, '♪ Sound On · OST Edit', 0, safeEnd(p), 'cinematic-minimal', 0.85, 'fade'),
  },
  {
    id: 'idol-cam',
    label: 'Idol Cam',
    blurb: 'Sparkles, zoom pulses, punchy captions.',
    icon: 'star-outline',
    category: 'Music',
    apply: (p) => ({
      ...p,
      templateId: 'idol-cam',
      clips: p.clips.map((c, i) => ({
        ...c,
        filterId: 'pastel',
        effects: Array.from(new Set([...c.effects, 'sparkle'])),
        kenBurns: { from: 1, to: i % 2 ? 1.12 : 1.06 },
        transitionOut: i < p.clips.length - 1 ? { id: 'zoom-in', durationMs: 450 } : null,
      })),
    }),
  },
  {
    id: 'character-intro',
    label: 'Character Introduction',
    blurb: 'Freeze punch, role badge, bold character card.',
    icon: 'person-outline',
    category: 'Drama',
    apply: (p) => presetText({
      ...p,
      templateId: 'character-intro',
      clips: p.clips.map((c, i) => ({
        ...c,
        filterId: 'high-contrast',
        transitionOut: i < p.clips.length - 1 ? { id: 'whip-pan', durationMs: 350 } : null,
      })),
    }, 'CHARACTER NAME · EP.01', 200, safeEnd(p, 3000), 'impact-caption', 0.78, 'slide-left'),
  },
  {
    id: 'villain-intro',
    label: 'Villain Introduction',
    blurb: 'Thriller grade, dark vignette, pulse cuts.',
    icon: 'skull-outline',
    category: 'Drama',
    apply: (p) => presetText({
      ...p,
      templateId: 'villain-intro',
      clips: p.clips.map((c, i) => ({
        ...c,
        filterId: 'thriller',
        effects: Array.from(new Set([...c.effects, 'dark-vignette', 'flicker'])),
        transitionOut: i < p.clips.length - 1 ? { id: 'fade-black', durationMs: 450 } : null,
      })),
    }, 'TRUST NO ONE', 250, safeEnd(p, 3200), 'thriller-title', 0.5, 'blur'),
  },
  {
    id: 'fight-scene',
    label: 'Fight Scene',
    blurb: 'Beat-hit velocity, speed lines, flash impacts.',
    icon: 'flame-outline',
    category: 'Action',
    apply: (p) => ({
      ...p,
      templateId: 'fight-scene',
      clips: p.clips.map((c, i) => ({
        ...c,
        filterId: 'high-contrast',
        effects: Array.from(new Set([...c.effects, 'impact-shake', 'speed-lines'])),
        transitionOut: i < p.clips.length - 1 ? { id: 'flash-cut', durationMs: 280 } : null,
      })),
    }),
  },
  {
    id: 'slowmo-romance',
    label: 'Slow Motion Romance',
    blurb: '0.5× velvet slow-mo, bloom glow, petal drift.',
    icon: 'flower-outline',
    category: 'Drama',
    apply: (p) => ({
      ...p,
      templateId: 'slowmo-romance',
      clips: p.clips.map((c, i) => ({
        ...c,
        speed: 0.5,
        filterId: 'bloom',
        effects: Array.from(new Set([...c.effects, 'petal-drift', 'warm-bloom'])),
        transitionOut: i < p.clips.length - 1 ? { id: 'crossfade', durationMs: 700 } : null,
      })),
    }),
  },
  {
    id: 'emotional-goodbye',
    label: 'Emotional Goodbye',
    blurb: 'Melodrama tone, gentle grain, fade to black.',
    icon: 'rainy-outline',
    category: 'Drama',
    apply: (p) => presetText({
      ...p,
      templateId: 'emotional-goodbye',
      clips: p.clips.map((c, i) => ({
        ...c,
        filterId: 'melodrama',
        effects: Array.from(new Set([...c.effects, 'gentle-grain'])),
        transitionOut: i < p.clips.length - 1 ? { id: 'fade-black', durationMs: 650 } : null,
      })),
    }, '“See you in another life.”', 300, safeEnd(p, 3800), 'soft-romance', 0.85, 'fade'),
  },
  {
    id: 'episode-highlights',
    label: 'Episode Highlights',
    blurb: 'Top moments reel with clean swipe cuts.',
    icon: 'albums-outline',
    category: 'Drama',
    apply: (p) => presetText({
      ...p,
      templateId: 'episode-highlights',
      clips: p.clips.map((c, i) => ({
        ...c,
        filterId: 'cinematic-teal',
        transitionOut: i < p.clips.length - 1 ? { id: 'push-left', durationMs: 420 } : null,
      })),
    }, 'HIGHLIGHTS', 0, safeEnd(p, 2400), 'caption-bold', 0.14, 'slide-up'),
  },
  {
    id: 'cinematic-trailer',
    label: 'Cinematic Trailer',
    blurb: 'Widescreen energy, lens flares, deep contrast.',
    icon: 'videocam-outline',
    category: 'Action',
    apply: (p) => presetText({
      ...p,
      templateId: 'cinematic-trailer',
      clips: p.clips.map((c, i) => ({
        ...c,
        filterId: 'cinematic-teal',
        effects: Array.from(new Set([...c.effects, 'anamorphic-flare'])),
        transitionOut: i < p.clips.length - 1 ? { id: 'fade-black', durationMs: 450 } : null,
      })),
    }, 'THIS SEASON', 0, safeEnd(p, 2800), 'cinematic-minimal', 0.5, 'reveal'),
  },
  {
    id: 'anime-amv',
    label: 'Anime AMV',
    blurb: 'Anime Pop color, strobe beats, motion streaks.',
    icon: 'sparkles-outline',
    category: 'Action',
    apply: (p) => ({
      ...p,
      templateId: 'anime-amv',
      clips: p.clips.map((c, i) => ({
        ...c,
        filterId: 'anime-pop',
        effects: Array.from(new Set([...c.effects, 'motion-streaks'])),
        transitionOut: i < p.clips.length - 1 ? { id: 'zoom-in', durationMs: 360 } : null,
      })),
    }),
  },
  {
    id: 'actor-appreciation',
    label: 'Actor / Idol Appreciation',
    blurb: 'Warm skin look, heart bokeh, fan tribute title.',
    icon: 'ribbon-outline',
    category: 'Music',
    apply: (p) => presetText({
      ...p,
      templateId: 'actor-appreciation',
      clips: p.clips.map((c, i) => ({
        ...c,
        filterId: 'warm-skin',
        effects: Array.from(new Set([...c.effects, 'heart-bokeh'])),
        transitionOut: i < p.clips.length - 1 ? { id: 'light-leak-cut', durationMs: 500 } : null,
      })),
    }, 'ALWAYS ICONIC ✨', 0, safeEnd(p, 3000), 'title', 0.8, 'pop'),
  },
  {
    id: 'before-after',
    label: 'Before & After',
    blurb: 'Split wipe comparison from B&W/retro to full pop.',
    icon: 'git-compare-outline',
    category: 'Social',
    apply: (p) => presetText({
      ...p,
      templateId: 'before-after',
      clips: p.clips.map((c, i) => ({
        ...c,
        filterId: i === 0 ? 'vintage-fade' : 'anime-pop',
        transitionOut: i < p.clips.length - 1 ? { id: 'split-wipe', durationMs: 500 } : null,
      })),
    }, 'BEFORE  →  AFTER', 0, safeEnd(p, 2800), 'stamp', 0.16, 'pop'),
  },
  {
    id: 'dialogue-edit',
    label: 'Dialogue Edit',
    blurb: 'Clean audio pass, retro drama subtitles, soft cuts.',
    icon: 'chatbubbles-outline',
    category: 'Drama',
    apply: (p) => presetText({
      ...p,
      templateId: 'dialogue-edit',
      clips: p.clips.map((c, i) => ({
        ...c,
        muted: false,
        volume: 1,
        filterId: 'soft-contrast',
        transitionOut: i < p.clips.length - 1 ? { id: 'crossfade', durationMs: 300 } : null,
      })),
    }, '“Tell me the truth.”', 200, safeEnd(p, 3400), 'retro-subtitle', 0.86, 'typewriter'),
  },
  {
    id: 'lyric-video',
    label: 'Lyric Video',
    blurb: 'Karaoke captions ready for OST & chorus timing.',
    icon: 'mic-outline',
    category: 'Music',
    apply: (p) => presetText({
      ...p,
      templateId: 'lyric-video',
      clips: p.clips.map((c, i) => ({
        ...c,
        filterId: 'seoul-nights',
        transitionOut: i < p.clips.length - 1 ? { id: 'blur-dissolve', durationMs: 500 } : null,
      })),
    }, 'Stay with me tonight ♪', 0, safeEnd(p, 3500), 'karaoke', 0.82, 'fade'),
  },
  {
    id: 'fan-theory',
    label: 'Fan Theory / Commentary',
    blurb: 'Commentary framing, bold header, clue highlight.',
    icon: 'bulb-outline',
    category: 'Social',
    apply: (p) => presetText({
      ...p,
      templateId: 'fan-theory',
      clips: p.clips.map((c, i) => ({
        ...c,
        filterId: 'cool-shadow',
        transitionOut: i < p.clips.length - 1 ? { id: 'slide-left', durationMs: 400 } : null,
      })),
    }, 'THEORY: DID YOU NOTICE THIS?', 0, safeEnd(p, 3200), 'caption-bold', 0.16, 'slide-up'),
  },
  {
    id: 'meme-edit',
    label: 'Meme Edit',
    blurb: 'Comic zoom punch, top caption bar, fast cut rhythm.',
    icon: 'happy-outline',
    category: 'Social',
    apply: (p) => presetText({
      ...p,
      templateId: 'meme-edit',
      clips: p.clips.map((c, i) => ({
        ...c,
        filterId: 'none',
        transitionOut: i < p.clips.length - 1 ? { id: 'cut', durationMs: 0 } : null,
      })),
    }, 'POV: THE PLOT TWIST HITS', 0, safeEnd(p, 2800), 'impact-caption', 0.18, 'bounce'),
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
