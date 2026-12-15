/**
 * Hallyu Cut — Deterministic Multi-Track Audio Mixer & Offline DSP Engine.
 *
 * Dual-layer design:
 *   1. Pure timeline math (`buildAudioRenderPlan`, `evaluateDuckingFactor`, `computeSegmentSlices`)
 *      so Node unit tests can verify exact sample windows, looping past 17s/30s, auto-ducking,
 *      volume keyframes, fades, and Voice FX parameters without DOM APIs.
 *   2. Browser `renderProjectAudioOffline` powered by `OfflineAudioContext` (48 kHz stereo),
 *      eliminating live HTMLAudioElement network stalls and 17-second cutoff bugs.
 */

import { audioVolumeAt } from '../keyframes';
import {
  buildTimeline,
  sourceTimeAt,
  type AudioTrackModel,
  type StudioProject,
  type Timeline,
  type VoiceEffectId,
} from '../project';

export const MIX_SAMPLE_RATE = 48_000;

export interface AudioSegmentSlice {
  /** Timeline offset (ms) when this slice starts playing. */
  timelineStartMs: number;
  /** Source buffer offset (ms) to begin reading from. */
  sourceOffsetMs: number;
  /** Playback duration of this slice on timeline (ms). */
  durationMs: number;
}

export interface PlannedAudioTrack {
  id: string;
  kind: 'music' | 'voice' | 'sfx' | 'clip';
  uri: string;
  startMs: number;
  durationMs: number;
  inMs: number;
  sourceDurationMs: number;
  loop: boolean;
  speed: number;
  pitch: number;
  reverse: boolean;
  ducking: boolean;
  voiceEffect: VoiceEffectId;
  noiseReduction: number;
  voiceIsolation: number;
  fadeInMs: number;
  fadeOutMs: number;
  volume: number;
  slices: AudioSegmentSlice[];
}

export interface DuckWindow {
  startMs: number;
  endMs: number;
}

export interface AudioRenderPlan {
  totalMs: number;
  sampleRate: number;
  voiceIntervals: DuckWindow[];
  tracks: PlannedAudioTrack[];
}

/**
 * Tile `[inMs .. sourceDurationMs]` cleanly across `[startMs .. startMs + durationMs]`.
 * Prevents arbitrary 17s or 30s truncation while capping non-looping tracks cleanly at source end.
 */
export function computeSegmentSlices(
  startMs: number,
  durationMs: number,
  inMs: number,
  sourceDurationMs: number,
  loop: boolean,
  speed = 1,
): AudioSegmentSlice[] {
  const safeSpeed = Math.max(0.1, Math.min(10, Number.isFinite(speed) ? speed : 1));
  const safeDur = Math.max(0, Math.round(durationMs));
  const safeSrcDur = Math.max(100, Math.round(sourceDurationMs));
  const safeIn = Math.max(0, Math.min(safeSrcDur - 50, Math.round(inMs)));
  if (safeDur <= 0) return [];

  const slices: AudioSegmentSlice[] = [];
  let cursorTimeline = Math.round(startMs);
  let remainingTimeline = safeDur;
  let curIn = safeIn;

  let guard = 0;
  while (remainingTimeline > 0 && guard < 512) {
    guard += 1;
    const availSrc = Math.max(50, safeSrcDur - curIn);
    const maxPlayableTimeline = Math.round(availSrc / safeSpeed);
    const takeTimeline = Math.min(remainingTimeline, maxPlayableTimeline);
    if (takeTimeline <= 0) break;

    slices.push({
      timelineStartMs: cursorTimeline,
      sourceOffsetMs: curIn,
      durationMs: takeTimeline,
    });

    cursorTimeline += takeTimeline;
    remainingTimeline -= takeTimeline;
    if (!loop) break;
    // Subsequent loops wrap cleanly from the trimmed start point (or 0 if full source)
    curIn = safeIn;
  }

  return slices;
}

