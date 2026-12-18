import { ArrayBufferTarget, Muxer } from 'mp4-muxer';
import type { OstTrack } from './api/ost';
import { pickSupportedVideoMimeType } from './videoFormat';

export type CutLut = 'original' | 'kdrama_warm' | 'seoul_noir' | 'vintage' | 'dreamy';
export type CutTransition = 'cut' | 'fade' | 'flash';
export type CutSpeed = 0.5 | 1 | 1.5 | 2;
export type CutSubtitleStyle = 'kdrama_yellow' | 'bold_white' | 'editorial';
export type CutAspect = '9:16' | '16:9';

export interface CutClip {
  id: string;
  kind: 'image' | 'video' | 'card';
  uri?: string;
  title?: string;
  accentColor?: string;
  trimStartSec: number;
  trimEndSec: number;
  speed: CutSpeed;
  filter: CutLut;
  transition: CutTransition;
}

export interface CutSubtitle {
  id: string;
  startSec: number;
  endSec: number;
  text: string;
  koSub?: string;
  style: CutSubtitleStyle;
}

export interface CutProject {
  clips: CutClip[];
  subtitles: CutSubtitle[];
  sound?: OstTrack | null;
  musicVolume: number;
  originalVolume: number;
  aspect: CutAspect;
}

export const CUT_LUTS: readonly { key: CutLut; label: string; cssFilter: string; tint?: string }[] = [
  { key: 'original', label: 'Original', cssFilter: 'none' },
  { key: 'kdrama_warm', label: 'K-Drama Warm', cssFilter: 'contrast(1.06) saturate(1.18) sepia(0.14)', tint: 'rgba(245, 158, 11, 0.08)' },
  { key: 'seoul_noir', label: 'Seoul Noir', cssFilter: 'contrast(1.25) saturate(0.45) brightness(0.9)', tint: 'rgba(15, 23, 42, 0.22)' },
  { key: 'vintage', label: 'Vintage 90s', cssFilter: 'contrast(0.95) saturate(0.88) sepia(0.28) brightness(1.02)', tint: 'rgba(180, 120, 80, 0.10)' },
  { key: 'dreamy', label: 'Soft Romance', cssFilter: 'brightness(1.07) contrast(0.96) saturate(1.12)', tint: 'rgba(244, 114, 182, 0.10)' },
] as const;

export const CUT_SPEEDS: readonly CutSpeed[] = [0.5, 1, 1.5, 2] as const;
export const CUT_TRANSITIONS: readonly { key: CutTransition; label: string }[] = [
  { key: 'cut', label: 'Hard Cut' },
  { key: 'fade', label: 'Crossfade' },
  { key: 'flash', label: 'Flash Beat' },
] as const;

export function getLutCanvasFilter(lut: CutLut): string {
  return CUT_LUTS.find((l) => l.key === lut)?.cssFilter ?? 'none';
}

export function effectiveClipDuration(clip: Pick<CutClip, 'trimStartSec' | 'trimEndSec' | 'speed'>): number {
  const span = Math.max(0.4, clip.trimEndSec - clip.trimStartSec);
  const spd = clip.speed > 0 ? clip.speed : 1;
  return Math.round((span / spd) * 100) / 100;
}

export function computeCutDuration(clips: CutClip[]): number {
  const sum = clips.reduce((acc, c) => acc + effectiveClipDuration(c), 0);
  return Math.round(sum * 100) / 100;
}

export interface ActiveClipSlice {
  clip: CutClip;
  index: number;
  startSec: number;
  endSec: number;
  localSec: number;
  progress: number;
}

export function getActiveClipAtTime(clips: CutClip[], timeSec: number): ActiveClipSlice | null {
  if (!clips.length) return null;
  const clampedTime = Math.max(0, timeSec);
  let cursor = 0;
  for (let i = 0; i < clips.length; i += 1) {
    const clip = clips[i]!;
    const dur = effectiveClipDuration(clip);
    const end = cursor + dur;
    if (clampedTime < end || i === clips.length - 1) {
      const localSec = Math.max(0, Math.min(dur, clampedTime - cursor));
      return {
        clip,
        index: i,
        startSec: cursor,
        endSec: end,
        localSec,
        progress: dur > 0 ? Math.min(1, localSec / dur) : 0,
      };
    }
    cursor = end;
  }
  return null;
}

