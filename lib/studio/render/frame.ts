/**
 * Hallyu Cut — Unified Frame & Composition Renderer.
 *
 * `drawFrame` paints any project moment `timeMs` onto a CanvasRenderingContext2D.
 * Both `CompositionStage` (live editor preview) and `webEngine` (export) execute this
 * same pipeline so preview and export stay synchronized:
 *   • Canvas background fill (solid, gradient, blurred clip frame, image)
 *   • Clip fitMode (`cover` / `contain` / `fill`), crop, pan/zoom, flip, rotate, opacity
 *   • Clip fades (fadeInMs / fadeOutMs), masks, blend modes, and chroma key
 *   • Grades + all 80+ effects (`effects.ts`) + all 46 transitions (`transitions.ts`)
 *   • Overlays: text, karaoke captions, emoji/badge stickers, shapes, PiP / split-screen media
 *   • All 13 entrances & 11 exits + keyframe easing
 *   • Optional Hallyu watermark & outro card (respecting user preference)
 */

import { clipStateAt } from '../keyframes';
import { effectiveGrade, gradeToFilter } from '../catalogs';
import type { ClipModel, OverlayModel, StudioProject, Timeline, TimelineEffectModel } from '../project';
import { drawVideoEffect, getNoisePattern, hashNoise, resolveEffectTransform } from './effects';
import { drawTransitionFrame, IDENTITY_TRANSITION_STYLE, type TransitionStyle } from './transitions';

export const DESIGN_H = 700;
export const OUTRO_MS = 800;

export type FrameAsset = HTMLVideoElement | HTMLImageElement;
export type FrameAssets = Map<string, FrameAsset>;

export interface DrawOpts {
  /** Skip heavy procedural filters/chroma-key pixel passes on constrained devices. */
  light?: boolean;
  /** Render the raw un-graded base frame on the left half for before/after comparison. */
  splitCompare?: boolean;
}

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const easeIn = (t: number) => t * t * t;
const easeOut = (t: number) => 1 - Math.pow(1 - t, 3);
const easeInOut = (t: number) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  const rr = Math.min(r, Math.max(0, w / 2), Math.max(0, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

function naturalSize(asset: FrameAsset): { w: number; h: number } {
  if (asset.tagName === 'VIDEO') {
    const v = asset as HTMLVideoElement;
    return { w: v.videoWidth || 720, h: v.videoHeight || 1280 };
  }
  const img = asset as HTMLImageElement;
  return { w: img.naturalWidth || 720, h: img.naturalHeight || 1280 };
}

/* ── Offscreen scratch canvas for Chroma Key / Mask isolation ────────────── */

let scratchCanvas: HTMLCanvasElement | null = null;
function getScratch(w: number, h: number): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } | null {
  if (typeof document === 'undefined') return null;
  if (!scratchCanvas) scratchCanvas = document.createElement('canvas');
  if (scratchCanvas.width !== w || scratchCanvas.height !== h) {
    scratchCanvas.width = w;
    scratchCanvas.height = h;
  }
  const ctx = scratchCanvas.getContext('2d', { willReadFrequently: true });
  return ctx ? { canvas: scratchCanvas, ctx } : null;
}

function parseHexRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '');
  if (clean.length === 3) {
    return [
      parseInt(clean[0]! + clean[0]!, 16) || 0,
      parseInt(clean[1]! + clean[1]!, 16) || 200,
      parseInt(clean[2]! + clean[2]!, 16) || 0,
    ];
  }
  return [
    parseInt(clean.slice(0, 2), 16) || 0,
    parseInt(clean.slice(2, 4), 16) || 200,
    parseInt(clean.slice(4, 6), 16) || 0,
  ];
}

function applyChromaKeyPixels(ctx: CanvasRenderingContext2D, w: number, h: number, color: string, tolerance: number) {
  const [kr, kg, kb] = parseHexRgb(color);
  const img = ctx.getImageData(0, 0, w, h);
  const data = img.data;
  const maxDist = Math.max(18, tolerance * 2.4);
  const softBand = maxDist * 0.3;

  for (let i = 0; i < data.length; i += 4) {
    const dr = data[i]! - kr;
    const dg = data[i + 1]! - kg;
    const db = data[i + 2]! - kb;
    const dist = Math.sqrt(dr * dr + dg * dg + db * db);
    if (dist < maxDist) {
      if (dist < maxDist - softBand) {
        data[i + 3] = 0;
      } else {
        const factor = (dist - (maxDist - softBand)) / softBand;
        data[i + 3] = Math.round(data[i + 3]! * clamp01(factor));
      }
    }
  }
  ctx.putImageData(img, 0, 0);
}

