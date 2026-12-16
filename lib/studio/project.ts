/**
 * Hallyu Cut — StudioProject v2 model & deterministic timeline math.
 *
 * One serialisable JSON document is the entire edit: clips, overlays, captions,
 * audio tracks, canvas background, masks, keyframes, template provenance, and
 * Nari action history. Preview, timeline, export engines, and drafts all consume
 * these exact pure functions so preview and export never disagree.
 */

import type { BlendMode, MaskShape, SpeedPoint } from './registry';

export type StudioRatio = '9:16' | '1:1' | '4:5' | '16:9' | '2.35:1';

/** Physical ceiling: storage bucket hard limit (migration 17). */
export const HARD_MAX_BYTES = 100 * 1024 * 1024;
/** Bitrate ladder — keeps a long cut inside the ceiling for as long as possible. */
export const BITRATE_BPS: Record<'720p' | '1080p', number> = { '720p': 2_500_000, '1080p': 4_500_000 };
export const AUDIO_BITRATE_BPS = 128_000;

export const MIN_CLIP_SPEED = 0.1;
export const MAX_CLIP_SPEED = 10;
export const MIN_SPEED = MIN_CLIP_SPEED;
export const MAX_SPEED = MAX_CLIP_SPEED;
export const SPEEDS = [0.1, 0.25, 0.5, 0.75, 1, 1.5, 2, 3, 4, 6, 8, 10] as const;

export type HslChannel = 'red' | 'orange' | 'yellow' | 'green' | 'aqua' | 'blue' | 'purple' | 'magenta';

export const HSL_CHANNELS: { id: HslChannel; label: string; hueCenter: number; swatch: string }[] = [
  { id: 'red', label: 'Red', hueCenter: 0, swatch: '#EF4444' },
  { id: 'orange', label: 'Orange', hueCenter: 30, swatch: '#F97316' },
  { id: 'yellow', label: 'Yellow', hueCenter: 58, swatch: '#EAB308' },
  { id: 'green', label: 'Green', hueCenter: 120, swatch: '#22C55E' },
  { id: 'aqua', label: 'Aqua', hueCenter: 180, swatch: '#06B6D4' },
  { id: 'blue', label: 'Blue', hueCenter: 225, swatch: '#3B82F6' },
  { id: 'purple', label: 'Purple', hueCenter: 275, swatch: '#A855F7' },
  { id: 'magenta', label: 'Magenta', hueCenter: 320, swatch: '#EC4899' },
];

export interface HslChannelAdjust {
  /** -100..100 */
  h: number;
  /** -100..100 */
  s: number;
  /** -100..100 */
  l: number;
}

export interface GradeParams {
  /** -100..100 */
  exposure: number;
  /** -100..100 */
  brightness?: number;
  contrast: number;
  saturation: number;
  /** -100 (cool) .. 100 (warm) */
  temperature: number;
  tint: number;
  /** -100..100 */
  highlights?: number;
  shadows?: number;
  whites?: number;
  blacks?: number;
  /** 0..100 */
  sharpen?: number;
  /** 0..100 */
  vignette: number;
  grain: number;
  /** 0..100 lifted blacks / milky film look */
  fade: number;
  /** -180..180 optional hue rotation */
  hslShift?: number;
  /** Optional 8-channel selective HSL grading. */
  hsl?: Partial<Record<HslChannel, HslChannelAdjust>>;
}

export const NEUTRAL_GRADE: GradeParams = {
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
};