export function getActiveSubtitleAtTime(subtitles: CutSubtitle[], timeSec: number): CutSubtitle | null {
  for (const s of subtitles) {
    if (timeSec >= s.startSec && timeSec <= s.endSec && s.text.trim()) {
      return s;
    }
  }
  return null;
}

export function splitClipAtOffset(clip: CutClip, timelineOffsetSec: number): [CutClip, CutClip] | null {
  const sourceOffset = timelineOffsetSec * clip.speed;
  const splitPoint = clip.trimStartSec + sourceOffset;
  if (splitPoint <= clip.trimStartSec + 0.35 || splitPoint >= clip.trimEndSec - 0.35) {
    return null;
  }
  const rounded = Math.round(splitPoint * 100) / 100;
  return [
    { ...clip, id: `${clip.id}_a`, trimEndSec: rounded },
    { ...clip, id: `${clip.id}_b`, trimStartSec: rounded },
  ];
}

export function moveClip(clips: CutClip[], index: number, delta: -1 | 1): CutClip[] {
  const target = index + delta;
  if (index < 0 || index >= clips.length || target < 0 || target >= clips.length) return clips;
  const next = [...clips];
  const [item] = next.splice(index, 1);
  if (!item) return clips;
  next.splice(target, 0, item);
  return next;
}

export function buildBeatCutTimeline(
  items: { uri?: string; kind?: 'image' | 'video' | 'card'; title?: string; accentColor?: string }[],
  opts?: {
    beatSec?: number;
    filter?: CutLut;
    transition?: CutTransition;
  },
): CutClip[] {
  const beatSec = Math.max(0.8, Math.min(6, opts?.beatSec ?? 2.2));
  const filter = opts?.filter ?? 'kdrama_warm';
  const transition = opts?.transition ?? 'flash';
  return items.map((item, idx) => ({
    id: `cut_${Date.now()}_${idx}`,
    kind: item.kind ?? (item.uri ? 'image' : 'card'),
    uri: item.uri,
    title: item.title,
    accentColor: item.accentColor,
    trimStartSec: 0,
    trimEndSec: beatSec,
    speed: 1,
    filter,
    transition: idx === 0 ? 'cut' : transition,
  }));
}

export interface HallyuCutExportResult {
  blob: Blob;
  url: string;
  ext: 'mp4' | 'webm';
  durationSec: number;
}

async function loadImageEl(uri: string): Promise<HTMLImageElement | null> {
  if (typeof Image === 'undefined') return null;
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    const timer = setTimeout(() => resolve(null), 5000);
    img.onload = () => {
      clearTimeout(timer);
      resolve(img);
    };
    img.onerror = () => {
      clearTimeout(timer);
      resolve(null);
    };
    img.src = uri;
  });
}

async function loadVideoEl(uri: string): Promise<HTMLVideoElement | null> {
  if (typeof document === 'undefined') return null;
  return new Promise((resolve) => {
    const vid = document.createElement('video');
    vid.crossOrigin = 'anonymous';
    vid.playsInline = true;
    vid.muted = true;
    vid.preload = 'auto';
    vid.src = uri;
    const timer = setTimeout(() => resolve(null), 8000);
    vid.addEventListener(
      'loadeddata',
      () => {
        clearTimeout(timer);
        resolve(vid);
      },
      { once: true },
    );
    vid.addEventListener(
      'error',
      () => {
        clearTimeout(timer);
        resolve(null);
      },
      { once: true },
    );
    vid.load();
  });
}

function drawCover(
  ctx: CanvasRenderingContext2D,
  source: CanvasImageSource,
  srcW: number,
  srcH: number,
  w: number,
  h: number,
): void {
  if (!srcW || !srcH) return;
  const sRatio = srcW / srcH;
  const dRatio = w / h;
  let sx = 0;
  let sy = 0;
  let sw = srcW;
  let sh = srcH;
  if (sRatio > dRatio) {
    sw = srcH * dRatio;
    sx = (srcW - sw) / 2;
  } else {
    sh = srcW / dRatio;
    sy = (srcH - sh) / 2;
  }
  ctx.drawImage(source, sx, sy, sw, sh, 0, 0, w, h);
}