/** Collect merged voice/dialogue time intervals that trigger music auto-ducking. */
export function collectVoiceDuckIntervals(project: StudioProject): DuckWindow[] {
  const audioTrackMuted = Boolean(project.tracks?.mutedTracks?.includes('audio'));
  if (audioTrackMuted) return [];
  const raw = project.audio
    .filter((t) => t.kind === 'voice' && !t.muted && t.volume > 0.02)
    .map((t) => ({ startMs: Math.max(0, t.startMs), endMs: Math.max(0, t.startMs + t.durationMs) }))
    .filter((w) => w.endMs > w.startMs)
    .sort((a, b) => a.startMs - b.startMs);

  const merged: DuckWindow[] = [];
  for (const w of raw) {
    const prev = merged[merged.length - 1];
    if (prev && w.startMs <= prev.endMs + 120) {
      prev.endMs = Math.max(prev.endMs, w.endMs);
    } else {
      merged.push({ ...w });
    }
  }
  return merged;
}

/** Return ducking attenuation factor (`0.32` during voiceover, `1` otherwise). */
export function evaluateDuckingFactor(
  track: Pick<AudioTrackModel, 'kind' | 'ducking'>,
  projectTimeMs: number,
  voiceIntervals: readonly DuckWindow[],
): number {
  if (!track.ducking || track.kind !== 'music' || voiceIntervals.length === 0) return 1;
  for (const iv of voiceIntervals) {
    if (projectTimeMs >= iv.startMs && projectTimeMs <= iv.endMs) return 0.32;
  }
  return 1;
}

/** Build a full deterministic mixdown plan covering `[0 .. totalMs]` across clips + audio tracks. */
export function buildAudioRenderPlan(
  project: StudioProject,
  timelineInput?: Timeline,
  overrideTotalMs?: number,
): AudioRenderPlan {
  const tl = timelineInput ?? buildTimeline(project);
  const totalMs = Math.max(100, Math.round(overrideTotalMs ?? tl.totalMs));
  const videoTrackMuted = Boolean(project.tracks?.mutedTracks?.includes('video'));
  const audioTrackMuted = Boolean(project.tracks?.mutedTracks?.includes('audio'));
  const voiceIntervals = collectVoiceDuckIntervals(project);
  const tracks: PlannedAudioTrack[] = [];

  if (!videoTrackMuted) {
    for (const w of tl.windows) {
      const c = w.clip;
      if (c.still || c.muted || c.volume <= 0 || !c.uri) continue;
      const srcSpan = Math.max(50, c.outMs - c.inMs);
      tracks.push({
        id: `clip:${c.id}`,
        kind: 'clip',
        uri: c.uri,
        startMs: w.startMs,
        durationMs: w.durationMs,
        inMs: c.inMs,
        sourceDurationMs: Math.max(c.sourceDurationMs, c.outMs),
        loop: false,
        speed: c.speed,
        pitch: c.preservePitch === false ? c.speed : 1,
        reverse: Boolean(c.reverse),
        ducking: false,
        voiceEffect: 'none',
        noiseReduction: 0,
        voiceIsolation: 0,
        fadeInMs: c.fadeInMs ?? 0,
        fadeOutMs: c.fadeOutMs ?? 0,
        volume: Math.max(0, Math.min(2, c.volume)),
        slices: [
          {
            timelineStartMs: Math.round(w.startMs),
            sourceOffsetMs: Math.round(c.inMs),
            durationMs: Math.round(Math.min(w.durationMs, srcSpan / Math.max(0.1, c.speed))),
          },
        ],
      });
    }
  }

  if (!audioTrackMuted) {
    for (const tr of project.audio) {
      if (tr.muted || tr.volume <= 0 || !tr.uri) continue;
      const clampedStart = Math.max(0, Math.round(tr.startMs));
      const remainingToTimelineEnd = Math.max(0, totalMs - clampedStart);
      if (remainingToTimelineEnd <= 0) continue;
      const effectiveDur = Math.min(Math.max(100, Math.round(tr.durationMs)), remainingToTimelineEnd);
      const srcDur = Math.max(500, Math.round(tr.sourceDurationMs || effectiveDur));
      const spd = Math.max(0.25, Math.min(4, tr.speed ?? 1));
      const slices = computeSegmentSlices(clampedStart, effectiveDur, tr.inMs ?? 0, srcDur, tr.loop, spd);
      if (!slices.length) continue;

      tracks.push({
        id: tr.id,
        kind: tr.kind,
        uri: tr.uri,
        startMs: clampedStart,
        durationMs: effectiveDur,
        inMs: Math.max(0, Math.round(tr.inMs ?? 0)),
        sourceDurationMs: srcDur,
        loop: tr.loop,
        speed: spd,
        pitch: Math.max(0.5, Math.min(2, tr.pitch ?? 1)),
        reverse: false,
        ducking: Boolean(tr.ducking),
        voiceEffect: tr.voiceEffect ?? 'none',
        noiseReduction: Math.max(0, Math.min(100, tr.noiseReduction ?? 0)),
        voiceIsolation: Math.max(0, Math.min(100, tr.voiceIsolation ?? 0)),
        fadeInMs: Math.max(0, tr.fadeInMs ?? 0),
        fadeOutMs: Math.max(0, tr.fadeOutMs ?? 0),
        volume: Math.max(0, Math.min(2, tr.volume)),
        slices,
      });
    }
  }

  return {
    totalMs,
    sampleRate: MIX_SAMPLE_RATE,
    voiceIntervals,
    tracks,
  };
}

