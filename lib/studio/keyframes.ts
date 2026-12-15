/**
 * Hallyu Cut — Pure Keyframe, Cubic Bezier, Motion Path & Envelope Solver.
 *
 * Consumed identically by `drawFrame` (export + Web canvas preview), Reanimated UI
 * motion previews, InspectorSheet, and `StudioEngine` so preview, editing controls,
 * and final exported frames stay mathematically deterministic.
 */

import type { AudioTrackModel, KeyframeEase, OverlayKeyframe, OverlayModel } from './project';

export interface OverlayState {
  x: number;
  y: number;
  scale: number;
  rotation: number;
  opacity: number;
  reveal: number | null;
  blurPx: number;
  filterIntensity: number;
}

const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
const easeIn = (t: number): number => t * t * t;
const easeOut = (t: number): number => 1 - Math.pow(1 - t, 3);
const easeInOut = (t: number): number => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);

const sampleBezierCoord = (u: number, p1: number, p2: number): number => {
  const inv = 1 - u;
  return 3 * inv * inv * u * p1 + 3 * inv * u * u * p2 + u * u * u;
};

const sampleBezierDeriv = (u: number, p1: number, p2: number): number => {
  const inv = 1 - u;
  return 3 * inv * inv * p1 + 6 * inv * u * (p2 - p1) + 3 * u * u * (1 - p2);
};

/** Evaluate a CSS-style cubic-bezier(p1x, p1y, p2x, p2y) curve at normalized x in [0, 1]. */
export function sampleBezierY(
  x: number,
  cubic: readonly [number, number, number, number] = [0.25, 0.1, 0.25, 1],
): number {
  const target = clamp01(x);
  if (target <= 0) return 0;
  if (target >= 1) return 1;
  const p1x = clamp01(cubic[0]);
  const p1y = cubic[1];
  const p2x = clamp01(cubic[2]);
  const p2y = cubic[3];

  let u = target;
  for (let i = 0; i < 6; i++) {
    const err = sampleBezierCoord(u, p1x, p2x) - target;
    if (Math.abs(err) < 1e-5) return sampleBezierCoord(u, p1y, p2y);
    const d = sampleBezierDeriv(u, p1x, p2x);
    if (Math.abs(d) < 1e-6) break;
    u = clamp01(u - err / d);
  }

  let lo = 0;
  let hi = 1;
  u = target;
  for (let i = 0; i < 14; i++) {
    const val = sampleBezierCoord(u, p1x, p2x);
    if (Math.abs(val - target) < 1e-5) break;
    if (val < target) lo = u;
    else hi = u;
    u = (lo + hi) * 0.5;
  }
  return sampleBezierCoord(u, p1y, p2y);
}

export function easingProgress(
  ease: KeyframeEase | string | undefined,
  t: number,
  cubic?: readonly [number, number, number, number],
): number {
  const raw = clamp01(t);
  switch (ease) {
    case 'linear':
      return raw;
    case 'ease-in':
      return easeIn(raw);
    case 'ease-out':
      return easeOut(raw);
    case 'snap':
      return raw < 1 ? 0 : 1;
    case 'bezier':
      return sampleBezierY(raw, cubic);
    case 'smooth':
    default:
      return easeInOut(raw);
  }
}