export function drawCutSubtitleOnCanvas(
  ctx: CanvasRenderingContext2D,
  sub: CutSubtitle,
  canvasW: number,
  canvasH: number,
): void {
  const bottomY = canvasH - Math.round(canvasH * 0.14);
  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'bottom';

  const mainFont = sub.style === 'editorial' ? '700 32px Georgia, serif' : '800 34px system-ui, -apple-system, sans-serif';
  ctx.font = mainFont;
  ctx.lineJoin = 'round';
  ctx.lineWidth = 7;
  ctx.strokeStyle = 'rgba(0, 0, 0, 0.88)';
  ctx.fillStyle = sub.style === 'kdrama_yellow' ? '#FACC15' : '#FFFFFF';

  const maxW = canvasW - 72;
  const words = sub.text.trim().split(/\s+/);
  const lines: string[] = [];
  let line = '';
  for (const word of words) {
    const test = line ? `${line} ${word}` : word;
    if (ctx.measureText(test).width > maxW && line) {
      lines.push(line);
      line = word;
    } else {
      line = test;
    }
  }
  if (line) lines.push(line);

  lines.slice(0, 3).forEach((ln, idx) => {
    const y = bottomY - (lines.length - 1 - idx) * 42;
    ctx.strokeText(ln, canvasW / 2, y);
    ctx.fillText(ln, canvasW / 2, y);
  });

  if (sub.koSub?.trim()) {
    ctx.font = '600 22px system-ui, -apple-system, sans-serif';
    ctx.lineWidth = 5;
    ctx.fillStyle = '#F5F5F7';
    const koY = bottomY + 32;
    ctx.strokeText(sub.koSub.trim(), canvasW / 2, koY);
    ctx.fillText(sub.koSub.trim(), canvasW / 2, koY);
  }
  ctx.restore();
}

type VideoWithVfc = HTMLVideoElement & {
  requestVideoFrameCallback?: (cb: () => void) => number;
  cancelVideoFrameCallback?: (id: number) => void;
};

async function waitDecodedVideoFrame(video: HTMLVideoElement): Promise<void> {
  if (video.readyState < 2) return;
  const vfc = (video as VideoWithVfc).requestVideoFrameCallback;
  if (typeof vfc === 'function') {
    await new Promise<void>((resolve) => {
      let done = false;
      let cbId = 0;
      const finish = () => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        if (cbId && typeof (video as VideoWithVfc).cancelVideoFrameCallback === 'function') {
          try {
            (video as VideoWithVfc).cancelVideoFrameCallback!(cbId);
          } catch {
            /* ignore */
          }
        }
        resolve();
      };
      const timer = setTimeout(finish, 90);
      try {
        cbId = vfc.call(video, finish);
      } catch {
        clearTimeout(timer);
        resolve();
      }
    });
    return;
  }
  await new Promise<void>((resolve) => {
    if (typeof requestAnimationFrame === 'function') requestAnimationFrame(() => resolve());
    else setTimeout(resolve, 16);
  });
}

async function seekVideoPrecise(video: HTMLVideoElement, targetSec: number, forceWait = false): Promise<void> {
  if (!Number.isFinite(targetSec) || video.readyState < 1) return;
  const dur = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : targetSec + 1;
  const clamped = Math.max(0, Math.min(Math.max(0, dur - 0.02), targetSec));
  if (Math.abs(video.currentTime - clamped) <= 0.015) {
    if (forceWait) await waitDecodedVideoFrame(video);
    return;
  }
  await new Promise<void>((resolve) => {
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      video.removeEventListener('seeked', finish);
      resolve();
    };
    const timer = setTimeout(finish, 320);
    video.addEventListener('seeked', finish, { once: true });
    try {
      video.currentTime = clamped;
    } catch {
      finish();
    }
  });
  await waitDecodedVideoFrame(video);
}

