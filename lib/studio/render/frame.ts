/**
 * Hallyu Cut — the frame renderer.
 *
 * One pure-ish function, `drawFrame`, paints the composition for a given timeline moment.
 * The web preview and the web export engine both call it, so what you watch is what you
 * publish. Text sizes are authored against a 700px-tall design canvas and scaled to the
 * real output, which keeps presets identical across 720p/1080p and every ratio.
 */

import { effectiveGrade, gradeToFilter } from '../catalogs';
import type { OverlayModel, ClipModel, StudioProject, Timeline } from '../project';

export const DESIGN_H = 700;
export const OUTRO_MS = 800;

export type FrameAsset = HTMLVideoElement | HTMLImageElement;
export type FrameAssets = Map<string, FrameAsset>;

export interface DrawOpts {
  /** Skip heavy procedural effects (used by very small previews). */
  light?: boolean;
}

/* ── small math helpers ──────────────────────────────────────────────────── */

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const easeOut = (t: number) => 1 - Math.pow(1 - t, 3);
const easeInOut = (t: number) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);

/** Deterministic hash-noise so every frame of an effect is reproducible. */
function hash(n: number): number {
  const x = Math.sin(n * 12.9898) * 43758.5453;
  return x - Math.floor(x);
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  const rr = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

/* ── source drawing ──────────────────────────────────────────────────────── */

interface SourceStyle {
  alpha: number;
  tx: number;
  ty: number;
  scale: number;
  rot: number;
  flipH: boolean;
  flipV: boolean;
}

const IDENTITY: SourceStyle = { alpha: 1, tx: 0, ty: 0, scale: 1, rot: 0, flipH: false, flipV: false };

function naturalSize(asset: FrameAsset): { w: number; h: number } {
  if (asset.tagName === 'VIDEO') {
    const v = asset as HTMLVideoElement;
    return { w: v.videoWidth || 720, h: v.videoHeight || 1280 };
  }
  const img = asset as HTMLImageElement;
  return { w: img.naturalWidth || 720, h: img.naturalHeight || 1280 };
}

/** Cover-fit the source into W×H at zoom, honoring the clip's rotation. */
function drawSource(
  ctx: CanvasRenderingContext2D,
  W: number,
  H: number,
  clip: ClipModel,
  elapsedMs: number,
  asset: FrameAsset | undefined,
  style: SourceStyle,
) {
  if (!asset) return;
  const { w: sw, h: sh } = naturalSize(asset);
  const rotated = clip.rotate === 90 || clip.rotate === 270;
  const boxW = rotated ? H : W;
  const boxH = rotated ? W : H;
  const cover = Math.max(boxW / sw, boxH / sh);
  const progress = clamp01(elapsedMs / Math.max(1, clip.outMs - clip.inMs));
  const zoom = clip.kenBurns ? lerp(clip.kenBurns.from, clip.kenBurns.to, progress) : 1;
  const k = cover * zoom * style.scale;

  ctx.save();
  ctx.globalAlpha = style.alpha;
  ctx.translate(W / 2 + style.tx, H / 2 + style.ty);
  if (style.rot) ctx.rotate((style.rot * Math.PI) / 180);
  if (clip.rotate) ctx.rotate((clip.rotate * Math.PI) / 180);
  if (style.flipH || clip.flipH) ctx.scale(-1, 1);
  if (style.flipV || clip.flipV) ctx.scale(1, -1);
  ctx.scale(k, k);
  try {
    ctx.drawImage(asset, -sw / 2, -sh / 2, sw, sh);
  } catch {
    /* frame not ready yet — skip */
  }
  ctx.restore();
}

/* ── procedural effects ──────────────────────────────────────────────────── */

let noiseCanvas: HTMLCanvasElement | null = null;
function noisePattern(ctx: CanvasRenderingContext2D): CanvasPattern | null {
  if (!noiseCanvas) {
    const c = document.createElement('canvas');
    c.width = 96;
    c.height = 96;
    const cx = c.getContext('2d');
    if (!cx) return null;
    const img = cx.createImageData(96, 96);
    for (let i = 0; i < img.data.length; i += 4) {
      const v = Math.floor(hash(i) * 255);
      img.data[i] = v;
      img.data[i + 1] = v;
      img.data[i + 2] = v;
      img.data[i + 3] = 26;
    }
    cx.putImageData(img, 0, 0);
    noiseCanvas = c;
  }
  return ctx.createPattern(noiseCanvas, 'repeat');
}

function drawEffect(ctx: CanvasRenderingContext2D, W: number, H: number, id: string, tMs: number, seed: number, light?: boolean) {
  const t = tMs / 1000;
  const N = light ? 0.5 : 1;
  switch (id) {
    case 'grain': {
      const p = noisePattern(ctx);
      if (p) {
        ctx.save();
        ctx.globalAlpha = 0.5;
        ctx.translate((hash(Math.floor(t * 12) + seed) * 96) | 0, (hash(Math.floor(t * 12) + seed + 7) * 96) | 0);
        ctx.fillStyle = p;
        ctx.fillRect(-96, -96, W + 192, H + 192);
        ctx.restore();
      }
      break;
    }
    case 'scanlines': {
      ctx.save();
      ctx.globalAlpha = 0.16;
      ctx.fillStyle = '#000';
      const step = Math.max(3, Math.round(H / 240));
      for (let y = ((t * 40) % step) | 0; y < H; y += step) ctx.fillRect(0, y, W, 1);
      ctx.restore();
      break;
    }
    case 'rgb-split':
    case 'chromatic': {
      const amp = id === 'rgb-split' ? (2 + hash(Math.floor(t * 8)) * 8) * (W / 720) : 3 * (W / 720);
      ctx.save();
      ctx.globalCompositeOperation = 'screen';
      ctx.globalAlpha = 0.35;
      ctx.filter = 'hue-rotate(-40deg) saturate(3)';
      ctx.drawImage(ctx.canvas, -amp, 0);
      ctx.filter = 'hue-rotate(140deg) saturate(3)';
      ctx.drawImage(ctx.canvas, amp, 0);
      ctx.restore();
      break;
    }
    case 'light-leak':
    case 'flare': {
      const cx = id === 'flare' ? W * 0.78 : W * (0.2 + 0.6 * hash(seed));
      const cy = id === 'flare' ? H * 0.22 : H * (0.2 + 0.6 * hash(seed + 3));
      const r = Math.max(W, H) * 0.7;
      const grad = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
      const a = 0.22 + 0.1 * Math.sin(t * 2 + seed);
      grad.addColorStop(0, `rgba(255,170,90,${a})`);
      grad.addColorStop(0.5, `rgba(255,90,60,${a * 0.4})`);
      grad.addColorStop(1, 'rgba(255,90,60,0)');
      ctx.save();
      ctx.globalCompositeOperation = 'screen';
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, W, H);
      ctx.restore();
      break;
    }
    case 'sparkle':
    case 'bokeh':
    case 'hearts':
    case 'petals':
    case 'snow':
    case 'rain': {
      const count = Math.round((id === 'rain' ? 70 : id === 'snow' ? 50 : 26) * N);
      ctx.save();
      for (let i = 0; i < count; i++) {
        const s = hash(i + seed * 13);
        const s2 = hash(i + seed * 13 + 101);
        const speed = id === 'rain' ? 1.6 : id === 'snow' ? 0.22 : 0.3;
        const x = ((s * W + (id === 'rain' ? t * 60 : Math.sin(t + i) * 12)) % (W + 40)) - 20;
        const y = ((s2 * H + t * H * speed) % (H + 40)) - 20;
        if (id === 'rain') {
          ctx.strokeStyle = 'rgba(190,215,255,0.5)';
          ctx.lineWidth = Math.max(1, W / 720);
          ctx.beginPath();
          ctx.moveTo(x, y);
          ctx.lineTo(x - 6 * (W / 720), y + 22 * (W / 720));
          ctx.stroke();
        } else if (id === 'snow') {
          ctx.fillStyle = 'rgba(255,255,255,0.85)';
          ctx.beginPath();
          ctx.arc(x, y, (2 + s * 3) * (W / 720), 0, Math.PI * 2);
          ctx.fill();
        } else if (id === 'hearts' || id === 'petals') {
          ctx.font = `${(14 + s * 16) * (W / 720)}px sans-serif`;
          ctx.globalAlpha = 0.75;
          ctx.fillText(id === 'hearts' ? '❤' : '🌸', x, y);
          ctx.globalAlpha = 1;
        } else if (id === 'sparkle') {
          const tw = 0.4 + 0.6 * Math.abs(Math.sin(t * 3 + i));
          ctx.fillStyle = `rgba(255,240,200,${0.85 * tw})`;
          const r = (1.5 + s * 3) * (W / 720);
          ctx.beginPath();
          ctx.arc(x, y, r, 0, Math.PI * 2);
          ctx.fill();
        } else {
          // bokeh
          const r = (14 + s * 40) * (W / 720);
          const grad = ctx.createRadialGradient(x, y, 0, x, y, r);
          grad.addColorStop(0, `rgba(255,200,140,${0.16 + 0.1 * Math.sin(t + i)})`);
          grad.addColorStop(1, 'rgba(255,200,140,0)');
          ctx.fillStyle = grad;
          ctx.beginPath();
          ctx.arc(x, y, r, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.restore();
      break;
    }
    case 'strobe': {
      const phase = (t * 6) % 1;
      if (phase < 0.12) {
        ctx.save();
        ctx.globalAlpha = 0.55;
        ctx.fillStyle = '#fff';
        ctx.fillRect(0, 0, W, H);
        ctx.restore();
      }
      break;
    }
    case 'burn-flash': {
      const phase = (t * 1.4) % 1;
      const a = phase < 0.5 ? phase * 2 : (1 - phase) * 2;
      ctx.save();
      ctx.globalCompositeOperation = 'screen';
      ctx.globalAlpha = a * 0.7;
      const grad = ctx.createLinearGradient(0, H, W, 0);
      grad.addColorStop(0, '#ff6a00');
      grad.addColorStop(0.5, '#ffd08a');
      grad.addColorStop(1, '#ff3d00');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, W, H);
      ctx.restore();
      break;
    }
    case 'vhs-tracking': {
      const bandY = ((t * 0.35) % 1) * H;
      const bandH = H * 0.08;
      ctx.save();
      ctx.globalAlpha = 0.5;
      try {
        ctx.drawImage(ctx.canvas, 0, bandY, W, bandH, (hash(Math.floor(t * 10)) - 0.5) * 30 * (W / 720), bandY, W, bandH);
      } catch {
        /* ignore */
      }
      ctx.globalAlpha = 0.2;
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, bandY, W, 2);
      ctx.restore();
      break;
    }
    case 'blur-focus':
    case 'tilt-shift': {
      ctx.save();
      ctx.globalAlpha = 0.55;
      const grad = ctx.createLinearGradient(0, 0, 0, H);
      if (id === 'tilt-shift') {
        grad.addColorStop(0, 'rgba(0,0,0,0.5)');
        grad.addColorStop(0.35, 'rgba(0,0,0,0)');
        grad.addColorStop(0.65, 'rgba(0,0,0,0)');
        grad.addColorStop(1, 'rgba(0,0,0,0.5)');
      } else {
        grad.addColorStop(0, 'rgba(0,0,0,0.4)');
        grad.addColorStop(0.5, 'rgba(0,0,0,0)');
        grad.addColorStop(1, 'rgba(0,0,0,0.4)');
      }
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, W, H);
      ctx.restore();
      break;
    }
    case 'mosaic': {
      const cell = Math.max(8, Math.round(W / 42));
      ctx.save();
      ctx.globalAlpha = 0.35;
      ctx.fillStyle = 'rgba(10,10,12,0.6)';
      for (let y = 0; y < H; y += cell) {
        for (let x = ((y / cell) % 2 === 0 ? 0 : cell / 2); x < W; x += cell * 2) {
          if (hash(x * 3 + y * 7 + Math.floor(t * 4)) > 0.72) ctx.fillRect(x, y, cell, cell);
        }
      }
      ctx.restore();
      break;
    }
    case 'duotone': {
      ctx.save();
      ctx.globalCompositeOperation = 'color';
      ctx.globalAlpha = 0.6;
      const grad = ctx.createLinearGradient(0, 0, W, H);
      grad.addColorStop(0, '#E11D48');
      grad.addColorStop(1, '#4C1D95');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, W, H);
      ctx.restore();
      break;
    }
    case 'posterize': {
      ctx.save();
      ctx.globalCompositeOperation = 'overlay';
      ctx.globalAlpha = 0.3;
      const bands = 5;
      for (let i = 0; i < bands; i++) {
        ctx.fillStyle = `rgba(${i * 51},${i * 40},${255 - i * 40},0.08)`;
        ctx.fillRect(0, (H / bands) * i, W, H / bands);
      }
      ctx.restore();
      break;
    }
    case 'speed-lines': {
      ctx.save();
      ctx.strokeStyle = 'rgba(255,255,255,0.55)';
      ctx.lineWidth = Math.max(1, W / 640);
      const cx = W / 2;
      const cy = H / 2;
      for (let i = 0; i < Math.round(36 * N); i++) {
        const ang = hash(i + seed) * Math.PI * 2;
        const inner = Math.max(W, H) * (0.32 + hash(i + 9) * 0.18);
        const outer = Math.max(W, H) * 0.75;
        const wob = 1 + 0.04 * Math.sin(t * 20 + i);
        ctx.globalAlpha = 0.35 + hash(i + 4) * 0.5;
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(ang) * inner * wob, cy + Math.sin(ang) * inner * wob);
        ctx.lineTo(cx + Math.cos(ang) * outer, cy + Math.sin(ang) * outer);
        ctx.stroke();
      }
      ctx.restore();
      break;
    }
    case 'echo': {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = 0.25;
      try {
        ctx.drawImage(ctx.canvas, -8 * (W / 720), -6 * (W / 720), W, H);
        ctx.drawImage(ctx.canvas, 8 * (W / 720), 6 * (W / 720), W, H);
      } catch {
        /* ignore */
      }
      ctx.restore();
      break;
    }
    case 'jitter':
    case 'mirror':
    case 'none':
    default:
      // transform-kind effects are applied by the caller around drawSource
      break;
  }
}