export function overlayStateAt(o: OverlayModel, t: number): OverlayState | null {
  if (o.hidden) return null;
  if (t < o.startMs || t >= o.endMs) return null;
  const base: OverlayState = {
    x: o.x,
    y: o.y,
    scale: o.scale,
    rotation: o.rotation,
    opacity: o.opacity,
    reveal: null,
    blurPx: 0,
    filterIntensity: 1,
  };

  let cur: OverlayState = { ...base };
  const points: {
    at: number;
    v: OverlayState;
    ease?: KeyframeEase;
    cubic?: readonly [number, number, number, number];
  }[] = [{ at: o.startMs, v: { ...cur } }];

  const kfs = [...(o.keyframes ?? [])].sort((a, b) => a.atMs - b.atMs);
  for (const k of kfs) {
    cur = {
      x: k.x ?? cur.x,
      y: k.y ?? cur.y,
      scale: k.scale ?? cur.scale,
      rotation: k.rotation ?? cur.rotation,
      opacity: k.opacity ?? cur.opacity,
      reveal: null,
      blurPx: k.blur ?? cur.blurPx,
      filterIntensity: k.filterIntensity ?? cur.filterIntensity,
    };
    points.push({
      at: Math.min(o.endMs, Math.max(o.startMs, k.atMs)),
      v: { ...cur },
      ease: k.ease ?? 'smooth',
      cubic: k.cubic,
    });
  }
  points.push({ at: o.endMs, v: { ...cur } });

  let state: OverlayState = { ...points[0]!.v };
  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i]!;
    const b = points[i + 1]!;
    if (t >= a.at && t <= b.at) {
      const raw = b.at === a.at ? 1 : (t - a.at) / (b.at - a.at);
      const p = easingProgress(b.ease, raw, b.cubic);
      state = {
        x: lerp(a.v.x, b.v.x, p),
        y: lerp(a.v.y, b.v.y, p),
        scale: lerp(a.v.scale, b.v.scale, p),
        rotation: lerp(a.v.rotation, b.v.rotation, p),
        opacity: lerp(a.v.opacity, b.v.opacity, p),
        reveal: null,
        blurPx: lerp(a.v.blurPx, b.v.blurPx, p),
        filterIntensity: lerp(a.v.filterIntensity, b.v.filterIntensity, p),
      };
      break;
    }
    state = { ...b.v };
  }

  // Entrance modifiers (all 13 presets)
  if (o.entrance && o.entrance.durationMs > 0) {
    const p = clamp01((t - o.startMs) / o.entrance.durationMs);
    const e = easeOut(p);
    switch (o.entrance.type) {
      case 'fade':
        state.opacity *= p;
        break;
      case 'slide-up':
        state.opacity *= p;
        state.y -= (1 - e) * 0.06;
        break;
      case 'slide-down':
        state.opacity *= p;
        state.y += (1 - e) * 0.06;
        break;
      case 'slide-left':
        state.opacity *= p;
        state.x += (1 - e) * 0.08;
        break;
      case 'slide-right':
        state.opacity *= p;
        state.x -= (1 - e) * 0.08;
        break;
      case 'pop':
        state.scale *= lerp(0.4, 1, e) + (p < 1 ? 0.12 * Math.sin(p * Math.PI) : 0);
        state.opacity *= p;
        break;
      case 'zoom':
        state.scale *= lerp(1.7, 1, e);
        state.opacity *= p;
        break;
      case 'blur':
        state.opacity *= p;
        state.scale *= lerp(1.06, 1, e);
        state.blurPx = Math.max(state.blurPx, (1 - e) * 8);
        break;
      case 'bounce':
        state.scale *= lerp(0.2, 1, e) + Math.sin(p * Math.PI) * 0.18;
        state.opacity *= Math.min(1, p * 2);
        break;
      case 'spin':
        state.rotation += (1 - e) * 180;
        state.opacity *= p;
        break;
      case 'reveal':
        state.reveal = Math.floor(((o.text?.length ?? 10) + 1) * e);
        state.opacity *= Math.min(1, p * 2);
        break;
      case 'typewriter':
        state.reveal = Math.floor(((o.text?.length ?? 0) + 1) * p);
        break;
      default:
        break;
    }
  }

  // Exit modifiers (all 11 presets)
  if (o.exit && o.exit.durationMs > 0) {
    const p = clamp01((o.endMs - t) / o.exit.durationMs);
    const e = easeOut(p);
    switch (o.exit.type) {
      case 'fade':
      case 'dissolve':
        state.opacity *= p;
        break;
      case 'slide-up':
        state.opacity *= p;
        state.y -= (1 - e) * 0.05;
        break;
      case 'slide-down':
        state.opacity *= p;
        state.y += (1 - e) * 0.05;
        break;
      case 'slide-left':
        state.opacity *= p;
        state.x -= (1 - e) * 0.07;
        break;
      case 'slide-right':
        state.opacity *= p;
        state.x += (1 - e) * 0.07;
        break;
      case 'zoom':
        state.scale *= lerp(1.5, 1, e);
        state.opacity *= p;
        break;
      case 'shrink':
        state.scale *= lerp(0.25, 1, e);
        state.opacity *= p;
        break;
      case 'blur':
        state.opacity *= p;
        state.blurPx = Math.max(state.blurPx, (1 - e) * 8);
        break;
      case 'spin':
        state.rotation -= (1 - e) * 180;
        state.opacity *= p;
        break;
      default:
        break;
    }
  }

  // Sticker loop motion
  if (o.loop === 'pulse') {
    state.scale *= 1 + 0.08 * Math.sin((t / 250) * Math.PI);
  } else if (o.loop === 'float') {
    state.y += Math.sin(t / 400) * 0.014;
  } else if (o.loop === 'spin') {
    state.rotation += ((t / 2400) * 360) % 360;
  }

  state.opacity = clamp01(state.opacity);
  if (state.opacity <= 0.002) return null;
  return state;
}