async function renderCutAudioOffline(project: CutProject, totalSec: number): Promise<AudioBuffer | null> {
  const sampleRate = 48_000;
  const length = Math.max(sampleRate, Math.ceil(totalSec * sampleRate));
  const OfflineCtx =
    typeof OfflineAudioContext !== 'undefined'
      ? OfflineAudioContext
      : (window as unknown as { webkitOfflineAudioContext?: typeof OfflineAudioContext }).webkitOfflineAudioContext;
  if (!OfflineCtx) return null;

  const off = new OfflineCtx(2, length, sampleRate);
  if (project.sound?.previewUrl && project.musicVolume > 0) {
    try {
      const resp = await fetch(project.sound.previewUrl, { mode: 'cors' });
      if (resp.ok) {
        const raw = await resp.arrayBuffer();
        const decoded = await off.decodeAudioData(raw);
        const startOffset = Math.max(0, Math.min(Math.max(0, decoded.duration - 0.5), project.sound.trimStartSec ?? 0));
        const trimEnd = project.sound.trimEndSec && project.sound.trimEndSec > startOffset + 0.5
          ? Math.min(decoded.duration, project.sound.trimEndSec)
          : decoded.duration;
        const loopSpan = Math.max(0.5, trimEnd - startOffset);

        const src = off.createBufferSource();
        src.buffer = decoded;
        src.loop = totalSec > loopSpan;
        src.loopStart = startOffset;
        src.loopEnd = startOffset + loopSpan;
        const gain = off.createGain();
        gain.gain.value = Math.max(0, Math.min(1.5, project.musicVolume));
        src.connect(gain);
        gain.connect(off.destination);
        src.start(0, startOffset);
      }
    } catch {
      /* remote CORS rejection falls back to silent track in MP4 */
    }
  }
  return off.startRendering();
}

function paintCutFrame(
  ctx: CanvasRenderingContext2D,
  project: CutProject,
  elapsedSec: number,
  width: number,
  height: number,
  loadedImages: Map<string, HTMLImageElement>,
  loadedVideos: Map<string, HTMLVideoElement>,
) {
  ctx.fillStyle = '#070709';
  ctx.fillRect(0, 0, width, height);

  const active = getActiveClipAtTime(project.clips, elapsedSec);
  if (!active) return;

  const { clip, localSec } = active;
  ctx.save();
  ctx.filter = getLutCanvasFilter(clip.filter);

  if (clip.kind === 'image') {
    const img = loadedImages.get(clip.id);
    if (img) {
      const zoom = 1 + active.progress * 0.06;
      ctx.translate(width / 2, height / 2);
      ctx.scale(zoom, zoom);
      ctx.translate(-width / 2, -height / 2);
      drawCover(ctx, img, img.naturalWidth, img.naturalHeight, width, height);
    }
  } else if (clip.kind === 'video') {
    const vid = loadedVideos.get(clip.id);
    if (vid && vid.readyState >= 2) {
      drawCover(ctx, vid, vid.videoWidth || width, vid.videoHeight || height, width, height);
    }
  } else {
    const g = ctx.createLinearGradient(0, 0, width, height);
    g.addColorStop(0, clip.accentColor || '#2B0E1A');
    g.addColorStop(1, '#07070A');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, width, height);
    if (clip.title) {
      ctx.fillStyle = '#F5F5F7';
      ctx.font = '800 42px system-ui, -apple-system, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(clip.title, width / 2, height / 2, width - 80);
    }
  }
  ctx.restore();

  const lutTint = CUT_LUTS.find((l) => l.key === clip.filter)?.tint;
  if (lutTint) {
    ctx.fillStyle = lutTint;
    ctx.fillRect(0, 0, width, height);
  }

  if (clip.transition === 'fade' && localSec < 0.35) {
    ctx.fillStyle = `rgba(0,0,0,${Math.max(0, 1 - localSec / 0.35)})`;
    ctx.fillRect(0, 0, width, height);
  } else if (clip.transition === 'flash' && localSec < 0.22) {
    ctx.fillStyle = `rgba(255,255,255,${Math.max(0, 0.85 * (1 - localSec / 0.22))})`;
    ctx.fillRect(0, 0, width, height);
  }

  const sub = getActiveSubtitleAtTime(project.subtitles, elapsedSec);
  if (sub) {
    drawCutSubtitleOnCanvas(ctx, sub, width, height);
  }

  ctx.fillStyle = 'rgba(255,255,255,0.55)';
  ctx.font = '800 18px system-ui, -apple-system, sans-serif';
  ctx.textAlign = 'right';
  ctx.fillText('HALLYU CUT', width - 28, 42);
}

