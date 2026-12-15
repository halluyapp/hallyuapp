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

import { adjustRgbSelectiveHsl, effectiveGrade, gradeToFilter, hasSelectiveHsl } from '../catalogs';
import { overlayStateAt, type OverlayState } from '../keyframes';
import type { ClipModel, GradeParams, OverlayModel, StudioProject, Timeline, TimelineEffectModel } from '../project';
import type { MaskShape } from '../registry';
import { drawVideoEffect, getNoisePattern, hashNoise, resolveEffectTransform } from './effects';
import { drawTransitionFrame, IDENTITY_TRANSITION_STYLE, type TransitionStyle } from './transitions';

export { overlayStateAt, type OverlayState };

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

/* ── Offscreen scratch buffers for Chroma Key & Feathered Masks ──────────── */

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

let maskStageCanvas: HTMLCanvasElement | null = null;
function getMaskStageScratch(w: number, h: number): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } | null {
  if (typeof document === 'undefined') return null;
  if (!maskStageCanvas) maskStageCanvas = document.createElement('canvas');
  if (maskStageCanvas.width !== w || maskStageCanvas.height !== h) {
    maskStageCanvas.width = w;
    maskStageCanvas.height = h;
  }
  const ctx = maskStageCanvas.getContext('2d');
  return ctx ? { canvas: maskStageCanvas, ctx } : null;
}

let maskShapeCanvas: HTMLCanvasElement | null = null;
function getMaskShapeScratch(w: number, h: number): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } | null {
  if (typeof document === 'undefined') return null;
  if (!maskShapeCanvas) maskShapeCanvas = document.createElement('canvas');
  if (maskShapeCanvas.width !== w || maskShapeCanvas.height !== h) {
    maskShapeCanvas.width = w;
    maskShapeCanvas.height = h;
  }
  const ctx = maskShapeCanvas.getContext('2d');
  return ctx ? { canvas: maskShapeCanvas, ctx } : null;
}

