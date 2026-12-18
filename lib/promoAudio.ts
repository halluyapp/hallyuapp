/**
 * Cinematic Motion Ad Audio Synthesizer (Pure Web Audio Score + Impact/Tap SFX)
 * and 60fps Keyframe Motion Graphics Canvas Renderer + WebCodecs MP4 Exporter.
 *
 * ZERO robotic SpeechSynthesis voice — pure atmospheric cinema score, orchestral rises,
 * sub-bass impacts, sweeping whooshes, crisp interactive UI click SFX, and smooth UI mockups.
 */
import { ArrayBufferTarget, Muxer } from 'mp4-muxer';
import {
  getPromoAdStateAt,
  PROMO_ADS,
  promoCanvasDimensions,
  type PromoAdId,
  type PromoAdScene,
  type PromoAspect,
} from './promoAds';
import { hasWebCodecsSupport, pickMp4Mime, pickWebmMime } from './studio/export/engine';
import { AUDIO_BITRATE_BPS } from './studio/project';
import { MIX_SAMPLE_RATE } from './studio/export/audioMixer';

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

/** Crisp shimmer chime / UI confirmation cue. */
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
      osc.frequency.setValueAtTime(980, now);
      gain.gain.setValueAtTime(0.02, now);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.032);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now);
      osc.stop(now + 0.038);
      return;
    }

    const freqs = kind === 'finale' ? [523.25, 659.25, 783.99, 1046.5] : [440, 554.37, 659.25];
    freqs.forEach((f, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = idx === 0 ? 'triangle' : 'sine';
      osc.frequency.setValueAtTime(f, now + idx * 0.045);
      gain.gain.setValueAtTime(0.0001, now + idx * 0.045);
      gain.gain.linearRampToValueAtTime(0.055 / (idx + 1), now + idx * 0.045 + 0.025);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + idx * 0.045 + 0.5);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + idx * 0.045);
      osc.stop(now + idx * 0.045 + 0.55);
    });
  } catch {
    /* ignore blocked audio */
  }
}

/** Tactile smartphone UI tap / vote lock click + subtle confirmation harmonic. */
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
      osc.frequency.setValueAtTime(1450, when);
      osc.frequency.exponentialRampToValueAtTime(420, when + 0.045);
      gain.gain.setValueAtTime(0.0001, when);
      gain.gain.linearRampToValueAtTime(0.14, when + 0.005);
      gain.gain.exponentialRampToValueAtTime(0.0001, when + 0.055);
      osc.connect(gain);
      gain.connect(dest);
      osc.start(when);
      osc.stop(when + 0.06);
      return;
    }

    if (kind === 'confirm') {
      [587.33, 880, 1174.66].forEach((freq, i) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, when + i * 0.04);
        gain.gain.setValueAtTime(0.0001, when + i * 0.04);
        gain.gain.linearRampToValueAtTime(0.095 / (i + 1), when + i * 0.04 + 0.015);
        gain.gain.exponentialRampToValueAtTime(0.0001, when + i * 0.04 + 0.45);
        osc.connect(gain);
        gain.connect(dest);
        osc.start(when + i * 0.04);
        osc.stop(when + i * 0.04 + 0.48);
      });
      return;
    }

    if (kind === 'boom') {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(125, when);
      osc.frequency.exponentialRampToValueAtTime(34, when + 0.45);
      gain.gain.setValueAtTime(0.0001, when);
      gain.gain.linearRampToValueAtTime(0.28, when + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, when + 0.65);
      osc.connect(gain);
      gain.connect(dest);
      osc.start(when);
      osc.stop(when + 0.7);
      return;
    }

    // Sweeping air whoosh transition
    const src = ctx.createBufferSource();
    src.buffer = ensureNoiseBuffer(ctx);
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.setValueAtTime(2.6, when);
    filter.frequency.setValueAtTime(240, when);
    filter.frequency.exponentialRampToValueAtTime(2200, when + 0.22);
    filter.frequency.exponentialRampToValueAtTime(420, when + 0.48);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, when);
    gain.gain.linearRampToValueAtTime(0.08, when + 0.16);
    gain.gain.exponentialRampToValueAtTime(0.0001, when + 0.48);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(dest);
    src.start(when);
    src.stop(when + 0.52);
  } catch {
    /* ignore audio errors */
  }
}

/** Wide cinematic live trailer score engine synchronized to playback scenes (zero voice TTS). */
export class PromoLiveScorePlayer {
  private timer: ReturnType<typeof setInterval> | null = null;
  private step = 0;