/* ── transitions ─────────────────────────────────────────────────────────── */

type DrawClipFn = (style: SourceStyle, clip: ClipModel, elapsedMs: number) => void;

function drawTransition(
  ctx: CanvasRenderingContext2D,
  W: number,
  H: number,
  id: string,
  p: number, // 0..1 through the transition
  drawA: DrawClipFn,
  drawB: DrawClipFn,
  clipA: ClipModel,
  clipB: ClipModel,
  elapsedA: number,
  elapsedB: number,
) {
  const e = easeInOut(p);
  const base: SourceStyle = { ...IDENTITY };
  switch (id) {
    case 'fade-black':
    case 'fade-white': {
      const color = id === 'fade-white' ? '#fff' : '#000';
      if (p < 0.5) {
        drawA({ ...base, alpha: 1 - e * 2 }, clipA, elapsedA);
        ctx.save();
        ctx.globalAlpha = clamp01(e * 2);
        ctx.fillStyle = color;
        ctx.fillRect(0, 0, W, H);
        ctx.restore();
      } else {
        drawB({ ...base, alpha: clamp01((e - 0.5) * 2) }, clipB, elapsedB);
        ctx.save();
        ctx.globalAlpha = clamp01(1 - (e - 0.5) * 2);
        ctx.fillStyle = color;
        ctx.fillRect(0, 0, W, H);
        ctx.restore();
      }
      break;
    }
    case 'crossfade':
      drawA({ ...base, alpha: 1 }, clipA, elapsedA);
      drawB({ ...base, alpha: e }, clipB, elapsedB);
      break;
    case 'slide-left':
      drawA({ ...base, tx: -e * W }, clipA, elapsedA);
      drawB({ ...base, tx: (1 - e) * W }, clipB, elapsedB);
      break;
    case 'slide-right':
      drawA({ ...base, tx: e * W }, clipA, elapsedA);
      drawB({ ...base, tx: -(1 - e) * W }, clipB, elapsedB);
      break;
    case 'slide-up':
      drawA({ ...base, ty: e * H }, clipA, elapsedA);
      drawB({ ...base, ty: -(1 - e) * H }, clipB, elapsedB);
      break;
    case 'push-left':
      drawA({ ...base, tx: -e * W, scale: 1 - e * 0.15, alpha: 1 - e * 0.6 }, clipA, elapsedA);
      drawB({ ...base, tx: (1 - e) * W }, clipB, elapsedB);
      break;
    case 'zoom-in':
      drawA({ ...base, scale: 1 + e * 0.5, alpha: 1 - e }, clipA, elapsedA);
      drawB({ ...base, scale: lerp(1.4, 1, e), alpha: e }, clipB, elapsedB);
      break;
    case 'zoom-out':
      drawA({ ...base, scale: lerp(1, 0.8, e), alpha: 1 - e }, clipA, elapsedA);
      drawB({ ...base, scale: lerp(0.6, 1, e), alpha: e }, clipB, elapsedB);
      break;
    case 'spin':
      drawA({ ...base, rot: e * 90, alpha: 1 - e }, clipA, elapsedA);
      drawB({ ...base, rot: (1 - e) * -90, alpha: e }, clipB, elapsedB);
      break;
    case 'wipe':
      drawA(base, clipA, elapsedA);
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, W * e, H);
      ctx.clip();
      drawB(base, clipB, elapsedB);
      ctx.restore();
      break;
    case 'blinds': {
      drawA(base, clipA, elapsedA);
      const strips = 10;
      ctx.save();
      ctx.beginPath();
      for (let i = 0; i < strips; i++) {
        if (i / strips <= e) ctx.rect(0, (H / strips) * i, W, H / strips);
      }
      ctx.clip();
      drawB(base, clipB, elapsedB);
      ctx.restore();
      break;
    }
    case 'heart-iris':
    case 'star-iris': {
      drawA(base, clipA, elapsedA);
      const cx = W / 2;
      const cy = H / 2;
      const r = easeOut(p) * Math.max(W, H) * 0.75;
      ctx.save();
      ctx.beginPath();
      if (id === 'heart-iris') {
        // heart parametric path, scaled to r
        for (let a = 0; a <= Math.PI * 2 + 0.01; a += 0.05) {
          const hx = 16 * Math.pow(Math.sin(a), 3);
          const hy = -(13 * Math.cos(a) - 5 * Math.cos(2 * a) - 2 * Math.cos(3 * a) - Math.cos(4 * a));
          const px = cx + (hx / 16) * r;
          const py = cy + (hy / 16) * r;
          if (a === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
      } else {
        const spikes = 5;
        for (let i = 0; i < spikes * 2; i++) {
          const ang = (i * Math.PI) / spikes - Math.PI / 2;
          const rad = i % 2 === 0 ? r : r * 0.45;
          const px = cx + Math.cos(ang) * rad;
          const py = cy + Math.sin(ang) * rad;
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
      }
      ctx.closePath();
      ctx.clip();
      drawB(base, clipB, elapsedB);
      ctx.restore();
      break;
    }
    case 'glitch':
    case 'vhs': {
      drawA(base, clipA, elapsedA);
      ctx.save();
      ctx.globalAlpha = clamp01(e * 1.3);
      const slices = id === 'glitch' ? 8 : 5;
      for (let i = 0; i < slices; i++) {
        const sy = (H / slices) * i;
        const sh = H / slices;
        const off = (hash(i * 31 + Math.floor(p * 20)) - 0.5) * (id === 'glitch' ? 60 : 34) * (W / 720);
        ctx.save();
        ctx.beginPath();
        ctx.rect(0, sy, W, sh);
        ctx.clip();
        drawB({ ...base, tx: off }, clipB, elapsedB);
        ctx.restore();
      }
      if (id === 'glitch') {
        ctx.globalCompositeOperation = 'screen';
        ctx.globalAlpha = 0.3;
        ctx.filter = 'hue-rotate(-50deg) saturate(4)';
        drawB({ ...base, tx: 10 * (W / 720) }, clipB, elapsedB);
        ctx.filter = 'none';
      }
      ctx.restore();
      break;
    }
    case 'film-burn': {
      drawA(base, clipA, elapsedA);
      drawB({ ...base, alpha: e }, clipB, elapsedB);
      const a = Math.sin(p * Math.PI);
      ctx.save();
      ctx.globalCompositeOperation = 'screen';
      ctx.globalAlpha = a * 0.85;
      const grad = ctx.createLinearGradient(0, H, W, 0);
      grad.addColorStop(0, '#ff5c00');
      grad.addColorStop(0.5, '#ffe6b0');
      grad.addColorStop(1, '#ff3c00');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, W, H);
      ctx.restore();
      break;
    }
    case 'shake': {
      const amp = (1 - e) * 26 * (W / 720);
      drawA({ ...base, tx: (hash(Math.floor(p * 30)) - 0.5) * amp * 2, ty: (hash(Math.floor(p * 30) + 5) - 0.5) * amp * 2, alpha: 1 - e }, clipA, elapsedA);
      drawB({ ...base, tx: (hash(Math.floor(p * 30) + 9) - 0.5) * amp * 2, ty: (hash(Math.floor(p * 30) + 13) - 0.5) * amp * 2, alpha: e }, clipB, elapsedB);
      break;
    }
    case 'cut':
    default:
      if (p < 1) drawA(base, clipA, elapsedA);
      else drawB(base, clipB, elapsedB);
      break;
  }
}

/* ── overlays ────────────────────────────────────────────────────────────── */

interface OverlayState {
  x: number;
  y: number;
  scale: number;
  rotation: number;
  opacity: number;
  reveal: number | null;
}

export function overlayStateAt(o: OverlayModel, t: number): OverlayState | null {
  if (t < o.startMs || t >= o.endMs) return null;
  const base: OverlayState = { x: o.x, y: o.y, scale: o.scale, rotation: o.rotation, opacity: o.opacity, reveal: null };

  // Keyframe fold: base → each keyframe in order → hold to the end.
  let cur: OverlayState = { ...base };
  const points: { at: number; v: OverlayState; ease?: string }[] = [{ at: o.startMs, v: { ...cur } }];
  const kfs = [...(o.keyframes ?? [])].sort((a, b) => a.atMs - b.atMs);
  for (const k of kfs) {
    cur = {
      x: k.x ?? cur.x,
      y: k.y ?? cur.y,
      scale: k.scale ?? cur.scale,
      rotation: k.rotation ?? cur.rotation,
      opacity: k.opacity ?? cur.opacity,
      reveal: null,
    };
    points.push({ at: Math.min(o.endMs, Math.max(o.startMs, k.atMs)), v: { ...cur }, ease: k.ease ?? 'smooth' });
  }
  points.push({ at: o.endMs, v: { ...cur } });

  let state: OverlayState = { ...points[0]!.v };
  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i]!;
    const b = points[i + 1]!;
    if (t >= a.at && t <= b.at) {
      const raw = b.at === a.at ? 1 : (t - a.at) / (b.at - a.at);
      const p = b.ease === 'linear' ? raw : b.ease === 'snap' ? (raw < 1 ? 0 : 1) : easeInOut(raw);
      state = {
        x: lerp(a.v.x, b.v.x, p),
        y: lerp(a.v.y, b.v.y, p),
        scale: lerp(a.v.scale, b.v.scale, p),
        rotation: lerp(a.v.rotation, b.v.rotation, p),
        opacity: lerp(a.v.opacity, b.v.opacity, p),
        reveal: null,
      };
      break;
    }
    state = { ...b.v };
  }

  // Entrance / exit modifiers.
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
        break;
      case 'bounce':
        state.scale *= lerp(0.2, 1, e) + Math.sin(p * Math.PI) * 0.18;
        state.opacity *= Math.min(1, p * 2);
        break;
      case 'typewriter':
        state.reveal = Math.floor(((o.text?.length ?? 0) + 1) * p);
        break;
      default:
        break;
    }
  }
  if (o.exit && o.exit.durationMs > 0) {
    const p = clamp01((o.endMs - t) / o.exit.durationMs);
    const e = easeOut(p);
    switch (o.exit.type) {
      case 'fade':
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
      case 'zoom':
        state.scale *= lerp(1.5, 1, e);
        state.opacity *= p;
        break;
      default:
        break;
    }
  }
  state.opacity = clamp01(state.opacity);
  if (state.opacity <= 0.002) return null;
  return state;
}