export function parseHexRgb(hex: string): [number, number, number] {
  const clean = (hex || '#00b140').replace('#', '').trim();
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

/**
 * Pure per-pixel Chroma Key with edge feathering and color spill suppression
 * matching `CHROMA_KEY_SKSL` in `skiaShaders.ts`.
 */
export function computeChromaKeyRgba(
  r: number,
  g: number,
  b: number,
  a: number,
  kr: number,
  kg: number,
  kb: number,
  tolerance: number,
  edgeSoftness = 35,
  spill = 40,
): [number, number, number, number] {
  const dr = (r - kr) / 255;
  const dg = (g - kg) / 255;
  const db = (b - kb) / 255;
  const dist = Math.sqrt(dr * dr + dg * dg + db * db);
  const thresh = Math.max(0.04, tolerance);
  const feather = Math.max(0.02, (edgeSoftness / 100) * 0.35);
  const edgeLo = Math.max(0, thresh - feather * 0.4);
  const edgeHi = thresh + feather;

  let alphaMul = 1;
  if (dist <= edgeLo) {
    alphaMul = 0;
  } else if (dist < edgeHi) {
    const t = clamp01((dist - edgeLo) / Math.max(1e-4, edgeHi - edgeLo));
    alphaMul = t * t * (3 - 2 * t);
  }

  let ro = r;
  let go = g;
  let bo = b;
  const spillAmt = clamp01(spill / 100);
  if (spillAmt > 0.001 && alphaMul > 0 && dist < thresh + feather * 2.2) {
    const tSpill = clamp01((dist - thresh) / Math.max(1e-4, feather * 2.2));
    const keyStrength = 1 - tSpill * tSpill * (3 - 2 * tSpill);
    const k = clamp01(keyStrength * spillAmt);
    const luma = 0.2126 * r + 0.7152 * g + 0.0722 * b;
    ro = Math.round(lerp(r, luma, k));
    go = Math.round(lerp(g, luma, k));
    bo = Math.round(lerp(b, luma, k));
  }

  return [ro, go, bo, Math.round(a * alphaMul)];
}

function applyChromaKeyPixels(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  color: string,
  tolerance: number,
  edgeSoftness = 35,
  spill = 40,
) {
  const [kr, kg, kb] = parseHexRgb(color);
  const img = ctx.getImageData(0, 0, w, h);
  const data = img.data;

  for (let i = 0; i < data.length; i += 4) {
    const [ro, go, bo, ao] = computeChromaKeyRgba(
      data[i]!,
      data[i + 1]!,
      data[i + 2]!,
      data[i + 3]!,
      kr,
      kg,
      kb,
      tolerance,
      edgeSoftness,
      spill,
    );
    data[i] = ro;
    data[i + 1] = go;
    data[i + 2] = bo;
    data[i + 3] = ao;
  }
  ctx.putImageData(img, 0, 0);
}

/** Sample exact RGB hex from rendered preview canvas at normalized stage coordinate (0..1). */
export function sampleStagePixelHex(canvas: HTMLCanvasElement, normX: number, normY: number): string {
  const ctx = canvas.getContext('2d');
  if (!ctx || canvas.width <= 0 || canvas.height <= 0) return '#00B140';
  const px = Math.max(0, Math.min(canvas.width - 1, Math.round(clamp01(normX) * (canvas.width - 1))));
  const py = Math.max(0, Math.min(canvas.height - 1, Math.round(clamp01(normY) * (canvas.height - 1))));
  try {
    const d = ctx.getImageData(px, py, 1, 1).data;
    const toHex = (n: number) => n.toString(16).padStart(2, '0').toUpperCase();
    return `#${toHex(d[0]!)}${toHex(d[1]!)}${toHex(d[2]!)}`;
  } catch {
    return '#00B140';
  }
}

/** Trace mask geometry centered at (0,0) matching `buildMaskSvgPath` in `skiaShaders.ts`. */
function traceMaskSubpath(
  ctx: CanvasRenderingContext2D,
  shape: MaskShape,
  W: number,
  H: number,
  mw: number,
  mh: number,
  anticlockwise = false,
) {
  const hw = Math.max(8, mw / 2);
  const hh = Math.max(8, mh / 2);
  switch (shape) {
    case 'circle':
    case 'radial':
      ctx.ellipse(0, 0, hw, hh, 0, 0, Math.PI * 2, anticlockwise);
      break;
    case 'heart': {
      const s = Math.min(hw, hh);
      ctx.moveTo(0, s * 0.78);
      ctx.bezierCurveTo(-s * 1.15, s * 0.1, -s * 0.95, -s * 0.92, 0, -s * 0.34);
      ctx.bezierCurveTo(s * 0.95, -s * 0.92, s * 1.15, s * 0.1, 0, s * 0.78);
      ctx.closePath();
      break;
    }
    case 'star': {
      const outerR = Math.min(hw, hh);
      const innerR = outerR * 0.44;
      for (let i = 0; i < 10; i++) {
        const angle = -Math.PI / 2 + (i * Math.PI) / 5;
        const r = i % 2 === 0 ? outerR : innerR;
        const px = Math.cos(angle) * r;
        const py = Math.sin(angle) * r;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      break;
    }
    case 'mirror': {
      const barW = Math.max(8, hw * 0.72);
      const gap = Math.max(6, hw * 0.22);
      ctx.rect(-(gap + barW), -hh, barW, hh * 2);
      ctx.rect(gap, -hh, barW, hh * 2);
      break;
    }
    case 'split':
      ctx.rect(-W / 2, -H / 2, W / 2, H);
      break;
    case 'linear':
      ctx.rect(-W, -hh, W * 2, mh);
      break;
    case 'rect':
    default: {
      const rr = Math.min(12, hw, hh);
      ctx.moveTo(-hw + rr, -hh);
      ctx.arcTo(hw, -hh, hw, hh, rr);
      ctx.arcTo(hw, hh, -hw, hh, rr);
      ctx.arcTo(-hw, hh, -hw, -hh, rr);
      ctx.arcTo(-hw, -hh, hw, -hh, rr);
      ctx.closePath();
      break;
    }
  }
}

function applySelectiveHslToCanvas(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  grade: GradeParams,
) {
  if (!grade.hsl || !hasSelectiveHsl(grade)) return;
  const cw = Math.max(1, Math.round(w));
  const ch = Math.max(1, Math.round(h));
  const img = ctx.getImageData(x, y, cw, ch);
  const data = img.data;
  for (let i = 0; i < data.length; i += 4) {
    if (data[i + 3]! === 0) continue;
    const [ro, go, bo] = adjustRgbSelectiveHsl(data[i]!, data[i + 1]!, data[i + 2]!, grade.hsl);
    data[i] = ro;
    data[i + 1] = go;
    data[i + 2] = bo;
  }
  ctx.putImageData(img, x, y);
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
  const userScale = clip.scale ?? 1;
  const kX = fitMode === 'fill' ? scaleX * zoom * userScale * style.scale : baseScale * zoom * userScale * style.scale;
  const kY = fitMode === 'fill' ? scaleY * zoom * userScale * style.scale : baseScale * zoom * userScale * style.scale;

  // Clip fade-in / fade-out envelope
  let clipAlpha = style.alpha * (clip.opacity ?? 1);
  if ((clip.fadeInMs ?? 0) > 0 && elapsedMs < clip.fadeInMs!) {
    clipAlpha *= clamp01(elapsedMs / clip.fadeInMs!);
  }
  const remainMs = Math.max(0, clipDurationTotalMs - elapsedMs);
  if ((clip.fadeOutMs ?? 0) > 0 && remainMs < clip.fadeOutMs!) {
    clipAlpha *= clamp01(remainMs / clip.fadeOutMs!);
  }
  if (clipAlpha <= 0.002) return;

  const hasMask = Boolean(clip.mask && clip.mask.shape !== 'none');
  const featherPx = hasMask && !light ? ((clip.mask?.feather ?? 0) / 100) * Math.min(W, H) * 0.08 : 0;
  const useFeatheredMask = hasMask && featherPx > 0.6;

  const paintPositionedAsset = (targetCtx: CanvasRenderingContext2D) => {
    const userTx = (clip.tx ?? 0) * W;
    const userTy = (clip.ty ?? 0) * H;
    targetCtx.save();
    targetCtx.translate(W / 2 + style.tx + userTx, H / 2 + style.ty + userTy);
    if (style.rot) targetCtx.rotate((style.rot * Math.PI) / 180);
    if (clip.rotate) targetCtx.rotate((clip.rotate * Math.PI) / 180);
    if (style.flipH || clip.flipH) targetCtx.scale(-1, 1);
    if (style.flipV || clip.flipV) targetCtx.scale(1, -1);
    targetCtx.scale(kX, kY);
    try {
      if (clip.chromaKey?.on && !light) {
        const targetW = Math.min(360, Math.round(sw));
        const targetH = Math.max(2, Math.round((targetW * sh) / sw));
        const scratch = getScratch(targetW, targetH);
        if (scratch) {
          scratch.ctx.clearRect(0, 0, targetW, targetH);
          scratch.ctx.drawImage(asset, sx, sy, sw, sh, 0, 0, targetW, targetH);
          applyChromaKeyPixels(
            scratch.ctx,
            targetW,
            targetH,
            clip.chromaKey.color || '#00b140',
            clip.chromaKey.tolerance ?? 0.25,
            clip.chromaKey.edgeSoftness ?? 35,
            clip.chromaKey.spill ?? 40,
          );
          targetCtx.drawImage(scratch.canvas, -sw / 2, -sh / 2, sw, sh);
          targetCtx.restore();
          return;
        }
      }
      targetCtx.drawImage(asset, sx, sy, sw, sh, -sw / 2, -sh / 2, sw, sh);
    } catch {
      /* media frame not decoded yet */
    }
    targetCtx.restore();
  };

  ctx.save();
  if (clip.blendMode && clip.blendMode !== 'normal') {
    ctx.globalCompositeOperation = clip.blendMode;
  }
  ctx.globalAlpha = clamp01(clipAlpha);

  if (useFeatheredMask && clip.mask) {
    const m = clip.mask;
    const stageScratch = getMaskStageScratch(W, H);
    const maskScratch = getMaskShapeScratch(W, H);
    if (stageScratch && maskScratch) {
      stageScratch.ctx.clearRect(0, 0, W, H);
      paintPositionedAsset(stageScratch.ctx);

      const mx = m.x * W;
      const my = m.y * H;
      const mw = Math.max(16, m.w * W);
      const mh = Math.max(16, m.h * H);
      maskScratch.ctx.save();
      maskScratch.ctx.clearRect(0, 0, W, H);
      maskScratch.ctx.filter = `blur(${featherPx.toFixed(1)}px)`;
      maskScratch.ctx.translate(mx, my);
      if (m.rotation) maskScratch.ctx.rotate((m.rotation * Math.PI) / 180);
      maskScratch.ctx.beginPath();
      traceMaskSubpath(maskScratch.ctx, m.shape as MaskShape, W, H, mw, mh, false);
      maskScratch.ctx.fillStyle = '#FFFFFF';
      maskScratch.ctx.fill();
      maskScratch.ctx.restore();
      maskScratch.ctx.filter = 'none';

      stageScratch.ctx.save();
      stageScratch.ctx.globalCompositeOperation = m.invert ? 'destination-out' : 'destination-in';
      stageScratch.ctx.drawImage(maskScratch.canvas, 0, 0);
      stageScratch.ctx.restore();

      ctx.drawImage(stageScratch.canvas, 0, 0);
      ctx.restore();
      return;
    }
  }

  // Sharp vector clip mask clipping path (or proxy fallback)
  if (hasMask && clip.mask) {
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
    traceMaskSubpath(ctx, m.shape as MaskShape, W, H, mw, mh, m.invert);
    ctx.restore();
    ctx.clip(m.invert ? 'evenodd' : 'nonzero');
  }

  paintPositionedAsset(ctx);
  ctx.restore();
}

/* ── Overlays & Keyframe Interpolation (via ../keyframes) ────────────────── */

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

  const stFilter = (() => {
    const f: string[] = [];
    if (st.blurPx > 0.2) f.push(`blur(${st.blurPx.toFixed(1)}px)`);
    if (st.filterIntensity < 0.99) f.push(`saturate(${(0.35 + 0.65 * st.filterIntensity).toFixed(2)})`);
    return f.length ? f.join(' ') : 'none';
  })();

  // Media overlays (PiP / Split-screen image or video)
  if ((o.kind === 'image' || o.kind === 'video') && o.uri) {
    const mediaAsset = assets.get(o.id);
    if (!mediaAsset) return;
    const rect = resolveMediaOverlayRect(o, W, H);
    ctx.save();
    ctx.globalAlpha = st.opacity;
    if (stFilter !== 'none') ctx.filter = stFilter;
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
    if (stFilter !== 'none') ctx.filter = stFilter;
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
  if (stFilter !== 'none') ctx.filter = stFilter;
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

  const grade = effectiveGrade(win.clip.filterId, win.clip.grade, win.clip.filterIntensity ?? 1);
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

  // Selective 8-channel HSL pixel grading pass (executes only when HSL channels are adjusted)
  if (!opts.light && hasSelectiveHsl(grade)) {
    try {
      if (opts.splitCompare) {
        const halfX = Math.floor(W / 2);
        applySelectiveHslToCanvas(ctx, halfX, 0, W - halfX, H, grade);
      } else {
        applySelectiveHslToCanvas(ctx, 0, 0, W, H, grade);
      }
    } catch {
      /* tainted cross-origin canvas */
    }
  }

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