  start(adId: PromoAdId, muted: boolean): void {
    this.stop();
    if (muted) return;
    const progression =
      adId === 'awards-2026'
        ? [
            [110, 220, 277.18, 329.63],
            [98, 196, 246.94, 293.66],
            [87.31, 174.61, 220, 261.63],
            [82.41, 164.81, 207.65, 329.63],
          ]
        : [
            [130.81, 261.63, 329.63, 392],
            [110, 220, 261.63, 329.63],
            [87.31, 174.61, 220, 261.63],
            [98, 196, 246.94, 392],
          ];

    const triggerBar = () => {
      const ctx = getAudioContext();
      if (!ctx) return;
      try {
        const now = ctx.currentTime;
        const chord = progression[this.step % progression.length]!;
        // Warm wide string pad + detuned chorus layer
        chord.forEach((freq, idx) => {
          [-4, 4].forEach((detune) => {
            const osc = ctx.createOscillator();
            const gain = ctx.createGain();
            const filter = ctx.createBiquadFilter();
            filter.type = 'lowpass';
            filter.frequency.setValueAtTime(idx === 0 ? 310 : 1450, now);

            osc.type = idx === 0 ? 'sawtooth' : 'triangle';
            osc.frequency.setValueAtTime(freq, now);
            osc.detune.setValueAtTime(detune, now);

            const peak = idx === 0 ? 0.048 : 0.024;
            gain.gain.setValueAtTime(0.0001, now);
            gain.gain.linearRampToValueAtTime(peak, now + 0.14);
            gain.gain.exponentialRampToValueAtTime(0.0001, now + 1.48);

            osc.connect(filter);
            filter.connect(gain);
            gain.connect(ctx.destination);
            osc.start(now);
            osc.stop(now + 1.55);
          });
        });

        // Crisp subtle cinema arpeggio pulse (2 beats per bar)
        [0, 0.36, 0.72, 1.08].forEach((off, bIdx) => {
          const note = chord[(bIdx % (chord.length - 1)) + 1]!;
          const pOsc = ctx.createOscillator();
          const pGain = ctx.createGain();
          pOsc.type = 'sine';
          pOsc.frequency.setValueAtTime(note * (bIdx === 3 ? 2 : 1), now + off);
          pGain.gain.setValueAtTime(0.0001, now + off);
          pGain.gain.linearRampToValueAtTime(0.032, now + off + 0.015);
          pGain.gain.exponentialRampToValueAtTime(0.0001, now + off + 0.24);
          pOsc.connect(pGain);
          pGain.connect(ctx.destination);
          pOsc.start(now + off);
          pOsc.stop(now + off + 0.26);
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

/** Legacy export preserved safely as voice-free no-op; also cancels any lingering speechSynthesis. */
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
 * Offline multi-layer cinematic soundtrack + sweeping whooshes + sub-bass booms + tap clicks
 * mixed deterministically for hardware WebCodecs MP4 export. Zero robotic TTS voice.
 */
export async function renderAdSoundtrackOffline(adId: PromoAdId): Promise<AudioBuffer> {
  const spec = PROMO_ADS[adId];
  const length = Math.max(MIX_SAMPLE_RATE, Math.ceil(spec.durationSec * MIX_SAMPLE_RATE));
  const OfflineCtx =
    window.OfflineAudioContext ||
    (window as unknown as { webkitAudioContext: typeof OfflineAudioContext; webkitOfflineAudioContext: typeof OfflineAudioContext }).webkitOfflineAudioContext;
  const ctx = new OfflineCtx(2, length, MIX_SAMPLE_RATE);

  const chordProgression =
    adId === 'awards-2026'
      ? [
          [110, 220, 277.18, 329.63],
          [98, 196, 246.94, 293.66],
          [87.31, 174.61, 220, 261.63],
          [82.41, 164.81, 207.65, 329.63],
          [110, 220, 277.18, 440],
        ]
      : [
          [130.81, 261.63, 329.63, 392],
          [110, 220, 261.63, 329.63],
          [87.31, 174.61, 220, 261.63],
          [98, 196, 246.94, 392],
          [130.81, 261.63, 392, 523.25],
        ];

  spec.scenes.forEach((scene, idx) => {
    const start = scene.startSec;
    const dur = Math.max(0.5, scene.endSec - scene.startSec);
    const notes = chordProgression[idx % chordProgression.length]!;

    // Wide detuned cinema string pad
    notes.forEach((freq, nIdx) => {
      [-5, 5].forEach((detune) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        const filter = ctx.createBiquadFilter();
        filter.type = 'lowpass';
        filter.frequency.setValueAtTime(nIdx === 0 ? 300 : 1550, start);

        osc.type = nIdx === 0 ? 'sawtooth' : nIdx === 1 ? 'triangle' : 'sine';
        osc.frequency.setValueAtTime(freq, start);
        osc.detune.setValueAtTime(detune, start);

        const peak = nIdx === 0 ? 0.085 : 0.044;
        gain.gain.setValueAtTime(0.0001, start);
        gain.gain.linearRampToValueAtTime(peak, start + 0.22);
        gain.gain.setValueAtTime(peak * 0.85, start + dur - 0.3);
        gain.gain.exponentialRampToValueAtTime(0.0001, start + dur);

        osc.connect(filter);
        filter.connect(gain);
        gain.connect(ctx.destination);
        osc.start(start);
        osc.stop(start + dur + 0.05);
      });
    });

    // Transition whoosh & impact boom at scene boundaries
    if (idx > 0) {
      scheduleMotionSfx(ctx, ctx.destination, Math.max(0, start - 0.14), 'whoosh');
    }
    if (idx === 0 || idx === spec.scenes.length - 1) {
      scheduleMotionSfx(ctx, ctx.destination, start + 0.06, 'boom');
    }

    // Crisp arpeggio drive + gentle trailer pulse
    for (let t = start + 0.35; t < start + dur - 0.2; t += 0.45) {
      const n = notes[(Math.floor((t - start) * 3) % (notes.length - 1)) + 1]!;
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(n * (idx === spec.scenes.length - 1 ? 2 : 1), t);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.linearRampToValueAtTime(0.05, t + 0.015);
      g.gain.exponentialRampToValueAtTime(0.0001, t + 0.28);
      osc.connect(g);
      g.connect(ctx.destination);
      osc.start(t);
      osc.stop(t + 0.3);
    }

    // Frame-synced tap & confirm SFX from storyboard cue timestamps
    (scene.cueTimesSec ?? []).forEach((cueT, cIdx) => {
      if (cueT >= start && cueT <= spec.durationSec - 0.2) {
        const isConfirm =
          scene.motionMode === 'interactive-vote' && cIdx > 0
            ? true
            : scene.motionMode === 'phone-shorts';
        scheduleMotionSfx(ctx, ctx.destination, cueT, isConfirm ? 'confirm' : 'tap');
        if (scene.motionMode === 'interactive-vote' && cIdx === 0) {
          scheduleMotionSfx(ctx, ctx.destination, cueT + 0.1, 'confirm');
        }
      }
    });
  });

  return ctx.startRendering();
}

// ---------------------------------------------------------------------------
// 60FPS KEYFRAMED MOTION GRAPHICS ENGINE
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
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

function drawPointerCursor(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  pressAmount: number,
  rippleProgress: number,
  accentHex: string,
): void {
  // Expanding tap ripple ring
  if (rippleProgress > 0 && rippleProgress < 1) {
    ctx.save();
    ctx.strokeStyle = accentHex;
    ctx.lineWidth = 3 * (1 - rippleProgress);
    ctx.globalAlpha = 0.88 * (1 - rippleProgress);
    ctx.beginPath();
    ctx.arc(x, y, 16 + rippleProgress * 42, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = accentHex;
    ctx.globalAlpha = 0.28 * (1 - rippleProgress);
    ctx.beginPath();
    ctx.arc(x, y, 12 + rippleProgress * 22, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // Tactile finger-touch orb pointer
  const scale = 1 - pressAmount * 0.22;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);

  ctx.shadowColor = 'rgba(0,0,0,0.55)';
  ctx.shadowBlur = 14;
  ctx.fillStyle = 'rgba(255,255,255,0.92)';
  ctx.beginPath();
  ctx.arc(0, 0, 15, 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = accentHex;
  ctx.lineWidth = 2.5;
  ctx.stroke();

  ctx.fillStyle = accentHex;
  ctx.beginPath();
  ctx.arc(0, 0, 5.5, 0, Math.PI * 2);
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
  scale: number,
  accentHex: string,
  renderScreen: (sx: number, sy: number, sw: number, sh: number) => void,
): void {
  ctx.save();
  ctx.translate(px + pw / 2, py + ph / 2);
  ctx.rotate(tiltRad);
  ctx.scale(scale, scale);
  ctx.translate(-pw / 2, -ph / 2);

  // Outer drop glow
  ctx.shadowColor = `${accentHex}44`;
  ctx.shadowBlur = 42;
  ctx.fillStyle = '#09090D';
  drawRoundedRect(ctx, 0, 0, pw, ph, 36);
  ctx.fill();
  ctx.shadowBlur = 0;

  // Metallic rim stroke
  ctx.strokeStyle = 'rgba(255,255,255,0.22)';
  ctx.lineWidth = 2.5;
  ctx.stroke();

  // Inner clipped screen viewport
  const inset = 9;
  const sx = inset;
  const sy = inset;
  const sw = pw - inset * 2;
  const sh = ph - inset * 2;

  ctx.save();
  drawRoundedRect(ctx, sx, sy, sw, sh, 28);
  ctx.clip();

  ctx.fillStyle = '#08080C';
  ctx.fillRect(sx, sy, sw, sh);

  renderScreen(sx, sy, sw, sh);

  // Dynamic Island pill at top
  ctx.fillStyle = '#000000';
  drawRoundedRect(ctx, sx + sw / 2 - 42, sy + 10, 84, 18, 9);
  ctx.fill();

  // Subtle glass reflection sheen
  const sheen = ctx.createLinearGradient(sx, sy, sx + sw * 0.85, sy + sh * 0.5);
  sheen.addColorStop(0, 'rgba(255,255,255,0.09)');
  sheen.addColorStop(0.45, 'rgba(255,255,255,0)');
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
  const count = 26;
  ctx.save();
  for (let i = 0; i < count; i += 1) {
    const angle = (i / count) * Math.PI * 2 + (i % 3) * 0.25;
    const dist = easeOutExpo(burstProgress) * spread * (0.45 + (i % 5) * 0.16);
    const px = cx + Math.cos(angle) * dist;
    const py = cy + Math.sin(angle) * dist + burstProgress * burstProgress * 45;
    ctx.globalAlpha = 1 - easeInOutCubic(burstProgress);
    ctx.fillStyle = i % 3 === 0 ? '#E11D48' : i % 2 === 0 ? '#F3D58C' : '#FFFFFF';
    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(angle + burstProgress * 4);
    ctx.fillRect(-5, -2.5, 10, 5);
    ctx.restore();
  }
  ctx.restore();
}

export function drawPromoAdFrame(
  ctx: CanvasRenderingContext2D,
  adId: PromoAdId,
  elapsedSec: number,
  width: number,
  height: number,
  posterImg?: HTMLImageElement | null,
): void {
  const state = getPromoAdStateAt(adId, elapsedSec);
  const { scene, sceneIndex, sceneProgress, totalProgress, ad } = state;
  const isPortrait = height > width;

  // 1. Rich obsidian studio backdrop
  const bg = ctx.createLinearGradient(0, 0, width * 0.35, height);
  bg.addColorStop(0, scene.bgTopHex);
  bg.addColorStop(0.55, '#07070B');
  bg.addColorStop(1, scene.bgBottomHex);
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, width, height);

  // 2. Sweeping volumetric spotlight cones & poster depth
  if (scene.showPoster && posterImg && posterImg.naturalWidth > 0) {
    ctx.save();
    ctx.globalAlpha = 0.25 + Math.sin(sceneProgress * Math.PI) * 0.08;
    const zoom = 1.06 + sceneProgress * 0.1;
    const cw = width * zoom;
    const ch = (posterImg.naturalHeight / posterImg.naturalWidth) * cw;
    ctx.drawImage(posterImg, (width - cw) / 2, (height - ch) * 0.18, cw, ch);
    ctx.restore();

    const veil = ctx.createLinearGradient(0, 0, 0, height);
    veil.addColorStop(0, 'rgba(4,4,6,0.42)');
    veil.addColorStop(0.5, 'rgba(4,4,6,0.72)');
    veil.addColorStop(1, 'rgba(4,4,6,0.96)');
    ctx.fillStyle = veil;
    ctx.fillRect(0, 0, width, height);
  }

  // Sweeping spotlight beams across upper hemisphere
  ctx.save();
  const sweepAngle = -0.35 + Math.sin(totalProgress * Math.PI * 3) * 0.25;
  ctx.translate(width / 2, -height * 0.12);
  ctx.rotate(sweepAngle);
  const beam = ctx.createLinearGradient(0, 0, 0, height * 0.9);
  beam.addColorStop(0, `${scene.accentHex}34`);
  beam.addColorStop(0.6, `${scene.accentHex}0D`);
  beam.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = beam;
  ctx.beginPath();
  ctx.moveTo(-width * 0.12, 0);
  ctx.lineTo(width * 0.12, 0);
  ctx.lineTo(width * 0.45, height * 0.95);
  ctx.lineTo(-width * 0.45, height * 0.95);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  // Floating subtle golden/crimson bokeh dust
  ctx.save();
  for (let i = 0; i < 18; i += 1) {
    const px = ((i * 193 + totalProgress * 180) % (width + 60)) - 30;
    const py = ((i * 271 - totalProgress * 220 + height * 2) % (height + 60)) - 30;
    ctx.globalAlpha = 0.14 + (i % 4) * 0.06;
    ctx.fillStyle = i % 2 === 0 ? scene.accentHex : '#FFFFFF';
    ctx.beginPath();
    ctx.arc(px, py, 1.5 + (i % 3) * 1.1, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();

  // 3. Top multi-act progress segmented bar + minimal brand lockup
  const marginX = isPortrait ? 34 : 52;
  const barW = width - marginX * 2;
  const gap = 8;
  const segW = (barW - gap * (ad.scenes.length - 1)) / ad.scenes.length;
  ad.scenes.forEach((sc, idx) => {
    const sx = marginX + idx * (segW + gap);
    ctx.fillStyle = 'rgba(255,255,255,0.16)';
    drawRoundedRect(ctx, sx, 26, segW, 4, 2);
    ctx.fill();
    const fillFrac = idx < sceneIndex ? 1 : idx === sceneIndex ? sceneProgress : 0;
    if (fillFrac > 0) {
      ctx.fillStyle = sc.accentHex;
      drawRoundedRect(ctx, sx, 26, Math.max(4, segW * fillFrac), 4, 2);
      ctx.fill();
    }
  });

  ctx.fillStyle = '#FFFFFF';
  ctx.font = '800 18px system-ui, -apple-system, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText('HALLYU', marginX, 62);
  ctx.fillStyle = scene.accentHex;
  ctx.beginPath();
  ctx.arc(marginX + 82, 56, 4, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = 'rgba(255,255,255,0.72)';
  ctx.font = '700 12px system-ui, -apple-system, sans-serif';
  ctx.textAlign = 'right';
  ctx.fillText(scene.badgeText, width - marginX, 61);
  ctx.textAlign = 'left';

  // 4. Scene-Specific Real Motion Choreography
  drawSceneChoreography(ctx, scene, adId, sceneProgress, width, height, isPortrait, posterImg);

  // 5. Crisp cinema entrance flash dissolve on first 180ms of each scene
  if (sceneProgress < 0.08 && sceneIndex > 0) {
    ctx.save();
    ctx.globalAlpha = (1 - sceneProgress / 0.08) * 0.24;
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, width, height);
    ctx.restore();
  }
}

function drawSceneChoreography(
  ctx: CanvasRenderingContext2D,
  scene: PromoAdScene,
  _adId: PromoAdId,
  p: number,
  width: number,
  height: number,
  isPortrait: boolean,
  posterImg?: HTMLImageElement | null,
): void {
  const mode = scene.motionMode;

  if (mode === 'title-crest' || mode === 'world-intro') {
    const slam = easeOutExpo(Math.min(1, p * 2.2));
    const ringRot = p * Math.PI * 1.4;
    const cx = width / 2;
    const cy = height * 0.45;

    // Rotating orbital halo
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(ringRot);
    ctx.strokeStyle = `${scene.accentHex}66`;
    ctx.lineWidth = 2;
    ctx.setLineDash([28, 16]);
    ctx.beginPath();
    ctx.arc(0, 0, isPortrait ? 190 : 175, 0, Math.PI * 2);
    ctx.stroke();

    ctx.rotate(-ringRot * 1.7);
    ctx.strokeStyle = 'rgba(255,255,255,0.22)';
    ctx.lineWidth = 1.5;
    ctx.setLineDash([8, 14]);
    ctx.beginPath();
    ctx.arc(0, 0, isPortrait ? 148 : 136, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();

    // Shockwave ring on slam
    if (p > 0.1 && p < 0.55) {
      const sp = (p - 0.1) / 0.45;
      ctx.save();
      ctx.strokeStyle = scene.accentHex;
      ctx.globalAlpha = (1 - sp) * 0.65;
      ctx.lineWidth = 3 * (1 - sp);
      ctx.beginPath();
      ctx.arc(cx, cy, 40 + sp * (isPortrait ? 260 : 280), 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Eyebrow
    ctx.save();
    ctx.globalAlpha = slam;
    ctx.textAlign = 'center';
    ctx.fillStyle = scene.accentHex;
    ctx.font = `800 ${isPortrait ? 16 : 18}px system-ui, -apple-system, sans-serif`;
    ctx.fillText(scene.eyebrow, cx, cy - (isPortrait ? 86 : 74) + (1 - slam) * 20);

    // Main title scaling in dynamically
    const scale = 1.24 - slam * 0.24;
    ctx.save();
    ctx.translate(cx, cy - 6);
    ctx.scale(scale, scale);
    ctx.fillStyle = '#FFFFFF';
    ctx.font = `800 ${isPortrait ? 60 : 72}px Georgia, serif`;
    ctx.fillText(scene.headline, 0, 0);
    ctx.restore();

    // Year 2026 or Subline sweep
    ctx.fillStyle = mode === 'title-crest' ? scene.accentHex : 'rgba(255,255,255,0.88)';
    ctx.font =
      mode === 'title-crest'
        ? `800 ${isPortrait ? 82 : 88}px Georgia, serif`
        : `600 ${isPortrait ? 22 : 24}px system-ui, -apple-system, sans-serif`;
    ctx.fillText(scene.subline, cx, cy + (mode === 'title-crest' ? 86 : 54) + (1 - slam) * 18);

    // Genre constellation pills sliding cleanly into place
    if (scene.chips?.length && p > 0.32) {
      const cp = easeOutCubic((p - 0.32) / 0.45);
      ctx.globalAlpha = cp;
      ctx.fillStyle = 'rgba(255,255,255,0.12)';
      const lineStr = scene.chips.join('   ·   ');
      const bw = Math.min(width - 80, ctx.measureText(lineStr).width + 64);
      const pillY = cy + (mode === 'title-crest' ? 132 : 96) + (1 - cp) * 16;
      drawRoundedRect(ctx, cx - bw / 2, pillY, bw, 40, 20);
      ctx.fill();
      ctx.strokeStyle = `${scene.accentHex}88`;
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '700 13px system-ui, -apple-system, sans-serif';
      ctx.textBaseline = 'middle';
      ctx.fillText(lineStr, cx, pillY + 20);
      ctx.textBaseline = 'alphabetic';
    }
    ctx.restore();
    return;
  }

  if (mode === 'year-transition') {
    // Cinematic "2026 Closing -> Fan Ballot Opens" animation
    const cx = width / 2;
    const cy = height * 0.46;
    const flipPhase = clamp01((p - 0.46) / 0.25);
    const digits = ['03', '02', '01', '00'];
    const digitIdx = Math.min(3, Math.floor(clamp01(p / 0.46) * 4));
    const secStr = `00 : 00 : ${digits[digitIdx]}`;

    ctx.save();
    ctx.textAlign = 'center';

    if (p < 0.52) {
      const fadeOut = 1 - clamp01((p - 0.42) / 0.1);
      ctx.globalAlpha = fadeOut * easeOutCubic(p * 4);
      ctx.fillStyle = '#F3D58C';
      ctx.font = '800 16px system-ui, -apple-system, sans-serif';
      ctx.fillText('2026 NOMINEE SEASON', cx, cy - 110);

      ctx.fillStyle = '#FFFFFF';
      ctx.font = `800 ${isPortrait ? 136 : 154}px Georgia, serif`;
      ctx.fillText('2026', cx, cy + 16);

      // Ticking final clock strip
      ctx.fillStyle = 'rgba(255,255,255,0.1)';
      drawRoundedRect(ctx, cx - 130, cy + 48, 260, 48, 24);
      ctx.fill();
      ctx.strokeStyle = 'rgba(243,213,140,0.6)';
      ctx.lineWidth = 1.5;
      ctx.stroke();

      ctx.fillStyle = '#F3D58C';
      ctx.font = '800 22px ui-monospace, monospace';
      ctx.textBaseline = 'middle';
      ctx.fillText(secStr, cx, cy + 72);
      ctx.textBaseline = 'alphabetic';
    } else {
      const pop = easeOutExpo(flipPhase);
      ctx.globalAlpha = pop;
      const scale = 0.86 + pop * 0.14;
      ctx.translate(cx, cy);
      ctx.scale(scale, scale);

      ctx.fillStyle = '#E11D48';
      drawRoundedRect(ctx, -110, -108, 220, 34, 17);
      ctx.fill();
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '800 13px system-ui, -apple-system, sans-serif';
      ctx.textBaseline = 'middle';
      ctx.fillText('BALLOT DOOR OPEN', 0, -91);
      ctx.textBaseline = 'alphabetic';

      ctx.fillStyle = '#FFFFFF';
      ctx.font = `800 ${isPortrait ? 52 : 60}px Georgia, serif`;
      ctx.fillText('Your Vote Decides', 0, -16);
      ctx.fillStyle = '#F3D58C';
      ctx.fillText('2026 Winners', 0, 48);

      ctx.fillStyle = 'rgba(255,255,255,0.78)';
      ctx.font = '500 20px system-ui, -apple-system, sans-serif';
      ctx.fillText('Tap in on Mobile & Web — synced live.', 0, 102);

      // Horizontal sweeping spotlight rule
      ctx.fillStyle = '#F3D58C';
      ctx.fillRect(-160 * pop, 70, 320 * pop, 2);
    }
    ctx.restore();
    return;
  }

  if (mode === 'finale-lockup') {
    const fin = easeOutExpo(Math.min(1, p * 2.4));
    const cx = width / 2;
    const hasPoster = Boolean(posterImg && posterImg.naturalWidth > 0 && scene.showPoster);
    const cy = hasPoster ? height * (isPortrait ? 0.56 : 0.62) : height * 0.44;

    ctx.save();
    ctx.globalAlpha = fin;
    ctx.textAlign = 'center';

    if (hasPoster && posterImg) {
      const posterW = isPortrait ? 210 : 148;
      const posterH = Math.round(posterW * 1.32);
      ctx.save();
      drawRoundedRect(ctx, cx - posterW / 2, cy - posterH - 42, posterW, posterH, 16);
      ctx.clip();
      ctx.drawImage(posterImg, cx - posterW / 2, cy - posterH - 42, posterW, posterH);
      ctx.restore();
      ctx.strokeStyle = 'rgba(217,178,95,0.65)';
      ctx.lineWidth = 2;
      drawRoundedRect(ctx, cx - posterW / 2, cy - posterH - 42, posterW, posterH, 16);
      ctx.stroke();
    }

    ctx.fillStyle = scene.accentHex;
    ctx.font = '800 15px system-ui, sans-serif';
    ctx.fillText(scene.eyebrow, cx, cy - 10);

    ctx.fillStyle = '#FFFFFF';
    ctx.font = `800 ${isPortrait ? 44 : 58}px Georgia, serif`;
    ctx.fillText(scene.headline, cx, cy + 44, width - 72);

    ctx.fillStyle = 'rgba(255,255,255,0.82)';
    ctx.font = '500 20px system-ui, sans-serif';
    ctx.fillText(scene.subline, cx, cy + 86, width - 84);

    if (scene.ctaText) {
      const bw = Math.min(width - 90, 400);
      const bh = 58;
      const bx = cx - bw / 2;
      const by = cy + 122;

      ctx.fillStyle = scene.accentHex;
      drawRoundedRect(ctx, bx, by, bw, bh, 29);
      ctx.fill();

      const sweepX = bx - 80 + (bw + 160) * ((p * 1.8) % 1);
      ctx.save();
      drawRoundedRect(ctx, bx, by, bw, bh, 29);
      ctx.clip();
      const gloss = ctx.createLinearGradient(sweepX - 40, by, sweepX + 40, by + bh);
      gloss.addColorStop(0, 'rgba(255,255,255,0)');
      gloss.addColorStop(0.5, 'rgba(255,255,255,0.45)');
      gloss.addColorStop(1, 'rgba(255,255,255,0)');
      ctx.fillStyle = gloss;
      ctx.fillRect(bx, by, bw, bh);
      ctx.restore();

      ctx.fillStyle = scene.accentHex === '#D9B25F' ? '#1A1205' : '#FFFFFF';
      ctx.font = '800 16px system-ui, -apple-system, sans-serif';
      ctx.textBaseline = 'middle';
      ctx.fillText(scene.ctaText, cx, by + bh / 2);
      ctx.textBaseline = 'alphabetic';
    }

    ctx.restore();
    return;
  }

  // Interactive Phone Mockup Layout (shared geometry for portrait vs landscape!)
  const slideIn = easeOutExpo(Math.min(1, p * 2.8));
  const ph = isPortrait ? height * 0.58 : height * 0.72;
  const pw = Math.round(ph * 0.52);
  const px = isPortrait ? (width - pw) / 2 : width * 0.54;
  const py = (isPortrait ? height * 0.28 : (height - ph) / 2 + 12) + (1 - slideIn) * 48;
  const tilt = isPortrait ? 0 : -0.04 * (1 - slideIn);

  // Side kinetic editorial typography (above phone in 9:16, left side in 16:9)
  ctx.save();
  ctx.globalAlpha = slideIn;
  if (isPortrait) {
    ctx.textAlign = 'center';
    ctx.fillStyle = scene.accentHex;
    ctx.font = '800 14px system-ui, -apple-system, sans-serif';
    ctx.fillText(scene.eyebrow, width / 2, height * 0.145);

    ctx.fillStyle = '#FFFFFF';
    ctx.font = '800 38px Georgia, serif';
    ctx.fillText(scene.headline, width / 2, height * 0.195);

    ctx.fillStyle = 'rgba(255,255,255,0.78)';
    ctx.font = '500 18px system-ui, -apple-system, sans-serif';
    ctx.fillText(scene.subline, width / 2, height * 0.232, width - 88);
  } else {
    const lx = 64;
    const ly = height * 0.36;
    ctx.textAlign = 'left';
    ctx.fillStyle = scene.accentHex;
    ctx.font = '800 15px system-ui, -apple-system, sans-serif';
    ctx.fillText(scene.eyebrow, lx, ly);

    ctx.fillStyle = '#FFFFFF';
    ctx.font = '800 46px Georgia, serif';
    const headWords = scene.headline.split(' ');
    const hLine1 = headWords.slice(0, 2).join(' ');
    const hLine2 = headWords.slice(2).join(' ');
    ctx.fillText(hLine1, lx, ly + 56);
    if (hLine2) ctx.fillText(hLine2, lx, ly + 110);

    ctx.fillStyle = scene.accentHex;
    ctx.fillRect(lx, ly + (hLine2 ? 132 : 80), 68, 3);

    ctx.fillStyle = 'rgba(255,255,255,0.82)';
    ctx.font = '500 20px system-ui, -apple-system, sans-serif';
    const subParts = scene.subline.match(/.{1,36}(\s|$)/g) ?? [scene.subline];
    subParts.slice(0, 3).forEach((ln, idx) => {
      ctx.fillText(ln.trim(), lx, ly + (hLine2 ? 172 : 120) + idx * 30);
    });
  }
  ctx.restore();

  if (mode === 'interactive-world') {
    const tapped = p >= 0.44;
    const slideBallot = easeOutCubic(clamp01((p - 0.56) / 0.28));

    drawPhoneShell(ctx, px, py, pw, ph, tilt, 0.94 + slideIn * 0.06, scene.accentHex, (sx, sy, sw, sh) => {
      // Screen 1: World Switcher
      ctx.save();
      ctx.translate(-slideBallot * sw, 0);
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '800 15px Georgia, serif';
      ctx.fillText('Hallyu Awards 2026', sx + 18, sy + 52);
      ctx.fillStyle = 'rgba(255,255,255,0.6)';
      ctx.font = '600 11px system-ui, sans-serif';
      ctx.fillText('SELECT BALLOT UNIVERSE', sx + 18, sy + 72);

      const worlds = [
        { label: 'K-Drama', count: '15 Awards', c: '#E11D48', pick: true },
        { label: 'C-Drama', count: '18 Awards', c: '#D9B25F', pick: false },
        { label: 'Anime', count: '15 Awards', c: '#38BDF8', pick: false },
        { label: 'Global', count: '48 All', c: '#A855F7', pick: false },
      ];
      const cw = (sw - 44) / 2;
      const ch = 104;
      worlds.forEach((w, idx) => {
        const col = idx % 2;
        const row = Math.floor(idx / 2);
        const bx = sx + 16 + col * (cw + 12);
        const by = sy + 92 + row * (ch + 12);
        const glow = w.pick && tapped;

        ctx.fillStyle = glow ? 'rgba(225,29,72,0.28)' : 'rgba(255,255,255,0.06)';
        drawRoundedRect(ctx, bx, by, cw, ch, 16);
        ctx.fill();
        ctx.strokeStyle = glow ? '#D9B25F' : 'rgba(255,255,255,0.14)';
        ctx.lineWidth = glow ? 2 : 1;
        ctx.stroke();

        ctx.fillStyle = w.c;
        ctx.beginPath();
        ctx.arc(bx + 20, by + 24, 6, 0, Math.PI * 2);
        ctx.fill();

        ctx.fillStyle = '#FFFFFF';
        ctx.font = '800 14px Georgia, serif';
        ctx.fillText(w.label, bx + 14, by + 62);
        ctx.fillStyle = 'rgba(255,255,255,0.65)';
        ctx.font = '600 11px system-ui, sans-serif';
        ctx.fillText(w.count, bx + 14, by + 82);
      });

      // Cursor gliding onto K-Drama card
      const moveP = easeInOutCubic(clamp01(p / 0.42));
      const curX = sx + sw * 0.72 - moveP * (sw * 0.42);
      const curY = sy + sh * 0.72 - moveP * (sh * 0.46);
      const press = p >= 0.42 && p <= 0.5 ? 1 : 0;
      const rip = clamp01((p - 0.44) / 0.25);
      drawPointerCursor(ctx, curX, curY, press, p >= 0.44 ? rip : 0, '#D9B25F');
      ctx.restore();

      // Screen 2: Sliding in Drama of the Year category header
      if (slideBallot > 0.01) {
        ctx.save();
        ctx.translate(sw * (1 - slideBallot), 0);
        ctx.fillStyle = '#D9B25F';
        ctx.font = '800 11px system-ui, sans-serif';
        ctx.fillText('K-DRAMA BALLOT', sx + 18, sy + 52);
        ctx.fillStyle = '#FFFFFF';
        ctx.font = '800 18px Georgia, serif';
        ctx.fillText('Drama of the Year', sx + 18, sy + 78);

        ['Tonight in Seoul', 'Winter Verdict', 'Crown & Ash'].forEach((n, idx) => {
          const ry = sy + 102 + idx * 78;
          ctx.fillStyle = 'rgba(255,255,255,0.07)';
          drawRoundedRect(ctx, sx + 16, ry, sw - 32, 66, 14);
          ctx.fill();
          ctx.fillStyle = '#FFFFFF';
          ctx.font = '700 13px system-ui, sans-serif';
          ctx.fillText(n, sx + 30, ry + 38);
        });
        ctx.restore();
      }
    });
    return;
  }

  if (mode === 'interactive-vote') {
    const voted = p >= 0.42;
    const boost = easeOutExpo(clamp01((p - 0.42) / 0.35));

    drawPhoneShell(ctx, px, py, pw, ph, tilt, 0.94 + slideIn * 0.06, scene.accentHex, (sx, sy, sw, sh) => {
      ctx.fillStyle = '#D9B25F';
      ctx.font = '800 10.5px system-ui, sans-serif';
      ctx.fillText('GRAND HONOR · OPEN NOW', sx + 18, sy + 48);
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '800 18px Georgia, serif';
      ctx.fillText('Drama of the Year', sx + 18, sy + 74);

      const nominees = [
        { name: '01 · Queen of Tears', basePct: 37.4, newPct: 46.8, fav: true },
        { name: '02 · Moving', basePct: 36.1, newPct: 31.4, fav: false },
        { name: '03 · Lovely Runner', basePct: 26.5, newPct: 21.8, fav: false },
      ];

      let btnTargetX = sx + sw - 54;
      let btnTargetY = sy + 136;

      nominees.forEach((nom, idx) => {
        const ry = sy + 96 + idx * 96;
        const cardH = 82;
        const pct = nom.basePct + (nom.newPct - nom.basePct) * boost;
        const isFav = nom.fav;

        ctx.fillStyle = isFav && voted ? 'rgba(217,178,95,0.2)' : 'rgba(255,255,255,0.06)';
        drawRoundedRect(ctx, sx + 16, ry, sw - 32, cardH, 16);
        ctx.fill();
        ctx.strokeStyle = isFav && voted ? '#D9B25F' : 'rgba(255,255,255,0.14)';
        ctx.lineWidth = isFav && voted ? 2 : 1;
        ctx.stroke();

        ctx.fillStyle = '#FFFFFF';
        ctx.font = '700 13px system-ui, sans-serif';
        ctx.fillText(nom.name, sx + 28, ry + 28);

        // Live percentage bar
        const barMax = sw - 122;
        ctx.fillStyle = 'rgba(255,255,255,0.1)';
        drawRoundedRect(ctx, sx + 28, ry + 48, barMax, 10, 5);
        ctx.fill();
        ctx.fillStyle = isFav && voted ? '#D9B25F' : '#E11D48';
        drawRoundedRect(ctx, sx + 28, ry + 48, Math.max(12, barMax * (pct / 60)), 10, 5);
        ctx.fill();

        ctx.fillStyle = isFav && voted ? '#F3D58C' : 'rgba(255,255,255,0.72)';
        ctx.font = '700 11px ui-monospace, monospace';
        ctx.fillText(`${pct.toFixed(1)}%`, sx + 28 + barMax + 8, ry + 57);

        // VOTE -> VOTED ✓ pill on favorite row
        const bx = sx + sw - 92;
        const by = ry + 12;
        if (isFav) {
          btnTargetX = bx + 34;
          btnTargetY = by + 13;
        }
        ctx.fillStyle = isFav && voted ? '#22C55E' : isFav ? '#E11D48' : 'rgba(255,255,255,0.14)';
        drawRoundedRect(ctx, bx, by, 68, 26, 13);
        ctx.fill();
        ctx.fillStyle = '#FFFFFF';
        ctx.font = '800 10px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(isFav && voted ? 'VOTED ✓' : 'VOTE', bx + 34, by + 13);
        ctx.textAlign = 'left';
        ctx.textBaseline = 'alphabetic';
      });

      // Floating +1 CONFIRMED toast pill inside phone
      if (voted) {
        const toastP = easeOutCubic(clamp01((p - 0.44) / 0.25));
        ctx.save();
        ctx.globalAlpha = toastP;
        ctx.fillStyle = '#D9B25F';
        drawRoundedRect(ctx, sx + sw / 2 - 84, sy + sh - 56 + (1 - toastP) * 16, 168, 30, 15);
        ctx.fill();
        ctx.fillStyle = '#181104';
        ctx.font = '800 11px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('VERIFIED VOTE COUNTED', sx + sw / 2, sy + sh - 41 + (1 - toastP) * 16);
        ctx.restore();
      }

      // Pointer gliding onto Favorite VOTE button
      const moveP = easeInOutCubic(clamp01(p / 0.38));
      const curX = sx + sw * 0.22 + (btnTargetX - sx - sw * 0.22) * moveP;
      const curY = sy + sh * 0.78 + (btnTargetY - sy - sh * 0.78) * moveP;
      const press = p >= 0.38 && p <= 0.47 ? 1 : 0;
      const rip = clamp01((p - 0.42) / 0.25);
      drawPointerCursor(ctx, curX, curY, press, p >= 0.42 ? rip : 0, '#D9B25F');
    });

    if (voted) {
      drawGoldConfetti(ctx, px + pw * 0.72, py + ph * 0.36, clamp01((p - 0.42) / 0.55), pw * 0.9);
    }
    return;
  }

  if (mode === 'phone-home') {
    const shieldOn = p >= 0.38;
    const liked = p >= 0.68;
    const scrollShift = easeInOutCubic(clamp01((p - 0.08) / 0.45)) * 12;

    drawPhoneShell(ctx, px, py, pw, ph, tilt, 0.94 + slideIn * 0.06, scene.accentHex, (sx, sy, sw, sh) => {
      // Top filter pills
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '800 15px system-ui, sans-serif';
      ctx.fillText('Hallyu', sx + 18, sy + 48);

      const shieldX = sx + sw - 108;
      const shieldY = sy + 32;
      ctx.fillStyle = shieldOn ? 'rgba(56,189,248,0.22)' : 'rgba(255,255,255,0.1)';
      drawRoundedRect(ctx, shieldX, shieldY, 92, 24, 12);
      ctx.fill();
      ctx.strokeStyle = shieldOn ? '#38BDF8' : 'rgba(255,255,255,0.2)';
      ctx.lineWidth = 1;
      ctx.stroke();
      ctx.fillStyle = shieldOn ? '#38BDF8' : '#FFFFFF';
      ctx.font = '800 9.5px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(shieldOn ? 'SHIELD ON ✓' : 'SPOILER SHIELD', shieldX + 46, shieldY + 12);
      ctx.textAlign = 'left';
      ctx.textBaseline = 'alphabetic';

      // Scrolling feed cards (strictly clipped between top header & bottom tabs)
      const posts = [
        { show: 'Queen of Tears · Ep 16', body: 'Rooftop snowfall scene broke fans.', likes: liked ? '4.9K' : '4.8K', target: true },
        { show: 'Moving · Season Finale', body: 'Protected episode thread.', likes: '3.2K', target: false },
        { show: 'The Double · Live Party', body: '840 watching synced live.', likes: '2.1K', target: false },
      ];

      let heartX = sx + 50;
      let heartY = sy + 168;

      ctx.save();
      ctx.beginPath();
      ctx.rect(sx, sy + 64, sw, sh - 108);
      ctx.clip();

      posts.forEach((post, idx) => {
        const ry = sy + 72 + idx * 124 - scrollShift;
        ctx.fillStyle = 'rgba(255,255,255,0.07)';
        drawRoundedRect(ctx, sx + 14, ry, sw - 28, 112, 16);
        ctx.fill();
        ctx.strokeStyle = post.target && liked ? '#E11D48' : 'rgba(255,255,255,0.12)';
        ctx.lineWidth = 1;
        ctx.stroke();

        ctx.fillStyle = '#38BDF8';
        ctx.font = '800 11px system-ui, sans-serif';
        ctx.fillText(post.show, sx + 26, ry + 26, sw - 52);

        ctx.fillStyle = shieldOn && idx === 1 ? 'rgba(255,255,255,0.35)' : 'rgba(255,255,255,0.88)';
        ctx.font = '500 11.5px system-ui, sans-serif';
        ctx.fillText(
          shieldOn && idx === 1 ? '[Protected by Spoiler Shield]' : post.body,
          sx + 26,
          ry + 52,
          sw - 52,
        );

        // Like reaction button
        const lx = sx + 26;
        const ly = ry + 78;
        if (post.target) {
          heartX = lx + 28;
          heartY = ly + 12;
        }
        ctx.fillStyle = post.target && liked ? '#E11D48' : 'rgba(255,255,255,0.14)';
        drawRoundedRect(ctx, lx, ly, 62, 24, 12);
        ctx.fill();
        ctx.fillStyle = '#FFFFFF';
        ctx.font = '700 11px system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(`♥ ${post.likes}`, lx + 31, ly + 12);
        ctx.textAlign = 'left';
        ctx.textBaseline = 'alphabetic';
      });
      ctx.restore();

      // Bottom tab bar (Home active)
      ctx.fillStyle = '#0D0D12';
      ctx.fillRect(sx, sy + sh - 42, sw, 42);
      ['Home', 'Explore', 'Shorts', 'Awards'].forEach((tab, tIdx) => {
        const tx = sx + (sw / 4) * (tIdx + 0.5);
        ctx.fillStyle = tIdx === 0 ? '#E11D48' : 'rgba(255,255,255,0.5)';
        ctx.font = `${tIdx === 0 ? 800 : 600} 10px system-ui, sans-serif`;
        ctx.textAlign = 'center';
        ctx.fillText(tab, tx, sy + sh - 17);
      });
      ctx.textAlign = 'left';

      // Two-step cursor: Step 1 hits Spoiler Shield (~0.38), Step 2 hits Heart (~0.68)
      const phase1 = easeInOutCubic(clamp01(p / 0.36));
      const phase2 = easeInOutCubic(clamp01((p - 0.44) / 0.22));
      const sx1 = sx + sw * 0.4 + (shieldX + 46 - sx - sw * 0.4) * phase1;
      const sy1 = sy + sh * 0.65 + (shieldY + 12 - sy - sh * 0.65) * phase1;
      const curX = p < 0.44 ? sx1 : sx1 + (heartX - sx1) * phase2;
      const curY = p < 0.44 ? sy1 : sy1 + (heartY - sy1) * phase2;

      const pressing = (p >= 0.36 && p <= 0.43) || (p >= 0.66 && p <= 0.74) ? 1 : 0;
      const rip =
        p >= 0.38 && p < 0.62
          ? clamp01((p - 0.38) / 0.22)
          : p >= 0.68
            ? clamp01((p - 0.68) / 0.24)
            : 0;
      drawPointerCursor(ctx, curX, curY, pressing, rip, '#E11D48');
    });
    return;
  }

  if (mode === 'phone-shorts') {
    const saved = p >= 0.52;
    drawPhoneShell(ctx, px, py, pw, ph, tilt, 0.94 + slideIn * 0.06, scene.accentHex, (sx, sy, sw, sh) => {
      // Full-bleed vertical gradient stage
      const vbg = ctx.createLinearGradient(sx, sy, sx, sy + sh);
      vbg.addColorStop(0, '#3D0E26');
      vbg.addColorStop(0.5, '#190A1A');
      vbg.addColorStop(1, '#060609');
      ctx.fillStyle = vbg;
      ctx.fillRect(sx, sy, sw, sh);

      // Pulsing beat equalizer bars
      for (let i = 0; i < 16; i += 1) {
        const bh = 16 + Math.abs(Math.sin(p * 16 + i * 0.8)) * 56;
        ctx.fillStyle = i % 2 === 0 ? '#F43F5E' : '#F3D58C';
        ctx.globalAlpha = 0.42;
        drawRoundedRect(ctx, sx + 18 + i * ((sw - 36) / 16), sy + sh * 0.48 - bh / 2, 6, bh, 3);
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      // Floating live party reactions rising upward
      ['OMG THIS SCENE', 'OST IS PEAK', 'FINALE NIGHT'].forEach((msg, idx) => {
        const floatY = sy + sh * 0.72 - idx * 36 - p * 42;
        ctx.fillStyle = 'rgba(0,0,0,0.58)';
        drawRoundedRect(ctx, sx + 16, floatY, 152, 26, 13);
        ctx.fill();
        ctx.fillStyle = '#FFFFFF';
        ctx.font = '700 10.5px system-ui, sans-serif';
        ctx.fillText(msg, sx + 28, floatY + 17);
      });

      // Fast-Save action pill on right rail
      const saveX = sx + sw - 60;
      const saveY = sy + sh * 0.72;
      ctx.fillStyle = saved ? '#22C55E' : '#F43F5E';
      ctx.beginPath();
      ctx.arc(saveX + 20, saveY + 20, 22, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#FFFFFF';
      ctx.font = '800 12px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(saved ? '✓' : '↓', saveX + 20, saveY + 20);
      ctx.font = '700 9.5px system-ui, sans-serif';
      ctx.fillText(saved ? 'SAVED' : 'SAVE', saveX + 20, saveY + 52);
      ctx.textAlign = 'left';
      ctx.textBaseline = 'alphabetic';

      const mp = easeInOutCubic(clamp01(p / 0.5));
      drawPointerCursor(
        ctx,
        sx + sw * 0.4 + (saveX + 20 - sx - sw * 0.4) * mp,
        sy + sh * 0.5 + (saveY + 20 - sy - sh * 0.5) * mp,
        p >= 0.48 && p <= 0.56 ? 1 : 0,
        p >= 0.52 ? clamp01((p - 0.52) / 0.3) : 0,
        '#F3D58C',
      );
    });
    return;
  }

  if (mode === 'studio-timeline') {
    drawPhoneShell(ctx, px, py, pw, ph, tilt, 0.94 + slideIn * 0.06, scene.accentHex, (sx, sy, sw, sh) => {
      // Video monitor area top half
      const monH = sh * 0.5;
      const mg = ctx.createLinearGradient(sx, sy, sx + sw, sy + monH);
      mg.addColorStop(0, '#381B07');
      mg.addColorStop(1, '#12080E');
      ctx.fillStyle = mg;
      ctx.fillRect(sx, sy, sw, monH);

      // Iconic yellow Hallyu Cut subtitle on video canvas
      ctx.fillStyle = '#FACC15';
      ctx.font = '800 15px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('Every frame cut to the beat', sx + sw / 2, sy + monH - 28);
      ctx.textAlign = 'left';

      // Multi-clip NLE timeline bottom half
      const tlY = sy + monH + 22;
      const clipColors = ['#E11D48', '#D9B25F', '#38BDF8'];
      ['INTRO', 'CLIMAX', 'FINALE'].forEach((lbl, idx) => {
        const cx0 = sx + 16 + idx * ((sw - 40) / 3 + 4);
        const cw = (sw - 40) / 3;
        ctx.fillStyle = `${clipColors[idx]}44`;
        drawRoundedRect(ctx, cx0, tlY, cw, 44, 8);
        ctx.fill();
        ctx.strokeStyle = clipColors[idx]!;
        ctx.lineWidth = 1.5;
        ctx.stroke();
        ctx.fillStyle = '#FFFFFF';
        ctx.font = '800 9.5px system-ui, sans-serif';
        ctx.fillText(lbl, cx0 + 8, tlY + 26);
      });

      // Audio OST track bar
      ctx.fillStyle = 'rgba(250,204,21,0.22)';
      drawRoundedRect(ctx, sx + 16, tlY + 56, sw - 32, 26, 8);
      ctx.fill();
      ctx.fillStyle = '#FACC15';
      ctx.font = '700 10px system-ui, sans-serif';
      ctx.fillText('♫ CINEMA OST BEAT-SYNC TRACK', sx + 26, tlY + 73);

      // Sweeping playhead needle
      const needleX = sx + 16 + (sw - 32) * easeInOutCubic(p);
      ctx.strokeStyle = '#FFFFFF';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.moveTo(needleX, tlY - 10);
      ctx.lineTo(needleX, tlY + 96);
      ctx.stroke();
    });
    return;
  }
}

export async function exportPromoAdVideoWeb(opts: {
  adId: PromoAdId;
  aspect: PromoAspect;
  posterUri?: string;
  onProgress?: (pct: number) => void;
  signal?: AbortSignal;
}): Promise<{ url: string; ext: 'mp4' | 'webm'; bytes: number }> {
  if (typeof document === 'undefined') {
    throw new Error('Promo ad MP4 export runs on web browsers.');
  }
  const spec = PROMO_ADS[opts.adId];
  const { width, height } = promoCanvasDimensions(opts.aspect);
  const fps = 30;
  const totalSec = spec.durationSec;

  let posterImg: HTMLImageElement | null = null;
  if (opts.posterUri && typeof Image !== 'undefined') {
    posterImg = await new Promise((resolve) => {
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

  const audioBuffer = await renderAdSoundtrackOffline(opts.adId);
  if (opts.signal?.aborted) throw new Error('ABORTED');

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D unavailable.');

  if (hasWebCodecsSupport()) {
    try {
      const vCand = ['avc1.4d002a', 'avc1.4d001f', 'avc1.42001f'];
      let chosenV: string | null = null;
      for (const c of vCand) {
        const sup = await VideoEncoder.isConfigSupported({
          codec: c,
          width,
          height,
          bitrate: 4_200_000,
          framerate: fps,
        }).catch(() => null);
        if (sup?.supported) {
          chosenV = c;
          break;
        }
      }
      const supA = await AudioEncoder.isConfigSupported({
        codec: 'mp4a.40.2',
        sampleRate: MIX_SAMPLE_RATE,
        numberOfChannels: 2,
        bitrate: AUDIO_BITRATE_BPS,
      }).catch(() => null);

      if (chosenV && supA?.supported) {
        const target = new ArrayBufferTarget();
        const muxer = new Muxer({
          target,
          video: { codec: 'avc', width, height },
          audio: { codec: 'aac', sampleRate: audioBuffer.sampleRate, numberOfChannels: 2 },
          fastStart: 'in-memory',
        });
        let encodeErr: Error | null = null;
        const vEnc = new VideoEncoder({
          output: (ch, m) => muxer.addVideoChunk(ch, m),
          error: (e) => {
            encodeErr = e instanceof Error ? e : new Error(String(e));
          },
        });
        const aEnc = new AudioEncoder({
          output: (ch, m) => muxer.addAudioChunk(ch, m),
          error: (e) => {
            encodeErr = e instanceof Error ? e : new Error(String(e));
          },
        });
        vEnc.configure({ codec: chosenV, width, height, bitrate: 4_200_000, framerate: fps });
        aEnc.configure({
          codec: 'mp4a.40.2',
          sampleRate: audioBuffer.sampleRate,
          numberOfChannels: 2,
          bitrate: AUDIO_BITRATE_BPS,
        });

        const ch0 = audioBuffer.getChannelData(0);
        const ch1 = audioBuffer.numberOfChannels > 1 ? audioBuffer.getChannelData(1) : ch0;
        const chunkFrames = 1024;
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
          if (aEnc.encodeQueueSize > 16) await new Promise((r) => setTimeout(r, 4));
        }

        const totalFrames = Math.ceil(totalSec * fps);
        const frameDurUs = Math.round(1_000_000 / fps);
        for (let i = 0; i < totalFrames; i += 1) {
          if (opts.signal?.aborted) {
            vEnc.close();
            aEnc.close();
            throw new Error('ABORTED');
          }
          if (encodeErr) throw encodeErr;
          drawPromoAdFrame(ctx, opts.adId, i / fps, width, height, posterImg);
          const frame = new VideoFrame(canvas, { timestamp: i * frameDurUs, duration: frameDurUs });
          vEnc.encode(frame, { keyFrame: i === 0 || i % (fps * 2) === 0 });
          frame.close();
          if (i % 6 === 0) {
            opts.onProgress?.(Math.min(95, Math.round(((i + 1) / totalFrames) * 95)));
            await new Promise((r) => setTimeout(r, vEnc.encodeQueueSize > 8 ? 8 : 0));
          }
        }

        await vEnc.flush();
        await aEnc.flush();
        vEnc.close();
        aEnc.close();
        if (encodeErr) throw encodeErr;
        muxer.finalize();
        const blob = new Blob([target.buffer], { type: 'video/mp4' });
        opts.onProgress?.(100);
        return { url: URL.createObjectURL(blob), ext: 'mp4', bytes: blob.size };
      }
    } catch (e) {
      if (e instanceof Error && e.message === 'ABORTED') throw e;
    }
  }

  if (typeof MediaRecorder === 'undefined') {
    throw new Error('Browser video recording unavailable.');
  }
  const mp4 = pickMp4Mime();
  const webm = pickWebmMime();
  const mime = mp4 ?? webm;
  if (!mime) throw new Error('Browser cannot record MP4 or WebM.');
  const ext: 'mp4' | 'webm' = mp4 ? 'mp4' : 'webm';

  drawPromoAdFrame(ctx, opts.adId, 0, width, height, posterImg);
  const AudioCtx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const liveCtx = new AudioCtx({ sampleRate: audioBuffer.sampleRate });
  await liveCtx.resume().catch(() => {});
  const dest = liveCtx.createMediaStreamDestination();
  const bufSrc = liveCtx.createBufferSource();
  bufSrc.buffer = audioBuffer;
  bufSrc.connect(dest);

  const stream = canvas.captureStream(fps);
  const aTrack = dest.stream.getAudioTracks()[0];
  if (aTrack) stream.addTrack(aTrack);

  const recorder = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 3_600_000 });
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
      drawPromoAdFrame(ctx, opts.adId, elapsed, width, height, posterImg);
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

  const blob = await done;
  try {
    bufSrc.stop();
    void liveCtx.close();
  } catch {
    /* ignore */
  }
  stream.getTracks().forEach((t) => t.stop());
  opts.onProgress?.(100);
  return { url: URL.createObjectURL(blob), ext, bytes: blob.size };
}