/**
 * Exports a complete multi-clip Hallyu Cut project on Web via WebCodecs MP4 (fast, frame-accurate)
 * with an automatic frame-verified MediaRecorder fallback.
 */
export async function exportHallyuCutWeb(
  project: CutProject,
  opts?: { onProgress?: (pct: number) => void; signal?: AbortSignal },
): Promise<HallyuCutExportResult> {
  if (typeof document === 'undefined') {
    throw new Error('Hallyu Cut video export requires a modern browser.');
  }
  const totalSec = computeCutDuration(project.clips);
  if (!project.clips.length || totalSec <= 0) {
    throw new Error('Add at least one clip to export.');
  }

  const width = project.aspect === '9:16' ? 720 : 1280;
  const height = project.aspect === '9:16' ? 1280 : 720;

  const loadedImages = new Map<string, HTMLImageElement>();
  const loadedVideos = new Map<string, HTMLVideoElement>();
  for (const clip of project.clips) {
    if (!clip.uri) continue;
    if (clip.kind === 'image') {
      const img = await loadImageEl(clip.uri);
      if (img) loadedImages.set(clip.id, img);
    } else if (clip.kind === 'video') {
      const vid = await loadVideoEl(clip.uri);
      if (vid) loadedVideos.set(clip.id, vid);
    }
  }

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('Canvas 2D unavailable.');

  const cleanupVideos = () => {
    for (const v of loadedVideos.values()) {
      v.pause();
      v.removeAttribute('src');
    }
  };

  // Fast, frame-accurate WebCodecs MP4 path
  const hasWebCodecs =
    typeof VideoEncoder !== 'undefined' &&
    typeof AudioEncoder !== 'undefined' &&
    typeof VideoFrame !== 'undefined' &&
    typeof AudioData !== 'undefined';

  if (hasWebCodecs) {
    let chosenVideo: string | null = null;
    for (const vc of ['avc1.4d002a', 'avc1.4d001f', 'avc1.42001f']) {
      try {
        const sup = await VideoEncoder.isConfigSupported({
          codec: vc,
          width,
          height,
          bitrate: 3_600_000,
          framerate: 30,
        });
        if (sup.supported) {
          chosenVideo = vc;
          break;
        }
      } catch {
        /* next */
      }
    }
    const audioBuf = await renderCutAudioOffline(project, totalSec).catch(() => null);
    let chosenAudio: string | null = null;
    if (audioBuf) {
      try {
        const aSup = await AudioEncoder.isConfigSupported({
          codec: 'mp4a.40.2',
          sampleRate: audioBuf.sampleRate,
          numberOfChannels: 2,
          bitrate: 128_000,
        });
        if (aSup.supported) chosenAudio = 'mp4a.40.2';
      } catch {
        /* ignore */
      }
    }

    if (chosenVideo && audioBuf && chosenAudio) {
      try {
        const fps = 30;
        const target = new ArrayBufferTarget();
        const muxer = new Muxer({
          target,
          video: { codec: 'avc', width, height },
          audio: { codec: 'aac', sampleRate: audioBuf.sampleRate, numberOfChannels: 2 },
          fastStart: 'in-memory',
        });

        let encodeErr: Error | null = null;
        const vEnc = new VideoEncoder({
          output: (chunk, meta) => muxer.addVideoChunk(chunk, meta),
          error: (e) => {
            encodeErr = e instanceof Error ? e : new Error(String(e));
          },
        });
        const aEnc = new AudioEncoder({
          output: (chunk, meta) => muxer.addAudioChunk(chunk, meta),
          error: (e) => {
            encodeErr = e instanceof Error ? e : new Error(String(e));
          },
        });

        vEnc.configure({ codec: chosenVideo, width, height, bitrate: 3_600_000, framerate: fps });
        aEnc.configure({ codec: chosenAudio, sampleRate: audioBuf.sampleRate, numberOfChannels: 2, bitrate: 128_000 });

        const ch0 = audioBuf.getChannelData(0);
        const ch1 = audioBuf.numberOfChannels > 1 ? audioBuf.getChannelData(1) : ch0;
        const chunkFrames = 1024;
        for (let off = 0; off < audioBuf.length; off += chunkFrames) {
          if (opts?.signal?.aborted) throw new Error('ABORTED');
          const frames = Math.min(chunkFrames, audioBuf.length - off);
          const planar = new Float32Array(frames * 2);
          planar.set(ch0.subarray(off, off + frames), 0);
          planar.set(ch1.subarray(off, off + frames), frames);
          const ad = new AudioData({
            format: 'f32-planar',
            sampleRate: audioBuf.sampleRate,
            numberOfFrames: frames,
            numberOfChannels: 2,
            timestamp: Math.round((off / audioBuf.sampleRate) * 1_000_000),
            data: planar,
          });
          aEnc.encode(ad);
          ad.close();
          if (aEnc.encodeQueueSize > 16) await new Promise<void>((r) => setTimeout(r, 4));
        }

        const frameCount = Math.max(1, Math.ceil(totalSec * fps));
        const durUs = Math.round(1_000_000 / fps);
        for (let i = 0; i < frameCount; i++) {
          if (opts?.signal?.aborted) {
            vEnc.close();
            aEnc.close();
            throw new Error('ABORTED');
          }
          if (encodeErr) throw encodeErr;
          const elapsedSec = Math.min(totalSec, i / fps);
          const active = getActiveClipAtTime(project.clips, elapsedSec);
          if (active?.clip.kind === 'video') {
            const vid = loadedVideos.get(active.clip.id);
            if (vid) {
              const targetTime = active.clip.trimStartSec + active.localSec * active.clip.speed;
              await seekVideoPrecise(vid, targetTime, i === 0);
            }
          }
          paintCutFrame(ctx, project, elapsedSec, width, height, loadedImages, loadedVideos);
          const vf = new VideoFrame(canvas, { timestamp: i * durUs, duration: durUs });
          vEnc.encode(vf, { keyFrame: i === 0 || i % (fps * 2) === 0 });
          vf.close();
          if (i % 4 === 0 || vEnc.encodeQueueSize > 8) {
            opts?.onProgress?.(Math.min(96, Math.max(3, Math.round(((i + 1) / frameCount) * 95))));
            await new Promise<void>((r) => setTimeout(r, vEnc.encodeQueueSize > 8 ? 8 : 0));
          }
        }

        await vEnc.flush();
        await aEnc.flush();
        vEnc.close();
        aEnc.close();
        if (encodeErr) throw encodeErr;
        muxer.finalize();

        const blob = new Blob([target.buffer], { type: 'video/mp4' });
        if (blob.size > 0) {
          opts?.onProgress?.(100);
          cleanupVideos();
          return { blob, url: URL.createObjectURL(blob), ext: 'mp4', durationSec: totalSec };
        }
      } catch (err) {
        if (err instanceof Error && err.message === 'ABORTED') {
          cleanupVideos();
          throw err;
        }
        // Fall back to MediaRecorder seamlessly
      }
    }
  }

  if (typeof MediaRecorder === 'undefined') {
    cleanupVideos();
    throw new Error('Hallyu Cut video export requires WebCodecs or MediaRecorder.');
  }

  const format = pickSupportedVideoMimeType();
  const canvasStream = canvas.captureStream(30);
  const tracks: MediaStreamTrack[] = [...canvasStream.getVideoTracks()];

  let audioCtx: AudioContext | null = null;
  let musicEl: HTMLAudioElement | null = null;

  if (project.sound?.previewUrl && project.musicVolume > 0) {
    try {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        musicEl = new window.Audio(project.sound.previewUrl);
        musicEl.crossOrigin = 'anonymous';
        musicEl.currentTime = project.sound.trimStartSec ?? 0;
        musicEl.volume = Math.max(0, Math.min(1, project.musicVolume));
        audioCtx = new AudioCtx();
        const src = audioCtx.createMediaElementSource(musicEl);
        const gain = audioCtx.createGain();
        gain.gain.value = Math.max(0, Math.min(1, project.musicVolume));
        const dest = audioCtx.createMediaStreamDestination();
        src.connect(gain);
        gain.connect(dest);
        for (const t of dest.stream.getAudioTracks()) tracks.push(t);
        await musicEl.play().catch(() => {});
      }
    } catch {
      // Proceed silently if remote audio refuses CORS routing
    }
  }

  const combined = new MediaStream(tracks);
  const chunks: BlobPart[] = [];
  const recorder = new MediaRecorder(combined, {
    mimeType: format.mimeType,
    videoBitsPerSecond: 3_500_000,
  });
  recorder.ondataavailable = (e) => {
    if (e.data && e.data.size > 0) chunks.push(e.data);
  };

  let activeVideoId: string | null = null;
  const syncLiveVideosAt = (elapsedSec: number) => {
    const active = getActiveClipAtTime(project.clips, elapsedSec);
    for (const [id, vid] of loadedVideos) {
      if (active?.clip.id === id && active.clip.kind === 'video') {
        const expected = active.clip.trimStartSec + active.localSec * active.clip.speed;
        if (activeVideoId !== id || vid.paused) {
          try {
            if (Math.abs(vid.currentTime - expected) > 0.25) vid.currentTime = expected;
            vid.playbackRate = Math.max(0.25, Math.min(4, active.clip.speed));
            void vid.play().catch(() => {});
          } catch {
            /* ignore */
          }
          activeVideoId = id;
        } else if (Math.abs(vid.currentTime - expected) > 0.4) {
          try {
            vid.currentTime = expected;
          } catch {
            /* ignore */
          }
        }
      } else if (!vid.paused) {
        vid.pause();
      }
    }
  };

  const cleanup = () => {
    if (musicEl) {
      musicEl.pause();
      musicEl.src = '';
    }
    if (audioCtx) {
      void audioCtx.close().catch(() => {});
    }
    cleanupVideos();
  };

  try {
    // Pre-seek initial clip at t=0 before recording begins so frame 0 is crisp.
    const firstActive = getActiveClipAtTime(project.clips, 0);
    if (firstActive?.clip.kind === 'video') {
      const vid = loadedVideos.get(firstActive.clip.id);
      if (vid) await seekVideoPrecise(vid, firstActive.clip.trimStartSec, true);
    }
    paintCutFrame(ctx, project, 0, width, height, loadedImages, loadedVideos);

    const done = new Promise<Blob>((resolve, reject) => {
      recorder.onstop = () => resolve(new Blob(chunks, { type: format.mimeType }));
      recorder.onerror = () => reject(new Error('Could not record Hallyu Cut video.'));
    });

    recorder.start(200);
    const started = performance.now();

    await new Promise<void>((resolve, reject) => {
      const step = () => {
        if (opts?.signal?.aborted) {
          if (recorder.state !== 'inactive') recorder.stop();
          reject(new Error('ABORTED'));
          return;
        }
        const elapsed = (performance.now() - started) / 1000;
        syncLiveVideosAt(elapsed);
        paintCutFrame(ctx, project, elapsed, width, height, loadedImages, loadedVideos);
        opts?.onProgress?.(Math.min(99, Math.max(2, Math.round((elapsed / totalSec) * 100))));
        if (elapsed >= totalSec) {
          if (recorder.state !== 'inactive') recorder.stop();
          resolve();
          return;
        }
        requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    });

    const blob = await done;
    opts?.onProgress?.(100);
    const url = URL.createObjectURL(blob);
    return { blob, url, ext: format.ext, durationSec: totalSec };
  } finally {
    cleanup();
  }
}
