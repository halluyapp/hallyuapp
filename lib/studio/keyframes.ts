/**
 * Keyframes for clips and overlays (CapCut's ◆).
 *
 * Rule that makes it feel right: once an item has keyframes, moving / scaling / rotating it
 * writes into the keyframe at the playhead (creating one if needed) instead of the base value,
 * so the animation never "jumps".
 */
import type { ClipKeyframe, ClipModel, KeyframeEase, OverlayKeyframe, OverlayModel, StudioProject } from './project';
import { buildTimeline } from './project';

const NEAR_MS = 90;

const easeIn = (t: number) => t * t * t;
const easeOut = (t: number) => 1 - Math.pow(1 - t, 3);
const easeInOut = (t: number) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);
export function applyEase(ease: KeyframeEase | undefined, raw: number): number {
  if (ease === 'linear') return raw;
  if (ease === 'ease-in') return easeIn(raw);
  if (ease === 'ease-out') return easeOut(raw);
  if (ease === 'snap') return raw < 1 ? 0 : 1;
  return easeInOut(raw);
}
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;

/* ── clips ── */

export interface ClipTransform {
  tx: number;
  ty: number;
  scale: number;
  spin: number;
  opacity: number;
}

export function clipBase(clip: ClipModel): ClipTransform {
  return { tx: clip.tx ?? 0, ty: clip.ty ?? 0, scale: clip.scale ?? 1, spin: clip.spin ?? 0, opacity: clip.opacity ?? 1 };
}

/** Clip transform at `elapsedMs` into its playback window. */
export function clipStateAt(clip: ClipModel, elapsedMs: number): ClipTransform {
  const base = clipBase(clip);
  const kfs = clip.keyframes;
  if (!kfs || kfs.length === 0) return base;
  const sorted = [...kfs].sort((a, b) => a.atMs - b.atMs);
  const full = sorted.map((k) => ({
    at: k.atMs,
    ease: k.ease,
    v: { tx: k.tx ?? base.tx, ty: k.ty ?? base.ty, scale: k.scale ?? base.scale, spin: k.spin ?? base.spin, opacity: k.opacity ?? base.opacity },
  }));
  if (elapsedMs <= full[0]!.at) return full[0]!.v;
  for (let i = 0; i < full.length - 1; i++) {
    const a = full[i]!;
    const b = full[i + 1]!;
    if (elapsedMs <= b.at) {
      const p = applyEase(b.ease, b.at === a.at ? 1 : (elapsedMs - a.at) / (b.at - a.at));
      return { tx: lerp(a.v.tx, b.v.tx, p), ty: lerp(a.v.ty, b.v.ty, p), scale: lerp(a.v.scale, b.v.scale, p), spin: lerp(a.v.spin, b.v.spin, p), opacity: lerp(a.v.opacity, b.v.opacity, p) };
    }
  }
  return full[full.length - 1]!.v;
}

export function clipElapsedAt(project: StudioProject, clipId: string, timeMs: number): number | null {
  const w = buildTimeline(project).windows.find((x) => x.clip.id === clipId);
  if (!w) return null;
  return Math.max(0, Math.min(w.durationMs, Math.round(timeMs - w.startMs)));
}

/** Write transform values for a clip at the playhead, respecting keyframes. Mutates `clip`. */
export function writeClipTransform(clip: ClipModel, elapsedMs: number, patch: Partial<ClipTransform>) {
  if (!clip.keyframes?.length) {
    if (patch.tx !== undefined) clip.tx = patch.tx;
    if (patch.ty !== undefined) clip.ty = patch.ty;
    if (patch.scale !== undefined) clip.scale = patch.scale;
    if (patch.spin !== undefined) clip.spin = patch.spin;
    if (patch.opacity !== undefined) clip.opacity = patch.opacity;
    return;
  }
  const cur = clipStateAt(clip, elapsedMs);
  const near = clip.keyframes.find((k) => Math.abs(k.atMs - elapsedMs) <= NEAR_MS);
  const next: ClipKeyframe = { ...(near ?? { ease: 'smooth' as const }), atMs: near?.atMs ?? Math.round(elapsedMs), ...cur, ...patch };
  clip.keyframes = near ? clip.keyframes.map((k) => (k === near ? next : k)) : [...clip.keyframes, next].sort((a, b) => a.atMs - b.atMs);
}