export interface ClipCrop {
  /** Normalized 0..1 sub-rect of the source frame. */
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface ClipMask {
  shape: MaskShape;
  /** Normalized center (0..1). */
  x: number;
  y: number;
  /** Normalized width & height (0..1). */
  w: number;
  h: number;
  /** Degrees */
  rotation: number;
  /** Softness 0..100 */
  feather: number;
  invert: boolean;
}

export type ClipFitMode = 'cover' | 'contain' | 'fill';

export interface ClipModel {
  id: string;
  /** Local file URI (native) or blob:/http URL (web). */
  uri: string;
  label?: string;
  /** Still image presented as a slide / Ken Burns frame. */
  still?: boolean;
  /** Flagged if local file or blob URL becomes unreachable and needs relink. */
  missing?: boolean;
  sourceDurationMs: number;
  /** Trim window inside the source. */
  inMs: number;
  outMs: number;
  /** Cumulative source slip offset (ms) recorded during Slip edits. */
  slipOffsetMs?: number;
  /** 0.1–10× constant speed multiplier. */
  speed: number;
  /** Optional velocity speed-ramp curve across the source window. */
  speedRamp?: { presetId: string; points: SpeedPoint[] } | null;
  reverse?: boolean;
  preservePitch?: boolean;
  /** 0..2 (0%..200%) of source audio gain. */
  volume: number;
  muted: boolean;
  /** Preset id from the filter catalog, or 'none'. */
  filterId: string;
  /** Filter preset blend intensity (0..1, default 1). */
  filterIntensity?: number;
  /** Manual grade — overrides preset sliders when present. */
  grade: GradeParams | null;
  /** Effect ids active across this clip. */
  effects: string[];
  /** Per-effect adjustable parameter values (e.g. intensity, speed). */
  effectParams?: Record<string, Record<string, number>>;
  rotate: 0 | 90 | 180 | 270;
  flipH: boolean;
  flipV: boolean;
  fitMode?: ClipFitMode;
  crop?: ClipCrop | null;
  /** Normalized pan (-0.5..0.5) & zoom scale (0.25..3) on stage. */
  tx?: number;
  ty?: number;
  scale?: number;
  opacity?: number;
  fadeInMs?: number;
  fadeOutMs?: number;
  /** Ken Burns zoom, timeline-normalized: start/end scale (1 = fit). */
  kenBurns: { from: number; to: number } | null;
  /** Transition INTO the next clip (null/undefined = hard cut). */
  transitionOut: { id: string; durationMs: number; intensity?: number } | null;
  mask?: ClipMask | null;
  blendMode?: BlendMode;
  /** Chroma key (green/blue screen). */
  chromaKey?: { on: boolean; color: string; tolerance: number; edgeSoftness?: number; spill?: number } | null;
  spin?: number;
  keyframes?: ClipKeyframe[];
}

export interface ClipKeyframe {
  /** Ms from the start of the clip's playback window (timeline time, after speed). */
  atMs: number;
  ease?: KeyframeEase;
  tx?: number;
  ty?: number;
  scale?: number;
  spin?: number;
  opacity?: number;
}

export type KeyframeEase = 'linear' | 'ease-in' | 'ease-out' | 'smooth' | 'snap' | 'bezier';

export interface OverlayKeyframe {
  /** Absolute ms from project start. */
  atMs: number;
  /** Interpolation INTO this keyframe. */
  ease?: KeyframeEase;
  /** Cubic bezier control points [p1x, p1y, p2x, p2y] when ease === 'bezier'. */
  cubic?: [number, number, number, number];
  x?: number;
  y?: number;
  scale?: number;
  rotation?: number;
  opacity?: number;
  filterIntensity?: number;
  blur?: number;
  audioVolume?: number;
}

export interface OverlayStyle {
  color: string;
  fontSize: number;
  weight: '400' | '500' | '600' | '700' | '800';
  fontFamily?: string;
  gradientTo?: string;
  stroke?: string;
  strokeWidth?: number;
  shadow?: boolean;
  italic?: boolean;
  boxColor?: string | null;
  padding?: number;
  letterSpacing?: number;
  lineHeight?: number;
  maxWidth?: number;
  align: 'left' | 'center' | 'right';
}

export interface CaptionWord {
  word: string;
  startMs: number;
  endMs: number;
}

export type OverlayKind = 'text' | 'sticker' | 'image' | 'video' | 'shape' | 'caption';
export type ShapeKind = 'rect' | 'circle' | 'pill' | 'arrow' | 'bubble' | 'frame';
export type PipLayoutMode = 'free' | 'pip-tr' | 'pip-tl' | 'pip-br' | 'pip-bl' | 'split-h' | 'split-v';

export interface OverlayModel {
  id: string;
  kind: OverlayKind;
  /** Timeline window. */
  startMs: number;
  endMs: number;
  /** Normalized canvas coords (0..1, center anchor). */
  x: number;
  y: number;
  scale: number;
  rotation: number;
  opacity: number;
  layer?: number;
  hidden?: boolean;
  locked?: boolean;
  text?: string;
  emoji?: string;
  /** Media overlay URI (image or video PiP/split-screen). */
  uri?: string;
  sourceInMs?: number;
  sourceDurationMs?: number;
  layoutMode?: PipLayoutMode;
  /** Graphic shape kind & appearance. */
  shape?: ShapeKind;
  shapeColor?: string;
  shapeBorder?: string;
  /** Caption speaker label & per-word karaoke timings. */
  speaker?: string;
  words?: CaptionWord[];
  style?: OverlayStyle;
  entrance?: { type: string; durationMs: number } | null;
  exit?: { type: string; durationMs: number } | null;
  keyframes?: OverlayKeyframe[];
  /** Sticker loop animation id. */
  loop?: string | null;
}

export type VoiceEffectId =
  | 'none'
  | 'warm'
  | 'bright'
  | 'deep'
  | 'chipmunk'
  | 'robot'
  | 'radio'
  | 'echo'
  | 'megaphone'
  | 'studio';

export interface AudioVolumeKeyframe {
  atMs: number;
  /** 0..2 linear gain multiplier */
  volume: number;
  ease?: KeyframeEase;
}

export interface AudioTrackModel {
  id: string;
  kind: 'music' | 'voice' | 'sfx';
  uri: string;
  label: string;
  startMs: number;
  /** Trim offset inside audio source (ms). */
  inMs?: number;
  sourceDurationMs: number;
  /** Span of audio placed on the timeline (ms). */
  durationMs: number;
  /** 0..2 (0%..200%) volume multiplier. */
  volume: number;
  muted?: boolean;
  fadeInMs: number;
  fadeOutMs: number;
  loop: boolean;
  /** Reduce music volume when voiceover/dialogue plays. */
  ducking?: boolean;
  /** Audio speed multiplier (0.25..4). */
  speed?: number;
  /** Pitch shift multiplier (0.5..2), best-effort per engine. */
  pitch?: number;
  /** Voice filter preset applied to voice/SFX tracks. */
  voiceEffect?: VoiceEffectId;
  /** 0..100 noise reduction strength. */
  noiseReduction?: number;
  /** 0..100 vocal isolation strength. */
  voiceIsolation?: number;
  volumeKeyframes?: AudioVolumeKeyframe[];
  sfxCategory?: string;
  beatMarkersMs?: number[];
  manualBeatMarkersMs?: number[];
  sourceAttrib?: string;
}

export interface CanvasBackground {
  type: 'solid' | 'gradient' | 'blur' | 'image';
  color?: string;
  color2?: string;
  angle?: number;
  uri?: string;
}

export interface TimelineEffectModel {
  id: string;
  effectId: string;
  /** Timeline placement start/end (ms from 0:00). */
  startMs: number;
  endMs: number;
  /** Per-effect intensity / speed overrides. */
  params?: Record<string, number>;
  layer?: number;
  hidden?: boolean;
  locked?: boolean;
}

export interface TrackSettings {
  lockedTracks?: ('video' | 'fx' | 'overlay' | 'audio')[];
  mutedTracks?: ('video' | 'audio')[];
  hiddenTracks?: ('overlay' | 'fx')[];
}

export interface MediaAssetRef {
  id: string;
  uri: string;
  name?: string;
  still?: boolean;
  durationMs?: number;
  missing?: boolean;
}

export interface HallyuMeta {
  world?: string;
  dramaTitle?: string;
  season?: string;
  episode?: string;
  character?: string;
  captionDraft?: string;
}

export interface NariActionLogEntry {
  id: string;
  at: number;
  prompt: string;
  mode: 'review' | 'autopilot';
  summary: string;
  analysisMode: 'multimodal' | 'metadata_only';
  status: 'applied' | 'undone' | 'cancelled' | 'error';
}

export interface ExportSettings {
  resolution: '720p' | '1080p' | '2k' | '4k';
  fps: 24 | 25 | 30 | 50 | 60;
  bitrateBps?: number;
  codec?: 'h264' | 'hevc';
}

export interface StudioProject {
  /** Schema version (1 = legacy, 2 = full Hallyu Cut). */
  v: 1 | 2;
  id?: string;
  name?: string;
  ratio: StudioRatio;
  quality: '720p' | '1080p';
  fps: 24 | 30 | 60;
  exportSettings?: ExportSettings;
  /** Optional Hallyu corner mark — off by default for general projects (§23). */
  watermark: boolean;
  /** Optional branded outro card — off by default unless user enables it. */
  outro: boolean;
  templateId?: string | null;
  previewQuality?: 'full' | 'proxy';
  background?: CanvasBackground;
  tracks?: TrackSettings;
  mediaPool?: MediaAssetRef[];
  hallyuMeta?: HallyuMeta | null;
  nariHistory?: NariActionLogEntry[];
  clips: ClipModel[];
  timelineEffects?: TimelineEffectModel[];
  overlays: OverlayModel[];
  audio: AudioTrackModel[];
  createdAt: number;
  updatedAt: number;
}

export function uid(prefix = 'c'): string {
  return `${prefix}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
}

export function emptyProject(): StudioProject {
  const now = Date.now();
  return {
    v: 2,
    id: uid('proj'),
    name: 'Untitled Cut',
    ratio: '9:16',
    quality: '1080p',
    fps: 30,
    watermark: false,
    outro: false,
    templateId: null,
    previewQuality: 'full',
    background: { type: 'solid', color: '#000000' },
    tracks: { lockedTracks: [], mutedTracks: [], hiddenTracks: [] },
    mediaPool: [],
    hallyuMeta: null,
    nariHistory: [],
    clips: [],
    timelineEffects: [],
    overlays: [],
    audio: [],
    createdAt: now,
    updatedAt: now,
  };
}

/** Upgrade v1 or partial draft JSON safely into a complete StudioProject v2. */
export function migrateProject(raw: unknown): StudioProject {
  if (!raw || typeof raw !== 'object') return emptyProject();
  const src = raw as Partial<StudioProject>;
  const base = emptyProject();
  const clips: ClipModel[] = Array.isArray(src.clips)
    ? src.clips.map((c) => ({
        ...c,
        speed: Number.isFinite(c.speed) && c.speed > 0 ? Math.min(MAX_CLIP_SPEED, Math.max(MIN_CLIP_SPEED, c.speed)) : 1,
        volume: Number.isFinite(c.volume) ? Math.min(2, Math.max(0, c.volume)) : 1,
        muted: Boolean(c.muted),
        filterId: typeof c.filterId === 'string' ? c.filterId : 'none',
        filterIntensity: Number.isFinite(c.filterIntensity) ? Math.max(0, Math.min(1, Number(c.filterIntensity))) : 1,
        grade: c.grade ? { ...NEUTRAL_GRADE, ...c.grade } : null,
        effects: Array.isArray(c.effects) ? [...c.effects] : [],
        rotate: c.rotate === 90 || c.rotate === 180 || c.rotate === 270 ? c.rotate : 0,
        flipH: Boolean(c.flipH),
        flipV: Boolean(c.flipV),
        fitMode: c.fitMode ?? 'cover',
        opacity: c.opacity ?? 1,
        kenBurns: c.kenBurns ?? null,
        transitionOut: c.transitionOut ?? null,
      }))
    : [];

  const overlays: OverlayModel[] = Array.isArray(src.overlays)
    ? src.overlays.map((o) => ({
        ...o,
        kind: o.kind ?? 'text',
        opacity: o.opacity ?? 1,
        scale: o.scale ?? 1,
        rotation: o.rotation ?? 0,
      }))
    : [];

  const audio: AudioTrackModel[] = Array.isArray(src.audio)
    ? src.audio.map((a) => ({
        ...a,
        inMs: a.inMs ?? 0,
        volume: Number.isFinite(a.volume) ? Math.min(2, Math.max(0, a.volume)) : 0.75,
        fadeInMs: a.fadeInMs ?? 0,
        fadeOutMs: a.fadeOutMs ?? 0,
        loop: Boolean(a.loop),
      }))
    : [];

  const timelineEffects: TimelineEffectModel[] = Array.isArray(src.timelineEffects)
    ? src.timelineEffects
        .filter((fx) => fx && typeof fx.effectId === 'string' && fx.effectId.trim().length > 0)
        .map((fx) => {
          const startMs = Math.max(0, Math.round(Number(fx.startMs) || 0));
          const endMs = Math.max(startMs + 200, Math.round(Number(fx.endMs) || startMs + 2000));
          return {
            id: typeof fx.id === 'string' && fx.id ? fx.id : uid('tfx'),
            effectId: fx.effectId,
            startMs,
            endMs,
            params: fx.params && typeof fx.params === 'object' ? { ...fx.params } : undefined,
            layer: typeof fx.layer === 'number' ? fx.layer : undefined,
            hidden: Boolean(fx.hidden),
            locked: Boolean(fx.locked),
          };
        })
    : [];

  return {
    ...base,
    ...src,
    v: 2,
    id: src.id || base.id,
    name: src.name || 'Untitled Cut',
    ratio:
      src.ratio === '1:1' || src.ratio === '4:5' || src.ratio === '16:9' || src.ratio === '2.35:1'
        ? src.ratio
        : '9:16',
    quality: src.quality === '720p' ? '720p' : '1080p',
    fps: src.fps === 24 || src.fps === 60 ? src.fps : 30,
    // Preserve explicit legacy watermark/outro values on existing v1 projects
    watermark: typeof src.watermark === 'boolean' ? src.watermark : false,
    outro: typeof src.outro === 'boolean' ? src.outro : false,
    background: src.background ?? base.background,
    tracks: {
      lockedTracks: src.tracks?.lockedTracks ?? [],
      mutedTracks: src.tracks?.mutedTracks ?? [],
      hiddenTracks: src.tracks?.hiddenTracks ?? [],
    },
    mediaPool: Array.isArray(src.mediaPool) ? src.mediaPool : [],
    nariHistory: Array.isArray(src.nariHistory) ? src.nariHistory : [],
    clips,
    timelineEffects,
    overlays,
    audio,
    createdAt: src.createdAt ?? base.createdAt,
    updatedAt: src.updatedAt ?? base.updatedAt,
  };
}

/** Output pixel size for a ratio/quality pair (even dimensions for hardware codecs). */
export function canvasSize(project: StudioProject): { width: number; height: number } {
  const long =
    project.exportSettings?.resolution === '4k'
      ? 3840
      : project.exportSettings?.resolution === '2k'
        ? 2560
        : project.quality === '720p'
          ? 1280
          : 1920;
  const even = (v: number) => Math.max(2, Math.round(v / 2) * 2);
  switch (project.ratio) {
    case '9:16':
      return { width: even((long * 9) / 16), height: even(long) };
    case '1:1':
      return { width: even(long), height: even(long) };
    case '4:5':
      return { width: even((long * 4) / 5), height: even(long) };
    case '16:9':
      return { width: even(long), height: even((long * 9) / 16) };
    case '2.35:1':
      return { width: even(long), height: even(long / 2.35) };
  }
}

/* ── Speed curves & clip duration ────────────────────────────────────────── */

function sampleCurveSpeed(points: SpeedPoint[], u: number): number {
  if (points.length === 0) return 1;
  const sorted = [...points].sort((a, b) => a.t - b.t);
  const clampSpd = (v: number) => Math.min(MAX_CLIP_SPEED, Math.max(MIN_CLIP_SPEED, v));
  if (u <= sorted[0]!.t) return clampSpd(sorted[0]!.speed);
  if (u >= sorted[sorted.length - 1]!.t) return clampSpd(sorted[sorted.length - 1]!.speed);
  for (let i = 0; i < sorted.length - 1; i++) {
    const a = sorted[i]!;
    const b = sorted[i + 1]!;
    if (u >= a.t && u <= b.t) {
      const span = Math.max(1e-6, b.t - a.t);
      const frac = (u - a.t) / span;
      return clampSpd(a.speed + (b.speed - a.speed) * frac);
    }
  }
  return 1;
}

const RAMP_STEPS = 32;

export function effectiveSpeedAt(clip: ClipModel, normalizedProgress: number): number {
  const pts = clip.speedRamp?.points;
  if (!pts || pts.length < 2) return clip.speed;
  const u = Math.max(0, Math.min(1, normalizedProgress));
  return sampleCurveSpeed(pts, u);
}

export function instantRateAt(clip: ClipModel, elapsedInClipMs: number): number {
  const dur = clipDurationMs(clip);
  if (dur <= 0) return clip.speed;
  const u = Math.max(0, Math.min(1, elapsedInClipMs / dur));
  return effectiveSpeedAt(clip, u);
}

/** Playback duration of one clip after constant speed or velocity speed-ramp integration. */
export function clipDurationMs(clip: ClipModel): number {
  const sourceSpan = Math.max(1, clip.outMs - clip.inMs);
  const pts = clip.speedRamp?.points;
  if (!pts || pts.length < 2) {
    return Math.max(1, Math.round(sourceSpan / Math.min(MAX_CLIP_SPEED, Math.max(MIN_CLIP_SPEED, clip.speed))));
  }
  const du = 1 / RAMP_STEPS;
  let total = 0;
  for (let i = 0; i < RAMP_STEPS; i++) {
    const s = sampleCurveSpeed(pts, (i + 0.5) * du);
    total += (sourceSpan * du) / s;
  }
  return Math.max(1, Math.round(total));
}

export interface TimelineWindow {
  index: number;
  clip: ClipModel;
  /** Timeline ms where this clip's playback starts (transition overlaps pull it earlier). */
  startMs: number;
  durationMs: number;
  /** Transition INTO this clip from the previous one, if any. */
  transitionIn: { id: string; durationMs: number; intensity?: number } | null;
}

export interface Timeline {
  windows: TimelineWindow[];
  totalMs: number;
}

/**
 * Lay the clips out on the timeline. A transition of T ms overlaps the two clips:
 * clip B starts T ms before clip A would have ended, and both play during the overlap.
 */
export function buildTimeline(project: StudioProject): Timeline {
  const windows: TimelineWindow[] = [];
  let cursor = 0;
  let prevTransition: { id: string; durationMs: number; intensity?: number } | null = null;
  project.clips.forEach((clip, index) => {
    const durationMs = clipDurationMs(clip);
    const overlap = prevTransition ? Math.min(prevTransition.durationMs, Math.floor(durationMs * 0.4)) : 0;
    const startMs = index === 0 ? 0 : Math.max(0, cursor - overlap);
    windows.push({ index, clip, startMs, durationMs, transitionIn: prevTransition });
    cursor = startMs + durationMs;
    prevTransition = clip.transitionOut && clip.transitionOut.durationMs > 0 ? clip.transitionOut : null;
  });
  return { windows, totalMs: cursor };
}

export function totalDurationMs(project: StudioProject): number {
  return buildTimeline(project).totalMs;
}

/** Source time (ms) a clip should show at a given timeline offset within the clip. */
export function sourceTimeAt(clip: ClipModel, elapsedInClipMs: number): number {
  const sourceSpan = Math.max(1, clip.outMs - clip.inMs);
  const pts = clip.speedRamp?.points;
  let forwardOffset = 0;

  if (!pts || pts.length < 2) {
    const spd = Math.min(MAX_CLIP_SPEED, Math.max(MIN_CLIP_SPEED, clip.speed));
    forwardOffset = Math.min(sourceSpan, Math.max(0, elapsedInClipMs * spd));
  } else {
    const du = 1 / RAMP_STEPS;
    let remaining = Math.max(0, elapsedInClipMs);
    let srcProgress = 0;
    for (let i = 0; i < RAMP_STEPS; i++) {
      const s = sampleCurveSpeed(pts, (i + 0.5) * du);
      const stepOutMs = (sourceSpan * du) / s;
      if (remaining <= stepOutMs) {
        srcProgress += du * (remaining / stepOutMs);
        remaining = 0;
        break;
      }
      remaining -= stepOutMs;
      srcProgress += du;
    }
    if (remaining > 0) srcProgress = 1;
    forwardOffset = Math.min(sourceSpan, Math.max(0, srcProgress * sourceSpan));
  }

  return clip.reverse
    ? Math.max(clip.inMs, clip.outMs - forwardOffset)
    : Math.min(clip.outMs, clip.inMs + forwardOffset);
}

/** Convert a source timestamp inside `clip` back to elapsed playback ms. */
export function timelineMsForSourceTime(clip: ClipModel, sourceMs: number): number {
  const clamped = Math.min(clip.outMs, Math.max(clip.inMs, sourceMs));
  const targetRatio = (clamped - clip.inMs) / Math.max(1, clip.outMs - clip.inMs);
  const pts = clip.speedRamp?.points;
  if (!pts || pts.length < 2) {
    return (clamped - clip.inMs) / Math.min(MAX_CLIP_SPEED, Math.max(MIN_CLIP_SPEED, clip.speed));
  }
  const sourceSpan = Math.max(1, clip.outMs - clip.inMs);
  const du = 1 / RAMP_STEPS;
  let outMs = 0;
  for (let i = 0; i < RAMP_STEPS; i++) {
    const startU = i * du;
    const endU = (i + 1) * du;
    const s = sampleCurveSpeed(pts, (i + 0.5) * du);
    if (targetRatio <= endU) {
      outMs += (sourceSpan * Math.max(0, targetRatio - startU)) / s;
      break;
    }
    outMs += (sourceSpan * du) / s;
  }
  return outMs;
}

export interface ProjectIssue {
  level: 'error' | 'warn';
  message: string;
}

/**
 * Validate a project. Note what is deliberately absent: any maximum duration.
 * A cut can be as long as the member's budget and the 100 MB ceiling allow.
 */
export function validateProject(project: StudioProject): ProjectIssue[] {
  const issues: ProjectIssue[] = [];
  if (project.clips.length === 0) issues.push({ level: 'error', message: 'Add at least one clip.' });
  for (const [i, clip] of project.clips.entries()) {
    if (clip.missing) issues.push({ level: 'error', message: `Clip ${i + 1} source media is missing — relink it before exporting.` });
    if (clip.outMs - clip.inMs < 200) issues.push({ level: 'error', message: `Clip ${i + 1} is too short after trimming.` });
    if (clip.outMs > clip.sourceDurationMs + 50) issues.push({ level: 'error', message: `Clip ${i + 1} trims past its end.` });
    if (!clip.speedRamp && (!Number.isFinite(clip.speed) || clip.speed < MIN_CLIP_SPEED || clip.speed > MAX_CLIP_SPEED)) {
      issues.push({ level: 'error', message: `Clip ${i + 1} has an unsupported speed.` });
    }
    if (clip.transitionOut && clip.transitionOut.durationMs > 0) {
      const cap = Math.floor(clipDurationMs(clip) * 0.4);
      if (clip.transitionOut.durationMs > cap) {
        issues.push({ level: 'warn', message: `Transition after clip ${i + 1} shortens to fit.` });
      }
    }
  }
  const { totalMs } = buildTimeline(project);
  for (const fx of project.timelineEffects ?? []) {
    if (fx.endMs <= fx.startMs) issues.push({ level: 'error', message: 'A timeline effect has no active duration.' });
    if (fx.startMs < 0 || fx.endMs > totalMs + 50) issues.push({ level: 'warn', message: 'A timeline effect extends past the end of the cut.' });
  }
  for (const o of project.overlays) {
    if (o.endMs <= o.startMs) issues.push({ level: 'error', message: 'An overlay has no time on screen.' });
    if (o.startMs < 0 || o.endMs > totalMs + 50) issues.push({ level: 'warn', message: 'An overlay runs past the end of the cut.' });
  }
  for (const t of project.audio) {
    if (t.startMs < 0 || (t.startMs + t.durationMs > totalMs + 50 && !t.loop)) {
      issues.push({ level: 'warn', message: `“${t.label}” runs past the end of the cut.` });
    }
  }
  return issues;
}

export interface BudgetReport {
  estimatedBytes: number;
  limitBytes: number;
  ok: boolean;
  /** True when the estimate lands above 90% of the ceiling. */
  nearLimit: boolean;
}

export function estimateExportBytes(project: StudioProject): BudgetReport {
  const seconds = totalDurationMs(project) / 1000;
  const videoBps = project.exportSettings?.bitrateBps ?? BITRATE_BPS[project.quality];
  const video = videoBps * seconds;
  const audio = AUDIO_BITRATE_BPS * seconds;
  const estimatedBytes = Math.round((video + audio) / 8);
  return {
    estimatedBytes,
    limitBytes: HARD_MAX_BYTES,
    ok: estimatedBytes <= HARD_MAX_BYTES,
    nearLimit: estimatedBytes > HARD_MAX_BYTES * 0.9,
  };
}

/** Human duration, m:ss (or h:mm:ss for long cuts). */
export function formatDuration(ms: number): string {
  const total = Math.max(0, Math.round(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const mm = h > 0 ? String(m).padStart(2, '0') : String(m);
  return `${h > 0 ? `${h}:` : ''}${mm}:${String(s).padStart(2, '0')}`;
}

export function cloneProject(p: StudioProject): StudioProject {
  return JSON.parse(JSON.stringify(p)) as StudioProject;
}

export function touch(p: StudioProject): StudioProject {
  return { ...p, updatedAt: Date.now() };
}