/* ── Source drawing with crop, fitMode, pan/zoom, mask, chroma ───────────── */

function drawSource(
  ctx: CanvasRenderingContext2D,
  W: number,
  H: number,
  clip: ClipModel,
  elapsedMs: number,
  asset: FrameAsset | undefined,
  style: TransitionStyle,
  clipDurationTotalMs: number,
  light?: boolean,
) {
  if (!asset) return;
  const { w: rawW, h: rawH } = naturalSize(asset);
  const crop = clip.crop;
  const sx = crop ? Math.max(0, Math.min(rawW - 2, crop.x * rawW)) : 0;
  const sy = crop ? Math.max(0, Math.min(rawH - 2, crop.y * rawH)) : 0;
  const sw = crop ? Math.max(2, Math.min(rawW - sx, crop.w * rawW)) : rawW;
  const sh = crop ? Math.max(2, Math.min(rawH - sy, crop.h * rawH)) : rawH;

  const rotated = clip.rotate === 90 || clip.rotate === 270;
  const boxW = rotated ? H : W;
  const boxH = rotated ? W : H;
  const fitMode = clip.fitMode ?? 'cover';
  const scaleX = boxW / sw;
  const scaleY = boxH / sh;
  const baseScale = fitMode === 'contain' ? Math.min(scaleX, scaleY) : Math.max(scaleX, scaleY);

  const progress = clamp01(elapsedMs / Math.max(1, clip.outMs - clip.inMs));
  const zoom = clip.kenBurns ? lerp(clip.kenBurns.from, clip.kenBurns.to, progress) : 1;
  const kf = clipStateAt(clip, elapsedMs);
  const userScale = kf.scale;
  const kX = fitMode === 'fill' ? scaleX * zoom * userScale * style.scale : baseScale * zoom * userScale * style.scale;
  const kY = fitMode === 'fill' ? scaleY * zoom * userScale * style.scale : baseScale * zoom * userScale * style.scale;

  // Clip fade-in / fade-out envelope
  let clipAlpha = style.alpha * kf.opacity;
  if ((clip.fadeInMs ?? 0) > 0 && elapsedMs < clip.fadeInMs!) {
    clipAlpha *= clamp01(elapsedMs / clip.fadeInMs!);
  }
  const remainMs = Math.max(0, clipDurationTotalMs - elapsedMs);
  if ((clip.fadeOutMs ?? 0) > 0 && remainMs < clip.fadeOutMs!) {
    clipAlpha *= clamp01(remainMs / clip.fadeOutMs!);
  }
  if (clipAlpha <= 0.002) return;

  ctx.save();
  if (clip.blendMode && clip.blendMode !== 'normal') {
    ctx.globalCompositeOperation = clip.blendMode;
  }
  ctx.globalAlpha = clamp01(clipAlpha);

  // Optional clip mask clipping path
  if (clip.mask && clip.mask.shape !== 'none') {
    const m = clip.mask;
    const mx = m.x * W;
    const my = m.y * H;
    const mw = Math.max(16, m.w * W);
    const mh = Math.max(16, m.h * H);
    ctx.beginPath();
    if (m.invert) ctx.rect(0, 0, W, H);
    ctx.save();
    ctx.translate(mx, my);
    if (m.rotation) ctx.rotate((m.rotation * Math.PI) / 180);
    if (m.shape === 'circle' || m.shape === 'radial') {
      ctx.ellipse(0, 0, mw / 2, mh / 2, 0, 0, Math.PI * 2, m.invert);
    } else if (m.shape === 'split') {
      ctx.rect(-W / 2, -H / 2, W / 2, H);
    } else if (m.shape === 'linear') {
      ctx.rect(-W, -mh / 2, W * 2, mh);
    } else {
      roundRect(ctx, -mw / 2, -mh / 2, mw, mh, 12);
    }
    ctx.restore();
    ctx.clip(m.invert ? 'evenodd' : 'nonzero');
  }

  const userTx = kf.tx * W;
  const userTy = kf.ty * H;
  ctx.translate(W / 2 + style.tx + userTx, H / 2 + style.ty + userTy);
  if (style.rot) ctx.rotate((style.rot * Math.PI) / 180);
  if (kf.spin) ctx.rotate((kf.spin * Math.PI) / 180);
  if (clip.rotate) ctx.rotate((clip.rotate * Math.PI) / 180);
  if (style.flipH || clip.flipH) ctx.scale(-1, 1);
  if (style.flipV || clip.flipV) ctx.scale(1, -1);
  ctx.scale(kX, kY);

  try {
    if (clip.chromaKey?.on && !light) {
      const targetW = Math.min(360, Math.round(sw));
      const targetH = Math.max(2, Math.round((targetW * sh) / sw));
      const scratch = getScratch(targetW, targetH);
      if (scratch) {
        scratch.ctx.clearRect(0, 0, targetW, targetH);
        scratch.ctx.drawImage(asset, sx, sy, sw, sh, 0, 0, targetW, targetH);
        applyChromaKeyPixels(scratch.ctx, targetW, targetH, clip.chromaKey.color || '#00FF00', clip.chromaKey.tolerance || 40);
        ctx.drawImage(scratch.canvas, -sw / 2, -sh / 2, sw, sh);
        ctx.restore();
        return;
      }
    }
    ctx.drawImage(asset, sx, sy, sw, sh, -sw / 2, -sh / 2, sw, sh);
  } catch {
    /* media frame not decoded yet */
  }
  ctx.restore();
}

