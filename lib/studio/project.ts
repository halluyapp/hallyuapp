/**
 * Hallyu Cut — the StudioProject model and its pure timeline math.
 *
 * One JSON document is the whole edit: clips, overlays, audio, export settings. Every
 * consumer (preview, export engines, Nari Cut, drafts) reads this same structure, and all
 * timing decisions come from the functions below so preview and export can never disagree.
 *
 * Product rules encoded here:
 *   • There is NO duration cap on a cut — length is governed only by the physical limits
 *     (the 100 MB storage ceiling and the member's monthly byte budget), never by an
 *     arbitrary seconds limit.
 *   • Watermark defaults ON, CapCut-style: a corner mark plus an optional branded outro card.
 */

export type StudioRatio = '9:16' | '1:1' | '4:5' | '16:9';

/** Physical ceiling: storage bucket hard limit (migration 17). */
export const HARD_MAX_BYTES = 100 * 1024 * 1024;
/** Bitrate ladder — keeps a long cut inside the ceiling for as long as possible. */
export const BITRATE_BPS: Record<'720p' | '1080p', number> = { '720p': 2_500_000, '1080p': 4_500_000 };
export const AUDIO_BITRATE_BPS = 128_000;

export const SPEEDS = [0.25, 0.5, 0.75, 1, 1.5, 2, 3, 4] as const;

export interface GradeParams {
  /** -100..100 */
  exposure: number;
  contrast: number;
  saturation: number;
  /** -100 (cool) .. 100 (warm) */
  temperature: number;
  tint: number;
  /** 0..100 */
  vignette: number;
  grain: number;
  /** 0..100 lifted blacks / milky film look */
  fade: number;
}

export const NEUTRAL_GRADE: GradeParams = {
  exposure: 0,
  contrast: 0,
  saturation: 0,
  temperature: 0,
  tint: 0,
  vignette: 0,
  grain: 0,
  fade: 0,
};

export interface ClipModel {
  id: string;
  /** Local file URI (native) or blob:/http URL (web) — never uploaded raw. */
  uri: string;
  /** Still image presented as a Ken Burns slide (gallery photos). */
  still?: boolean;
  sourceDurationMs: number;
  /** Trim window inside the source. */
  inMs: number;
  outMs: number;
  /** 0.25–4×. */
  speed: number;
  /** 0..1 of source audio. */
  volume: number;
  muted: boolean;
  /** Preset id from the filter catalog, or 'none'. */
  filterId: string;
  /** Manual grade — overrides preset sliders when present. */
  grade: GradeParams | null;
  /** Effect ids active across this clip. */
  effects: string[];
  rotate: 0 | 90 | 180 | 270;
  flipH: boolean;
  flipV: boolean;
  /** Ken Burns zoom, timeline-normalized: start/end scale (1 = fit). */
  kenBurns: { from: number; to: number } | null;
  /** Transition INTO the next clip (null/undefined = hard cut). */
  transitionOut: { id: string; durationMs: number } | null;
  /** Chroma key (green/blue screen) — rendered by the native engine; preview best-effort. */
  chromaKey?: { on: boolean; color: string; tolerance: number } | null;
}

export type KeyframeEase = 'linear' | 'smooth' | 'snap';

export interface OverlayKeyframe {
  /** Absolute ms from project start. */
  atMs: number;
  /** Interpolation INTO this keyframe. */
  ease?: KeyframeEase;
  x?: number;
  y?: number;
  scale?: number;
  rotation?: number;
  opacity?: number;
}

export interface OverlayStyle {
  color: string;
  fontSize: number;
  weight: '400' | '500' | '600' | '700' | '800';
  stroke?: string;
  strokeWidth?: number;
  shadow?: boolean;
  italic?: boolean;
  boxColor?: string | null;
  align: 'left' | 'center' | 'right';
}

export interface OverlayModel {
  id: string;
  kind: 'text' | 'sticker';
  /** Timeline window. */
  startMs: number;
  endMs: number;
  /** Normalized canvas coords (0..1, center anchor). */
  x: number;
  y: number;
  scale: number;
  rotation: number;
  opacity: number;
  text?: string;
  emoji?: string;
  style?: OverlayStyle;
  entrance?: { type: string; durationMs: number } | null;
  exit?: { type: string; durationMs: number } | null;
  keyframes?: OverlayKeyframe[];
  /** Sticker loop animation id. */
  loop?: string | null;
}

