/**
 * Hallyu Cut — Modular Procedural & Transform Video Effects Renderer.
 *
 * Covers every effect ID declared in `EFFECT_REGISTRY` (`lib/studio/registry.ts`) so
 * preview, animated preview gallery, and Web canvas export share the exact same visuals.
 */

export interface EffectTransformDelta {
  tx: number;
  ty: number;
  scaleX: number;
  scaleY: number;
  rotDeg: number;
  stutterOffsetMs: number;
}

export function hashNoise(n: number): number {
  const x = Math.sin(n * 12.9898 + 78.233) * 43758.5453;
  return x - Math.floor(x);
}

let cachedNoiseCanvas: HTMLCanvasElement | null = null;
export function getNoisePattern(ctx: CanvasRenderingContext2D): CanvasPattern | null {
  if (typeof document === 'undefined') return null;
  if (!cachedNoiseCanvas) {
    const c = document.createElement('canvas');
    c.width = 96;
    c.height = 96;
    const cx = c.getContext('2d');
    if (!cx) return null;
    const img = cx.createImageData(96, 96);
    for (let i = 0; i < img.data.length; i += 4) {
      const v = Math.floor(hashNoise(i) * 255);
      img.data[i] = v;
      img.data[i + 1] = v;
      img.data[i + 2] = v;
      img.data[i + 3] = 28;
    }
    cx.putImageData(img, 0, 0);
    cachedNoiseCanvas = c;
  }
  return ctx.createPattern(cachedNoiseCanvas, 'repeat');
}

/** Transform-domain effects applied around source placement. */
export function resolveEffectTransform(
  effects: string[],
  tMs: number,
  W: number,
  seed: number,
  effectParams?: Record<string, Record<string, number>>,
): EffectTransformDelta {
  const delta: EffectTransformDelta = { tx: 0, ty: 0, scaleX: 1, scaleY: 1, rotDeg: 0, stutterOffsetMs: 0 };
  const t = tMs / 1000;
  const kScale = W / 720;

  for (const id of effects) {
    const p = effectParams?.[id];
    const intensity = p?.intensity ?? 0.85;
    const speed = p?.speed ?? 1;
    switch (id) {
      case 'mirror':
        delta.scaleX *= -1;
        break;
      case 'jitter':
      case 'digital-shake': {
        const amp = (id === 'jitter' ? 12 : 18) * intensity * kScale;
        const step = Math.floor(t * 24 * speed);
        delta.tx += (hashNoise(step + seed) - 0.5) * amp * 2;
        delta.ty += (hashNoise(step + seed + 3) - 0.5) * amp * 2;
        break;
      }
      case 'impact-shake':
      case 'camera-shake': {
        const freq = id === 'impact-shake' ? 18 : 6;
        const amp = (id === 'impact-shake' ? 22 : 10) * intensity * kScale;
        delta.tx += Math.sin(t * freq * speed + seed) * amp;
        delta.ty += Math.cos(t * freq * 1.3 * speed + seed) * amp * 0.7;
        delta.rotDeg += Math.sin(t * freq * 0.7 * speed) * 1.4 * intensity;
        break;
      }
      case 'gate-weave':
        delta.tx += Math.sin(t * 2.3 * speed + seed) * 3.5 * intensity * kScale;
        delta.ty += Math.cos(t * 3.1 * speed + seed) * 3.5 * intensity * kScale;
        break;
      case 'frame-stutter': {
        const stepMs = 180 / Math.max(0.25, speed);
        delta.stutterOffsetMs = -(tMs % stepMs);
        break;
      }
      case 'zoom-burst':
      case 'frame-punch': {
        const phase = (t * 2 * speed) % 1;
        const s = 1 + (1 - phase) * (id === 'zoom-burst' ? 0.16 : 0.09) * intensity;
        delta.scaleX *= s;
        delta.scaleY *= s;
        break;
      }
      case 'screen-pulse': {
        const s = 1 + (0.5 + 0.5 * Math.sin(t * 4 * speed)) * 0.08 * intensity;
        delta.scaleX *= s;
        delta.scaleY *= s;
        break;
      }
      default:
        break;
    }
  }
  return delta;
}