/* ── Overlays & Keyframe Interpolation (§11–§13) ─────────────────────────── */

export interface OverlayState {
  x: number;
  y: number;
  scale: number;
  rotation: number;
  opacity: number;
  reveal: number | null;
  blurPx: number;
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
  };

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
      blurPx: 0,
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
      const p =
        b.ease === 'linear'
          ? raw
          : b.ease === 'ease-in'
            ? easeIn(raw)
            : b.ease === 'ease-out'
              ? easeOut(raw)
              : b.ease === 'snap'
                ? raw < 1
                  ? 0
                  : 1
                : easeInOut(raw);
      state = {
        x: lerp(a.v.x, b.v.x, p),
        y: lerp(a.v.y, b.v.y, p),
        scale: lerp(a.v.scale, b.v.scale, p),
        rotation: lerp(a.v.rotation, b.v.rotation, p),
        opacity: lerp(a.v.opacity, b.v.opacity, p),
        reveal: null,
        blurPx: 0,
      };
      break;
    }
    state = { ...b.v };
  }

  // Entrance modifiers (all 13 presets from §11)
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
        state.blurPx = (1 - e) * 8;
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

  // Exit modifiers (all 11 presets from §11)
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

function resolveMediaOverlayRect(o: OverlayModel, W: number, H: number): { x: number; y: number; w: number; h: number } {
  switch (o.layoutMode) {
    case 'pip-tr':
      return { x: W * 0.65, y: H * 0.06, w: W * 0.3, h: H * 0.28 };
    case 'pip-tl':
      return { x: W * 0.05, y: H * 0.06, w: W * 0.3, h: H * 0.28 };
    case 'pip-br':
      return { x: W * 0.65, y: H * 0.66, w: W * 0.3, h: H * 0.28 };
    case 'pip-bl':
      return { x: W * 0.05, y: H * 0.66, w: W * 0.3, h: H * 0.28 };
    case 'split-h':
      return { x: W * 0.5, y: 0, w: W * 0.5, h: H };
    case 'split-v':
      return { x: 0, y: H * 0.5, w: W, h: H * 0.5 };
    case 'free':
    default: {
      const rw = W * 0.36 * o.scale;
      const rh = H * 0.32 * o.scale;
      return { x: o.x * W - rw / 2, y: o.y * H - rh / 2, w: rw, h: rh };
    }
  }
}