export interface AudioTrackModel {
  id: string;
  kind: 'music' | 'voice' | 'sfx';
  uri: string;
  label: string;
  startMs: number;
  sourceDurationMs: number;
  /** Span of the source used, starting at 0. */
  durationMs: number;
  volume: number;
  fadeInMs: number;
  fadeOutMs: number;
  loop: boolean;
}

export interface StudioProject {
  v: 1;
  /** Cut name shown in the editor header ("Untitled Cut" by default). */
  name?: string;
  ratio: StudioRatio;
  quality: '720p' | '1080p';
  fps: 30;
  /** CapCut-style: burned corner mark during playback. */
  watermark: boolean;
  /** Branded outro card at the end. */
  outro: boolean;
  clips: ClipModel[];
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
    v: 1,
    ratio: '9:16',
    quality: '1080p',
    fps: 30,
    watermark: true,
    outro: true,
    clips: [],
    overlays: [],
    audio: [],
    createdAt: now,
    updatedAt: now,
  };
}

/** Output pixel size for a ratio/quality pair. Master canvas is always portrait-based. */
export function canvasSize(project: StudioProject): { width: number; height: number } {
  const long = project.quality === '720p' ? 1280 : 1920;
  switch (project.ratio) {
    case '9:16':
      return { width: Math.round((long * 9) / 16), height: long };
    case '1:1':
      return { width: long, height: long };
    case '4:5':
      return { width: Math.round((long * 4) / 5), height: long };
    case '16:9':
      return { width: long, height: Math.round((long * 9) / 16) };
  }
}

/** Playback duration of one clip after its speed multiplier. */
export function clipDurationMs(clip: ClipModel): number {
  return Math.max(1, Math.round((clip.outMs - clip.inMs) / clip.speed));
}

export interface TimelineWindow {
  index: number;
  clip: ClipModel;
  /** Timeline ms where this clip's playback starts (transition overlaps pull it earlier). */
  startMs: number;
  durationMs: number;
  /** Transition INTO this clip from the previous one, if any. */
  transitionIn: { id: string; durationMs: number } | null;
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
  let prevTransition: { id: string; durationMs: number } | null = null;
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

/** Source time (ms) a clip should show at a given timeline position. */
export function sourceTimeAt(clip: ClipModel, elapsedInClipMs: number): number {
  return Math.min(clip.outMs, clip.inMs + elapsedInClipMs * clip.speed);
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
    if (clip.outMs - clip.inMs < 200) issues.push({ level: 'error', message: `Clip ${i + 1} is too short after trimming.` });
    if (clip.outMs > clip.sourceDurationMs + 50) issues.push({ level: 'error', message: `Clip ${i + 1} trims past its end.` });
    if (!(SPEEDS as readonly number[]).includes(clip.speed)) issues.push({ level: 'error', message: `Clip ${i + 1} has an unsupported speed.` });
    if (clip.transitionOut && clip.transitionOut.durationMs > 0) {
      const cap = Math.floor(clipDurationMs(clip) * 0.4);
      if (clip.transitionOut.durationMs > cap) {
        issues.push({ level: 'warn', message: `Transition after clip ${i + 1} shortens to fit.` });
      }
    }
  }
  const { totalMs } = buildTimeline(project);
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

/**
 * Estimate the exported file size from the timeline length and quality ladder.
 * This — not a seconds cap — is what bounds a cut.
 */
export function estimateExportBytes(project: StudioProject): BudgetReport {
  const seconds = totalDurationMs(project) / 1000;
  const video = BITRATE_BPS[project.quality] * seconds;
  const audio = AUDIO_BITRATE_BPS * seconds;
  const estimatedBytes = Math.round((video + audio) / 8);
  return {
    estimatedBytes,
    limitBytes: HARD_MAX_BYTES,
    ok: estimatedBytes <= HARD_MAX_BYTES,
    nearLimit: estimatedBytes > HARD_MAX_BYTES * 0.9,
  };
}

/** Human duration, m:ss (or h:mm:ss for long cuts — no cap, remember). */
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
