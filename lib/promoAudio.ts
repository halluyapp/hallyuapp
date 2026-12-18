/**
 * HALLYU GLOBAL ADVERTISING CAMPAIGN — Dual-Film Cinema Audio & 60fps 2.5D/3D Motion Engine
 *
 * Production A (`hallyu-brand`): Black obsidian + electric-blue illumination + liquid glass + real Hallyu UI.
 * Production B (`awards-2026`): Pitch-black stage + metallic champagne gold + volumetric spotlights + official 2026 slate.
 *
 * Supports all 7 campaign deliverables: 36s Full, 15s Cutdown, 6s Bumper × (9:16, 16:9, 1:1).
 * Strictly ZERO robotic SpeechSynthesis voice — pure orchestral/electronic cinema scores & tactile UI SFX.
 */
import { ArrayBufferTarget, Muxer } from 'mp4-muxer';
import {
  getPromoAdSpec,
  getPromoAdStateAt,
  normalizePromoAdId,
  OFFICIAL_2026_NOMINEES_SHOWCASE,
  promoCanvasDimensions,
  type PromoAdId,
  type PromoAdScene,
  type PromoAspect,
  type PromoCutId,
  type PromoOfficialNominee,
} from './promoAds';
import { hasWebCodecsSupport, pickMp4Mime, pickWebmMime } from './studio/export/engine';
import { AUDIO_BITRATE_BPS } from './studio/project';
import { MIX_SAMPLE_RATE } from './studio/export/audioMixer';

export interface PromoMediaAssets {
  brandMarkImg?: HTMLImageElement | null;
  awardsPosterImg?: HTMLImageElement | null;
  dramaPosters?: HTMLImageElement[];
  nominees?: readonly PromoOfficialNominee[];
  nomineeBitmaps?: Record<string, HTMLImageElement>;
}

let sharedAudioCtx: AudioContext | null = null;
let cachedNoiseBuffer: AudioBuffer | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Ctx) return null;
  if (!sharedAudioCtx || sharedAudioCtx.state === 'closed') {
    sharedAudioCtx = new Ctx();
  }
  if (sharedAudioCtx.state === 'suspended') {
    void sharedAudioCtx.resume().catch(() => {});
  }
  return sharedAudioCtx;
}

function ensureNoiseBuffer(ctx: BaseAudioContext): AudioBuffer {
  if (cachedNoiseBuffer && cachedNoiseBuffer.sampleRate === ctx.sampleRate) {
    return cachedNoiseBuffer;
  }
  const len = Math.floor(ctx.sampleRate * 1.2);
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const ch = buf.getChannelData(0);
  for (let i = 0; i < len; i += 1) {
    ch[i] = Math.random() * 2 - 1;
  }
  if (!(ctx instanceof OfflineAudioContext)) {
    cachedNoiseBuffer = buf;
  }
  return buf;
}

/** Crisp shimmer chime / subtle tactile cue. */
export function playUiChime(kind: 'scene' | 'type' | 'finale' = 'scene', muted = false): void {
  if (muted) return;
  const ctx = getAudioContext();
  if (!ctx) return;
  try {
    const now = ctx.currentTime;
    if (kind === 'type') {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(1040, now);
      gain.gain.setValueAtTime(0.018, now);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.03);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.036);
      return;
    }

    const freqs = kind === 'finale' ? [523.25, 659.25, 783.99, 1046.5] : [440, 554.37, 659.25];
    freqs.forEach((f, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = idx === 0 ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(f, now + idx * 0.045);
      gain.gain.setValueAtTime(0.0001, now + idx * 0.045);
      gain.gain.linearRampToValueAtTime(0.05 / (idx + 1), now + idx * 0.045 + 0.025);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.045 + 0.48);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.045);
      osc.stop(now + idx * 0.045 + 0.52);
    });
  } catch {
    /* ignore blocked audio */
  }
}

/** Tactile UI tap / vote confirmation / air whoosh / sub-bass trailer boom. */
export function playMotionTapSfx(kind: 'tap' | 'confirm' | 'whoosh' | 'boom' = 'tap', muted = false): void {
  if (muted) return;
  const ctx = getAudioContext();
  if (!ctx) return;
  scheduleMotionSfx(ctx, ctx.destination, ctx.currentTime, kind);
}

function scheduleMotionSfx(
  ctx: BaseAudioContext,
  dest: AudioNode,
  when: number,
  kind: 'tap' | 'confirm' | 'whoosh' | 'boom',
): void {
  try {
    if (kind === 'tap') {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(1560, when);
      osc.frequency.exponentialRampToValueAtTime(440, when + 0.042);
      gain.gain.setValueAtTime(0.0001, when);
      gain.gain.linearRampToValueAtTime(0.13, when + 0.005);
      gain.gain.exponentialRampToValueAtTime(0.0001, when + 0.052);
      osc.connect(gain);
      gain.connect(dest);
      osc.start(when);
      osc.stop(when + 0.06);
      return;
    }

    if (kind === 'confirm') {
      [587.33, 880, 1174.66, 1760].forEach((freq, i) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = i === 0 ? 'triangle' : 'sine';
        osc.frequency.setValueAtTime(freq, when + i * 0.036);
        gain.gain.setValueAtTime(0.0001, when + i * 0.036);
        gain.gain.linearRampToValueAtTime(0.088 / (i + 1), when + i * 0.036 + 0.015);
        gain.gain.exponentialRampToValueAtTime(0.0001, when + i * 0.036 + 0.5);
        osc.connect(gain);
        gain.connect(dest);
        osc.start(when + i * 0.036);
        osc.stop(when + i * 0.036 + 0.54);
      });
      return;
    }

    if (kind === 'boom') {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(128, when);
      osc.frequency.exponentialRampToValueAtTime(32, when + 0.48);
      gain.gain.setValueAtTime(0.0001, when);
      gain.gain.linearRampToValueAtTime(0.26, when + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, when + 0.68);
      osc.connect(gain);
      gain.connect(dest);
      osc.start(when);
      osc.stop(when + 0.72);
      return;
    }

    const src = ctx.createBufferSource();
    src.buffer = ensureNoiseBuffer(ctx);
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.setValueAtTime(2.6, when);
    filter.frequency.setValueAtTime(260, when);
    filter.frequency.exponentialRampToValueAtTime(2400, when + 0.22);
    filter.frequency.exponentialRampToValueAtTime(420, when + 0.46);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, when);
    gain.gain.linearRampToValueAtTime(0.075, when + 0.14);
    gain.gain.exponentialRampToValueAtTime(0.0001, when + 0.46);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(dest);
    src.start(when);
    src.stop(when + 0.5);
  } catch {
    /* ignore */
  }
}

/** Dual sonic signatures synchronized to live theater playback (zero speech synthesis). */
export class PromoLiveScorePlayer {
  private timer: ReturnType<typeof setInterval> | null = null;
  private step = 0;

  start(adId: PromoAdId | 'hallyu-app', muted: boolean, _cut: PromoCutId = 'full'): void {
    this.stop();
    if (muted) return;
    const norm = normalizePromoAdId(adId);
    // Production A: Sleek futuristic electronic glass chords (C minor / Ab / Eb / Bb)
    // Production B: Majestic ceremonial orchestral brass/string chords (A minor / F / Dm / E -> A)
    const progression =
      norm === 'awards-2026'
        ? [
            [110, 220, 261.63, 329.63],
            [87.31, 174.61, 220, 261.63],
            [73.42, 146.83, 220, 293.66],
            [82.41, 164.81, 207.65, 329.63],
          ]
        : [
            [65.41, 196.0, 261.63, 311.13],
            [51.91, 207.65, 261.63, 392.0],
            [77.78, 155.56, 233.08, 311.13],
            [58.27, 174.61, 233.08, 349.23],
          ];

    const triggerBar = () => {
      const ctx = getAudioContext();
      if (!ctx) return;
      try {
        const now = ctx.currentTime;
        const chord = progression[this.step % progression.length]!;
        chord.forEach((freq, idx) => {
          [-5, 5].forEach((detune) => {
            const osc = ctx.createOscillator();
            const gain = ctx.createGain();
            const filter = ctx.createBiquadFilter();
            filter.type = 'lowpass';
            filter.frequency.setValueAtTime(
              norm === 'awards-2026' ? (idx === 0 ? 340 : 1550) : idx === 0 ? 280 : 1900,
              now,
            );

            osc.type = idx === 0 ? 'sawtooth' : norm === 'awards-2026' ? 'triangle' : 'sine';
            osc.frequency.setValueAtTime(freq, now);
            osc.detune.setValueAtTime(detune, now);

            const peak = idx === 0 ? 0.046 : 0.023;
            gain.gain.setValueAtTime(0.0001, now);
            gain.gain.linearRampToValueAtTime(peak, now + 0.14);
            gain.gain.exponentialRampToValueAtTime(0.0001, now + 1.44);

            osc.connect(filter);
            filter.connect(gain);
            gain.connect(ctx.destination);
            osc.start(now);
            osc.stop(now + 1.5);
          });
        });

        // Production A gets crystalline glass pulse; Production B gets stately harp shimmer
        [0, 0.36, 0.72, 1.08].forEach((off, bIdx) => {
          const note = chord[(bIdx % (chord.length - 1)) + 1]!;
          const pOsc = ctx.createOscillator();
          const pGain = ctx.createGain();
          pOsc.type = norm === 'awards-2026' ? 'triangle' : 'sine';
          pOsc.frequency.setValueAtTime(note * (bIdx === 3 ? 2 : 1), now + off);
          pGain.gain.setValueAtTime(0.0001, now + off);
          pGain.gain.linearRampToValueAtTime(norm === 'awards-2026' ? 0.028 : 0.034, now + off + 0.015);
          pGain.gain.exponentialRampToValueAtTime(0.0001, now + off + 0.25);
          pOsc.connect(pGain);
          pGain.connect(ctx.destination);
          pOsc.start(now + off);
          pOsc.stop(now + off + 0.28);
        });

        this.step += 1;
      } catch {
        /* ignore */
      }
    };

    triggerBar();
    this.timer = setInterval(triggerBar, 1440);
  }

  stop(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }
}

export function speakVoiceover(_text: string, _muted = false, _rate = 1.02): void {
  stopVoiceover();
}

export function stopVoiceover(): void {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
  try {
    window.speechSynthesis.cancel();
  } catch {
    /* ignore */
  }
}

/**
 * Offline bespoke dual-film soundtrack renderer synchronized with cut length & scene cues.
 */