function drawOverlay(
  ctx: CanvasRenderingContext2D,
  W: number,
  H: number,
  o: OverlayModel,
  t: number,
  scaleUnit: number,
  assets: FrameAssets,
) {
  const st = overlayStateAt(o, t);
  if (!st) return;

  // Media overlays (PiP / Split-screen image or video)
  if ((o.kind === 'image' || o.kind === 'video') && o.uri) {
    const mediaAsset = assets.get(o.id);
    if (!mediaAsset) return;
    const rect = resolveMediaOverlayRect(o, W, H);
    ctx.save();
    ctx.globalAlpha = st.opacity;
    if (st.rotation && (!o.layoutMode || o.layoutMode === 'free')) {
      ctx.translate(rect.x + rect.w / 2, rect.y + rect.h / 2);
      ctx.rotate((st.rotation * Math.PI) / 180);
      ctx.translate(-(rect.x + rect.w / 2), -(rect.y + rect.h / 2));
    }
    const radius = o.layoutMode === 'split-h' || o.layoutMode === 'split-v' ? 0 : 14 * scaleUnit;
    roundRect(ctx, rect.x, rect.y, rect.w, rect.h, radius);
    ctx.clip();
    const { w: sw, h: sh } = naturalSize(mediaAsset);
    const scale = Math.max(rect.w / sw, rect.h / sh);
    const dw = sw * scale;
    const dh = sh * scale;
    try {
      ctx.drawImage(mediaAsset, rect.x + (rect.w - dw) / 2, rect.y + (rect.h - dh) / 2, dw, dh);
    } catch {
      /* ignore */
    }
    ctx.restore();
    if (radius > 0) {
      ctx.save();
      ctx.globalAlpha = st.opacity;
      ctx.strokeStyle = 'rgba(255,255,255,0.75)';
      ctx.lineWidth = Math.max(1.5, 2 * scaleUnit);
      roundRect(ctx, rect.x, rect.y, rect.w, rect.h, radius);
      ctx.stroke();
      ctx.restore();
    }
    return;
  }

  // Graphic Shapes (§13)
  if (o.kind === 'shape') {
    const bw = 180 * scaleUnit * st.scale;
    const bh = (o.shape === 'circle' ? 180 : o.shape === 'pill' ? 56 : 120) * scaleUnit * st.scale;
    ctx.save();
    ctx.globalAlpha = st.opacity;
    ctx.translate(st.x * W, st.y * H);
    if (st.rotation) ctx.rotate((st.rotation * Math.PI) / 180);
    ctx.fillStyle = o.shapeColor || 'rgba(225,29,72,0.28)';
    ctx.strokeStyle = o.shapeBorder || '#FFFFFF';
    ctx.lineWidth = Math.max(2, 3 * scaleUnit);

    if (o.shape === 'circle') {
      ctx.beginPath();
      ctx.arc(0, 0, Math.max(0.5, bw / 2), 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    } else if (o.shape === 'arrow') {
      ctx.beginPath();
      ctx.moveTo(-bw * 0.4, 0);
      ctx.lineTo(bw * 0.25, 0);
      ctx.lineTo(bw * 0.1, -bh * 0.25);
      ctx.moveTo(bw * 0.25, 0);
      ctx.lineTo(bw * 0.1, bh * 0.25);
      ctx.stroke();
    } else if (o.shape === 'frame') {
      roundRect(ctx, -bw / 2, -bh / 2, bw, bh, 12 * scaleUnit);
      ctx.stroke();
    } else {
      roundRect(ctx, -bw / 2, -bh / 2, bw, bh, o.shape === 'pill' ? bh / 2 : 16 * scaleUnit);
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();
    return;
  }

  const size = (o.style?.fontSize ?? 30) * scaleUnit * st.scale;
  ctx.save();
  ctx.globalAlpha = st.opacity;
  if (st.blurPx > 0.2) ctx.filter = `blur(${st.blurPx.toFixed(1)}px)`;
  ctx.translate(st.x * W, st.y * H);
  if (st.rotation) ctx.rotate((st.rotation * Math.PI) / 180);

  if (o.kind === 'text' || o.kind === 'caption' || o.emoji === undefined) {
    const rawText = o.speaker ? `${o.speaker}: ${o.text ?? ''}` : (o.text ?? '');
    const shown = st.reveal !== null ? rawText.slice(0, st.reveal) : rawText;
    const weight = o.style?.weight ?? '600';
    const fontFamily = o.style?.fontFamily || '"Pretendard", "Pretendard-SemiBold", "Helvetica Neue", sans-serif';
    ctx.font = `${o.style?.italic ? 'italic ' : ''}${weight} ${size}px ${fontFamily}`;
    ctx.textAlign = o.style?.align ?? 'center';
    ctx.textBaseline = 'middle';

    const ax = o.style?.align === 'left' ? -W * 0.4 : o.style?.align === 'right' ? W * 0.4 : 0;
    const maxAllowedW = W * 0.86;
    const rawLines = shown.split('\n');
    const lines: string[] = [];
    for (const rawLine of rawLines) {
      if (ctx.measureText(rawLine).width <= maxAllowedW || !rawLine.includes(' ')) {
        lines.push(rawLine);
        continue;
      }
      const words = rawLine.split(/\s+/);
      let current = '';
      for (const word of words) {
        const candidate = current ? `${current} ${word}` : word;
        if (current && ctx.measureText(candidate).width > maxAllowedW) {
          lines.push(current);
          current = word;
        } else {
          current = candidate;
        }
      }
      if (current) lines.push(current);
    }
    const lineH = size * (o.style?.lineHeight ?? 1.24);
    const hasKaraokeWords = o.kind === 'caption' && Boolean(o.words?.length) && st.reveal === null;

    if (hasKaraokeWords && o.words) {
      type KaraokePiece = { text: string; startMs: number; endMs: number; isSpeaker?: boolean };
      const allPieces: KaraokePiece[] = [];
      if (o.speaker) {
        allPieces.push({ text: `${o.speaker}:`, startMs: -1, endMs: -1, isSpeaker: true });
      }
      for (const w of o.words) {
        allPieces.push({ text: w.word, startMs: w.startMs, endMs: w.endMs });
      }
      const spaceW = ctx.measureText(' ').width;
      const wrappedLines: { pieces: (KaraokePiece & { w: number })[]; width: number }[] = [];
      let curPieces: (KaraokePiece & { w: number })[] = [];
      let curW = 0;

      for (const piece of allPieces) {
        const pw = ctx.measureText(piece.text).width;
        const needed = curPieces.length > 0 ? curW + spaceW + pw : pw;
        if (curPieces.length > 0 && needed > maxAllowedW) {
          wrappedLines.push({ pieces: curPieces, width: curW });
          curPieces = [{ ...piece, w: pw }];
          curW = pw;
        } else {
          curPieces.push({ ...piece, w: pw });
          curW = needed;
        }
      }
      if (curPieces.length > 0) wrappedLines.push({ pieces: curPieces, width: curW });

      const totalTextH = wrappedLines.length * lineH;
      const maxLineW = Math.max(...wrappedLines.map((l) => l.width), size);
      if (o.style?.boxColor) {
        const padX = (o.style.padding ?? 12) * scaleUnit * st.scale;
        const padY = (o.style.padding ?? 8) * scaleUnit * st.scale;
        const bw = maxLineW + padX * 2;
        const bh = totalTextH + padY * 1.4;
        const bx = o.style.align === 'left' ? ax - padX : o.style.align === 'right' ? ax - bw + padX : -bw / 2;
        ctx.fillStyle = o.style.boxColor;
        roundRect(ctx, bx, -bh / 2, bw, bh, size * 0.25);
        ctx.fill();
      }
      if (o.style?.shadow) {
        ctx.shadowColor = 'rgba(0,0,0,0.78)';
        ctx.shadowBlur = size * 0.28;
        ctx.shadowOffsetY = size * 0.06;
      }

      ctx.textAlign = 'left';
      const startY = -((wrappedLines.length - 1) * lineH) / 2;
      wrappedLines.forEach((line, lIdx) => {
        const ly = startY + lIdx * lineH;
        let cursorX =
          o.style?.align === 'left'
            ? ax
            : o.style?.align === 'right'
              ? ax - line.width
              : ax - line.width / 2;
        for (const token of line.pieces) {
          const active = !token.isSpeaker && t >= token.startMs && t <= token.endMs;
          if (o.style?.stroke && (o.style.strokeWidth ?? 0) > 0) {
            ctx.lineWidth = o.style.strokeWidth! * scaleUnit * st.scale;
            ctx.strokeStyle = o.style.stroke;
            ctx.lineJoin = 'round';
            ctx.strokeText(token.text, cursorX, ly);
          }
          ctx.fillStyle = token.isSpeaker ? '#FDA4AF' : active ? '#FFE24D' : (o.style?.color ?? '#FFFFFF');
          ctx.fillText(token.text, cursorX, ly);
          cursorX += token.w + spaceW;
        }
      });
    } else {
      const totalTextH = lines.length * lineH;
      const maxLineW = Math.max(...lines.map((l) => ctx.measureText(l).width), size);

      if (o.style?.boxColor) {
        const padX = (o.style.padding ?? 12) * scaleUnit * st.scale;
        const padY = (o.style.padding ?? 8) * scaleUnit * st.scale;
        const bw = maxLineW + padX * 2;
        const bh = totalTextH + padY * 1.4;
        const bx = o.style.align === 'left' ? ax - padX : o.style.align === 'right' ? ax - bw + padX : -bw / 2;
        ctx.fillStyle = o.style.boxColor;
        roundRect(ctx, bx, -bh / 2, bw, bh, size * 0.25);
        ctx.fill();
      }

      if (o.style?.shadow) {
        ctx.shadowColor = 'rgba(0,0,0,0.78)';
        ctx.shadowBlur = size * 0.28;
        ctx.shadowOffsetY = size * 0.06;
      }

      const startY = -((lines.length - 1) * lineH) / 2;
      lines.forEach((line, idx) => {
        const ly = startY + idx * lineH;
        if (o.style?.stroke && (o.style.strokeWidth ?? 0) > 0) {
          ctx.lineWidth = o.style.strokeWidth! * scaleUnit * st.scale;
          ctx.strokeStyle = o.style.stroke;
          ctx.lineJoin = 'round';
          ctx.strokeText(line, ax, ly);
        }
        ctx.fillStyle = o.style?.color ?? '#FFFFFF';
        ctx.fillText(line, ax, ly);
      });
    }
    ctx.shadowColor = 'transparent';
    ctx.shadowBlur = 0;
  } else {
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
}

/* ── Watermark & Outro (strictly optional, §23) ──────────────────────────── */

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
  ctx.fillText(word, W / 2 - dotR * 1.4, H / 2 - size * 0.1);
  ctx.fillStyle = '#E11D48';
  ctx.beginPath();
  ctx.arc(W / 2 + m.width / 2 - dotR * 0.2 + dotR * 2, H / 2 - size * 0.1, dotR, 0, Math.PI * 2);
  ctx.fill();
  ctx.font = `600 ${size * 0.34}px "Pretendard", "Helvetica Neue", sans-serif`;
  ctx.fillStyle = 'rgba(255,255,255,0.72)';
  ctx.fillText('CUT IT. SHARE IT.', W / 2, H / 2 + size * 0.85);
  ctx.restore();
}

function drawCanvasBackground(
  ctx: CanvasRenderingContext2D,
  W: number,
  H: number,
  project: StudioProject,
  activeAsset?: FrameAsset,
) {
  const bg = project.background;
  if (!bg || bg.type === 'solid') {
    ctx.fillStyle = bg?.color || '#000000';
    ctx.fillRect(0, 0, W, H);
    return;
  }
  if (bg.type === 'gradient') {
    const grad = ctx.createLinearGradient(0, 0, W, H);
    grad.addColorStop(0, bg.color || '#18181B');
    grad.addColorStop(1, bg.color2 || '#E11D48');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);
    return;
  }
  if (bg.type === 'blur' && activeAsset) {
    ctx.fillStyle = '#09090B';
    ctx.fillRect(0, 0, W, H);
    ctx.save();
    ctx.filter = 'blur(22px) brightness(0.65)';
    const { w: sw, h: sh } = naturalSize(activeAsset);
    const sc = Math.max(W / sw, H / sh) * 1.15;
    try {
      ctx.drawImage(activeAsset, W / 2 - (sw * sc) / 2, H / 2 - (sh * sc) / 2, sw * sc, sh * sc);
    } catch {
      /* skip */
    }
    ctx.restore();
    return;
  }
  ctx.fillStyle = bg.color || '#000000';
  ctx.fillRect(0, 0, W, H);
}

/* ── Main Composition Draw Entrypoint ────────────────────────────────────── */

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

  if (project.outro && timeMs >= total) {
    const p = clamp01((timeMs - total) / OUTRO_MS);
    drawOutro(ctx, W, H, p);
    return;
  }

  ctx.save();
  const windows = timeline.windows;
  if (windows.length === 0) {
    drawCanvasBackground(ctx, W, H, project);
    ctx.restore();
    return;
  }

  let activeIndex = 0;
  for (let i = 0; i < windows.length; i++) {
    if (timeMs >= windows[i]!.startMs) activeIndex = i;
  }
  const win = windows[activeIndex]!;
  const elapsed = timeMs - win.startMs;

  drawCanvasBackground(ctx, W, H, project, assets.get(win.clip.id));

  const fxTrackHidden = !!project.tracks?.hiddenTracks?.includes('fx');
  const activeTimedFx: TimelineEffectModel[] = fxTrackHidden
    ? []
    : (project.timelineEffects ?? []).filter((fx) => !fx.hidden && timeMs >= fx.startMs && timeMs <= fx.endMs);
  const timedFxIds = activeTimedFx.map((f) => f.effectId);
  const timedFxParamMap: Record<string, Record<string, number>> = {};
  for (const f of activeTimedFx) {
    if (f.params) timedFxParamMap[f.effectId] = f.params;
  }

  const grade = effectiveGrade(win.clip.filterId, win.clip.grade);
  const filterCss = gradeToFilter(grade);

  const drawClip = (style: TransitionStyle, clip: ClipModel, elapsedMs: number) => {
    const asset = assets.get(clip.id);
    const clipWin = windows.find((w) => w.clip.id === clip.id);
    const clipDelta = resolveEffectTransform(clip.effects, timeMs + elapsedMs, W, clip.id.length * 7, clip.effectParams);
    const trackDelta =
      timedFxIds.length > 0
        ? resolveEffectTransform(timedFxIds, timeMs, W, 31, timedFxParamMap)
        : { tx: 0, ty: 0, scaleX: 1, scaleY: 1, rotDeg: 0 };

    const transform: TransitionStyle = {
      ...style,
      tx: style.tx + clipDelta.tx + trackDelta.tx,
      ty: style.ty + clipDelta.ty + trackDelta.ty,
      scale: style.scale * ((clipDelta.scaleX + clipDelta.scaleY) / 2) * ((trackDelta.scaleX + trackDelta.scaleY) / 2),
      rot: style.rot + clipDelta.rotDeg + trackDelta.rotDeg,
      flipH: style.flipH !== (clipDelta.scaleX < 0) !== (trackDelta.scaleX < 0),
      flipV: style.flipV !== (clipDelta.scaleY < 0) !== (trackDelta.scaleY < 0),
    };

    drawSource(ctx, W, H, clip, elapsedMs, asset, transform, clipWin?.durationMs ?? 1000, opts.light);

    for (const fx of clip.effects) {
      drawVideoEffect(ctx, W, H, fx, timeMs + elapsedMs, clip.id.length * 7, {
        light: opts.light,
        params: clip.effectParams?.[fx],
      });
    }
  };

  if (!opts.splitCompare) {
    ctx.filter = filterCss;
  }

  const next = windows[activeIndex + 1];
  const trans = win.clip.transitionOut;
  const inOverlap = !!next && !!trans && trans.durationMs > 0 && timeMs >= next.startMs && elapsed <= win.durationMs;

  if (opts.splitCompare) {
    // Left half: ungraded/unfiltered source for accurate before/after inspection
    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, W / 2, H);
    ctx.clip();
    drawSource(ctx, W, H, win.clip, elapsed, assets.get(win.clip.id), IDENTITY_TRANSITION_STYLE, win.durationMs, true);
    ctx.restore();

    // Right half: full graded + effected composition
    ctx.save();
    ctx.beginPath();
    ctx.rect(W / 2, 0, W / 2, H);
    ctx.clip();
    ctx.filter = filterCss;
    drawClip({ ...IDENTITY_TRANSITION_STYLE }, win.clip, elapsed);
    ctx.restore();

    // Crisp split divider line
    ctx.save();
    ctx.strokeStyle = 'rgba(255,255,255,0.9)';
    ctx.lineWidth = Math.max(1.5, 2 * scaleUnit);
    ctx.beginPath();
    ctx.moveTo(W / 2, 0);
    ctx.lineTo(W / 2, H);
    ctx.stroke();
    ctx.restore();
  } else if (inOverlap && next && trans) {
    const overlapTotal = Math.min(trans.durationMs, Math.floor(win.durationMs * 0.4), Math.floor(next.durationMs * 0.4));
    const p = clamp01((timeMs - next.startMs) / Math.max(1, overlapTotal));
    drawTransitionFrame(ctx, W, H, trans.id, p, drawClip, drawClip, win.clip, next.clip, elapsed, timeMs - next.startMs);
  } else {
    drawClip({ ...IDENTITY_TRANSITION_STYLE }, win.clip, elapsed);
  }

  ctx.filter = 'none';

  // Vignette & film grain from the active grade
  if (grade.vignette > 0) {
    const grad = ctx.createRadialGradient(W / 2, H / 2, Math.min(W, H) * 0.3, W / 2, H / 2, Math.max(W, H) * 0.75);
    grad.addColorStop(0, 'rgba(0,0,0,0)');
    grad.addColorStop(1, `rgba(0,0,0,${(grade.vignette / 100) * 0.75})`);
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, W, H);
  }
  if (grade.grain > 0 && !opts.light) {
    const p2 = getNoisePattern(ctx);
    if (p2) {
      ctx.save();
      ctx.globalAlpha = (grade.grain / 100) * 0.7;
      ctx.fillStyle = p2;
      ctx.fillRect(0, 0, W, H);
      ctx.restore();
    }
  }

  if (activeTimedFx.length > 0) {
    ctx.save();
    if (opts.splitCompare) {
      ctx.beginPath();
      ctx.rect(W / 2, 0, W / 2, H);
      ctx.clip();
    }
    for (const tfx of activeTimedFx) {
      drawVideoEffect(ctx, W, H, tfx.effectId, Math.max(0, timeMs - tfx.startMs), 31 + tfx.id.length * 5, {
        light: opts.light,
        params: tfx.params,
      });
    }
    ctx.restore();
  }

  ctx.restore();

  // Overlays & optional watermark sit above video plane & timed FX
  const overlaysHidden = project.tracks?.hiddenTracks?.includes('overlay');
  if (!overlaysHidden) {
    const sorted = [...project.overlays].sort((a, b) => (a.layer ?? 0) - (b.layer ?? 0));
    for (const o of sorted) drawOverlay(ctx, W, H, o, timeMs, scaleUnit, assets);
  }
  if (project.watermark) drawWatermark(ctx, W, H);
}