function drawOverlay(ctx: CanvasRenderingContext2D, W: number, H: number, o: OverlayModel, t: number, scaleUnit: number, tMs: number) {
  const st = overlayStateAt(o, t);
  if (!st) return;
  const size = (o.style?.fontSize ?? 30) * scaleUnit * st.scale;

  ctx.save();
  ctx.globalAlpha = st.opacity;
  ctx.translate(st.x * W, st.y * H);
  if (st.rotation) ctx.rotate((st.rotation * Math.PI) / 180);

  if (o.kind === 'text' || o.emoji === undefined) {
    const text = o.text ?? '';
    const shown = st.reveal !== null ? text.slice(0, st.reveal) : text;
    const weight = o.style?.weight ?? '600';
    ctx.font = `${o.style?.italic ? 'italic ' : ''}${weight} ${size}px "Pretendard", "Pretendard-SemiBold", "Helvetica Neue", sans-serif`;
    ctx.textAlign = o.style?.align ?? 'center';
    ctx.textBaseline = 'middle';
    const ax = o.style?.align === 'left' ? -W * 0.4 : o.style?.align === 'right' ? W * 0.4 : 0;
    const metrics = ctx.measureText(shown);
    if (o.style?.boxColor) {
      const padX = size * 0.45;
      const padY = size * 0.3;
      const bw = metrics.width + padX * 2;
      const bh = size + padY * 2;
      const bx = o.style.align === 'left' ? ax - padX : o.style.align === 'right' ? ax - bw + padX : -bw / 2;
      ctx.fillStyle = o.style.boxColor;
      roundRect(ctx, bx, -bh / 2, bw, bh, size * 0.22);
      ctx.fill();
    }
    if (o.style?.shadow) {
      ctx.shadowColor = 'rgba(0,0,0,0.75)';
      ctx.shadowBlur = size * 0.28;
      ctx.shadowOffsetY = size * 0.06;
    }
    if (o.style?.stroke && (o.style.strokeWidth ?? 0) > 0) {
      ctx.lineWidth = o.style.strokeWidth! * scaleUnit * st.scale;
      ctx.strokeStyle = o.style.stroke;
      ctx.lineJoin = 'round';
      ctx.strokeText(shown, ax, 0);
    }
    ctx.fillStyle = o.style?.color ?? '#FFFFFF';
    ctx.fillText(shown, ax, 0);
    ctx.shadowColor = 'transparent';
    ctx.shadowBlur = 0;
    ctx.shadowOffsetY = 0;
  } else {
    // Sticker: emoji or badge word.
    if (o.emoji && o.emoji.length <= 4) {
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = `${size * 2.2}px sans-serif`;
      ctx.fillText(o.emoji, 0, 0);
    } else {
      const label = (o.emoji ?? '').toUpperCase();
      ctx.font = `800 ${size * 0.9}px "Pretendard", "Helvetica Neue", sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      const m = ctx.measureText(label);
      const padX = size * 0.6;
      const bw = m.width + padX * 2;
      const bh = size * 1.7;
      ctx.fillStyle = '#E11D48';
      roundRect(ctx, -bw / 2, -bh / 2, bw, bh, bh / 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.9)';
      ctx.lineWidth = Math.max(1, size * 0.06);
      ctx.stroke();
      ctx.fillStyle = '#FFFFFF';
      ctx.fillText(label, 0, 1);
    }
  }
  ctx.restore();
  void tMs;
}

/* ── watermark & outro ───────────────────────────────────────────────────── */

function drawWatermark(ctx: CanvasRenderingContext2D, W: number, H: number) {
  const size = Math.max(14, H * 0.018);
  const label = 'Hallyu Cut';
  ctx.save();
  ctx.font = `700 ${size}px "Pretendard", "Helvetica Neue", sans-serif`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  const m = ctx.measureText(label);
  const padX = size * 0.6;
  const bw = m.width + padX * 2 + size * 1.4;
  const bh = size * 1.9;
  const x = W - bw - H * 0.02;
  const y = H - bh - H * 0.02;
  ctx.globalAlpha = 0.82;
  ctx.fillStyle = 'rgba(10,10,12,0.6)';
  roundRect(ctx, x, y, bw, bh, bh / 2);
  ctx.fill();
  ctx.globalAlpha = 1;
  ctx.fillStyle = '#E11D48';
  ctx.beginPath();
  ctx.arc(x + padX + size * 0.35, y + bh / 2, size * 0.35, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#FFFFFF';
  ctx.fillText(label, x + padX + size * 0.95, y + bh / 2 + 1);
  ctx.restore();
}

function drawOutro(ctx: CanvasRenderingContext2D, W: number, H: number, p: number) {
  ctx.save();
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, W, H);
  const a = p < 0.3 ? p / 0.3 : p > 0.85 ? (1 - p) / 0.15 : 1;
  ctx.globalAlpha = clamp01(a);
  const size = H * 0.055;
  ctx.font = `800 ${size}px "Pretendard", "Helvetica Neue", sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#FFFFFF';
  const word = 'Hallyu';
  const m = ctx.measureText(word);
  const dotR = size * 0.14;
  const totalW = m.width + dotR * 4;
  ctx.fillText(word, W / 2 - dotR * 1.4, H / 2 - size * 0.1);
  ctx.fillStyle = '#E11D48';
  ctx.beginPath();
  ctx.arc(W / 2 + m.width / 2 - dotR * 0.2 + dotR * 2, H / 2 - size * 0.1, dotR, 0, Math.PI * 2);
  ctx.fill();
  ctx.font = `600 ${size * 0.34}px "Pretendard", "Helvetica Neue", sans-serif`;
  ctx.fillStyle = 'rgba(255,255,255,0.72)';
  ctx.fillText('CUT IT. SHARE IT.', W / 2, H / 2 + size * 0.85);
  void totalW;
  ctx.restore();
}

/* ── the frame ───────────────────────────────────────────────────────────── */

/**
 * Paint the composition at `timeMs` (project timeline) onto ctx.
 * `timeMs` may run past `timeline.totalMs` into the outro window.
 */
export function drawFrame(
  ctx: CanvasRenderingContext2D,
  W: number,
  H: number,
  project: StudioProject,
  timeline: Timeline,
  timeMs: number,
  assets: FrameAssets,
  opts: DrawOpts = {},
) {
  const scaleUnit = H / DESIGN_H;
  const total = timeline.totalMs;

  // Outro card owns the tail of the recording.
  if (project.outro && timeMs >= total) {
    const p = clamp01((timeMs - total) / OUTRO_MS);
    drawOutro(ctx, W, H, p);
    return;
  }

  ctx.save();
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, W, H);

  const windows = timeline.windows;
  if (windows.length === 0) {
    ctx.restore();
    return;
  }

  // Find the active window; during a transition overlap, both windows are live.
  let activeIndex = 0;
  for (let i = 0; i < windows.length; i++) {
    if (timeMs >= windows[i]!.startMs) activeIndex = i;
  }
  const win = windows[activeIndex]!;
  const elapsed = timeMs - win.startMs;

  // The active clip's grade paints over the whole frame — same filter string the
  // catalogs expose, so filter choice renders identically in preview and export.
  const grade = effectiveGrade(win.clip.filterId, win.clip.grade);
  ctx.filter = gradeToFilter(grade);

  const drawClip = (style: SourceStyle, clip: ClipModel, elapsedMs: number): (() => void) => {
    const asset = assets.get(clip.id);
    const transform: SourceStyle = {
      ...style,
      scale: style.scale * (clip.effects.includes('mirror') ? -1 : 1),
    };
    if (clip.effects.includes('jitter')) {
      transform.tx += (hash(Math.floor(timeMs / 60) + clip.id.length) - 0.5) * 14 * (W / 720);
      transform.ty += (hash(Math.floor(timeMs / 60) + clip.id.length + 3) - 0.5) * 14 * (W / 720);
    }
    drawSource(ctx, W, H, clip, elapsedMs, asset, transform);
    // Per-clip overlay effects ride on top of the drawn frame.
    for (const fx of clip.effects) {
      if (fx === 'mirror' || fx === 'jitter') continue;
      drawEffect(ctx, W, H, fx, timeMs + elapsedMs, clip.id.length * 7, opts.light);
    }
    return () => undefined;
  };

  const next = windows[activeIndex + 1];
  const trans = win.clip.transitionOut;
  const inOverlap = !!next && !!trans && trans.durationMs > 0 && timeMs >= next.startMs && elapsed <= win.durationMs;

  if (inOverlap && next && trans) {
    const overlapTotal = Math.min(trans.durationMs, Math.floor(win.durationMs * 0.4), Math.floor(next.durationMs * 0.4));
    const p = clamp01((timeMs - next.startMs) / Math.max(1, overlapTotal));
    drawTransition(
      ctx,
      W,
      H,
      trans.id,
      p,
      drawClip,
      drawClip,
      win.clip,
      next.clip,
      elapsed,
      timeMs - next.startMs,
    );
  } else {
    drawClip({ ...IDENTITY }, win.clip, elapsed);
  }

  ctx.filter = 'none';

  // Vignette from the active grade.
  if (grade.vignette > 0) {
    const grad = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.3, W / 2, H / 2, Math.max(W, H) * 0.75);
    grad.addColorStop(0, 'rgba(0,0,0,0)');
    grad.addColorStop(1, `rgba(0,0,0,${(grade.vignette / 100) * 0.75})`);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);
  }
  if (grade.grain > 0 && !opts.light) {
    const p2 = noisePattern(ctx);
    if (p2) {
      ctx.save();
      ctx.globalAlpha = (grade.grain / 100) * 0.7;
      ctx.fillStyle = p2;
      ctx.fillRect(0, 0, W, H);
      ctx.restore();
    }
  }

  ctx.restore();

  // Overlays + watermark sit above the video plane.
  for (const o of project.overlays) drawOverlay(ctx, W, H, o, timeMs, scaleUnit, timeMs);
  if (project.watermark) drawWatermark(ctx, W, H);
}