/** Reverse an AudioBuffer in place into a fresh buffer when `clip.reverse` is active. */
function reverseAudioBuffer(ctx: BaseAudioContext, buf: AudioBuffer): AudioBuffer {
  const out = ctx.createBuffer(buf.numberOfChannels, buf.length, buf.sampleRate);
  for (let ch = 0; ch < buf.numberOfChannels; ch++) {
    const src = buf.getChannelData(ch);
    const dst = out.getChannelData(ch);
    for (let i = 0, n = src.length; i < n; i++) {
      dst[i] = src[n - 1 - i]!;
    }
  }
  return out;
}

/** Build a WebAudio filter/FX chain inside `OfflineAudioContext` for voice FX, NR & vocal isolation. */
function buildVoiceDspChain(
  ctx: OfflineAudioContext,
  track: PlannedAudioTrack,
  destination: AudioNode,
): AudioNode {
  let tail: AudioNode = destination;
  const connectBefore = (node: AudioNode) => {
    node.connect(tail);
    tail = node;
  };

  if (track.noiseReduction > 5) {
    const k = track.noiseReduction / 100;
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 75 + k * 95;
    hp.Q.value = 0.7;
    const hs = ctx.createBiquadFilter();
    hs.type = 'highshelf';
    hs.frequency.value = 7200;
    hs.gain.value = -2 - k * 7;
    connectBefore(hs);
    connectBefore(hp);
  }

  if (track.voiceIsolation > 5) {
    const k = track.voiceIsolation / 100;
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 180 + k * 90;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 5200 - k * 1400;
    const presence = ctx.createBiquadFilter();
    presence.type = 'peaking';
    presence.frequency.value = 2400;
    presence.gain.value = 2.5 + k * 3.5;
    connectBefore(presence);
    connectBefore(lp);
    connectBefore(hp);
  }

  switch (track.voiceEffect) {
    case 'warm': {
      const low = ctx.createBiquadFilter();
      low.type = 'lowshelf';
      low.frequency.value = 220;
      low.gain.value = 4.5;
      const high = ctx.createBiquadFilter();
      high.type = 'highshelf';
      high.frequency.value = 6000;
      high.gain.value = -2.5;
      connectBefore(high);
      connectBefore(low);
      break;
    }
    case 'bright': {
      const high = ctx.createBiquadFilter();
      high.type = 'highshelf';
      high.frequency.value = 3800;
      high.gain.value = 5.5;
      connectBefore(high);
      break;
    }
    case 'deep': {
      const low = ctx.createBiquadFilter();
      low.type = 'lowshelf';
      low.frequency.value = 180;
      low.gain.value = 6.5;
      const lp = ctx.createBiquadFilter();
      lp.type = 'lowpass';
      lp.frequency.value = 4200;
      connectBefore(lp);
      connectBefore(low);
      break;
    }
    case 'radio': {
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 1450;
      bp.Q.value = 1.1;
      const shaper = ctx.createWaveShaper();
      const curve = new Float32Array(256);
      for (let i = 0; i < 256; i++) {
        const x = (i * 2) / 256 - 1;
        curve[i] = Math.tanh(x * 2.2);
      }
      shaper.curve = curve;
      connectBefore(shaper);
      connectBefore(bp);
      break;
    }
    case 'megaphone': {
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 1750;
      bp.Q.value = 1.4;
      const boost = ctx.createBiquadFilter();
      boost.type = 'peaking';
      boost.frequency.value = 2100;
      boost.gain.value = 8;
      connectBefore(boost);
      connectBefore(bp);
      break;
    }
    case 'echo': {
      const dry = ctx.createGain();
      dry.gain.value = 1;
      const delay = ctx.createDelay(1.0);
      delay.delayTime.value = 0.21;
      const fb = ctx.createGain();
      fb.gain.value = 0.36;
      const wet = ctx.createGain();
      wet.gain.value = 0.45;
      dry.connect(tail);
      delay.connect(fb);
      fb.connect(delay);
      delay.connect(wet);
      wet.connect(tail);
      const bus = ctx.createGain();
      bus.connect(dry);
      bus.connect(delay);
      tail = bus;
      break;
    }
    case 'robot': {
      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.value = 980;
      bp.Q.value = 2.4;
      const modGain = ctx.createGain();
      modGain.gain.value = 0.65;
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.value = 48;
      const oscDepth = ctx.createGain();
      oscDepth.gain.value = 0.45;
      osc.connect(oscDepth);
      oscDepth.connect(modGain.gain);
      osc.start(0);
      connectBefore(modGain);
      connectBefore(bp);
      break;
    }
    case 'studio': {
      const hp = ctx.createBiquadFilter();
      hp.type = 'highpass';
      hp.frequency.value = 85;
      const warm = ctx.createBiquadFilter();
      warm.type = 'lowshelf';
      warm.frequency.value = 190;
      warm.gain.value = 2.5;
      const presence = ctx.createBiquadFilter();
      presence.type = 'peaking';
      presence.frequency.value = 3400;
      presence.gain.value = 3;
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -18;
      comp.ratio.value = 3.2;
      connectBefore(comp);
      connectBefore(presence);
      connectBefore(warm);
      connectBefore(hp);
      break;
    }
    default:
      break;
  }

  return tail;
}

