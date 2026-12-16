import type { OstTrack } from './api/ost';
import { pickSupportedVideoMimeType } from './videoCardExport';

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

/**
 * Exports a complete multi-clip Hallyu Cut project on Web via Canvas + MediaRecorder + Web Audio mix.
 */
export async function exportHallyuCutWeb(
  project: CutProject,
  opts?: { onProgress?: (pct: number) => void; signal?: AbortSignal },
): Promise<HallyuCutExportResult> {
  if (typeof document === 'undefined' || typeof MediaRecorder === 'undefined') {
    throw new Error('Hallyu Cut video export requires a modern browser.');
  }
  const totalSec = computeCutDuration(project.clips);
  if (!project.clips.length || totalSec <= 0) {
    throw new Error('Add at least one clip to export.');
  }

  const width = project.aspect === '9:16' ? 720 : 1280;
  const height = project.aspect === '9:16' ? 1280 : 720;
  const format = pickSupportedVideoMimeType();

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
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D unavailable.');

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

  const renderAt = (elapsedSec: number) => {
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
        // Gentle Ken Burns slow push-in
        const zoom = 1 + active.progress * 0.06;
        ctx.translate(width / 2, height / 2);
        ctx.scale(zoom, zoom);
        ctx.translate(-width / 2, -height / 2);
        drawCover(ctx, img, img.naturalWidth, img.naturalHeight, width, height);
      }
    } else if (clip.kind === 'video') {
      const vid = loadedVideos.get(clip.id);
      if (vid) {
        const target = clip.trimStartSec + localSec * clip.speed;
        if (Math.abs(vid.currentTime - target) > 0.25) {
          vid.currentTime = target;
        }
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

    // Transitions on clip entry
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

    // Subtle Hallyu Cut corner stamp
    ctx.fillStyle = 'rgba(255,255,255,0.55)';
    ctx.font = '800 18px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'right';
    ctx.fillText('HALLYU CUT', width - 28, 42);
  };

  const cleanup = () => {
    if (musicEl) {
      musicEl.pause();
      musicEl.src = '';
    }
    if (audioCtx) {
      void audioCtx.close().catch(() => {});
    }
    for (const v of loadedVideos.values()) {
      v.pause();
      v.removeAttribute('src');
    }
  };

  try {
    renderAt(0);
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
        renderAt(elapsed);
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