export async function renderAdSoundtrackOffline(
  adId: PromoAdId | 'hallyu-app',
  cut: PromoCutId = 'full',
): Promise<AudioBuffer> {
  const norm = normalizePromoAdId(adId);
  const spec = getPromoAdSpec(norm, cut);
  const length = Math.max(MIX_SAMPLE_RATE, Math.ceil(spec.durationSec * MIX_SAMPLE_RATE));
  const OfflineCtx =
    window.OfflineAudioContext ||
    (window as unknown as { webkitOfflineAudioContext: typeof OfflineAudioContext })
      .webkitOfflineAudioContext;
  const ctx = new OfflineCtx(2, length, MIX_SAMPLE_RATE);

  const chordProgression =
    norm === 'awards-2026'
      ? [
          [110, 220, 261.63, 329.63],
          [87.31, 174.61, 220, 261.63],
          [73.42, 146.83, 220, 293.66],
          [82.41, 164.81, 207.65, 329.63],
          [110, 220, 277.18, 440],
        ]
      : [
          [65.41, 196.0, 261.63, 311.13],
          [51.91, 207.65, 261.63, 392.0],
          [77.78, 155.56, 233.08, 311.13],
          [58.27, 174.61, 233.08, 349.23],
          [65.41, 261.63, 392.0, 523.25],
        ];

  spec.scenes.forEach((scene, idx) => {
    const start = scene.startSec;
    const dur = Math.max(0.4, scene.endSec - scene.startSec);
    const notes = chordProgression[idx % chordProgression.length]!;

    notes.forEach((freq, nIdx) => {
      [-5, 5].forEach((detune) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        const filter = ctx.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(
          norm === 'awards-2026' ? (nIdx === 0 ? 320 : 1550) : nIdx === 0 ? 290 : 1950,
          start,
        );

        osc.type = nIdx === 0 ? 'sawtooth' : norm === 'awards-2026' ? 'triangle' : 'sine';
        osc.frequency.setValueAtTime(freq, start);
        osc.detune.setValueAtTime(detune, start);

        const peak = nIdx === 0 ? 0.08 : 0.042;
        gain.gain.setValueAtTime(0.0001, start);
        gain.gain.linearRampToValueAtTime(peak, start + 0.18);
        gain.gain.setValueAtTime(peak * 0.85, Math.max(start + 0.2, start + dur - 0.26));
        gain.gain.exponentialRampToValueAtTime(0.0001, start + dur);

        osc.connect(filter);
        filter.connect(gain);
        gain.connect(ctx.destination);
        osc.start(start);
        osc.stop(start + dur + 0.04);
      });
    });

    if (idx > 0) {
      scheduleMotionSfx(ctx, ctx.destination, Math.max(0, start - 0.14), 'whoosh');
    }
    if (idx === 0 || idx === spec.scenes.length - 1) {
      scheduleMotionSfx(ctx, ctx.destination, start + 0.05, 'boom');
    }

    const pulseStep = norm === 'awards-2026' ? 0.48 : 0.36;
    for (let t = start + 0.24; t < start + dur - 0.18; t += pulseStep) {
      const n = notes[(Math.floor((t - start) * 3) % (notes.length - 1)) + 1]!;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = norm === 'awards-2026' ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(n * (idx === spec.scenes.length - 1 ? 2 : 1), t);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(norm === 'awards-2026' ? 0.042 : 0.052, t + 0.014);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.26);
      osc.connect(g);
      g.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.28);
    }

    (scene.cueTimesSec ?? []).forEach((cueT, cIdx) => {
      if (cueT >= start && cueT <= spec.durationSec - 0.15) {
        const isConfirm =
          (scene.motionMode === 'awards-competition' && cIdx >= 1) ||
          scene.motionMode === 'brand-finale' ||
          scene.motionMode === 'awards-finale';
        scheduleMotionSfx(ctx, ctx.destination, cueT, isConfirm ? 'confirm' : 'tap');
      }
    });
  });

  return ctx.startRendering();
}

// ---------------------------------------------------------------------------
// 60FPS KEYFRAMED 2.5D/3D MOTION GRAPHICS ENGINE (PRODUCTION A & PRODUCTION B)
// ---------------------------------------------------------------------------

function clamp01(v: number): number {
  return Math.max(0, Math.min(1, v));
}

function easeOutCubic(t: number): number {
  const p = clamp01(t);
  return 1 - Math.pow(1 - p, 3);
}

function easeOutExpo(t: number): number {
  const p = clamp01(t);
  return p === 1 ? 1 : 1 - Math.pow(2, -10 * p);
}