/** Decode unique URIs once into AudioBuffers using an AudioContext decoder. */
async function decodeUniqueAudioBuffers(
  uris: string[],
  decoderCtx: BaseAudioContext,
): Promise<Map<string, AudioBuffer>> {
  const unique = Array.from(new Set(uris.filter(Boolean)));
  const out = new Map<string, AudioBuffer>();

  await Promise.all(
    unique.map(async (uri) => {
      try {
        const res = await fetch(uri);
        if (!res.ok) return;
        const arr = await res.arrayBuffer();
        if (!arr || arr.byteLength === 0) return;
        const decoded = await decoderCtx.decodeAudioData(arr.slice(0));
        out.set(uri, decoded);
      } catch {
        /* video/audio may have no audio stream or CORS block — omit cleanly */
      }
    }),
  );
  return out;
}

/**
 * Render the entire multi-track timeline audio deterministically into a stereo 48 kHz
 * `AudioBuffer` of exact duration `totalMs` using `OfflineAudioContext`.
 */
export async function renderProjectAudioOffline(
  project: StudioProject,
  timeline: Timeline,
  totalMs: number,
  extraClipBuffers?: Map<string, AudioBuffer>,
): Promise<AudioBuffer> {
  const plan = buildAudioRenderPlan(project, timeline, totalMs);
  const sampleRate = plan.sampleRate;
  const totalSamples = Math.max(1, Math.ceil((plan.totalMs / 1000) * sampleRate));
  const offline = new OfflineAudioContext(2, totalSamples, sampleRate);

  const master = offline.createGain();
  master.gain.value = 1;
  const limiter = offline.createDynamicsCompressor();
  limiter.threshold.value = -1.5;
  limiter.knee.value = 4;
  limiter.ratio.value = 8;
  master.connect(limiter);
  limiter.connect(offline.destination);

  const decodedMap = await decodeUniqueAudioBuffers(
    plan.tracks.map((t) => t.uri),
    offline,
  );
  if (extraClipBuffers) {
    for (const [k, v] of extraClipBuffers) decodedMap.set(k, v);
  }

  for (const planned of plan.tracks) {
    const rawBuf = decodedMap.get(planned.uri);
    if (!rawBuf || rawBuf.duration <= 0) continue;

    const realSrcDurMs = Math.round(rawBuf.duration * 1000);
    // Re-slice against actual decoded buffer length so short/long assets tile seamlessly without silence gaps!
    const exactSlices = computeSegmentSlices(
      planned.startMs,
      planned.durationMs,
      planned.inMs,
      realSrcDurMs,
      planned.loop,
      planned.speed,
    );
    if (!exactSlices.length) continue;

    const playBuf = planned.reverse ? reverseAudioBuffer(offline, rawBuf) : rawBuf;
    const pitchFactor =
      planned.voiceEffect === 'chipmunk'
        ? 1.38
        : planned.voiceEffect === 'deep'
          ? 0.84
          : planned.pitch;
    const effectiveRate = Math.max(0.25, Math.min(4, planned.speed * pitchFactor));

    const trackGain = offline.createGain();
    const dspEntry = buildVoiceDspChain(offline, planned, trackGain);
    trackGain.connect(master);

    // Sample track gain envelope every 40ms across active window for smooth fades + keyframes + ducking
    const rawModel =
      planned.kind === 'clip'
        ? ({
            id: planned.id,
            kind: 'voice',
            uri: planned.uri,
            label: '',
            startMs: planned.startMs,
            inMs: planned.inMs,
            sourceDurationMs: realSrcDurMs,
            durationMs: planned.durationMs,
            volume: planned.volume,
            fadeInMs: planned.fadeInMs,
            fadeOutMs: planned.fadeOutMs,
            loop: false,
          } as AudioTrackModel)
        : project.audio.find((a) => a.id === planned.id);

    if (rawModel) {
      const startSec = planned.startMs / 1000;
      const endMs = Math.min(plan.totalMs, planned.startMs + planned.durationMs);
      const stepMs = 40;
      trackGain.gain.setValueAtTime(0, 0);
      for (let ms = planned.startMs; ms <= endMs; ms += stepMs) {
        const vol = audioVolumeAt({ ...rawModel, loop: false, durationMs: planned.durationMs }, ms);
        const duck = evaluateDuckingFactor(rawModel, ms, plan.voiceIntervals);
        trackGain.gain.linearRampToValueAtTime(Math.max(0, Math.min(2, vol * duck)), ms / 1000);
      }
      // Ensure exact start & tail zeroing outside clip window
      if (startSec > 0.005) {
        trackGain.gain.setValueAtTime(0, Math.max(0, startSec - 0.004));
      }
      trackGain.gain.setValueAtTime(0, Math.min(plan.totalMs / 1000, endMs / 1000 + 0.004));
    } else {
      trackGain.gain.value = planned.volume;
    }

    for (const slice of exactSlices) {
      const whenSec = Math.max(0, slice.timelineStartMs / 1000);
      const offsetSec = Math.max(0, Math.min(rawBuf.duration - 0.01, slice.sourceOffsetMs / 1000));
      const durSec = Math.max(0.01, slice.durationMs / 1000);
      const srcNode = offline.createBufferSource();
      srcNode.buffer = playBuf;
      srcNode.playbackRate.value = effectiveRate;
      srcNode.connect(dspEntry);
      srcNode.start(whenSec, offsetSec, Math.min(durSec * effectiveRate, Math.max(0.01, rawBuf.duration - offsetSec)));
    }
  }

  return offline.startRendering();
}
