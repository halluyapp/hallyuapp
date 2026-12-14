/**
 * Hallyu Cut — Modular Transition Renderer.
 *
 * Implements every transition declared in `TRANSITION_REGISTRY` (`lib/studio/registry.ts`).
 */

import { hashNoise } from './effects';
import type { ClipModel } from '../project';

export interface TransitionStyle {
  alpha: number;
  tx: number;
  ty: number;
  scale: number;
  rot: number;
  flipH: boolean;
  flipV: boolean;
}

export const IDENTITY_TRANSITION_STYLE: TransitionStyle = {
  alpha: 1,
  tx: 0,
  ty: 0,
  scale: 1,
  rot: 0,
  flipH: false,
  flipV: false,
};

export type DrawClipCallback = (style: TransitionStyle, clip: ClipModel, elapsedMs: number) => void;

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const easeOut = (t: number) => 1 - Math.pow(1 - t, 3);
const easeInOut = (t: number) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);

export function drawTransitionFrame(
  ctx: CanvasRenderingContext2D,
  W: number,
  H: number,
  id: string,
  p: number,
  drawA: DrawClipCallback,
  drawB: DrawClipCallback,
  clipA: ClipModel,
  clipB: ClipModel,
  elapsedA: number,
  elapsedB: number,
): void {
  const e = easeInOut(p);
  const base: TransitionStyle = { ...IDENTITY_TRANSITION_STYLE };

  switch (id) {
    case 'fade-black':
    case 'fade-from-black':
    case 'fade-white':
    case 'fade-from-white': {
      const color = id.includes('white') ? '#fff' : '#000';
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
    case 'dissolve':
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
      drawA({ ...base, ty: -e * H }, clipA, elapsedA);
      drawB({ ...base, ty: (1 - e) * H }, clipB, elapsedB);
      break;
    case 'slide-down':
      drawA({ ...base, ty: e * H }, clipA, elapsedA);
      drawB({ ...base, ty: -(1 - e) * H }, clipB, elapsedB);
      break;

    case 'push-left':
    case 'whip-pan':
      drawA({ ...base, tx: -e * W, scale: 1 - e * 0.14, alpha: 1 - e * 0.55 }, clipA, elapsedA);
      drawB({ ...base, tx: (1 - e) * W }, clipB, elapsedB);
      break;
    case 'push-right':
      drawA({ ...base, tx: e * W, scale: 1 - e * 0.14, alpha: 1 - e * 0.55 }, clipA, elapsedA);
      drawB({ ...base, tx: -(1 - e) * W }, clipB, elapsedB);
      break;
    case 'push-up':
      drawA({ ...base, ty: -e * H, scale: 1 - e * 0.12, alpha: 1 - e * 0.55 }, clipA, elapsedA);
      drawB({ ...base, ty: (1 - e) * H }, clipB, elapsedB);
      break;
    case 'push-down':
      drawA({ ...base, ty: e * H, scale: 1 - e * 0.12, alpha: 1 - e * 0.55 }, clipA, elapsedA);
      drawB({ ...base, ty: -(1 - e) * H }, clipB, elapsedB);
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
    case 'wipe-right':
      drawA(base, clipA, elapsedA);
      ctx.save();
      ctx.beginPath();
      ctx.rect(W * (1 - e), 0, W * e, H);
      ctx.clip();
      drawB(base, clipB, elapsedB);
      ctx.restore();
      break;
    case 'wipe-up':
      drawA(base, clipA, elapsedA);
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, H * (1 - e), W, H * e);
      ctx.clip();
      drawB(base, clipB, elapsedB);
      ctx.restore();
      break;
    case 'wipe-down':
      drawA(base, clipA, elapsedA);
      ctx.save();
      ctx.beginPath();
      ctx.rect(0, 0, W, H * e);
      ctx.clip();
      drawB(base, clipB, elapsedB);
      ctx.restore();
      break;
    case 'split-wipe':
      drawA(base, clipA, elapsedA);
      ctx.save();
      ctx.beginPath();
      ctx.rect(W / 2 - (W * e) / 2, 0, W * e, H);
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
        ctx.rect(0, (H / strips) * i, W, (H / strips) * e);
      }
      ctx.clip();
      drawB(base, clipB, elapsedB);
      ctx.restore();
      break;
    }
    case 'shutter': {
      drawA(base, clipA, elapsedA);
      const bar = H * 0.5 * (1 - Math.abs(e - 0.5) * 2);
      if (p >= 0.5) drawB(base, clipB, elapsedB);
      ctx.save();
      ctx.fillStyle = '#000';
      ctx.fillRect(0, 0, W, bar);
      ctx.fillRect(0, H - bar, W, bar);
      ctx.restore();
      break;
    }

    case 'zoom-in':
    case 'camera-push':
      drawA({ ...base, scale: 1 + e * 0.5, alpha: 1 - e }, clipA, elapsedA);
      drawB({ ...base, scale: lerp(1.38, 1, e), alpha: e }, clipB, elapsedB);
      break;
    case 'zoom-out':
    case 'pull-back':
      drawA({ ...base, scale: lerp(1, 0.78, e), alpha: 1 - e }, clipA, elapsedA);
      drawB({ ...base, scale: lerp(0.62, 1, e), alpha: e }, clipB, elapsedB);
      break;
    case 'motion-blur-sweep':
      drawA({ ...base, tx: -e * W * 0.35, scale: 1 + e * 0.1, alpha: 1 - e }, clipA, elapsedA);
      drawB({ ...base, tx: (1 - e) * W * 0.35, scale: lerp(1.12, 1, e), alpha: e }, clipB, elapsedB);
      break;
    case 'spin':
    case 'rotation':
      drawA({ ...base, rot: e * 90, scale: 1 - e * 0.15, alpha: 1 - e }, clipA, elapsedA);
      drawB({ ...base, rot: (1 - e) * -90, scale: lerp(1.15, 1, e), alpha: e }, clipB, elapsedB);
      break;

    case 'circle-iris':
    case 'heart-iris':
    case 'star-iris': {
      drawA(base, clipA, elapsedA);
      const cx = W / 2;
      const cy = H / 2;
      const r = Math.max(0.5, easeOut(p) * Math.max(W, H) * 0.78);
      ctx.save();
      ctx.beginPath();
      if (id === 'circle-iris') {
        ctx.arc(cx, cy, r, 0, Math.PI * 2);
      } else if (id === 'heart-iris') {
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
    case 'rgb-split-cut':
    case 'vhs': {
      drawA(base, clipA, elapsedA);
      ctx.save();
      ctx.globalAlpha = clamp01(e * 1.3);
      const slices = id === 'vhs' ? 5 : 8;
      for (let i = 0; i < slices; i++) {
        const sy = (H / slices) * i;
        const sh = H / slices;
        const off = (hashNoise(i * 31 + Math.floor(p * 20)) - 0.5) * (id === 'glitch' ? 60 : 34) * (W / 720);
        ctx.save();
        ctx.beginPath();
        ctx.rect(0, sy, W, sh);
        ctx.clip();
        drawB({ ...base, tx: off }, clipB, elapsedB);
        ctx.restore();
      }
      if (id === 'glitch' || id === 'rgb-split-cut') {
        ctx.globalCompositeOperation = 'screen';
        ctx.globalAlpha = 0.34;
        ctx.filter = 'hue-rotate(-50deg) saturate(4)';
        drawB({ ...base, tx: 12 * (W / 720) }, clipB, elapsedB);
        ctx.filter = 'none';
      }
      ctx.restore();
      break;
    }

    case 'film-burn':
    case 'light-leak-cut':
    case 'lens-flare-cut': {
      drawA(base, clipA, elapsedA);
      drawB({ ...base, alpha: e }, clipB, elapsedB);
      const a = Math.sin(p * Math.PI);
      ctx.save();
      ctx.globalCompositeOperation = 'screen';
      ctx.globalAlpha = a * 0.85;
      const grad = ctx.createLinearGradient(0, H, W, 0);
      if (id === 'lens-flare-cut') {
        grad.addColorStop(0, '#38bdf8');
        grad.addColorStop(0.5, '#ffffff');
        grad.addColorStop(1, '#fbbf24');
      } else {
        grad.addColorStop(0, '#ff5c00');
        grad.addColorStop(0.5, '#ffe6b0');
        grad.addColorStop(1, '#ff3c00');
      }
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, W, H);
      ctx.restore();
      break;
    }

    case 'flash-cut':
    case 'strobe-cut': {
      if (p < 0.5) drawA(base, clipA, elapsedA);
      else drawB(base, clipB, elapsedB);
      const a = id === 'strobe-cut' ? ((p * 8) % 1 < 0.5 ? 0.8 : 0) : Math.sin(p * Math.PI);
      ctx.save();
      ctx.globalAlpha = clamp01(a);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, W, H);
      ctx.restore();
      break;
    }

    case 'pixel-dissolve':
    case 'mosaic-reveal':
    case 'paper-reveal':
    case 'blur-dissolve': {
      drawA({ ...base, alpha: 1 - e }, clipA, elapsedA);
      if (id === 'paper-reveal') {
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(W * e * 1.4, 0);
        ctx.lineTo(0, H * e * 1.4);
        ctx.closePath();
        ctx.clip();
        drawB(base, clipB, elapsedB);
        ctx.restore();
      } else {
        drawB({ ...base, alpha: e }, clipB, elapsedB);
        if (id === 'blur-dissolve') {
          ctx.save();
          ctx.globalAlpha = Math.sin(p * Math.PI) * 0.35;
          ctx.filter = `blur(${Math.round(6 * (W / 720))}px)`;
          try {
            ctx.drawImage(ctx.canvas, 0, 0, W, H);
          } catch {
            /* ignore */
          }
          ctx.restore();
        }
      }
      break;
    }

    case 'shake': {
      const amp = (1 - e) * 26 * (W / 720);
      drawA(
        {
          ...base,
          tx: (hashNoise(Math.floor(p * 30)) - 0.5) * amp * 2,
          ty: (hashNoise(Math.floor(p * 30) + 5) - 0.5) * amp * 2,
          alpha: 1 - e,
        },
        clipA,
        elapsedA,
      );
      drawB(
        {
          ...base,
          tx: (hashNoise(Math.floor(p * 30) + 9) - 0.5) * amp * 2,
          ty: (hashNoise(Math.floor(p * 30) + 13) - 0.5) * amp * 2,
          alpha: e,
        },
        clipB,
        elapsedB,
      );
      break;
    }

    case 'cut':
    default:
      if (p < 1) drawA(base, clipA, elapsedA);
      else drawB(base, clipB, elapsedB);
      break;
  }
}