/**
 * Evaluate effective linear audio gain (0..2) at `projectTimeMs`, combining base gain,
 * optional volume keyframes, and fade-in / fade-out ramps.
 */
export function audioVolumeAt(track: AudioTrackModel, projectTimeMs: number): number {
  if (track.muted) return 0;
  if (projectTimeMs < track.startMs) return 0;
  const endMs = track.startMs + Math.max(1, track.durationMs);
  if (!track.loop && projectTimeMs >= endMs) return 0;

  let baseVol = Math.max(0, Math.min(2, track.volume));
  const kfs = track.volumeKeyframes;
  if (kfs && kfs.length > 0) {
    const sorted = [...kfs].sort((a, b) => a.atMs - b.atMs);
    if (projectTimeMs <= sorted[0]!.atMs) {
      baseVol = sorted[0]!.volume;
    } else if (projectTimeMs >= sorted[sorted.length - 1]!.atMs) {
      baseVol = sorted[sorted.length - 1]!.volume;
    } else {
      for (let i = 0; i < sorted.length - 1; i++) {
        const a = sorted[i]!;
        const b = sorted[i + 1]!;
        if (projectTimeMs >= a.atMs && projectTimeMs <= b.atMs) {
          const raw = b.atMs === a.atMs ? 1 : (projectTimeMs - a.atMs) / (b.atMs - a.atMs);
          const p = easingProgress(b.ease, raw);
          baseVol = lerp(a.volume, b.volume, p);
          break;
        }
      }
    }
  }

  const localMs = projectTimeMs - track.startMs;
  let env = 1;
  if (track.fadeInMs > 0 && localMs < track.fadeInMs) {
    env *= clamp01(localMs / track.fadeInMs);
  }
  if (!track.loop && track.fadeOutMs > 0 && endMs - projectTimeMs < track.fadeOutMs) {
    env *= clamp01((endMs - projectTimeMs) / track.fadeOutMs);
  }
  return Math.max(0, Math.min(2, baseVol * env));
}

/** Sample normalized stage motion path points for visualizing overlay keyframe motion. */
export function sampleMotionPath(
  overlay: OverlayModel,
  steps = 24,
): { atMs: number; x: number; y: number }[] {
  const n = Math.max(2, steps);
  const start = overlay.startMs;
  const end = Math.max(start + 1, overlay.endMs);
  const out: { atMs: number; x: number; y: number }[] = [];
  for (let i = 0; i <= n; i++) {
    const u = i / n;
    const atMs = i === n ? end - 1 : Math.round(start + (end - start) * u);
    const st = overlayStateAt(overlay, atMs);
    out.push({ atMs, x: st?.x ?? overlay.x, y: st?.y ?? overlay.y });
  }
  return out;
}

export function upsertKeyframeOnList(
  existing: OverlayKeyframe[] | undefined,
  next: OverlayKeyframe,
  snapToleranceMs = 80,
): OverlayKeyframe[] {
  const list = existing ?? [];
  const filtered = list.filter((k) => Math.abs(k.atMs - next.atMs) > snapToleranceMs);
  return [...filtered, next].sort((a, b) => a.atMs - b.atMs);
}

export function removeKeyframeFromList(
  existing: OverlayKeyframe[] | undefined,
  atMs: number,
  toleranceMs = 80,
): OverlayKeyframe[] {
  return (existing ?? []).filter((k) => Math.abs(k.atMs - atMs) > toleranceMs);
}