/** Draw overlay/shader-style video effects onto the composition canvas. */
export function drawVideoEffect(
  ctx: CanvasRenderingContext2D,
  W: number,
  H: number,
  id: string,
  tMs: number,
  seed: number,
  opts?: { light?: boolean; params?: Record<string, number> },
): void {
  const intensity = Math.max(0.1, Math.min(1.5, opts?.params?.intensity ?? 0.85));
  const speed = Math.max(0.25, Math.min(2.5, opts?.params?.speed ?? 1));
  const t = (Math.max(0, tMs) / 1000) * speed;
  const light = opts?.light ?? false;
  const N = light ? 0.45 : 1;
  const u = Math.max(0.1, W / 720);

  switch (id) {
    /* ── 9.1 Glitch & Digital ────────────────────────────────────────────── */
    case 'digital-glitch':
    case 'screen-tearing':
    case 'glitch-stutter':
    case 'compression': {
      const slices = id === 'compression' ? 6 : 8;
      ctx.save();
      for (let i = 0; i < slices; i++) {
        const trigger = hashNoise(i * 17 + Math.floor(t * 10) + seed);
        if (trigger < 0.45) continue;
        const sy = (H / slices) * i;
        const sh = Math.max(6, (H / slices) * (0.3 + hashNoise(i + 3) * 0.7));
        const dx = (hashNoise(i * 23 + Math.floor(t * 12)) - 0.5) * 44 * intensity * u;
        try {
          ctx.drawImage(ctx.canvas, 0, sy, W, sh, dx, sy, W, sh);
        } catch {
          /* skip */
        }
        if (id === 'compression' && trigger > 0.7) {
          ctx.fillStyle = `rgba(${i % 2 ? 0 : 255},${i % 3 ? 255 : 0},180,${0.14 * intensity})`;
          ctx.fillRect(Math.max(0, dx), sy, W * 0.25, sh * 0.35);
        }
      }
      ctx.restore();
      break;
    }
    case 'rgb-split':
    case 'chromatic': {
      const amp = (id === 'rgb-split' ? 2 + hashNoise(Math.floor(t * 9)) * 9 : 3.5) * intensity * u;
      ctx.save();
      ctx.globalCompositeOperation = 'screen';
      ctx.globalAlpha = Math.min(0.75, 0.36 * intensity);
      ctx.filter = 'hue-rotate(-42deg) saturate(3)';
      ctx.drawImage(ctx.canvas, -amp, 0);
      ctx.filter = 'hue-rotate(140deg) saturate(3)';
      ctx.drawImage(ctx.canvas, amp, 0);
      ctx.restore();
      break;
    }
    case 'pixel-sort': {
      ctx.save();
      const cols = Math.round(28 * N);
      for (let i = 0; i < cols; i++) {
        const x = hashNoise(i + Math.floor(t * 4) * 31) * W;
        const w = (4 + hashNoise(i + 7) * 14) * u;
        const y = hashNoise(i * 3 + seed) * H * 0.5;
        const h = H * (0.2 + hashNoise(i + 9) * 0.5);
        try {
          ctx.globalAlpha = 0.32 * intensity;
          ctx.drawImage(ctx.canvas, x, y, 2, 12, x, y, w, h);
        } catch {
          /* skip */
        }
      }
      ctx.restore();
      break;
    }
    case 'datamosh': {
      ctx.save();
      const blocks = Math.round(14 * N);
      for (let i = 0; i < blocks; i++) {
        const sx = hashNoise(i + seed) * W * 0.8;
        const sy = hashNoise(i * 5 + seed) * H * 0.8;
        const bw = (32 + hashNoise(i + 2) * 80) * u;
        const bh = (24 + hashNoise(i + 4) * 60) * u;
        const driftX = Math.sin(t * 2 + i) * 26 * intensity * u;
        const driftY = Math.cos(t * 2 + i) * 18 * intensity * u;
        ctx.globalAlpha = 0.45 * intensity;
        try {
          ctx.drawImage(ctx.canvas, sx, sy, bw, bh, sx + driftX, sy + driftY, bw, bh);
        } catch {
          /* skip */
        }
      }
      ctx.restore();
      break;
    }
    case 'scanlines': {
      ctx.save();
      ctx.globalAlpha = Math.min(0.45, 0.18 * intensity);
      ctx.fillStyle = '#000';
      const step = Math.max(3, Math.round(H / 220));
      for (let y = ((t * 45) % step) | 0; y < H; y += step) ctx.fillRect(0, y, W, 1);
      ctx.restore();
      break;
    }
    case 'vhs-tracking':
    case 'vhs-horror': {
      const bandY = ((t * 0.38) % 1) * H;
      const bandH = H * (id === 'vhs-horror' ? 0.13 : 0.08);
      ctx.save();
      ctx.globalAlpha = (id === 'vhs-horror' ? 0.65 : 0.5) * intensity;
      try {
        ctx.drawImage(ctx.canvas, 0, bandY, W, bandH, (hashNoise(Math.floor(t * 12)) - 0.5) * 34 * u, bandY, W, bandH);
      } catch {
        /* ignore */
      }
      ctx.globalAlpha = 0.25 * intensity;
      ctx.fillStyle = id === 'vhs-horror' ? '#f87171' : '#fff';
      ctx.fillRect(0, bandY, W, 2);
      ctx.restore();
      break;
    }
    case 'vhs-noise':
    case 'digital-noise':
    case 'grain':
    case 'gentle-grain': {
      const p = getNoisePattern(ctx);
      if (p) {
        ctx.save();
        ctx.globalAlpha = (id === 'gentle-grain' ? 0.28 : id === 'vhs-noise' ? 0.65 : 0.48) * intensity;
        ctx.translate((hashNoise(Math.floor(t * 14) + seed) * 96) | 0, (hashNoise(Math.floor(t * 14) + seed + 7) * 96) | 0);
        ctx.fillStyle = p;
        ctx.fillRect(-96, -96, W + 192, H + 192);
        ctx.restore();
      }
      break;
    }
    case 'signal-loss':
    case 'signal-loss-horror': {
      const pulse = hashNoise(Math.floor(t * 7) + seed);
      if (pulse > 0.58) {
        ctx.save();
        ctx.fillStyle = id === 'signal-loss-horror' ? 'rgba(18,0,0,0.5)' : 'rgba(12,18,28,0.45)';
        ctx.fillRect(0, 0, W, H);
        ctx.fillStyle = `rgba(255,255,255,${0.55 * intensity})`;
        for (let i = 0; i < 10; i++) {
          ctx.fillRect(0, hashNoise(i + t) * H, W, 2 + hashNoise(i + 2) * 5);
        }
        ctx.restore();
      }
      break;
    }
    case 'pixelate':
    case 'mosaic': {
      const cell = Math.max(8, Math.round((id === 'pixelate' ? W / 32 : W / 42) * intensity));
      ctx.save();
      ctx.globalAlpha = (id === 'pixelate' ? 0.45 : 0.32) * intensity;
      ctx.fillStyle = 'rgba(10,10,14,0.55)';
      for (let y = 0; y < H; y += cell) {
        for (let x = ((y / cell) % 2 === 0 ? 0 : cell / 2); x < W; x += cell * 2) {
          if (id === 'pixelate' || hashNoise(x * 3 + y * 7 + Math.floor(t * 4)) > 0.68) {
            ctx.fillRect(x, y, cell * 0.92, cell * 0.92);
          }
        }
      }
      ctx.restore();
      break;
    }
    case 'posterize': {
      ctx.save();
      ctx.globalCompositeOperation = 'overlay';
      ctx.globalAlpha = 0.35 * intensity;
      const bands = 5;
      for (let i = 0; i < bands; i++) {
        ctx.fillStyle = `rgba(${i * 51},${i * 40},${255 - i * 40},0.1)`;
        ctx.fillRect(0, (H / bands) * i, W, H / bands);
      }
      ctx.restore();
      break;
    }
    case 'ghosting':
    case 'echo':
    case 'distorted-echo': {
      ctx.save();
      ctx.globalCompositeOperation = id === 'distorted-echo' ? 'difference' : 'lighter';
      ctx.globalAlpha = 0.28 * intensity;
      const off = (id === 'ghosting' ? 14 : 9) * intensity * u;
      try {
        ctx.drawImage(ctx.canvas, -off, -off * 0.6, W, H);
        ctx.drawImage(ctx.canvas, off, off * 0.6, W, H);
      } catch {
        /* ignore */
      }
      ctx.restore();
      break;
    }

    /* ── 9.2 Cinematic & Lens ────────────────────────────────────────────── */
    case 'film-dust':
    case 'scratches': {
      ctx.save();
      ctx.strokeStyle = `rgba(255,248,230,${0.45 * intensity})`;
      ctx.fillStyle = `rgba(255,248,230,${0.6 * intensity})`;
      const count = Math.round((id === 'scratches' ? 8 : 22) * N);
      for (let i = 0; i < count; i++) {
        const s = hashNoise(i + Math.floor(t * 10) * 19 + seed);
        const x = s * W;
        const y = hashNoise(i * 3 + seed) * H;
        if (id === 'scratches') {
          ctx.lineWidth = Math.max(1, u);
          ctx.beginPath();
          ctx.moveTo(x, 0);
          ctx.lineTo(x + (hashNoise(i + 2) - 0.5) * 14 * u, H);
          ctx.stroke();
        } else {
          ctx.beginPath();
          ctx.arc(x, y, Math.max(0.5, (1 + hashNoise(i + 5) * 2.2) * u), 0, Math.PI * 2);
          ctx.fill();
        }
      }
      ctx.restore();
      break;
    }
    case 'light-leak':
    case 'flare':
    case 'romantic-flare':
    case 'anamorphic-flare': {
      const cx = id === 'flare' ? W * 0.78 : W * (0.2 + 0.6 * hashNoise(seed));
      const cy = id === 'flare' ? H * 0.22 : H * (0.2 + 0.6 * hashNoise(seed + 3));
      ctx.save();
      ctx.globalCompositeOperation = 'screen';
      if (id === 'anamorphic-flare') {
        const g = ctx.createLinearGradient(0, cy, W, cy);
        g.addColorStop(0, 'rgba(90,170,255,0)');
        g.addColorStop(0.5, `rgba(140,210,255,${0.55 * intensity})`);
        g.addColorStop(1, 'rgba(90,170,255,0)');
        ctx.fillStyle = g;
        ctx.fillRect(0, cy - H * 0.04, W, H * 0.08);
      } else {
        const r = Math.max(1, Math.max(W, H) * 0.72);
        const grad = ctx.createRadialGradient(cx, cy, 0, cx, cy, r);
        const a = (0.22 + 0.1 * Math.sin(t * 2 + seed)) * intensity;
        const warm = id === 'romantic-flare' ? '255,150,185' : '255,170,90';
        grad.addColorStop(0, `rgba(${warm},${a})`);
        grad.addColorStop(0.5, `rgba(255,95,80,${a * 0.42})`);
        grad.addColorStop(1, 'rgba(255,95,80,0)');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, W, H);
      }
      ctx.restore();
      break;
    }
    case 'bloom-fx':
    case 'halation':
    case 'soft-glow':
    case 'warm-bloom':
    case 'dream-haze': {
      ctx.save();
      ctx.globalCompositeOperation = 'screen';
      ctx.globalAlpha = (id === 'halation' ? 0.34 : 0.28) * intensity;
      ctx.filter = `blur(${Math.round(8 * u)}px)`;
      try {
        ctx.drawImage(ctx.canvas, 0, 0, W, H);
      } catch {
        /* ignore */
      }
      if (id === 'warm-bloom' || id === 'halation') {
        ctx.fillStyle = id === 'halation' ? 'rgba(255,70,40,0.12)' : 'rgba(255,190,130,0.14)';
        ctx.fillRect(0, 0, W, H);
      }
      ctx.restore();
      break;
    }
    case 'vignette-fx':
    case 'dark-vignette': {
      ctx.save();
      const innerR = Math.max(0.5, Math.min(W, H) * 0.24);
      const outerR = Math.max(innerR + 1, Math.max(W, H) * 0.72);
      const grad = ctx.createRadialGradient(W / 2, H / 2, innerR, W / 2, H / 2, outerR);
      grad.addColorStop(0, 'rgba(0,0,0,0)');
      grad.addColorStop(1, `rgba(0,0,0,${(id === 'dark-vignette' ? 0.85 : 0.58) * intensity})`);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, W, H);
      ctx.restore();
      break;
    }
    case 'blur-focus':
    case 'gaussian-blur':
    case 'depth-blur':
    case 'soft-focus':
    case 'dream-blur':
    case 'tilt-shift': {
      ctx.save();
      if (id === 'gaussian-blur' || id === 'dream-blur' || id === 'soft-focus') {
        ctx.globalAlpha = (id === 'gaussian-blur' ? 0.85 : 0.45) * intensity;
        ctx.filter = `blur(${Math.round((id === 'gaussian-blur' ? 8 : 5) * intensity * u)}px)`;
        try {
          ctx.drawImage(ctx.canvas, 0, 0, W, H);
        } catch {
          /* ignore */
        }
      } else {
        ctx.globalAlpha = 0.6 * intensity;
        const grad = ctx.createLinearGradient(0, 0, 0, H);
        grad.addColorStop(0, 'rgba(0,0,0,0.52)');
        grad.addColorStop(id === 'tilt-shift' ? 0.35 : 0.48, 'rgba(0,0,0,0)');
        grad.addColorStop(id === 'tilt-shift' ? 0.65 : 0.52, 'rgba(0,0,0,0)');
        grad.addColorStop(1, 'rgba(0,0,0,0.52)');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, W, H);
      }
      ctx.restore();
      break;
    }
    case 'motion-blur':
    case 'radial-blur': {
      ctx.save();
      ctx.globalAlpha = 0.26 * intensity;
      const dx = id === 'motion-blur' ? 9 * u : 0;
      const scale = id === 'radial-blur' ? 1.03 : 1;
      try {
        ctx.translate(W / 2, H / 2);
        ctx.scale(scale, scale);
        ctx.drawImage(ctx.canvas, -W / 2 - dx, -H / 2, W, H);
        ctx.drawImage(ctx.canvas, -W / 2 + dx, -H / 2, W, H);
      } catch {
        /* ignore */
      }
      ctx.restore();
      break;
    }
    case 'burn-flash': {
      const phase = (t * 1.4) % 1;
      const a = (phase < 0.5 ? phase * 2 : (1 - phase) * 2) * 0.68 * intensity;
      ctx.save();
      ctx.globalCompositeOperation = 'screen';
      ctx.globalAlpha = Math.min(1, a);
      const grad = ctx.createLinearGradient(0, H, W, 0);
      grad.addColorStop(0, '#ff6a00');
      grad.addColorStop(0.5, '#ffd08a');
      grad.addColorStop(1, '#ff3d00');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, W, H);
      ctx.restore();
      break;
    }

    /* ── 9.3 Atmosphere & Particles + 9.6 Romantic particles ─────────────── */
    case 'rain':
    case 'snow':
    case 'petals':
    case 'petal-drift':
    case 'hearts':
    case 'sparkle':
    case 'light-sparkle':
    case 'dust-particles':
    case 'floating-particles':
    case 'bokeh':
    case 'heart-bokeh':
    case 'embers':
    case 'fire-sparks':
    case 'star-field':
    case 'confetti': {
      const baseCount = id === 'rain' ? 70 : id === 'snow' || id === 'confetti' ? 46 : 26;
      const count = Math.round(baseCount * N);
      ctx.save();
      for (let i = 0; i < count; i++) {
        const s = hashNoise(i + seed * 13);
        const s2 = hashNoise(i + seed * 13 + 101);
        const fallSpeed =
          id === 'rain' ? 1.65 : id === 'embers' || id === 'fire-sparks' ? -0.45 : id === 'snow' ? 0.24 : 0.3;
        const x = ((s * W + (id === 'rain' ? t * 60 : Math.sin(t * 1.4 + i) * 16)) % (W + 40) + W + 40) % (W + 40) - 20;
        const y = ((s2 * H + t * H * fallSpeed) % (H + 40) + H + 40) % (H + 40) - 20;

        if (id === 'rain') {
          ctx.strokeStyle = `rgba(190,215,255,${0.52 * intensity})`;
          ctx.lineWidth = Math.max(1, u);
          ctx.beginPath();
          ctx.moveTo(x, y);
          ctx.lineTo(x - 6 * u, y + 22 * u);
          ctx.stroke();
        } else if (id === 'snow' || id === 'dust-particles' || id === 'floating-particles') {
          ctx.fillStyle = id === 'snow' ? `rgba(255,255,255,${0.85 * intensity})` : `rgba(255,244,214,${0.55 * intensity})`;
          ctx.beginPath();
          ctx.arc(x, y, Math.max(0.5, (1.8 + s * 3) * u), 0, Math.PI * 2);
          ctx.fill();
        } else if (id === 'hearts' || id === 'heart-bokeh' || id === 'petals' || id === 'petal-drift') {
          ctx.font = `${(14 + s * 16) * u}px sans-serif`;
          ctx.globalAlpha = (id === 'heart-bokeh' ? 0.45 : 0.78) * intensity;
          ctx.fillText(id.includes('heart') ? '❤' : '🌸', x, y);
        } else if (id === 'embers' || id === 'fire-sparks') {
          ctx.fillStyle = `rgba(255,${Math.round(90 + s * 130)},20,${0.85 * intensity})`;
          ctx.beginPath();
          ctx.arc(x, y, Math.max(0.5, (1.8 + s * 2.8) * u), 0, Math.PI * 2);
          ctx.fill();
        } else if (id === 'confetti') {
          const palette = ['#FB7185', '#FBBF24', '#38BDF8', '#34D399', '#A78BFA'];
          ctx.fillStyle = palette[i % palette.length]!;
          ctx.save();
          ctx.translate(x, y);
          ctx.rotate(t * 3 + i);
          ctx.fillRect(-4 * u, -2 * u, 8 * u, 4 * u);
          ctx.restore();
        } else if (id === 'sparkle' || id === 'light-sparkle' || id === 'star-field') {
          const tw = 0.35 + 0.65 * Math.abs(Math.sin(t * 3.2 + i));
          ctx.fillStyle = `rgba(255,245,210,${0.9 * tw * intensity})`;
          const r = Math.max(0.5, (1.5 + s * 3.2) * u);
          ctx.beginPath();
          ctx.arc(x, y, r, 0, Math.PI * 2);
          ctx.fill();
        } else {
          const r = Math.max(1, (14 + s * 38) * u);
          const grad = ctx.createRadialGradient(x, y, 0, x, y, r);
          grad.addColorStop(0, `rgba(255,200,140,${(0.18 + 0.1 * Math.sin(t + i)) * intensity})`);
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
    case 'smoke':
    case 'fog': {
      ctx.save();
      const grad = ctx.createLinearGradient(0, H * 0.4, 0, H);
      const drift = 0.5 + 0.5 * Math.sin(t * 0.9);
      grad.addColorStop(0, 'rgba(220,230,245,0)');
      grad.addColorStop(1, `rgba(220,230,245,${(0.24 + drift * 0.14) * intensity})`);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, W, H);
      ctx.restore();
      break;
    }
    case 'light-rays': {
      ctx.save();
      ctx.globalCompositeOperation = 'screen';
      for (let i = 0; i < 4; i++) {
        const sx = W * (0.15 + i * 0.22);
        const grad = ctx.createLinearGradient(sx, 0, sx + W * 0.2, H);
        grad.addColorStop(0, `rgba(255,235,190,${0.18 * intensity})`);
        grad.addColorStop(1, 'rgba(255,235,190,0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.moveTo(sx, 0);
        ctx.lineTo(sx + W * 0.12, 0);
        ctx.lineTo(sx + W * 0.34, H);
        ctx.lineTo(sx + W * 0.08, H);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
      break;
    }

    /* ── 9.4 Action & Impact + 9.7 Thriller ─────────────────────────────── */
    case 'speed-lines':
    case 'motion-streaks': {
      ctx.save();
      ctx.strokeStyle = `rgba(255,255,255,${0.55 * intensity})`;
      ctx.lineWidth = Math.max(1, u);
      const cx = W / 2;
      const cy = H / 2;
      for (let i = 0; i < Math.round(32 * N); i++) {
        const ang = hashNoise(i + seed) * Math.PI * 2;
        const inner = Math.max(W, H) * (0.3 + hashNoise(i + 9) * 0.18);
        const outer = Math.max(W, H) * 0.78;
        const wob = 1 + 0.04 * Math.sin(t * 20 + i);
        ctx.globalAlpha = (0.35 + hashNoise(i + 4) * 0.5) * intensity;
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(ang) * inner * wob, cy + Math.sin(ang) * inner * wob);
        ctx.lineTo(cx + Math.cos(ang) * outer, cy + Math.sin(ang) * outer);
        ctx.stroke();
      }
      ctx.restore();
      break;
    }
    case 'strobe':
    case 'flash-impact':
    case 'flash-frame':
    case 'flicker': {
      const rate = id === 'flicker' ? 14 : id === 'strobe' ? 6 : 2.5;
      const phase = (t * rate) % 1;
      if (phase < 0.16) {
        ctx.save();
        ctx.globalAlpha = (id === 'flicker' ? 0.25 : 0.52) * intensity;
        ctx.fillStyle = id === 'flicker' ? '#000' : '#fff';
        ctx.fillRect(0, 0, W, H);
        ctx.restore();
      }
      break;
    }
    case 'shockwave': {
      const phase = ((t * 1.6) % 1 + 1) % 1;
      const r = Math.max(0.5, phase * Math.max(W, H) * 0.72);
      ctx.save();
      ctx.strokeStyle = `rgba(255,255,255,${(1 - phase) * 0.6 * intensity})`;
      ctx.lineWidth = (4 + 8 * (1 - phase)) * u;
      ctx.beginPath();
      ctx.arc(W / 2, H / 2, r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
      break;
    }

    /* ── 9.5 Artistic + remaining grades/looks ──────────────────────────── */
    case 'kaleidoscope': {
      ctx.save();
      ctx.globalAlpha = 0.55 * intensity;
      ctx.translate(W / 2, H / 2);
      ctx.scale(-1, 1);
      ctx.rotate(Math.sin(t) * 0.18);
      try {
        ctx.drawImage(ctx.canvas, -W / 2, -H / 2, W, H);
      } catch {
        /* ignore */
      }
      ctx.restore();
      break;
    }
    case 'duotone':
    case 'thermal':
    case 'infrared':
    case 'cold-distortion':
    case 'desaturated-thriller': {
      ctx.save();
      ctx.globalCompositeOperation = id === 'thermal' ? 'hue' : 'color';
      ctx.globalAlpha = 0.65 * intensity;
      const grad = ctx.createLinearGradient(0, 0, W, H);
      if (id === 'thermal') {
        grad.addColorStop(0, '#FF3B30');
        grad.addColorStop(0.5, '#FFCC00');
        grad.addColorStop(1, '#1D4ED8');
      } else if (id === 'infrared') {
        grad.addColorStop(0, '#F43F5E');
        grad.addColorStop(1, '#F8FAFC');
      } else if (id === 'cold-distortion' || id === 'desaturated-thriller') {
        grad.addColorStop(0, '#38BDF8');
        grad.addColorStop(1, '#0F172A');
      } else {
        grad.addColorStop(0, '#E11D48');
        grad.addColorStop(1, '#4C1D95');
      }
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, W, H);
      ctx.restore();
      break;
    }
    case 'sketch':
    case 'comic':
    case 'halftone':
    case 'neon-edge': {
      ctx.save();
      ctx.globalCompositeOperation = id === 'neon-edge' ? 'screen' : 'overlay';
      ctx.globalAlpha = 0.35 * intensity;
      if (id === 'halftone') {
        ctx.fillStyle = 'rgba(0,0,0,0.45)';
        const step = Math.max(8, Math.round(W / 44));
        for (let y = 0; y < H; y += step) {
          for (let x = 0; x < W; x += step) {
            ctx.beginPath();
            ctx.arc(x, y, step * 0.2, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      } else {
        ctx.strokeStyle = id === 'neon-edge' ? '#22D3EE' : '#000000';
        ctx.lineWidth = 3 * u;
        ctx.strokeRect(12 * u, 12 * u, W - 24 * u, H - 24 * u);
      }
      ctx.restore();
      break;
    }
    case 'silhouette':
    case 'shadow-pulse': {
      const a = id === 'shadow-pulse' ? (0.25 + 0.25 * Math.sin(t * 3)) * intensity : 0.48 * intensity;
      ctx.save();
      ctx.fillStyle = `rgba(0,0,0,${Math.min(0.85, Math.max(0, a))})`;
      ctx.fillRect(0, 0, W, H);
      ctx.restore();
      break;
    }
    case 'double-exposure': {
      ctx.save();
      ctx.globalCompositeOperation = 'screen';
      ctx.globalAlpha = 0.42 * intensity;
      ctx.translate(W * 0.04, -H * 0.03);
      ctx.scale(1.08, 1.08);
      try {
        ctx.drawImage(ctx.canvas, 0, 0, W, H);
      } catch {
        /* ignore */
      }
      ctx.restore();
      break;
    }
    case 'split-screen-fx':
    case 'reflection': {
      ctx.save();
      ctx.globalAlpha = 0.85;
      try {
        if (id === 'reflection') {
          ctx.translate(0, H);
          ctx.scale(1, -1);
          ctx.drawImage(ctx.canvas, 0, H * 0.5, W, H * 0.5, 0, 0, W, H * 0.5);
        } else {
          ctx.drawImage(ctx.canvas, 0, 0, W, H / 2, 0, H / 2, W, H / 2);
        }
      } catch {
        /* ignore */
      }
      ctx.restore();
      break;
    }
    default:
      break;
  }
}