function easeInOutCubic(t: number): number {
  const p = clamp01(t);
  return p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2;
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const rad = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

function drawCoverImage(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  x: number,
  y: number,
  w: number,
  h: number,
  biasTop = 0.2,
): void {
  const iw = img.naturalWidth || 1;
  const ih = img.naturalHeight || 1;
  const scale = Math.max(w / iw, h / ih);
  const dw = iw * scale;
  const dh = ih * scale;
  ctx.drawImage(img, x + (w - dw) * 0.5, y + (h - dh) * biasTop, dw, dh);
}

function drawLiquidGlassPanel(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
  tintHex = '#38BDF8',
  alpha = 0.08,
): void {
  ctx.save();
  drawRoundedRect(ctx, x, y, w, h, r);
  const grad = ctx.createLinearGradient(x, y, x + w, y + h);
  grad.addColorStop(0, `rgba(255,255,255,${alpha + 0.05})`);
  grad.addColorStop(0.5, `rgba(12,24,42,${alpha + 0.65})`);
  grad.addColorStop(1, `rgba(4,8,16,${alpha + 0.78})`);
  ctx.fillStyle = grad;
  ctx.fill();

  const borderGrad = ctx.createLinearGradient(x, y, x + w, y + h);
  borderGrad.addColorStop(0, 'rgba(255,255,255,0.42)');
  borderGrad.addColorStop(0.5, `${tintHex}55`);
  borderGrad.addColorStop(1, 'rgba(255,255,255,0.08)');
  ctx.strokeStyle = borderGrad;
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.restore();
}

function drawPointerCursor(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  pressAmount: number,
  rippleProgress: number,
  accentHex: string,
): void {
  if (rippleProgress > 0 && rippleProgress < 1) {
    ctx.save();
    ctx.strokeStyle = accentHex;
    ctx.lineWidth = 3 * (1 - rippleProgress);
    ctx.globalAlpha = 0.88 * (1 - rippleProgress);
    ctx.beginPath();
    ctx.arc(x, y, 14 + rippleProgress * 38, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = accentHex;
    ctx.globalAlpha = 0.28 * (1 - rippleProgress);
    ctx.beginPath();
    ctx.arc(x, y, 10 + rippleProgress * 20, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  const scale = 1 - pressAmount * 0.22;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);

  ctx.shadowColor = 'rgba(0,0,0,0.6)';
  ctx.shadowBlur = 12;
  ctx.fillStyle = 'rgba(255,255,255,0.95)';
  ctx.beginPath();
  ctx.arc(0, 0, 14, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = accentHex;
  ctx.lineWidth = 2.5;
  ctx.stroke();

  ctx.fillStyle = accentHex;
  ctx.beginPath();
  ctx.arc(0, 0, 5, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawPhoneShell(
  ctx: CanvasRenderingContext2D,
  px: number,
  py: number,
  pw: number,
  ph: number,
  tiltRad: number,
  scaleX: number,
  scaleY: number,
  accentHex: string,
  renderScreen: (sx: number, sy: number, sw: number, sh: number) => void,
): void {
  ctx.save();
  ctx.translate(px + pw / 2, py + ph / 2);
  ctx.rotate(tiltRad);
  ctx.scale(scaleX, scaleY);
  ctx.translate(-pw / 2, -ph / 2);

  // Volumetric floor contact shadow + ambient halo
  ctx.shadowColor = `${accentHex}55`;
  ctx.shadowBlur = 52;
  ctx.fillStyle = '#07080C';
  drawRoundedRect(ctx, 0, 0, pw, ph, Math.min(38, pw * 0.12));
  ctx.fill();
  ctx.shadowBlur = 0;

  // Machined metallic titanium edge highlight
  const rimGrad = ctx.createLinearGradient(0, 0, pw, ph);
  rimGrad.addColorStop(0, 'rgba(255,255,255,0.52)');
  rimGrad.addColorStop(0.35, `${accentHex}88`);
  rimGrad.addColorStop(0.7, 'rgba(255,255,255,0.18)');
  rimGrad.addColorStop(1, 'rgba(255,255,255,0.36)');
  ctx.strokeStyle = rimGrad;
  ctx.lineWidth = 2.8;
  ctx.stroke();

  const inset = Math.max(7, Math.round(pw * 0.032));
  const sx = inset;
  const sy = inset;
  const sw = pw - inset * 2;
  const sh = ph - inset * 2;
  const innerRad = Math.max(18, Math.min(30, pw * 0.095));

  ctx.save();
  drawRoundedRect(ctx, sx, sy, sw, sh, innerRad);
  ctx.clip();

  ctx.fillStyle = '#050608';
  ctx.fillRect(sx, sy, sw, sh);

  renderScreen(sx, sy, sw, sh);

  // Dynamic Island
  const islW = Math.round(sw * 0.28);
  const islH = Math.max(13, Math.round(sw * 0.056));
  ctx.fillStyle = '#000000';
  drawRoundedRect(ctx, sx + sw / 2 - islW / 2, sy + 8, islW, islH, islH / 2);
  ctx.fill();

  // Diagonal curved OLED glass reflection sheen
  const sheen = ctx.createLinearGradient(sx, sy, sx + sw * 0.9, sy + sh * 0.52);
  sheen.addColorStop(0, 'rgba(255,255,255,0.11)');
  sheen.addColorStop(0.42, 'rgba(255,255,255,0.015)');
  sheen.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = sheen;
  ctx.fillRect(sx, sy, sw, sh);
  ctx.restore();

  ctx.restore();
}

function drawGoldConfetti(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  burstProgress: number,
  spread: number,
): void {
  if (burstProgress <= 0 || burstProgress >= 1) return;
  const count = 28;
  ctx.save();
  for (let i = 0; i < count; i += 1) {
    const angle = (i / count) * Math.PI * 2 + (i % 3) * 0.22;
    const dist = easeOutExpo(burstProgress) * spread * (0.45 + (i % 5) * 0.16);
    const px = cx + Math.cos(angle) * dist;
    const py = cy + Math.sin(angle) * dist + burstProgress * burstProgress * 44;
    ctx.globalAlpha = 1 - easeInOutCubic(burstProgress);
    ctx.fillStyle = i % 4 === 0 ? '#E11D48' : i % 2 === 0 ? '#F3D58C' : '#FFFDF7';
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(angle + burstProgress * 4.5);
    ctx.fillRect(-5, -2.5, 10, 5);
    ctx.restore();
  }
  ctx.restore();
}

function drawHallyuWordmark(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  fontSize: number,
  dotColor = '#E11D48',
  align: 'left' | 'center' = 'left',
): void {
  ctx.save();
  ctx.font = `800 ${fontSize}px system-ui, -apple-system, sans-serif`;
  const textW = ctx.measureText('Hallyu').width;
  const startX = align === 'center' ? x - textW / 2 - fontSize * 0.08 : x;
  ctx.textAlign = 'left';
  ctx.fillStyle = '#FFFFFF';
  ctx.fillText('Hallyu', startX, y);
  ctx.fillStyle = dotColor;
  ctx.beginPath();
  ctx.arc(startX + textW + fontSize * 0.22, y - fontSize * 0.16, Math.max(3, fontSize * 0.13), 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawShiningButton(
  ctx: CanvasRenderingContext2D,
  cx: number,
  by: number,
  bw: number,
  bh: number,
  label: string,
  fillHex: string,
  textHex: string,
  phase: number,
  fontSize: number,
): void {
  const bx = cx - bw / 2;
  ctx.save();
  ctx.shadowColor = `${fillHex}66`;
  ctx.shadowBlur = 24;
  ctx.fillStyle = fillHex;
  drawRoundedRect(ctx, bx, by, bw, bh, bh / 2);
  ctx.fill();
  ctx.shadowBlur = 0;

  // Gloss light sweep
  const sweepX = bx - 80 + (bw + 160) * ((phase * 1.45) % 1);
  ctx.save();
  drawRoundedRect(ctx, bx, by, bw, bh, bh / 2);
  ctx.clip();
  const gloss = ctx.createLinearGradient(sweepX - 45, by, sweepX + 45, by + bh);
  gloss.addColorStop(0, 'rgba(255,255,255,0)');
  gloss.addColorStop(0.5, 'rgba(255,255,255,0.48)');
  gloss.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = gloss;
  ctx.fillRect(bx, by, bw, bh);
  ctx.restore();

  ctx.fillStyle = textHex;
  ctx.font = `800 ${fontSize}px system-ui, -apple-system, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(label, cx, by + bh / 2 + 1, bw - 28);
  ctx.restore();
}

function resolveMediaAssets(raw?: PromoMediaAssets | HTMLImageElement | null): PromoMediaAssets {
  if (!raw) return {};
  if (typeof HTMLImageElement !== 'undefined' && raw instanceof HTMLImageElement) {
    return { awardsPosterImg: raw };
  }
  return raw as PromoMediaAssets;
}

export function drawPromoAdFrame(
  ctx: CanvasRenderingContext2D,
  adId: PromoAdId | 'hallyu-app',
  elapsedSec: number,
  width: number,
  height: number,
  mediaOrPoster?: PromoMediaAssets | HTMLImageElement | null,
  cut: PromoCutId = 'full',
): void {
  const normId = normalizePromoAdId(adId);
  const assets = resolveMediaAssets(mediaOrPoster);
  const state = getPromoAdStateAt(normId, elapsedSec, cut);
  const { scene, sceneIndex, sceneProgress, totalProgress, ad } = state;

  const isBrand = normId === 'hallyu-brand';
  const layoutKind: 'portrait' | 'landscape' | 'square' =
    width > height * 1.15 ? 'landscape' : height > width * 1.15 ? 'portrait' : 'square';

  // 1. Film-Specific Obsidian Backdrop
  const bg = ctx.createRadialGradient(
    width * 0.5,
    height * (isBrand ? 0.34 : 0.2),
    20,
    width * 0.5,
    height * 0.55,
    Math.max(width, height) * 0.85,
  );
  bg.addColorStop(0, scene.bgTopHex);
  bg.addColorStop(0.55, isBrand ? '#020712' : '#0B0804');
  bg.addColorStop(1, '#000000');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, width, height);

  // 2. Film-Specific Volumetric Illumination Architecture
  if (isBrand) {
    // Production A: Electric-blue sweeping light trails & cybernetic floor horizon grid
    ctx.save();
    for (let t = 0; t < 4; t += 1) {
      const yOff = height * (0.22 + t * 0.2) + Math.sin(totalProgress * Math.PI * 4 + t) * 28;
      const trail = ctx.createLinearGradient(0, yOff, width, yOff - 90);
      trail.addColorStop(0, 'rgba(56,189,248,0)');
      trail.addColorStop(0.45, 'rgba(56,189,248,0.13)');
      trail.addColorStop(0.55, 'rgba(255,255,255,0.09)');
      trail.addColorStop(1, 'rgba(56,189,248,0)');
      ctx.strokeStyle = trail;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.moveTo(-40, yOff + 40);
      ctx.bezierCurveTo(width * 0.33, yOff - 65, width * 0.66, yOff + 55, width + 40, yOff - 40);
      ctx.stroke();
    }
    // Subtle reflective lower stage sheen
    const floorY = height * 0.83;
    const floorGrad = ctx.createLinearGradient(0, floorY, 0, height);
    floorGrad.addColorStop(0, 'rgba(56,189,248,0.08)');
    floorGrad.addColorStop(1, 'rgba(0,0,0,0.92)');
    ctx.fillStyle = floorGrad;
    ctx.fillRect(0, floorY, width, height - floorY);
    ctx.restore();
  } else {
    // Production B: Twin champagne-gold overhead spotlights + reflective ceremony stage floor
    ctx.save();
    const sway = Math.sin(totalProgress * Math.PI * 3) * 0.14;
    [-1, 1].forEach((side) => {
      ctx.save();
      ctx.translate(width * (side < 0 ? 0.24 : 0.76), -height * 0.08);
      ctx.rotate(side * (-0.28 + sway));
      const cone = ctx.createLinearGradient(0, 0, 0, height * 0.96);
      cone.addColorStop(0, 'rgba(243,213,140,0.22)');
      cone.addColorStop(0.55, 'rgba(232,198,119,0.05)');
      cone.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = cone;
      ctx.beginPath();
      ctx.moveTo(-width * 0.06, 0);
      ctx.lineTo(width * 0.06, 0);
      ctx.lineTo(width * 0.38, height);
      ctx.lineTo(-width * 0.38, height);
      ctx.closePath();
      ctx.fill();
      ctx.restore();
    });

    // Subtle embossed poster silhouette in opening/reveal/finale
    if (
      assets.awardsPosterImg &&
      assets.awardsPosterImg.naturalWidth > 0 &&
      (scene.motionMode === 'awards-opening' || scene.motionMode === 'awards-reveal')
    ) {
      ctx.save();
      ctx.globalAlpha = 0.14 + Math.sin(sceneProgress * Math.PI) * 0.05;
      drawCoverImage(ctx, assets.awardsPosterImg, 0, 0, width, height, 0.15);
      const veil = ctx.createRadialGradient(width * 0.5, height * 0.45, 40, width * 0.5, height * 0.45, width * 0.8);
      veil.addColorStop(0, 'rgba(10,7,2,0.55)');
      veil.addColorStop(1, 'rgba(0,0,0,0.96)');
      ctx.fillStyle = veil;
      ctx.fillRect(0, 0, width, height);
      ctx.restore();
    }

    // Glossy stage reflection horizon
    const stageFloorY = height * 0.82;
    const fGrad = ctx.createLinearGradient(0, stageFloorY, 0, height);
    fGrad.addColorStop(0, 'rgba(232,198,119,0.1)');
    fGrad.addColorStop(0.2, 'rgba(18,13,6,0.72)');
    fGrad.addColorStop(1, 'rgba(0,0,0,0.98)');
    ctx.fillStyle = fGrad;
    ctx.fillRect(0, stageFloorY, width, height - stageFloorY);
    ctx.restore();
  }

  // Ambient floating stardust / glass motes
  ctx.save();
  for (let i = 0; i < 20; i += 1) {
    const px = ((i * 211 + totalProgress * 165) % (width + 60)) - 30;
    const py = ((i * 293 - totalProgress * 195 + height * 2) % (height + 60)) - 30;
    ctx.globalAlpha = 0.12 + (i % 4) * 0.06;
    ctx.fillStyle = i % 2 === 0 ? scene.accentHex : '#FFFFFF';
    ctx.beginPath();
    ctx.arc(px, py, 1.3 + (i % 3) * 0.9, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  // 3. Minimal Broadcast Top Bar (segmented timeline + crisp Hallyu wordmark)
  const marginX = layoutKind === 'portrait' ? 32 : 48;
  const barW = width - marginX * 2;
  const gap = 8;
  const segW = (barW - gap * (ad.scenes.length - 1)) / ad.scenes.length;
  ad.scenes.forEach((sc, idx) => {
    const sx = marginX + idx * (segW + gap);
    ctx.fillStyle = 'rgba(255,255,255,0.15)';
    drawRoundedRect(ctx, sx, 22, segW, 3.5, 2);
    ctx.fill();
    const fillFrac = idx < sceneIndex ? 1 : idx === sceneIndex ? sceneProgress : 0;
    if (fillFrac > 0) {
      ctx.fillStyle = sc.accentHex;
      drawRoundedRect(ctx, sx, 22, Math.max(4, segW * fillFrac), 3.5, 2);
      ctx.fill();
    }
  });

  drawHallyuWordmark(ctx, marginX, 54, 18, isBrand ? '#E11D48' : '#E8C677');
  ctx.fillStyle = isBrand ? 'rgba(186,230,253,0.78)' : 'rgba(243,213,140,0.82)';
  ctx.font = '700 11.5px system-ui, -apple-system, sans-serif';
  ctx.textAlign = 'right';
  ctx.fillText(scene.badgeText, width - marginX, 53);
  ctx.textAlign = 'left';

  // 4. Act Choreography
  drawSceneChoreography(ctx, scene, sceneProgress, width, height, layoutKind, assets);

  // 5. Crisp optical light-flash dissolve at act seams
  if (sceneProgress < 0.06 && sceneIndex > 0) {
    ctx.save();
    ctx.globalAlpha = (1 - sceneProgress / 0.06) * 0.22;
    ctx.fillStyle = isBrand ? '#BAE6FD' : '#FEF3C7';
    ctx.fillRect(0, 0, width, height);
    ctx.restore();
  }
}

function drawSplitEditorialCopy(
  ctx: CanvasRenderingContext2D,
  scene: PromoAdScene,
  slideIn: number,
  width: number,
  height: number,
  layoutKind: 'portrait' | 'landscape' | 'square',
  serif = false,
): void {
  const vis = Math.max(0.75, slideIn);
  ctx.save();
  ctx.globalAlpha = vis;
  if (layoutKind === 'portrait') {
    ctx.textAlign = 'center';
    ctx.fillStyle = scene.accentHex;
    ctx.font = '800 13.5px system-ui, -apple-system, sans-serif';
    ctx.fillText(scene.eyebrow, width / 2, 106);

    ctx.fillStyle = '#FFFFFF';
    ctx.font = serif ? '800 37px Georgia, serif' : '800 35px system-ui, -apple-system, sans-serif';
    ctx.fillText(scene.headline, width / 2, 150, width - 72);

    ctx.fillStyle = 'rgba(255,255,255,0.86)';
    ctx.font = '500 16.5px system-ui, -apple-system, sans-serif';
    ctx.fillText(scene.subline, width / 2, 184, width - 84);
  } else {
    const lx = layoutKind === 'square' ? 54 : 64;
    const maxColW = layoutKind === 'square' ? width * 0.43 : width * 0.42;
    const ly = height * 0.34;
    ctx.textAlign = 'left';
    ctx.fillStyle = scene.accentHex;
    ctx.font = `800 ${layoutKind === 'square' ? 16 : 14}px system-ui, -apple-system, sans-serif`;
    ctx.fillText(scene.eyebrow, lx, ly, maxColW);

    ctx.fillStyle = '#FFFFFF';
    const hSize = layoutKind === 'square' ? 42 : 44;
    ctx.font = serif ? `800 ${hSize}px Georgia, serif` : `800 ${hSize}px system-ui, -apple-system, sans-serif`;
    const words = scene.headline.split(' ');
    const lines: string[] = [];
    let cur = '';
    for (const w of words) {
      const test = cur ? `${cur} ${w}` : w;
      if (ctx.measureText(test).width > maxColW && cur) {
        lines.push(cur);
        cur = w;
      } else {
        cur = test;
      }
    }
    if (cur) lines.push(cur);
    lines.slice(0, 3).forEach((ln, i) => {
      ctx.fillText(ln, lx, ly + 50 + i * (hSize + 8), maxColW);
    });

    const ruleY = ly + 50 + Math.min(3, lines.length) * (hSize + 8) - 8;
    ctx.fillStyle = scene.accentHex;
    ctx.fillRect(lx, ruleY, 70, 3.5);

    ctx.fillStyle = 'rgba(255,255,255,0.88)';
    ctx.font = `500 ${layoutKind === 'square' ? 21 : 18.5}px system-ui, -apple-system, sans-serif`;
    const subLines = scene.subline.match(/.{1,32}(\s|$)/g) ?? [scene.subline];
    subLines.slice(0, 3).forEach((ln, i) => {
      ctx.fillText(ln.trim(), lx, ruleY + 36 + i * 28, maxColW);
    });
  }
  ctx.restore();
}

function getPhonePlacement(
  width: number,
  height: number,
  layoutKind: 'portrait' | 'landscape' | 'square',
  slideIn: number,
): { px: number; py: number; pw: number; ph: number; tilt: number } {
  if (layoutKind === 'portrait') {
    const ph = height * 0.61;
    const pw = Math.round(ph * 0.5);
    return {
      px: (width - pw) / 2,
      py: height * 0.21 + (1 - slideIn) * 44,
      pw,
      ph,
      tilt: (1 - slideIn) * -0.05,
    };
  }
  if (layoutKind === 'square') {
    const ph = height * 0.72;
    const pw = Math.round(ph * 0.5);
    return {
      px: width * 0.56,
      py: (height - ph) / 2 + 16 + (1 - slideIn) * 38,
      pw,
      ph,
      tilt: (1 - slideIn) * -0.05,
    };
  }
  const ph = height * 0.76;
  const pw = Math.round(ph * 0.5);
  return {
    px: width * 0.61,
    py: (height - ph) / 2 + 16 + (1 - slideIn) * 36,
    pw,
    ph,
    tilt: (1 - slideIn) * -0.05,
  };
}

function drawSceneChoreography(
  ctx: CanvasRenderingContext2D,
  scene: PromoAdScene,
  p: number,
  width: number,
  height: number,
  layoutKind: 'portrait' | 'landscape' | 'square',
  assets: PromoMediaAssets,
): void {
  const mode = scene.motionMode;
  const S = Math.min(width, height) / 720;

  // =========================================================================
  // PRODUCTION A: HALLYU BRAND ADVERTISEMENT
  // =========================================================================
  if (mode === 'brand-opening') {
    const slam = easeOutExpo(Math.min(1, p * 2.1));
    const cx = width / 2;
    const cy = height * 0.47;

    // 3D orbiting liquid-glass orbital rings
    ctx.save();
    ctx.translate(cx, cy);
    for (let rIdx = 0; rIdx < 2; rIdx += 1) {
      ctx.save();
      ctx.rotate((rIdx === 0 ? 1 : -1) * p * Math.PI * 1.15 + rIdx * 0.4);
      ctx.scale(1, 0.42 + rIdx * 0.18);
      ctx.strokeStyle = rIdx === 0 ? 'rgba(56,189,248,0.62)' : 'rgba(255,255,255,0.24)';
      ctx.lineWidth = rIdx === 0 ? 2.5 : 1.5;
      ctx.setLineDash(rIdx === 0 ? [42, 18] : [10, 14]);
      ctx.beginPath();
      ctx.arc(0, 0, (195 + rIdx * 48) * S, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
    ctx.restore();

    // Specular prism beacon behind logo
    const glow = ctx.createRadialGradient(cx, cy, 8, cx, cy, 220 * S);
    glow.addColorStop(0, 'rgba(56,189,248,0.42)');
    glow.addColorStop(0.45, 'rgba(56,189,248,0.12)');
    glow.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(cx, cy, 220 * S, 0, Math.PI * 2);
    ctx.fill();

    // Liquid glass medallion card housing real brand mark
    const cardW = 136 * S;
    const cardH = 136 * S;
    ctx.save();
    ctx.globalAlpha = slam;
    ctx.translate(cx, cy - 52 * S);
    const sc = 0.72 + slam * 0.28;
    ctx.scale(sc, sc);
    drawLiquidGlassPanel(ctx, -cardW / 2, -cardH / 2, cardW, cardH, 32 * S, '#38BDF8', 0.12);
    if (assets.brandMarkImg && assets.brandMarkImg.naturalWidth > 0) {
      ctx.save();
      drawRoundedRect(ctx, -cardW * 0.38, -cardH * 0.38, cardW * 0.76, cardH * 0.76, 20 * S);
      ctx.clip();
      drawCoverImage(ctx, assets.brandMarkImg, -cardW * 0.38, -cardH * 0.38, cardW * 0.76, cardH * 0.76, 0.5);
      ctx.restore();
    } else {
      ctx.fillStyle = '#FFFFFF';
      ctx.font = `800 ${Math.round(64 * S)}px system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('H', -8 * S, 2 * S);
      ctx.fillStyle = '#E11D48';
      ctx.beginPath();
      ctx.arc(30 * S, 16 * S, 8 * S, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    // Kinetic Brand Name + Eyebrow
    ctx.save();
    ctx.globalAlpha = slam;
    ctx.textAlign = 'center';
    ctx.fillStyle = '#38BDF8';
    ctx.font = `800 ${Math.round(14 * S)}px system-ui, sans-serif`;
    ctx.fillText(scene.eyebrow, cx, cy + 54 * S + (1 - slam) * 18);

    drawHallyuWordmark(ctx, cx, cy + 124 * S, Math.round(72 * S), '#E11D48', 'center');

    ctx.fillStyle = 'rgba(255,255,255,0.72)';
    ctx.font = `500 ${Math.round(18 * S)}px system-ui, sans-serif`;
    ctx.fillText(scene.subline, cx, cy + 166 * S);
    ctx.restore();
    return;
  }

  if (mode === 'brand-world') {
    const enter = easeOutExpo(Math.min(1, p * 2.5));
    const cx = width / 2;
    const cy = height * 0.5;
    const nomPhotos = Object.values(assets.nomineeBitmaps ?? {});
    const fallbackPhotos = assets.awardsPosterImg ? [assets.awardsPosterImg] : [];
    const galleryImgs = nomPhotos.length > 0 ? nomPhotos : fallbackPhotos;
    const cards = [
      { title: 'Agent Kim Reactivated', world: 'SEOUL · K-DRAMA', rx: -0.32, ry: -0.17, c: '#38BDF8' },
      { title: '100 Days of Deception', world: 'GLOBAL STREAM', rx: 0.32, ry: -0.15, c: '#60A5FA' },
      { title: 'Our Unwritten Seoul', world: 'FAN THREADS', rx: -0.29, ry: 0.21, c: '#E11D48' },
      { title: 'Hallyu Watch Rooms', world: 'LIVE COMMUNITY', rx: 0.3, ry: 0.22, c: '#38BDF8' },
    ];

    // Electric-blue global network lines connecting floating glass cards
    ctx.save();
    ctx.strokeStyle = 'rgba(56,189,248,0.28)';
    ctx.lineWidth = 1.6;
    cards.forEach((c) => {
      const x = cx + c.rx * width * (0.85 + enter * 0.15);
      const y = cy + c.ry * height;
      ctx.beginPath();
      ctx.moveTo(cx, cy);
      ctx.lineTo(x, y);
      ctx.stroke();
    });
    ctx.restore();

    cards.forEach((c, i) => {
      const cw = (layoutKind === 'portrait' ? 190 : 210) * S;
      const ch = (layoutKind === 'portrait' ? 128 : 118) * S;
      const drift = Math.sin(p * Math.PI * 2 + i * 1.4) * 10;
      const bx = cx + c.rx * width * 0.92 - cw / 2;
      const by = cy + c.ry * height - ch / 2 + drift;
      const pop = easeOutCubic(clamp01((p - i * 0.08) * 2.5));

      ctx.save();
      ctx.globalAlpha = pop;
      drawLiquidGlassPanel(ctx, bx, by, cw, ch, 18, c.c, 0.1);
      const poster = galleryImgs[i % Math.max(1, galleryImgs.length)];
      if (poster && poster.naturalWidth > 0) {
        ctx.save();
        drawRoundedRect(ctx, bx + 10, by + 10, cw - 20, ch - 46, 10);
        ctx.clip();
        ctx.globalAlpha = pop * 0.88;
        drawCoverImage(ctx, poster, bx + 10, by + 10, cw - 20, ch - 46, 0.18);
        ctx.restore();
      }
      ctx.fillStyle = c.c;
      ctx.font = '800 10px system-ui, sans-serif';
      ctx.fillText(c.world, bx + 14, by + ch - 22);
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '700 12.5px system-ui, sans-serif';
      ctx.fillText(c.title, bx + 14, by + ch - 8, cw - 28);
      ctx.restore();
    });

    // Center hero frosted glass banner
    const boxW = Math.min(width - 64, 720 * S);
    const boxH = 148 * S;
    ctx.save();
    ctx.globalAlpha = enter;
    drawLiquidGlassPanel(ctx, cx - boxW / 2, cy - boxH / 2, boxW, boxH, 26, '#38BDF8', 0.16);
    ctx.textAlign = 'center';
    ctx.fillStyle = '#38BDF8';
    ctx.font = `800 ${Math.round(13 * S)}px system-ui, sans-serif`;
    ctx.fillText(scene.eyebrow, cx, cy - 32 * S);

    ctx.fillStyle = '#FFFFFF';
    ctx.font = `800 ${Math.round((layoutKind === 'portrait' ? 28 : 34) * S)}px system-ui, sans-serif`;
    ctx.fillText(scene.headline, cx, cy + 8 * S, boxW - 44);

    ctx.fillStyle = 'rgba(224,242,254,0.85)';
    ctx.font = `500 ${Math.round(15 * S)}px system-ui, sans-serif`;
    ctx.fillText(scene.subline, cx, cy + 42 * S, boxW - 48);
    ctx.restore();
    return;
  }

  if (mode === 'brand-reveal') {
    const slideIn = easeOutExpo(Math.min(1, 0.25 + p * 2.5));
    drawSplitEditorialCopy(ctx, scene, slideIn, width, height, layoutKind, false);
    const { px, py, pw, ph, tilt } = getPhonePlacement(width, height, layoutKind, slideIn);

    const shieldOn = p >= 0.36;
    const liked = p >= 0.68;
    const scrollY = easeInOutCubic(clamp01((p - 0.1) / 0.5)) * 18;
    const nomPhotos = Object.values(assets.nomineeBitmaps ?? {});
    const posters = nomPhotos.length > 0 ? nomPhotos : assets.awardsPosterImg ? [assets.awardsPosterImg] : [];

    drawPhoneShell(ctx, px, py, pw, ph, tilt, 0.94 + slideIn * 0.06, 0.94 + slideIn * 0.06, '#38BDF8', (sx, sy, sw, sh) => {
      // Top real Hallyu header
      drawHallyuWordmark(ctx, sx + 16, sy + 48, 15, '#E11D48');

      const shieldX = sx + sw - 102;
      const shieldY = sy + 32;
      ctx.fillStyle = shieldOn ? 'rgba(56,189,248,0.22)' : 'rgba(255,255,255,0.1)';
      drawRoundedRect(ctx, shieldX, shieldY, 88, 22, 11);
      ctx.fill();
      ctx.strokeStyle = shieldOn ? '#38BDF8' : 'rgba(255,255,255,0.2)';
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.fillStyle = shieldOn ? '#38BDF8' : '#FFFFFF';
      ctx.font = '800 9px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(shieldOn ? 'SHIELD ON ✓' : 'SPOILER SHIELD', shieldX + 44, shieldY + 11);
      ctx.textAlign = 'left';
      ctx.textBaseline = 'alphabetic';

      // Feed universe pills
      ['For You', 'Following', 'K-Drama', 'C-Drama'].forEach((pill, i) => {
        const rx = sx + 16 + i * ((sw - 32) / 4);
        ctx.fillStyle = i === 0 ? '#E11D48' : 'rgba(255,255,255,0.08)';
        drawRoundedRect(ctx, rx, sy + 64, (sw - 44) / 4, 22, 11);
        ctx.fill();
        ctx.fillStyle = i === 0 ? '#FFFFFF' : 'rgba(255,255,255,0.68)';
        ctx.font = '700 9px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(pill, rx + (sw - 44) / 8, sy + 78);
      });
      ctx.textAlign = 'left';

      // Clipped real feed list
      const feedPosts = [
        { user: '@minji_seoul · 2m', title: 'Agent Kim Reactivated · Ep 8', body: 'That rooftop cold-open cinematography was unreal.', likes: liked ? '1.9K' : '1.8K', pIdx: 0 },
        { user: '@drama_archive · 9m', title: '100 Days of Deception · Finale', body: 'Plot twist protected inside episode gate.', likes: '940', pIdx: 1 },
        { user: '@cine_hana · 14m', title: 'Our Unwritten Seoul · OST', body: 'Instant replay save + clean breakdown.', likes: '612', pIdx: 2 },
      ];

      ctx.save();
      ctx.beginPath();
      ctx.rect(sx, sy + 94, sw, sh - 138);
      ctx.clip();

      let targetHeartX = sx + 48;
      let targetHeartY = sy + 188;

      feedPosts.forEach((post, idx) => {
        const ry = sy + 102 + idx * 124 - scrollY;
        ctx.fillStyle = 'rgba(255,255,255,0.06)';
        drawRoundedRect(ctx, sx + 14, ry, sw - 28, 112, 14);
        ctx.fill();
        ctx.strokeStyle = idx === 0 && liked ? '#E11D48' : 'rgba(255,255,255,0.1)';
        ctx.lineWidth = 1;
        ctx.stroke();

        const poster = posters[post.pIdx % Math.max(1, posters.length)];
        if (poster && poster.naturalWidth > 0) {
          ctx.save();
          drawRoundedRect(ctx, sx + 22, ry + 12, 54, 72, 8);
          ctx.clip();
          drawCoverImage(ctx, poster, sx + 22, ry + 12, 54, 72, 0.2);
          ctx.restore();
        }
        const tx = poster ? sx + 86 : sx + 24;
        const maxTw = poster ? sw - 108 : sw - 48;

        ctx.fillStyle = '#38BDF8';
        ctx.font = '700 9.5px system-ui, sans-serif';
        ctx.fillText(post.user, tx, ry + 22, maxTw);
        ctx.fillStyle = '#FFFFFF';
        ctx.font = '800 11px system-ui, sans-serif';
        ctx.fillText(post.title, tx, ry + 39, maxTw);
        ctx.fillStyle = shieldOn && idx === 1 ? 'rgba(56,189,248,0.65)' : 'rgba(255,255,255,0.75)';
        ctx.font = '500 10px system-ui, sans-serif';
        ctx.fillText(shieldOn && idx === 1 ? '[Protected by Spoiler Shield]' : post.body, tx, ry + 56, maxTw);

        if (idx === 0) {
          targetHeartX = tx + 26;
          targetHeartY = ry + 86;
        }
        ctx.fillStyle = idx === 0 && liked ? '#E11D48' : 'rgba(255,255,255,0.12)';
        drawRoundedRect(ctx, tx, ry + 74, 58, 22, 11);
        ctx.fill();
        ctx.fillStyle = '#FFFFFF';
        ctx.font = '700 10px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(`♥ ${post.likes}`, tx + 29, ry + 88);
        ctx.textAlign = 'left';
      });
      ctx.restore();

      // Bottom tab bar
      ctx.fillStyle = '#0B0C10';
      ctx.fillRect(sx, sy + sh - 40, sw, 40);
      ['Home', 'Explore', 'Shorts', 'Awards', 'You'].forEach((tab, i) => {
        const tx = sx + (sw / 5) * (i + 0.5);
        ctx.fillStyle = i === 0 ? '#E11D48' : 'rgba(255,255,255,0.5)';
        ctx.font = `${i === 0 ? 800 : 600} 9.5px system-ui, sans-serif`;
        ctx.textAlign = 'center';
        ctx.fillText(tab, tx, sy + sh - 16);
      });
      ctx.textAlign = 'left';

      // Two-step pointer
      const ph1 = easeInOutCubic(clamp01(p / 0.34));
      const ph2 = easeInOutCubic(clamp01((p - 0.42) / 0.24));
      const x1 = sx + sw * 0.42 + (shieldX + 44 - sx - sw * 0.42) * ph1;
      const y1 = sy + sh * 0.62 + (shieldY + 11 - sy - sh * 0.62) * ph1;
      const cx0 = p < 0.42 ? x1 : x1 + (targetHeartX - x1) * ph2;
      const cy0 = p < 0.42 ? y1 : y1 + (targetHeartY - y1) * ph2;
      const press = (p >= 0.34 && p <= 0.41) || (p >= 0.66 && p <= 0.74) ? 1 : 0;
      const rip = p >= 0.36 && p < 0.6 ? clamp01((p - 0.36) / 0.22) : p >= 0.68 ? clamp01((p - 0.68) / 0.22) : 0;
      drawPointerCursor(ctx, cx0, cy0, press, rip, '#38BDF8');
    });
    return;
  }

  if (mode === 'brand-experience') {
    const slideIn = easeOutExpo(Math.min(1, 0.25 + p * 2.8));
    drawSplitEditorialCopy(ctx, scene, slideIn, width, height, layoutKind, false);
    const { px, py, pw, ph, tilt } = getPhonePlacement(width, height, layoutKind, slideIn);
    const nomPhotos = Object.values(assets.nomineeBitmaps ?? {});
    const posters = nomPhotos.length > 0 ? nomPhotos : assets.awardsPosterImg ? [assets.awardsPosterImg] : [];

    // 4 sub-chapters inside Experience: Explore (0-0.25), Create/Review (0.25-0.5), Polls (0.5-0.78), Profiles (0.78-1.0)
    const tabIdx = p < 0.25 ? 0 : p < 0.5 ? 1 : p < 0.78 ? 2 : 3;
    const subP =
      tabIdx === 0 ? p / 0.25 : tabIdx === 1 ? (p - 0.25) / 0.25 : tabIdx === 2 ? (p - 0.5) / 0.28 : (p - 0.78) / 0.22;

    drawPhoneShell(ctx, px, py, pw, ph, tilt, 0.96 + slideIn * 0.04, 0.96 + slideIn * 0.04, '#38BDF8', (sx, sy, sw, sh) => {
      // Module pill indicator bar at top
      const modules = ['Explore', 'Reviews', 'Polls', 'Profile'];
      modules.forEach((m, i) => {
        const mw = (sw - 40) / 4;
        const mx = sx + 14 + i * (mw + 4);
        ctx.fillStyle = i === tabIdx ? '#38BDF8' : 'rgba(255,255,255,0.08)';
        drawRoundedRect(ctx, mx, sy + 36, mw, 22, 11);
        ctx.fill();
        ctx.fillStyle = i === tabIdx ? '#041220' : 'rgba(255,255,255,0.72)';
        ctx.font = '800 9px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText(m, mx + mw / 2, sy + 50);
      });
      ctx.textAlign = 'left';

      ctx.save();
      ctx.beginPath();
      ctx.rect(sx, sy + 68, sw, sh - 110);
      ctx.clip();

      if (tabIdx === 0) {
        // Explore Grid
        ctx.fillStyle = 'rgba(255,255,255,0.08)';
        drawRoundedRect(ctx, sx + 14, sy + 76, sw - 28, 30, 15);
        ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,0.55)';
        ctx.font = '500 10.5px system-ui, sans-serif';
        ctx.fillText('Search dramas, cast, reviews…', sx + 26, sy + 95);

        const titles = ['Agent Kim Reactivated', '100 Days of Deception', 'So Ji-sub', 'Kim Go-eun'];
        const cardW = (sw - 38) / 2;
        const cardH = Math.max(122, (sh - 205) / 2);
        titles.forEach((t, i) => {
          const col = i % 2;
          const row = Math.floor(i / 2);
          const cx0 = sx + 14 + col * (cardW + 10);
          const cy0 = sy + 118 + row * (cardH + 10);
          drawLiquidGlassPanel(ctx, cx0, cy0, cardW, cardH, 12, '#38BDF8', 0.08);
          const img = posters[i % Math.max(1, posters.length)];
          if (img && img.naturalWidth > 0) {
            ctx.save();
            drawRoundedRect(ctx, cx0 + 4, cy0 + 4, cardW - 8, cardH - 32, 9);
            ctx.clip();
            drawCoverImage(ctx, img, cx0 + 4, cy0 + 4, cardW - 8, cardH - 32, 0.16);
            ctx.restore();
          }
          ctx.fillStyle = '#FFFFFF';
          ctx.font = `700 ${Math.round(10.5 * (pw / 310))}px system-ui, sans-serif`;
          ctx.fillText(t, cx0 + 8, cy0 + cardH - 10, cardW - 16);
        });
      } else if (tabIdx === 1) {
        // Create Post + Verified Review card
        drawLiquidGlassPanel(ctx, sx + 14, sy + 78, sw - 28, 124, 14, '#38BDF8', 0.08);
        ctx.fillStyle = '#38BDF8';
        ctx.font = '800 10px system-ui, sans-serif';
        ctx.fillText('CREATE POST · SPOILER-SAFE', sx + 24, sy + 98);
        ctx.fillStyle = '#FFFFFF';
        ctx.font = '700 12px system-ui, sans-serif';
        ctx.fillText('Agent Kim Reactivated', sx + 24, sy + 120);
        ctx.fillStyle = 'rgba(255,255,255,0.82)';
        ctx.font = '500 10.5px system-ui, sans-serif';
        ctx.fillText('Unmatched tension and soundtrack score.', sx + 24, sy + 140, sw - 52);
        ctx.fillStyle = '#E11D48';
        drawRoundedRect(ctx, sx + sw - 96, sy + 162, 68, 24, 12);
        ctx.fill();
        ctx.fillStyle = '#FFFFFF';
        ctx.font = '800 9.5px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('POST ✓', sx + sw - 62, sy + 178);
        ctx.textAlign = 'left';

        drawLiquidGlassPanel(ctx, sx + 14, sy + 216, sw - 28, 114, 14, '#60A5FA', 0.07);
        ctx.fillStyle = '#FBBF24';
        ctx.font = '800 13px system-ui, sans-serif';
        ctx.fillText('★★★★★  4.9 Community Review', sx + 24, sy + 242);
        ctx.fillStyle = 'rgba(255,255,255,0.8)';
        ctx.font = '500 10.5px system-ui, sans-serif';
        ctx.fillText('“Every act earns its finale.” — @hallyu_critic', sx + 24, sy + 270, sw - 52);
      } else if (tabIdx === 2) {
        // Real Hallyu PollBlock UI
        const votedPoll = subP >= 0.38;
        const fillE = easeOutExpo(clamp01((subP - 0.38) / 0.4));
        drawLiquidGlassPanel(ctx, sx + 14, sy + 82, sw - 28, 232, 16, '#38BDF8', 0.08);
        ctx.fillStyle = '#E11D48';
        drawRoundedRect(ctx, sx + 26, sy + 96, 44, 18, 9);
        ctx.fill();
        ctx.fillStyle = '#FFFFFF';
        ctx.font = '800 9px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('POLL', sx + 48, sy + 108);
        ctx.textAlign = 'left';

        ctx.fillStyle = '#FFFFFF';
        ctx.font = '800 13px system-ui, sans-serif';
        ctx.fillText('Scene of the Season?', sx + 26, sy + 136);

        const opts = [
          { lbl: 'Rooftop Confrontation', pct: 68 * fillE, pick: true },
          { lbl: 'Train Station Reveal', pct: 32 * fillE, pick: false },
        ];
        opts.forEach((o, i) => {
          const oy = sy + 156 + i * 54;
          ctx.fillStyle = 'rgba(255,255,255,0.06)';
          drawRoundedRect(ctx, sx + 26, oy, sw - 52, 42, 10);
          ctx.fill();
          if (votedPoll) {
            ctx.fillStyle = o.pick ? 'rgba(56,189,248,0.34)' : 'rgba(255,255,255,0.12)';
            drawRoundedRect(ctx, sx + 26, oy, Math.max(12, ((sw - 52) * o.pct) / 100), 42, 10);
            ctx.fill();
          }
          ctx.strokeStyle = o.pick && votedPoll ? '#38BDF8' : 'rgba(255,255,255,0.15)';
          ctx.lineWidth = 1;
          drawRoundedRect(ctx, sx + 26, oy, sw - 52, 42, 10);
          ctx.stroke();

          ctx.fillStyle = '#FFFFFF';
          ctx.font = '700 10.5px system-ui, sans-serif';
          ctx.fillText(o.lbl, sx + 36, oy + 25, sw - 110);
          if (votedPoll) {
            ctx.textAlign = 'right';
            ctx.fillStyle = o.pick ? '#38BDF8' : 'rgba(255,255,255,0.75)';
            ctx.fillText(`${Math.round(o.pct)}%`, sx + sw - 34, oy + 25);
            ctx.textAlign = 'left';
          }
        });
        ctx.fillStyle = 'rgba(255,255,255,0.58)';
        ctx.font = '600 10px system-ui, sans-serif';
        ctx.fillText(votedPoll ? '12,482 fan votes · Live' : 'Tap to vote · Live tally', sx + 26, sy + 286);

        drawPointerCursor(
          ctx,
          sx + sw * 0.48,
          sy + 177,
          subP >= 0.34 && subP <= 0.44 ? 1 : 0,
          subP >= 0.38 ? clamp01((subP - 0.38) / 0.35) : 0,
          '#38BDF8',
        );
      } else {
        // Real Member Profile UI
        drawLiquidGlassPanel(ctx, sx + 14, sy + 78, sw - 28, 250, 16, '#38BDF8', 0.08);
        ctx.fillStyle = '#E11D48';
        ctx.beginPath();
        ctx.arc(sx + sw / 2, sy + 122, 26, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#FFFFFF';
        ctx.font = '800 16px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('SJ', sx + sw / 2, sy + 128);
        ctx.font = '800 14px system-ui, sans-serif';
        ctx.fillText('Sora Jeong  ✓', sx + sw / 2, sy + 168);
        ctx.fillStyle = '#38BDF8';
        ctx.font = '600 10.5px system-ui, sans-serif';
        ctx.fillText('@sora_kdrama · Watchlist curator', sx + sw / 2, sy + 186);

        [
          ['142', 'WATCHED'],
          ['48', 'REVIEWS'],
          ['2.4K', 'FANS'],
        ].forEach(([val, lbl], i) => {
          const tx = sx + 26 + ((sw - 52) / 3) * (i + 0.5);
          ctx.fillStyle = '#FFFFFF';
          ctx.font = '800 14px system-ui, sans-serif';
          ctx.fillText(val!, tx, sy + 226);
          ctx.fillStyle = 'rgba(255,255,255,0.58)';
          ctx.font = '700 8.5px system-ui, sans-serif';
          ctx.fillText(lbl!, tx, sy + 242);
        });
        ctx.textAlign = 'left';
      }
      ctx.restore();

      // Bottom tab bar
      ctx.fillStyle = '#0B0C10';
      ctx.fillRect(sx, sy + sh - 40, sw, 40);
      ['Home', 'Explore', 'Shorts', 'Awards', 'You'].forEach((tab, i) => {
        const tx = sx + (sw / 5) * (i + 0.5);
        const on = (tabIdx === 0 && i === 1) || (tabIdx === 3 && i === 4) || ((tabIdx === 1 || tabIdx === 2) && i === 0);
        ctx.fillStyle = on ? '#38BDF8' : 'rgba(255,255,255,0.5)';
        ctx.font = `${on ? 800 : 600} 9.5px system-ui, sans-serif`;
        ctx.textAlign = 'center';
        ctx.fillText(tab, tx, sy + sh - 16);
      });
      ctx.textAlign = 'left';
    });
    return;
  }

  if (mode === 'brand-connection') {
    const slideIn = easeOutExpo(Math.min(1, p * 2.5));
    drawSplitEditorialCopy(ctx, scene, slideIn, width, height, layoutKind, false);
    const { px, py, pw, ph, tilt } = getPhonePlacement(width, height, layoutKind, slideIn);
    const replied = p >= 0.54;

    drawPhoneShell(ctx, px, py, pw, ph, tilt, 0.95 + slideIn * 0.05, 0.95 + slideIn * 0.05, '#38BDF8', (sx, sy, sw, sh) => {
      // Community club header inside phone
      ctx.fillStyle = 'rgba(56,189,248,0.16)';
      ctx.fillRect(sx, sy, sw, 82);
      ctx.fillStyle = '#38BDF8';
      ctx.font = '800 9.5px system-ui, sans-serif';
      ctx.fillText('ENTERTAINMENT COMMUNITY · LIVE', sx + 16, sy + 44);
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '800 14px system-ui, sans-serif';
      ctx.fillText('Episode Night · 18.4K Active', sx + 16, sy + 64);

      const comments = [
        { user: '@hana_kim', text: 'Wait for the post-credits violin cue!', tag: 'TOP COMMENT' },
        { user: '@marcus_lagos', text: 'Watching synced right now — goosebumps.', tag: 'WATCH ROOM' },
        { user: '@yuna_tokyo', text: replied ? 'Joining vote squad right after this!' : 'Who else cried at minute 42?', tag: replied ? 'SENT ✓' : 'DISCUSS' },
      ];

      ctx.save();
      ctx.beginPath();
      ctx.rect(sx, sy + 86, sw, sh - 130);
      ctx.clip();

      comments.forEach((c, i) => {
        const cy0 = sy + 96 + i * 96;
        drawLiquidGlassPanel(ctx, sx + 14, cy0, sw - 28, 84, 14, i === 2 && replied ? '#22C55E' : '#38BDF8', 0.08);
        ctx.fillStyle = i === 2 && replied ? '#34D399' : '#38BDF8';
        ctx.font = '800 9px system-ui, sans-serif';
        ctx.fillText(`${c.user} · ${c.tag}`, sx + 26, cy0 + 24);
        ctx.fillStyle = '#FFFFFF';
        ctx.font = '500 11px system-ui, sans-serif';
        ctx.fillText(c.text, sx + 26, cy0 + 48, sw - 52);
      });
      ctx.restore();

      const btnX = sx + sw - 74;
      const btnY = sy + sh - 58;
      ctx.fillStyle = replied ? '#22C55E' : '#38BDF8';
      drawRoundedRect(ctx, sx + 14, btnY, sw - 28, 34, 17);
      ctx.fill();
      ctx.fillStyle = '#041220';
      ctx.font = '800 11px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(replied ? 'REACTION SHARED WITH CLUB ✓' : 'SEND LIVE COMMENT', sx + sw / 2, btnY + 21);
      ctx.textAlign = 'left';

      const mv = easeInOutCubic(clamp01(p / 0.5));
      drawPointerCursor(
        ctx,
        sx + sw * 0.3 + (btnX - sx - sw * 0.3) * mv,
        sy + sh * 0.4 + (btnY + 17 - sy - sh * 0.4) * mv,
        p >= 0.48 && p <= 0.56 ? 1 : 0,
        p >= 0.54 ? clamp01((p - 0.54) / 0.3) : 0,
        '#38BDF8',
      );
    });
    return;
  }

  if (mode === 'brand-finale') {
    const cx = width / 2;
    const cy = height * 0.5;
    const lines = scene.ctaLines ?? ['YOUR ENTERTAINMENT WORLD.', 'YOUR PEOPLE.', 'YOUR HALLYU.'];

    // Electric-blue energy aura expanding cleanly behind logo
    const halo = ctx.createRadialGradient(cx, cy - 110 * S, 10, cx, cy - 110 * S, 240 * S);
    halo.addColorStop(0, 'rgba(56,189,248,0.34)');
    halo.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(cx, cy - 110 * S, 240 * S, 0, Math.PI * 2);
    ctx.fill();

    // Brand Mark emblem at apex
    const emblemPop = easeOutExpo(Math.min(1, p * 2.5));
    ctx.save();
    ctx.globalAlpha = emblemPop;
    drawHallyuWordmark(ctx, cx, cy - 124 * S, Math.round(64 * S), '#E11D48', 'center');

    ctx.textAlign = 'center';
    lines.forEach((ln, idx) => {
      const lp = easeOutExpo(clamp01((p - idx * 0.14) / 0.32));
      ctx.save();
      ctx.globalAlpha = lp;
      const isLast = idx === lines.length - 1;
      ctx.fillStyle = isLast ? '#38BDF8' : 'rgba(255,255,255,0.92)';
      ctx.font = `800 ${Math.round((isLast ? 38 : 24) * S)}px system-ui, -apple-system, sans-serif`;
      ctx.fillText(ln, cx, cy - 36 * S + idx * 46 * S + (1 - lp) * 18, width - 80);
      ctx.restore();
    });

    if (scene.ctaText) {
      const ctaPop = easeOutExpo(clamp01((p - 0.36) / 0.32));
      ctx.save();
      ctx.globalAlpha = ctaPop;
      const bw = Math.min(width - 96, 330 * S);
      const bh = 56 * S;
      drawShiningButton(ctx, cx, cy + 124 * S, bw, bh, scene.ctaText, '#38BDF8', '#020B16', p, Math.round(16 * S));
      ctx.restore();
    }
    ctx.restore();
    return;
  }

  // =========================================================================
  // PRODUCTION B: HALLYU FANS CHOICE AWARDS 2026
  // =========================================================================
  if (mode === 'awards-opening') {
    const fin = easeOutExpo(Math.min(1, p * 2.0));
    const cx = width / 2;
    const cy = height * 0.48;

    // Gold prestige horizon ring
    ctx.save();
    ctx.globalAlpha = fin * 0.55;
    ctx.strokeStyle = '#E8C677';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(cx, cy, 180 * S + (1 - fin) * 60, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    ctx.save();
    ctx.textAlign = 'center';
    ctx.globalAlpha = fin;
    ctx.fillStyle = '#E8C677';
    ctx.font = `800 ${Math.round(14 * S)}px system-ui, sans-serif`;
    ctx.fillText(scene.eyebrow, cx, cy - 58 * S);

    ctx.fillStyle = '#FFFDF7';
    ctx.font = `800 ${Math.round((layoutKind === 'portrait' ? 40 : 52) * S)}px Georgia, serif`;
    ctx.fillText(scene.headline, cx, cy + 8 * S + (1 - fin) * 20, width - 84);

    // Drawing metallic horizontal gold rule
    ctx.fillStyle = '#E8C677';
    ctx.fillRect(cx - 120 * S * fin, cy + 38 * S, 240 * S * fin, 2);

    ctx.fillStyle = 'rgba(255,253,247,0.78)';
    ctx.font = `500 ${Math.round(17 * S)}px system-ui, sans-serif`;
    ctx.fillText(scene.subline, cx, cy + 74 * S, width - 96);
    ctx.restore();
    return;
  }

  if (mode === 'awards-reveal') {
    const slam = easeOutExpo(Math.min(1, p * 2.3));
    const cx = width / 2;
    const cy = height * 0.48;

    // Monumental extruded '2026' watermark scaling back
    ctx.save();
    ctx.textAlign = 'center';
    ctx.globalAlpha = slam * 0.22;
    ctx.fillStyle = '#E8C677';
    ctx.font = `800 ${Math.round(210 * S)}px Georgia, serif`;
    ctx.fillText('2026', cx, cy + 56 * S);
    ctx.restore();

    // Champagne-gold metallic linear gradient for engraved serif title
    const goldGrad = ctx.createLinearGradient(cx - 260, cy - 40, cx + 260, cy + 40);
    goldGrad.addColorStop(0, '#C79B42');
    goldGrad.addColorStop(0.5, '#F9E6AC');
    goldGrad.addColorStop(1, '#C79B42');

    ctx.save();
    ctx.globalAlpha = slam;
    ctx.textAlign = 'center';
    ctx.fillStyle = '#F3D58C';
    ctx.font = `800 ${Math.round(15 * S)}px system-ui, sans-serif`;
    ctx.fillText(scene.eyebrow, cx, cy - 64 * S);

    ctx.fillStyle = goldGrad;
    ctx.font = `800 ${Math.round((layoutKind === 'portrait' ? 42 : 56) * S)}px Georgia, serif`;
    ctx.fillText(scene.headline, cx, cy + 2 * S, width - 72);

    ctx.fillStyle = '#FFFFFF';
    ctx.font = `800 ${Math.round(64 * S)}px Georgia, serif`;
    ctx.fillText('2026', cx, cy + 78 * S);

    ctx.fillStyle = 'rgba(243,213,140,0.85)';
    ctx.font = `700 ${Math.round(13 * S)}px system-ui, sans-serif`;
    ctx.fillText('48 OFFICIAL CATEGORIES · K-DRAMA · C-DRAMA · ANIME', cx, cy + 122 * S, width - 80);
    ctx.restore();
    return;
  }

  if (mode === 'awards-nominees') {
    const enter = easeOutExpo(Math.min(1, p * 2.5));
    const cx = width / 2;
    const nominees = assets.nominees?.length ? assets.nominees : OFFICIAL_2026_NOMINEES_SHOWCASE;
    const posters = assets.dramaPosters ?? [];

    ctx.save();
    ctx.textAlign = 'center';
    ctx.globalAlpha = enter;
    ctx.fillStyle = '#E8C677';
    ctx.font = `800 ${Math.round(13.5 * S)}px system-ui, sans-serif`;
    ctx.fillText(scene.eyebrow, cx, 106);
    ctx.fillStyle = '#FFFFFF';
    ctx.font = `800 ${Math.round((layoutKind === 'portrait' ? 32 : 40) * S)}px Georgia, serif`;
    ctx.fillText(scene.headline, cx, 148, width - 72);
    ctx.restore();

    // 2.5D sweeping nominee gallery carousel across official 2026 slate
    const activeFloat = p * (nominees.length - 1);
    const cardW = (layoutKind === 'portrait' ? 270 : 240) * S;
    const cardH = (layoutKind === 'portrait' ? 390 : 310) * S;
    const centerY = height * 0.56;

    // Sort back-to-front by distance from active carousel index
    const indices = nominees.map((_, idx) => idx).sort((a, b) => Math.abs(b - activeFloat) - Math.abs(a - activeFloat));
    indices.forEach((idx) => {
      const nom = nominees[idx]!;
      const dist = idx - activeFloat;
      const absDist = Math.abs(dist);
      if (absDist > 2.2) return;

      const scale = Math.max(0.68, 1 - absDist * 0.16);
      const xOff = dist * cardW * 0.86;
      const alpha = clamp01(1 - absDist * 0.36) * enter;
      const cw = cardW * scale;
      const ch = cardH * scale;
      const bx = cx + xOff - cw / 2;
      const by = centerY - ch / 2 + absDist * 16;

      ctx.save();
      ctx.globalAlpha = alpha;
      drawLiquidGlassPanel(ctx, bx, by, cw, ch, 20, '#E8C677', absDist < 0.4 ? 0.14 : 0.05);

      const bmp = assets.nomineeBitmaps?.[nom.id] ?? posters[idx % Math.max(1, posters.length)];
      const artH = ch - 86 * scale;
      ctx.save();
      drawRoundedRect(ctx, bx + 8, by + 8, cw - 16, artH, 14);
      ctx.clip();
      if (bmp && bmp.naturalWidth > 0) {
        drawCoverImage(ctx, bmp, bx + 8, by + 8, cw - 16, artH, 0.15);
      } else {
        const fb = ctx.createLinearGradient(bx, by, bx + cw, by + artH);
        fb.addColorStop(0, '#3D2B0D');
        fb.addColorStop(1, '#120D05');
        ctx.fillStyle = fb;
        ctx.fillRect(bx + 8, by + 8, cw - 16, artH);
        ctx.fillStyle = '#E8C677';
        ctx.font = `800 ${Math.round(52 * scale)}px Georgia, serif`;
        ctx.textAlign = 'center';
        ctx.fillText(nom.displayName[0] ?? 'H', bx + cw / 2, by + artH * 0.56);
      }
      ctx.restore();

      ctx.fillStyle = '#E8C677';
      ctx.font = `800 ${Math.round(10.5 * scale)}px system-ui, sans-serif`;
      ctx.fillText(nom.categoryTitle.toUpperCase(), bx + 14, by + artH + 28 * scale, cw - 28);
      ctx.fillStyle = '#FFFFFF';
      ctx.font = `800 ${Math.round(16 * scale)}px Georgia, serif`;
      ctx.fillText(nom.displayName, bx + 14, by + artH + 50 * scale, cw - 28);
      ctx.fillStyle = 'rgba(255,255,255,0.68)';
      ctx.font = `500 ${Math.round(11 * scale)}px system-ui, sans-serif`;
      ctx.fillText(nom.subtitle, bx + 14, by + artH + 70 * scale, cw - 28);
      ctx.restore();
    });
    return;
  }

  if (mode === 'awards-competition') {
    const slideIn = easeOutExpo(Math.min(1, 0.25 + p * 2.6));
    drawSplitEditorialCopy(ctx, scene, slideIn, width, height, layoutKind, true);
    const { px, py, pw, ph, tilt } = getPhonePlacement(width, height, layoutKind, slideIn);
    const pS = pw / 310;

    const selected = p >= 0.28;
    const locked = p >= 0.56;
    const revealStandings = easeOutExpo(clamp01((p - 0.56) / 0.32));

    drawPhoneShell(ctx, px, py, pw, ph, tilt, 0.95 + slideIn * 0.05, 0.95 + slideIn * 0.05, '#E8C677', (sx, sy, sw, sh) => {
      ctx.fillStyle = '#E8C677';
      ctx.font = `800 ${Math.round(10.5 * pS)}px system-ui, sans-serif`;
      ctx.fillText('GRAND HONOR · OFFICIAL BALLOT', sx + 16 * pS, sy + 48 * pS);
      ctx.fillStyle = '#FFFFFF';
      ctx.font = `800 ${Math.round(18 * pS)}px Georgia, serif`;
      ctx.fillText('Grand Prize (Daesang)', sx + 16 * pS, sy + 74 * pS);

      const ballotRows = [
        { name: 'Agent Kim Reactivated', meta: 'K-Drama · Leader', votes: 4182, ratio: 1.0, pick: true },
        { name: 'Our Unwritten Seoul', meta: 'K-Drama · Runner-up', votes: 3421, ratio: 0.82, pick: false },
        { name: '100 Days of Deception', meta: 'K-Drama · Nominee', votes: 2394, ratio: 0.57, pick: false },
      ];

      let tileTargetX = sx + sw / 2;
      let tileTargetY = sy + 132 * pS;

      ballotRows.forEach((row, idx) => {
        const ry = sy + (98 + idx * 92) * pS;
        const cardH = 80 * pS;
        const isFav = row.pick;
        ctx.fillStyle = isFav && selected ? 'rgba(232,198,119,0.22)' : 'rgba(255,255,255,0.07)';
        drawRoundedRect(ctx, sx + 14 * pS, ry, sw - 28 * pS, cardH, 14 * pS);
        ctx.fill();
        ctx.strokeStyle = isFav && selected ? '#E8C677' : 'rgba(255,255,255,0.16)';
        ctx.lineWidth = isFav && selected ? 2.2 : 1;
        ctx.stroke();

        if (isFav) {
          tileTargetX = sx + sw * 0.52;
          tileTargetY = ry + 36 * pS;
        }

        ctx.fillStyle = '#FFFFFF';
        ctx.font = `700 ${Math.round(13.5 * pS)}px Georgia, serif`;
        ctx.fillText(row.name, sx + 26 * pS, ry + 28 * pS, sw - 74 * pS);
        ctx.fillStyle = 'rgba(255,255,255,0.68)';
        ctx.font = `500 ${Math.round(10.5 * pS)}px system-ui, sans-serif`;
        ctx.fillText(row.meta, sx + 26 * pS, ry + 47 * pS);

        if (locked) {
          const barW = sw - 134 * pS;
          ctx.fillStyle = 'rgba(255,255,255,0.12)';
          drawRoundedRect(ctx, sx + 26 * pS, ry + 56 * pS, barW, 8 * pS, 4 * pS);
          ctx.fill();
          ctx.fillStyle = isFav ? '#E8C677' : '#E11D48';
          drawRoundedRect(ctx, sx + 26 * pS, ry + 56 * pS, Math.max(8, barW * row.ratio * revealStandings), 8 * pS, 4 * pS);
          ctx.fill();
          ctx.fillStyle = isFav ? '#F3D58C' : 'rgba(255,255,255,0.82)';
          ctx.font = `700 ${Math.round(10 * pS)}px ui-monospace, monospace`;
          ctx.fillText(`${Math.round(row.votes * revealStandings).toLocaleString()} votes`, sx + 26 * pS + barW + 8 * pS, ry + 63 * pS);
        } else {
          ctx.fillStyle = isFav && selected ? '#E8C677' : 'rgba(255,255,255,0.22)';
          ctx.beginPath();
          ctx.arc(sx + sw - 34 * pS, ry + 40 * pS, 10 * pS, 0, Math.PI * 2);
          ctx.fill();
        }
      });

      const ctaY = sy + sh - 74 * pS;
      const ctaH = 42 * pS;
      ctx.fillStyle = locked ? '#22C55E' : selected ? '#E8C677' : 'rgba(255,255,255,0.16)';
      drawRoundedRect(ctx, sx + 16 * pS, ctaY, sw - 32 * pS, ctaH, ctaH / 2);
      ctx.fill();
      ctx.fillStyle = locked ? '#FFFFFF' : selected ? '#1A1205' : 'rgba(255,255,255,0.85)';
      ctx.font = `800 ${Math.round(11 * pS)}px system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(
        locked ? 'YOUR VOTE FOR AGENT KIM IS IN ✓' : selected ? 'CONFIRM BALLOT VOTE' : 'SELECT A NOMINEE',
        sx + sw / 2,
        ctaY + ctaH / 2,
      );
      ctx.textAlign = 'left';
      ctx.textBaseline = 'alphabetic';

      const m1 = easeInOutCubic(clamp01(p / 0.26));
      const m2 = easeInOutCubic(clamp01((p - 0.34) / 0.2));
      const p1x = sx + sw * 0.25 + (tileTargetX - sx - sw * 0.25) * m1;
      const p1y = sy + sh * 0.72 + (tileTargetY - sy - sh * 0.72) * m1;
      const curX = p < 0.34 ? p1x : p1x + (sx + sw / 2 - p1x) * m2;
      const curY = p < 0.34 ? p1y : p1y + (ctaY + ctaH / 2 - p1y) * m2;
      const pressing = (p >= 0.26 && p <= 0.32) || (p >= 0.54 && p <= 0.62) ? 1 : 0;
      const rip = p >= 0.28 && p < 0.5 ? clamp01((p - 0.28) / 0.2) : p >= 0.56 ? clamp01((p - 0.56) / 0.25) : 0;
      drawPointerCursor(ctx, curX, curY, pressing, rip, '#E8C677');
    });

    if (locked) {
      drawGoldConfetti(ctx, px + pw * 0.5, py + ph * 0.72, clamp01((p - 0.56) / 0.44), pw * 0.9);
    }
    return;
  }

  if (mode === 'awards-participation') {
    const slideIn = easeOutExpo(Math.min(1, p * 2.5));
    drawSplitEditorialCopy(ctx, scene, slideIn, width, height, layoutKind, true);
    const { px, py, pw, ph, tilt } = getPhonePlacement(width, height, layoutKind, slideIn);

    drawPhoneShell(ctx, px, py, pw, ph, tilt, 0.95 + slideIn * 0.05, 0.95 + slideIn * 0.05, '#F3D58C', (sx, sy, sw) => {
      ctx.fillStyle = '#F3D58C';
      ctx.font = '800 10px system-ui, sans-serif';
      ctx.fillText('DAILY FAN BALLOT · 3 WORLDS', sx + 16, sy + 46);
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '800 17px Georgia, serif';
      ctx.fillText('Hallyu Awards 2026', sx + 16, sy + 70);

      const worlds = [
        { name: 'K-Drama', count: '15 Categories Open', dot: '#E11D48' },
        { name: 'C-Drama', count: '18 Categories Open', dot: '#E8C677' },
        { name: 'Anime', count: '15 Categories Open', dot: '#38BDF8' },
      ];
      worlds.forEach((w, i) => {
        const wy = sy + 94 + i * 74;
        const pulse = easeOutCubic(clamp01((p - i * 0.14) * 2.5));
        ctx.save();
        ctx.globalAlpha = pulse;
        drawLiquidGlassPanel(ctx, sx + 14, wy, sw - 28, 62, 14, w.dot, 0.08);
        ctx.fillStyle = w.dot;
        ctx.beginPath();
        ctx.arc(sx + 32, wy + 31, 6, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#FFFFFF';
        ctx.font = '800 13px Georgia, serif';
        ctx.fillText(w.name, sx + 48, wy + 29);
        ctx.fillStyle = 'rgba(255,255,255,0.68)';
        ctx.font = '600 10px system-ui, sans-serif';
        ctx.fillText(w.count, sx + 48, wy + 46);
        ctx.restore();
      });

      const liveTotal = Math.round(1_240_800 + p * 8450).toLocaleString();
      drawLiquidGlassPanel(ctx, sx + 14, sy + 328, sw - 28, 66, 14, '#E8C677', 0.12);
      ctx.fillStyle = '#F3D58C';
      ctx.font = '800 9.5px system-ui, sans-serif';
      ctx.fillText('VERIFIED FAN VOTES TODAY', sx + 26, sy + 350);
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '800 18px ui-monospace, monospace';
      ctx.fillText(liveTotal, sx + 26, sy + 378);
    });
    return;
  }

  if (mode === 'awards-finale') {
    const fin = easeOutExpo(Math.min(1, p * 2.4));
    const cx = width / 2;
    const hasPoster = Boolean(assets.awardsPosterImg && assets.awardsPosterImg.naturalWidth > 0);
    const lines = scene.ctaLines ?? ['YOUR FAVOURITES.', 'YOUR VOICE.', 'YOUR VOTE.'];

    // Responsive poster + lockup positioning so zero text or image overlaps across 9:16, 16:9, 1:1
    const isSideBySide = layoutKind !== 'portrait' && hasPoster;
    const textCx = isSideBySide ? width * 0.62 : cx;
    const baseTextY = hasPoster && !isSideBySide ? height * 0.52 : height * 0.44;

    if (hasPoster && assets.awardsPosterImg) {
      const pw = isSideBySide ? (layoutKind === 'square' ? 280 : 250) : 196;
      const ph = Math.round(pw * 1.32);
      const px0 = isSideBySide ? width * 0.18 - pw * 0.15 : cx - pw / 2;
      const py0 = isSideBySide ? (height - ph) / 2 + 12 : 98;

      ctx.save();
      ctx.globalAlpha = fin;
      ctx.shadowColor = 'rgba(232,198,119,0.4)';
      ctx.shadowBlur = 32;
      drawRoundedRect(ctx, px0, py0, pw, ph, 16);
      ctx.fillStyle = '#120D05';
      ctx.fill();
      ctx.shadowBlur = 0;

      ctx.save();
      drawRoundedRect(ctx, px0, py0, pw, ph, 16);
      ctx.clip();
      drawCoverImage(ctx, assets.awardsPosterImg, px0, py0, pw, ph, 0.15);
      ctx.restore();

      ctx.strokeStyle = 'rgba(243,213,140,0.75)';
      ctx.lineWidth = 2;
      drawRoundedRect(ctx, px0, py0, pw, ph, 16);
      ctx.stroke();
      ctx.restore();
    }

    ctx.save();
    ctx.textAlign = 'center';
    lines.forEach((ln, idx) => {
      const lp = easeOutExpo(clamp01((p - idx * 0.12) / 0.3));
      ctx.save();
      ctx.globalAlpha = lp;
      ctx.fillStyle = idx === 2 ? '#F3D58C' : 'rgba(255,253,247,0.9)';
      ctx.font = `800 ${Math.round((isSideBySide ? 21 : 22) * S)}px Georgia, serif`;
      ctx.fillText(ln, textCx, baseTextY - 68 * S + idx * 32 * S + (1 - lp) * 14);
      ctx.restore();
    });

    ctx.globalAlpha = fin;
    ctx.fillStyle = '#FFFFFF';
    ctx.font = `800 ${Math.round((isSideBySide ? 44 : 46) * S)}px Georgia, serif`;
    ctx.fillText(scene.headline, textCx, baseTextY + 62 * S, isSideBySide ? width * 0.52 : width - 64);

    ctx.fillStyle = '#E8C677';
    ctx.font = `800 ${Math.round(13.5 * S)}px system-ui, sans-serif`;
    ctx.fillText(scene.subline, textCx, baseTextY + 98 * S, isSideBySide ? width * 0.52 : width - 72);

    if (scene.ctaText) {
      const bw = Math.min(isSideBySide ? width * 0.48 : width - 84, 380 * S);
      const bh = 54 * S;
      drawShiningButton(
        ctx,
        textCx,
        baseTextY + 124 * S,
        bw,
        bh,
        scene.ctaText,
        '#E8C677',
        '#1A1205',
        p,
        Math.round(14.5 * S),
      );
    }
    ctx.restore();
  }
}

export async function exportPromoAdVideoWeb(opts: {
  adId: PromoAdId | 'hallyu-app';
  cut?: PromoCutId;
  aspect: PromoAspect;
  media?: PromoMediaAssets;
  posterUri?: string;
  onProgress?: (pct: number) => void;
  signal?: AbortSignal;
}): Promise<{ url: string; blob: Blob; ext: 'mp4' | 'webm'; mime: string; bytes: number }> {
  if (typeof document === 'undefined') {
    throw new Error('Promo ad MP4 export runs on web browsers.');
  }
  const normId = normalizePromoAdId(opts.adId);
  const cut = opts.cut ?? 'full';
  const spec = getPromoAdSpec(normId, cut);
  const { width, height } = promoCanvasDimensions(opts.aspect);
  const fps = 30;
  const totalSec = spec.durationSec;

  const media: PromoMediaAssets = { ...(opts.media ?? {}) };
  if (!media.awardsPosterImg && opts.posterUri && typeof Image !== 'undefined') {
    media.awardsPosterImg = await new Promise((resolve) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      const t = setTimeout(() => resolve(null), 4000);
      img.onload = () => {
        clearTimeout(t);
        resolve(img);
      };
      img.onerror = () => {
        clearTimeout(t);
        resolve(null);
      };
      img.src = opts.posterUri!;
    });
  }

  const audioBuffer = await renderAdSoundtrackOffline(normId, cut);
  if (opts.signal?.aborted) throw new Error('ABORTED');

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D unavailable.');

  if (hasWebCodecsSupport()) {
    try {
      const vCand: {
        codec: string;
        muxer: 'avc' | 'vp9';
        hw?: 'no-preference' | 'prefer-software';
        latencyMode?: 'quality' | 'realtime';
      }[] = [
        { codec: 'avc1.4d002a', muxer: 'avc', latencyMode: 'realtime' },
        { codec: 'avc1.42002a', muxer: 'avc', latencyMode: 'realtime' },
        { codec: 'avc1.42001f', muxer: 'avc', latencyMode: 'realtime' },
        { codec: 'avc1.4d002a', muxer: 'avc' },
        { codec: 'avc1.640028', muxer: 'avc' },
        { codec: 'avc1.42001f', muxer: 'avc', hw: 'prefer-software', latencyMode: 'realtime' },
        { codec: 'vp09.00.10.08', muxer: 'vp9', latencyMode: 'realtime' },
      ];
      let chosenV: (typeof vCand)[number] | null = null;
      for (const c of vCand) {
        const sup = await VideoEncoder.isConfigSupported({
          codec: c.codec,
          width,
          height,
          bitrate: 4_200_000,
          framerate: fps,
          ...(c.hw ? { hardwareAcceleration: c.hw } : {}),
          ...(c.latencyMode ? { latencyMode: c.latencyMode } : {}),
        }).catch(() => null);
        if (sup?.supported) {
          chosenV = c;
          break;
        }
      }

      const aCand: { codec: string; muxer: 'aac' | 'opus' }[] = [
        { codec: 'mp4a.40.2', muxer: 'aac' },
        { codec: 'opus', muxer: 'opus' },
      ];
      let chosenA: { codec: string; muxer: 'aac' | 'opus' } | null = null;
      for (const ac of aCand) {
        const supA = await AudioEncoder.isConfigSupported({
          codec: ac.codec,
          sampleRate: audioBuffer.sampleRate,
          numberOfChannels: 2,
          bitrate: AUDIO_BITRATE_BPS,
        }).catch(() => null);
        if (supA?.supported) {
          chosenA = ac;
          break;
        }
      }

      if (chosenV) {
        const target = new ArrayBufferTarget();
        const muxer = new Muxer({
          target,
          video: { codec: chosenV.muxer, width, height, frameRate: fps },
          ...(chosenA
            ? { audio: { codec: chosenA.muxer, sampleRate: audioBuffer.sampleRate, numberOfChannels: 2 } }
            : {}),
          fastStart: 'in-memory',
        });
        let encodeErr: Error | null = null;
        const totalFrames = Math.ceil(totalSec * fps);
        let fedFrames = 0;
        let encodedFrames = 0;
        const reportProgress = () => {
          const pct = Math.min(99, Math.max(2, Math.round(((fedFrames + encodedFrames) / (totalFrames * 2)) * 99)));
          opts.onProgress?.(pct);
        };

        const vEnc = new VideoEncoder({
          output: (ch, m) => {
            muxer.addVideoChunk(ch, m);
            encodedFrames += 1;
            if (encodedFrames % 4 === 0 || encodedFrames >= totalFrames) reportProgress();
          },
          error: (e) => {
            encodeErr = e instanceof Error ? e : new Error(String(e));
          },
        });
        vEnc.configure({
          codec: chosenV.codec,
          width,
          height,
          bitrate: 4_200_000,
          framerate: fps,
          ...(chosenV.hw ? { hardwareAcceleration: chosenV.hw } : {}),
          ...(chosenV.latencyMode ? { latencyMode: chosenV.latencyMode } : {}),
        });

        let aEnc: AudioEncoder | null = null;
        if (chosenA) {
          aEnc = new AudioEncoder({
            output: (ch, m) => muxer.addAudioChunk(ch, m),
            error: (e) => {
              encodeErr = e instanceof Error ? e : new Error(String(e));
            },
          });
          aEnc.configure({
            codec: chosenA.codec,
            sampleRate: audioBuffer.sampleRate,
            numberOfChannels: 2,
            bitrate: AUDIO_BITRATE_BPS,
          });

          const ch0 = audioBuffer.getChannelData(0);
          const ch1 = audioBuffer.numberOfChannels > 1 ? audioBuffer.getChannelData(1) : ch0;
          const chunkFrames = chosenA.muxer === 'opus' ? 960 : 1024;
          for (let off = 0; off < audioBuffer.length; off += chunkFrames) {
            if (opts.signal?.aborted) throw new Error('ABORTED');
            const frames = Math.min(chunkFrames, audioBuffer.length - off);
            const planar = new Float32Array(frames * 2);
            planar.set(ch0.subarray(off, off + frames), 0);
            planar.set(ch1.subarray(off, off + frames), frames);
            const data = new AudioData({
              format: 'f32-planar',
              sampleRate: audioBuffer.sampleRate,
              numberOfFrames: frames,
              numberOfChannels: 2,
              timestamp: Math.round((off / audioBuffer.sampleRate) * 1_000_000),
              data: planar,
            });
            aEnc.encode(data);
            data.close();
            if (aEnc.encodeQueueSize > 24) await new Promise((r) => setTimeout(r, 4));
          }
        }

        const frameDurUs = Math.round(1_000_000 / fps);
        for (let i = 0; i < totalFrames; i += 1) {
          if (opts.signal?.aborted) {
            vEnc.close();
            aEnc?.close();
            throw new Error('ABORTED');
          }
          if (encodeErr) throw encodeErr;
          while (vEnc.encodeQueueSize > 6) {
            await new Promise((r) => setTimeout(r, 8));
            if (opts.signal?.aborted) {
              vEnc.close();
              aEnc?.close();
              throw new Error('ABORTED');
            }
          }
          drawPromoAdFrame(ctx, normId, i / fps, width, height, media, cut);
          const frame = new VideoFrame(canvas, { timestamp: i * frameDurUs, duration: frameDurUs });
          vEnc.encode(frame, { keyFrame: i === 0 || i % (fps * 2) === 0 });
          frame.close();
          fedFrames = i + 1;
          if (i % 4 === 0 || i === totalFrames - 1) {
            reportProgress();
            await new Promise((r) => setTimeout(r, 0));
          }
        }

        await vEnc.flush();
        if (aEnc) await aEnc.flush();
        vEnc.close();
        aEnc?.close();
        if (encodeErr) throw encodeErr;
        muxer.finalize();
        const blob = new Blob([target.buffer], { type: 'video/mp4' });
        opts.onProgress?.(100);
        return { url: URL.createObjectURL(blob), blob, ext: 'mp4', mime: 'video/mp4', bytes: blob.size };
      }
    } catch (e) {
      if (e instanceof Error && e.message === 'ABORTED') throw e;
    }
  }

  if (typeof MediaRecorder === 'undefined') {
    throw new Error('Browser video recording unavailable.');
  }
  const explicitMp4 = ['video/mp4;codecs=avc1.4d002a,mp4a.40.2', 'video/mp4;codecs=avc1.42E01E,mp4a.40.2', 'video/mp4;codecs=vp9,opus']
    .find((m) => {
      try {
        return MediaRecorder.isTypeSupported(m);
      } catch {
        return false;
      }
    }) ?? null;
  const webm = pickWebmMime();
  const mime = explicitMp4 ?? webm ?? pickMp4Mime();
  if (!mime) throw new Error('Browser cannot record MP4 or WebM.');
  const ext: 'mp4' | 'webm' = mime.startsWith('video/mp4') ? 'mp4' : 'webm';

  // Ensure offscreen canvas stays active in DOM & captureStream pushes frames reliably
  canvas.style.position = 'fixed';
  canvas.style.left = '-99999px';
  canvas.style.top = '0';
  canvas.style.width = '2px';
  canvas.style.height = '2px';
  canvas.style.pointerEvents = 'none';
  document.body.appendChild(canvas);

  let liveCtx: AudioContext | null = null;
  let bufSrc: AudioBufferSourceNode | null = null;
  try {
    drawPromoAdFrame(ctx, normId, 0, width, height, media, cut);
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    liveCtx = new AudioCtx();
    await liveCtx.resume().catch(() => {});
    const dest = liveCtx.createMediaStreamDestination();
    bufSrc = liveCtx.createBufferSource();
    bufSrc.buffer = audioBuffer;
    bufSrc.connect(dest);

    const stream = canvas.captureStream(fps);
    const aTrack = dest.stream.getAudioTracks()[0];
    if (aTrack) stream.addTrack(aTrack);

    const recorder = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 4_200_000 });
    const chunks: BlobPart[] = [];
    recorder.ondataavailable = (ev) => {
      if (ev.data.size > 0) chunks.push(ev.data);
    };

    const done = new Promise<Blob>((resolve, reject) => {
      recorder.onstop = () => resolve(new Blob(chunks, { type: mime.split(';')[0] }));
      recorder.onerror = () => reject(new Error('Failed to record promo ad.'));
    });

    recorder.start(200);
    bufSrc.start(0);
    const startedAt = performance.now();

    await new Promise<void>((resolve, reject) => {
      const tick = () => {
        if (opts.signal?.aborted) {
          if (recorder.state !== 'inactive') recorder.stop();
          reject(new Error('ABORTED'));
          return;
        }
        const elapsed = (performance.now() - startedAt) / 1000;
        drawPromoAdFrame(ctx, normId, elapsed, width, height, media, cut);
        const vt = stream.getVideoTracks()[0] as (MediaStreamTrack & { requestFrame?: () => void }) | undefined;
        vt?.requestFrame?.();
        opts.onProgress?.(Math.min(98, Math.round((elapsed / totalSec) * 98)));
        if (elapsed >= totalSec) {
          if (recorder.state !== 'inactive') recorder.stop();
          resolve();
          return;
        }
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });

    const rawBlob = await done;
    const cleanMime = mime.split(';')[0] || (ext === 'mp4' ? 'video/mp4' : 'video/webm');
    opts.onProgress?.(100);
    return { url: URL.createObjectURL(rawBlob), blob: rawBlob, ext, mime: cleanMime, bytes: rawBlob.size };
  } finally {
    try {
      bufSrc?.stop();
    } catch {
      /* ignore */
    }
    await liveCtx?.close().catch(() => {});
    canvas.remove();
  }
}