/**
 * Render an animated preview tile (used by AnimatedEffectPreview in the Effects / Transitions gallery)
 * using either the user's real thumbnail image or a rich stylized K-drama synthetic backdrop.
 */
export function drawAnimatedPreviewSample(
  ctx: CanvasRenderingContext2D,
  W: number,
  H: number,
  mode: 'effect' | 'transition' | 'filter',
  itemId: string,
  tMs: number,
  sampleImage?: HTMLImageElement | null,
  params?: Record<string, number>,
): void {
  const drawBackdrop = (variant: 'A' | 'B', extra?: TransitionStyle) => {
    ctx.save();
    if (extra) {
      ctx.globalAlpha = clamp01(extra.alpha);
      ctx.translate(W / 2 + extra.tx, H / 2 + extra.ty);
      if (extra.rot) ctx.rotate((extra.rot * Math.PI) / 180);
      ctx.scale(extra.scale, extra.scale);
      ctx.translate(-W / 2, -H / 2);
    }
    if (sampleImage && sampleImage.complete && sampleImage.naturalWidth > 0) {
      const sw = sampleImage.naturalWidth;
      const sh = sampleImage.naturalHeight;
      const sc = Math.max(W / sw, H / sh);
      if (variant === 'B') ctx.filter = 'hue-rotate(24deg) saturate(1.15)';
      ctx.drawImage(sampleImage, W / 2 - (sw * sc) / 2, H / 2 - (sh * sc) / 2, sw * sc, sh * sc);
      ctx.filter = 'none';
    } else {
      const grad = ctx.createLinearGradient(0, 0, W, H);
      if (variant === 'A') {
        grad.addColorStop(0, '#1e1b4b');
        grad.addColorStop(0.55, '#be185d');
        grad.addColorStop(1, '#fb7185');
      } else {
        grad.addColorStop(0, '#0f172a');
        grad.addColorStop(0.55, '#0284c7');
        grad.addColorStop(1, '#38bdf8');
      }
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, W, H);
      ctx.fillStyle = 'rgba(255,255,255,0.16)';
      ctx.beginPath();
      ctx.arc(W * (variant === 'A' ? 0.35 : 0.65), H * 0.42, Math.min(W, H) * 0.22, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  };

  ctx.clearRect(0, 0, W, H);

  if (mode === 'filter') {
    const g = effectiveGrade(itemId, null);
    ctx.filter = gradeToFilter(g);
    drawBackdrop('A');
    ctx.filter = 'none';
    return;
  }

  if (mode === 'effect') {
    const delta = resolveEffectTransform([itemId], tMs, W, 17, { [itemId]: params ?? {} });
    drawBackdrop('A', {
      ...IDENTITY_TRANSITION_STYLE,
      tx: delta.tx,
      ty: delta.ty,
      scale: (delta.scaleX + delta.scaleY) / 2,
      rot: delta.rotDeg,
    });
    drawVideoEffect(ctx, W, H, itemId, tMs, 17, { light: true, params });
    return;
  }

  // Transition preview: loop 1.6s cycle [0..0.15 hold A, 0.15..0.85 transition A->B, 0.85..1 hold B]
  const safeMs = Math.max(0, tMs);
  const cycle = ((safeMs % 1600) / 1600);
  if (cycle < 0.15) {
    drawBackdrop('A');
    return;
  }
  if (cycle > 0.85) {
    drawBackdrop('B');
    return;
  }
  const p = clamp01((cycle - 0.15) / 0.7);
  const dummyA: ClipModel = {
    id: 'prevA',
    uri: '',
    sourceDurationMs: 2000,
    inMs: 0,
    outMs: 2000,
    speed: 1,
    volume: 1,
    muted: true,
    filterId: 'none',
    grade: null,
    effects: [],
    rotate: 0,
    flipH: false,
    flipV: false,
    kenBurns: null,
    transitionOut: null,
  };
  const dummyB = { ...dummyA, id: 'prevB' };
  drawTransitionFrame(
    ctx,
    W,
    H,
    itemId,
    p,
    (st) => drawBackdrop('A', st),
    (st) => drawBackdrop('B', st),
    dummyA,
    dummyB,
    0,
    0,
  );
  void hashNoise;
}