/* ── overlays ── */

export function overlayKeyframeNear(o: OverlayModel, timeMs: number): OverlayKeyframe | undefined {
  return (o.keyframes ?? []).find((k) => Math.abs(k.atMs - timeMs) <= NEAR_MS);
}

/* ── toggle (the ◆ button) ── */

export function keyframeNear(project: StudioProject, sel: { kind: string; id: string } | null, timeMs: number): boolean {
  if (!sel) return false;
  if (sel.kind === 'clip') {
    const clip = project.clips.find((c) => c.id === sel.id);
    const el = clipElapsedAt(project, sel.id, timeMs);
    return Boolean(clip && el !== null && clip.keyframes?.some((k) => Math.abs(k.atMs - el) <= NEAR_MS));
  }
  if (sel.kind === 'overlay') {
    const o = project.overlays.find((x) => x.id === sel.id);
    return Boolean(o && overlayKeyframeNear(o, timeMs));
  }
  return false;
}

/** Add a keyframe at the playhead capturing the current look, or remove the one that's there. */
export function toggleKeyframe(
  project: StudioProject,
  sel: { kind: string; id: string },
  timeMs: number,
  currentOverlayState?: { x: number; y: number; scale: number; rotation: number; opacity: number } | null,
): { project: StudioProject; added: boolean } {
  if (sel.kind === 'clip') {
    const el = clipElapsedAt(project, sel.id, timeMs);
    if (el === null) return { project, added: false };
    let added = false;
    const clips = project.clips.map((c) => {
      if (c.id !== sel.id) return c;
      const kfs = c.keyframes ?? [];
      const near = kfs.find((k) => Math.abs(k.atMs - el) <= NEAR_MS);
      if (near) return { ...c, keyframes: kfs.filter((k) => k !== near) };
      added = true;
      const cur = clipStateAt(c, el);
      return { ...c, keyframes: [...kfs, { atMs: el, ease: 'smooth' as const, ...cur }].sort((a, b) => a.atMs - b.atMs) };
    });
    return { project: { ...project, clips }, added };
  }
  if (sel.kind === 'overlay') {
    let added = false;
    const overlays = project.overlays.map((o) => {
      if (o.id !== sel.id) return o;
      const kfs = o.keyframes ?? [];
      const near = overlayKeyframeNear(o, timeMs);
      if (near) return { ...o, keyframes: kfs.filter((k) => k !== near) };
      added = true;
      const at = Math.min(o.endMs, Math.max(o.startMs, Math.round(timeMs)));
      const cur = currentOverlayState ?? { x: o.x, y: o.y, scale: o.scale, rotation: o.rotation, opacity: o.opacity };
      return { ...o, keyframes: [...kfs, { atMs: at, ease: 'smooth' as const, ...cur }].sort((a, b) => a.atMs - b.atMs) };
    });
    return { project: { ...project, overlays }, added };
  }
  return { project, added: false };
}

/** Write overlay transform at the playhead, respecting keyframes. Mutates `o`. */
export function writeOverlayTransform(
  o: OverlayModel,
  timeMs: number,
  current: { x: number; y: number; scale: number; rotation: number; opacity: number },
  patch: Partial<{ x: number; y: number; scale: number; rotation: number; opacity: number }>,
) {
  if (!o.keyframes?.length) {
    Object.assign(o, patch);
    return;
  }
  const near = overlayKeyframeNear(o, timeMs);
  const at = near?.atMs ?? Math.min(o.endMs, Math.max(o.startMs, Math.round(timeMs)));
  const next: OverlayKeyframe = { ...(near ?? { ease: 'smooth' as const }), atMs: at, ...current, ...patch };
  o.keyframes = near ? o.keyframes.map((k) => (k === near ? next : k)) : [...o.keyframes, next].sort((a, b) => a.atMs - b.atMs);
}
