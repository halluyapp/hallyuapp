/**
 * X-style Branded Video Card Exporter.
 *
 * Renders a video post inside the exact Hallyu branded card format (theme gradient, author
 * header, bold title, full un-truncated post body, playing video frame with preserved audio,
 * optional OST / drama strip, timestamp, engagement stats, and HALLYU watermark) and exports
 * a downloadable `.mp4` or `.webm` video file on Web.
 */
import { ArrayBufferTarget, Muxer } from 'mp4-muxer';
import { clampTrimWindow, formatTrackDuration, type OstTrack } from './api/ost';
import { computeAudioPlaybackPlan, type AudioPlaybackPlan } from './audioPlaybackPlan';
import type { Post } from './model';
import { videoUrl } from './video';

export { computeAudioPlaybackPlan, type AudioPlaybackPlan };

export interface VideoCardThemePalette {
  gradient: readonly [string, string, string];
  canvasBg: string;
  textPrimary: string;
  textSecondary: string;
  textTertiary: string;
  surface: string;
  border: string;
  accent: string;
  warm: string;
}

export interface VideoCardPayload {
  videoUri: string;
  posterUri?: string | null;
  authorName: string;
  authorHandle: string;
  authorAvatarUrl?: string | null;
  verified?: boolean;
  rating?: number | null;
  heading?: string | null;
  body?: string | null;
  ostLabel?: string | null;
  dramaLabel?: string | null;
  dateLabel: string;
  statsLabel?: string | null;
  filenameStem: string;
  theme: VideoCardThemePalette;
  /** Cap export length (seconds) to keep browser memory safe; defaults to 90s. */
  maxDurationSec?: number;
  onProgress?: (pct: number) => void;
  signal?: AbortSignal;
}

export interface SupportedVideoFormat {
  mimeType: string;
  ext: 'mp4' | 'webm';
}

export interface VideoCardLayout {
  width: number;
  height: number;
  pad: number;
  headerY: number;
  headingLines: string[];
  headingY: number;
  bodyLines: string[];
  bodyY: number;
  bodyLineHeight: number;
  bodyFontSize: number;
  videoRect: { x: number; y: number; w: number; h: number };
  metaStartY: number;
  footerY: number;
}

const MIME_CANDIDATES: { mimeType: string; ext: 'mp4' | 'webm' }[] = [
  { mimeType: 'video/mp4;codecs=avc1.42E01E,mp4a.40.2', ext: 'mp4' },
  { mimeType: 'video/mp4;codecs=avc1.42E01E', ext: 'mp4' },
  { mimeType: 'video/mp4', ext: 'mp4' },
  { mimeType: 'video/webm;codecs=vp9,opus', ext: 'webm' },
  { mimeType: 'video/webm;codecs=vp8,opus', ext: 'webm' },
  { mimeType: 'video/webm', ext: 'webm' },
];

/**
 * Picks the highest-compatibility MediaRecorder MIME type supported by the current browser,
 * preferring MP4 when available and falling back cleanly to WebM (VP9/VP8 + Opus).
 */
export function pickSupportedVideoMimeType(
  isTypeSupported?: (mime: string) => boolean,
): SupportedVideoFormat {
  const check =
    isTypeSupported ??
    ((mime: string) =>
      typeof MediaRecorder !== 'undefined' && typeof MediaRecorder.isTypeSupported === 'function'
        ? MediaRecorder.isTypeSupported(mime)
        : false);
  for (const candidate of MIME_CANDIDATES) {
    try {
      if (check(candidate.mimeType)) return candidate;
    } catch {
      // Try next candidate
    }
  }
  return { mimeType: 'video/webm', ext: 'webm' };
}

/**
 * Resolves a playable video URI from a Post record, or returns null when the post has no video.
 */
export function resolvePostVideoUri(post: Pick<Post, 'video'>): string | null {
  const raw = post.video?.url?.trim();
  if (!raw) return null;
  if (/^(https?:|blob:|file:|data:|content:)/i.test(raw)) return raw;
  const resolved = videoUrl(raw);
  return resolved ? resolved : null;
}

/**
 * Builds a clean, filesystem-safe export filename (e.g. `hallyu-mina-abc12345.mp4`).
 */
export function buildExportFilename(
  handle: string | undefined | null,
  postId: string,
  ext: 'png' | 'mp4' | 'webm',
): string {
  const safeHandle = (handle ?? 'post').toLowerCase().replace(/[^a-z0-9_-]/g, '') || 'post';
  const safeId = postId.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 8) || 'clip';
  return `hallyu-${safeHandle}-${safeId}.${ext}`;
}

/**
 * Wraps prose into deterministic lines without truncating long posts. Preserves paragraph breaks.
 */
export function wrapCanvasLines(text: string, maxCharsPerLine: number): string[] {
  const clean = text.replace(/\r\n/g, '\n').trim();
  if (!clean) return [];
  const limit = Math.max(12, Math.floor(maxCharsPerLine));
  const lines: string[] = [];

  for (const paragraph of clean.split('\n')) {
    const trimmed = paragraph.trim();
    if (!trimmed) {
      if (lines.length > 0 && lines[lines.length - 1] !== '') lines.push('');
      continue;
    }
    const words = trimmed.split(/\s+/);
    let current = '';
    for (const word of words) {
      if (word.length > limit) {
        if (current) {
          lines.push(current);
          current = '';
        }
        for (let i = 0; i < word.length; i += limit) {
          lines.push(word.slice(i, i + limit));
        }
        continue;
      }
      const next = current ? `${current} ${word}` : word;
      if (next.length > limit) {
        if (current) lines.push(current);
        current = word;
      } else {
        current = next;
      }
    }
    if (current) lines.push(current);
  }
  return lines;
}

/** Ensures even pixel dimensions (required by H.264 / VP9 video encoders). */
export function toEvenDimension(value: number, min = 320): number {
  const clamped = Math.max(min, Math.round(value));
  return clamped % 2 === 0 ? clamped : clamped + 1;
}

/**
 * Computes exact pixel geometry for the branded Hallyu video card so the full post text,
 * video viewport, optional OST/drama badges, and footer never clip or overlap.
 */
export function computeVideoCardLayout(input: {
  width?: number;
  heading?: string | null;
  body?: string | null;
  videoAspectRatio?: number;
  hasOst?: boolean;
  hasDrama?: boolean;
}): VideoCardLayout {
  const width = toEvenDimension(input.width ?? 720, 480);
  const pad = 44;
  const contentWidth = width - pad * 2;
  const headerY = pad;
  let y = headerY + 74;

  const heading = (input.heading ?? '').trim();
  const headingLines = heading ? wrapCanvasLines(heading, Math.floor(contentWidth / 15.5)) : [];
  const headingY = y;
  if (headingLines.length > 0) {
    y += headingLines.length * 34 + 14;
  }

  const body = (input.body ?? '').trim();
  const isLong = body.length > 500;
  const bodyFontSize = isLong ? 20 : 23;
  const bodyLineHeight = isLong ? 30 : 34;
  const charsPerLine = Math.floor(contentWidth / (bodyFontSize * 0.56));
  const bodyLines = body ? wrapCanvasLines(body, charsPerLine) : [];
  const bodyY = y;
  if (bodyLines.length > 0) {
    y += bodyLines.length * bodyLineHeight + 22;
  }

  // Video box: preserve natural aspect ratio bounded cleanly between 9:16 portrait and 16:9 wide.
  const rawRatio =
    input.videoAspectRatio && Number.isFinite(input.videoAspectRatio) && input.videoAspectRatio > 0
      ? input.videoAspectRatio
      : 16 / 9;
  const clampedRatio = Math.min(16 / 9, Math.max(9 / 16, rawRatio));
  const videoW = contentWidth;
  const videoH = Math.min(Math.round(videoW / clampedRatio), Math.round(width * 1.12));
  const videoRect = { x: pad, y, w: videoW, h: videoH };
  y += videoH + 20;

  const metaStartY = y;
  if (input.hasOst) y += 56;
  if (input.hasDrama) y += 56;

  const footerY = y + 10;
  const totalHeight = toEvenDimension(footerY + 62 + pad, 540);

  return {
    width,
    height: totalHeight,
    pad,
    headerY,
    headingLines,
    headingY,
    bodyLines,
    bodyY,
    bodyLineHeight,
    bodyFontSize,
    videoRect,
    metaStartY,
    footerY,
  };
}

function drawRoundedRectPath(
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

function loadCorsImage(url: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    if (!url || typeof Image === 'undefined') {
      resolve(null);
      return;
    }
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
    img.src = url;
  });
}

function drawCoverImage(
  ctx: CanvasRenderingContext2D,
  source: CanvasImageSource,
  srcW: number,
  srcH: number,
  dx: number,
  dy: number,
  dw: number,
  dh: number,
): void {
  if (!srcW || !srcH) return;
  const srcRatio = srcW / srcH;
  const dstRatio = dw / dh;
  let sx = 0;
  let sy = 0;
  let sw = srcW;
  let sh = srcH;
  if (srcRatio > dstRatio) {
    sw = srcH * dstRatio;
    sx = (srcW - sw) / 2;
  } else {
    sh = srcW / dstRatio;
    sy = (srcH - sh) / 2;
  }
  ctx.drawImage(source, sx, sy, sw, sh, dx, dy, dw, dh);
}

function triggerBrowserDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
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

async function seekVideoReady(video: HTMLVideoElement, targetSec: number, forceWait = false): Promise<void> {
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

export interface VideoExportResult {
  mode: 'branded_video' | 'direct_video';
  ext: 'mp4' | 'webm';
}

/**
 * Renders the post's live video inside the branded Hallyu card using Canvas + MediaRecorder
 * (preserving the video's audio track) and triggers a browser file download.
 *
 * If a third-party video host blocks CORS canvas compositing, gracefully falls back to
 * downloading the raw video directly so the user is never stuck.
 */
export async function exportBrandedPostVideoWeb(
  payload: VideoCardPayload,
): Promise<VideoExportResult> {
  if (typeof document === 'undefined' || typeof MediaRecorder === 'undefined') {
    throw new Error('Video card export requires a modern browser.');
  }

  const format = pickSupportedVideoMimeType();
  const maxDur = Math.max(5, Math.min(300, payload.maxDurationSec ?? 90));
  const video = document.createElement('video');
  video.crossOrigin = 'anonymous';
  video.playsInline = true;
  video.preload = 'auto';
  video.muted = false;
  video.volume = 1;
  video.src = payload.videoUri;

  let audioCtx: AudioContext | null = null;
  let rafId: number | null = null;
  let recorder: MediaRecorder | null = null;

  const cleanup = () => {
    if (rafId !== null) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
    try {
      video.pause();
      video.removeAttribute('src');
      video.load();
    } catch {
      // ignore
    }
    if (audioCtx) {
      void audioCtx.close().catch(() => {});
      audioCtx = null;
    }
  };

  try {
    // 1. Load metadata & first playable frame
    await new Promise<void>((resolve, reject) => {
      const timeout = setTimeout(() => reject(new Error('Video took too long to load.')), 15_000);
      const onReady = () => {
        clearTimeout(timeout);
        resolve();
      };
      const onError = () => {
        clearTimeout(timeout);
        reject(new Error('CORS_OR_DECODE'));
      };
      video.addEventListener('loadeddata', onReady, { once: true });
      video.addEventListener('error', onError, { once: true });
      payload.signal?.addEventListener(
        'abort',
        () => {
          clearTimeout(timeout);
          reject(new Error('ABORTED'));
        },
        { once: true },
      );
      video.load();
    });

    if (payload.signal?.aborted) throw new Error('ABORTED');

    const natW = video.videoWidth || 1280;
    const natH = video.videoHeight || 720;
    const duration =
      Number.isFinite(video.duration) && video.duration > 0
        ? Math.min(video.duration, maxDur)
        : 15;

    const layout = computeVideoCardLayout({
      width: 720,
      heading: payload.heading,
      body: payload.body,
      videoAspectRatio: natW / natH,
      hasOst: Boolean(payload.ostLabel),
      hasDrama: Boolean(payload.dramaLabel),
    });

    const canvas = document.createElement('canvas');
    canvas.width = layout.width;
    canvas.height = layout.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Could not initialize video renderer.');

    // Verify the video frame can be drawn without tainting the canvas (CORS probe)
    try {
      ctx.drawImage(video, 0, 0, 8, 8);
      ctx.getImageData(0, 0, 1, 1);
    } catch {
      throw new Error('CORS_OR_DECODE');
    }

    const avatarImg = payload.authorAvatarUrl
      ? await loadCorsImage(payload.authorAvatarUrl)
      : null;

    // 2. Pre-paint static branded card template onto an offscreen canvas so every video frame is fast
    const staticBg = document.createElement('canvas');
    staticBg.width = layout.width;
    staticBg.height = layout.height;
    const bgCtx = staticBg.getContext('2d')!;
    const { theme } = payload;

    const grad = bgCtx.createLinearGradient(0, 0, layout.width, layout.height);
    grad.addColorStop(0, theme.gradient[0]);
    grad.addColorStop(0.5, theme.gradient[1]);
    grad.addColorStop(1, theme.gradient[2]);
    bgCtx.fillStyle = grad;
    bgCtx.fillRect(0, 0, layout.width, layout.height);

    // Subtle outer border
    bgCtx.strokeStyle = theme.border;
    bgCtx.lineWidth = 2;
    drawRoundedRectPath(bgCtx, 1, 1, layout.width - 2, layout.height - 2, 24);
    bgCtx.stroke();

    // Author avatar
    const avSize = 54;
    const avX = layout.pad;
    const avY = layout.headerY;
    bgCtx.save();
    bgCtx.beginPath();
    bgCtx.arc(avX + avSize / 2, avY + avSize / 2, avSize / 2, 0, Math.PI * 2);
    bgCtx.closePath();
    bgCtx.clip();
    if (avatarImg) {
      drawCoverImage(bgCtx, avatarImg, avatarImg.naturalWidth, avatarImg.naturalHeight, avX, avY, avSize, avSize);
    } else {
      bgCtx.fillStyle = theme.surface;
      bgCtx.fillRect(avX, avY, avSize, avSize);
      bgCtx.fillStyle = theme.textPrimary;
      bgCtx.font = '700 22px system-ui, -apple-system, sans-serif';
      bgCtx.textAlign = 'center';
      bgCtx.textBaseline = 'middle';
      bgCtx.fillText((payload.authorName[0] || 'H').toUpperCase(), avX + avSize / 2, avY + avSize / 2);
      bgCtx.textAlign = 'left';
      bgCtx.textBaseline = 'alphabetic';
    }
    bgCtx.restore();

    // Author name + handle
    const textX = avX + avSize + 16;
    bgCtx.fillStyle = theme.textPrimary;
    bgCtx.font = '700 22px system-ui, -apple-system, sans-serif';
    const nameText = payload.verified ? `${payload.authorName} ✓` : payload.authorName;
    bgCtx.fillText(nameText, textX, avY + 24);

    bgCtx.fillStyle = theme.textTertiary;
    bgCtx.font = '500 17px system-ui, -apple-system, sans-serif';
    bgCtx.fillText(`@${payload.authorHandle}`, textX, avY + 48);

    // Optional rating badge on top right
    if (payload.rating && Number.isFinite(payload.rating)) {
      const rateStr = `★ ${payload.rating.toFixed(1)}/10`;
      bgCtx.font = '700 18px system-ui, -apple-system, sans-serif';
      bgCtx.fillStyle = theme.warm;
      bgCtx.textAlign = 'right';
      bgCtx.fillText(rateStr, layout.width - layout.pad, avY + 34);
      bgCtx.textAlign = 'left';
    }

    // Heading
    if (layout.headingLines.length > 0) {
      bgCtx.fillStyle = theme.textPrimary;
      bgCtx.font = '700 26px system-ui, -apple-system, sans-serif';
      layout.headingLines.forEach((line, idx) => {
        bgCtx.fillText(line, layout.pad, layout.headingY + 24 + idx * 34);
      });
    }

    // Full un-truncated post body
    if (layout.bodyLines.length > 0) {
      bgCtx.fillStyle = theme.textPrimary;
      bgCtx.font = `500 ${layout.bodyFontSize}px system-ui, -apple-system, sans-serif`;
      layout.bodyLines.forEach((line, idx) => {
        if (!line) return;
        bgCtx.fillText(line, layout.pad, layout.bodyY + layout.bodyFontSize + idx * layout.bodyLineHeight);
      });
    }

    // Optional OST & Drama chips below video
    let metaY = layout.metaStartY;
    const drawMetaStrip = (label: string, icon: string) => {
      bgCtx.fillStyle = theme.surface;
      bgCtx.strokeStyle = theme.border;
      bgCtx.lineWidth = 1;
      drawRoundedRectPath(bgCtx, layout.pad, metaY, layout.width - layout.pad * 2, 44, 12);
      bgCtx.fill();
      bgCtx.stroke();
      bgCtx.fillStyle = theme.textPrimary;
      bgCtx.font = '600 16px system-ui, -apple-system, sans-serif';
      bgCtx.fillText(`${icon}  ${label}`, layout.pad + 16, metaY + 28, layout.width - layout.pad * 2 - 32);
      metaY += 56;
    };
    if (payload.ostLabel) drawMetaStrip(payload.ostLabel, '♪');
    if (payload.dramaLabel) drawMetaStrip(payload.dramaLabel, '🎬');

    // Footer divider
    bgCtx.strokeStyle = theme.border;
    bgCtx.lineWidth = 1;
    bgCtx.beginPath();
    bgCtx.moveTo(layout.pad, layout.footerY);
    bgCtx.lineTo(layout.width - layout.pad, layout.footerY);
    bgCtx.stroke();

    // Footer date + stats
    bgCtx.fillStyle = theme.textTertiary;
    bgCtx.font = '500 15px system-ui, -apple-system, sans-serif';
    bgCtx.fillText(payload.dateLabel, layout.pad, layout.footerY + 28);
    if (payload.statsLabel) {
      bgCtx.fillStyle = theme.textSecondary;
      bgCtx.font = '600 15px system-ui, -apple-system, sans-serif';
      bgCtx.fillText(payload.statsLabel, layout.pad, layout.footerY + 50);
    }

    // HALLYU watermark + crimson accent dot
    bgCtx.fillStyle = theme.textPrimary;
    bgCtx.font = '800 18px system-ui, -apple-system, sans-serif';
    bgCtx.textAlign = 'right';
    bgCtx.fillText('HALLYU', layout.width - layout.pad - 14, layout.footerY + 34);
    bgCtx.textAlign = 'left';
    bgCtx.fillStyle = theme.accent;
    bgCtx.beginPath();
    bgCtx.arc(layout.width - layout.pad - 4, layout.footerY + 28, 4.5, 0, Math.PI * 2);
    bgCtx.fill();

    // Try fast hardware-accelerated WebCodecs MP4 pipeline first (eliminates blank/skipped frames & 1x wait)
    const hasWebCodecs =
      typeof VideoEncoder !== 'undefined' &&
      typeof AudioEncoder !== 'undefined' &&
      typeof VideoFrame !== 'undefined' &&
      typeof AudioData !== 'undefined';

    if (hasWebCodecs) {
      try {
        const fps = 30;
        let chosenVideo: string | null = null;
        for (const vc of ['avc1.4d002a', 'avc1.4d001f', 'avc1.42001f']) {
          const sup = await VideoEncoder.isConfigSupported({
            codec: vc,
            width: layout.width,
            height: layout.height,
            bitrate: 3_600_000,
            framerate: fps,
          }).catch(() => ({ supported: false }));
          if (sup.supported) {
            chosenVideo = vc;
            break;
          }
        }

        const OfflineCtx =
          typeof OfflineAudioContext !== 'undefined'
            ? OfflineAudioContext
            : (window as unknown as { webkitOfflineAudioContext?: typeof OfflineAudioContext }).webkitOfflineAudioContext;

        if (chosenVideo && OfflineCtx) {
          const sampleRate = 48_000;
          let audioBuf: AudioBuffer | null = null;
          try {
            const resp = await fetch(payload.videoUri, { mode: 'cors', signal: payload.signal });
            if (resp.ok) {
              const raw = await resp.arrayBuffer();
              const tmpCtx = new OfflineCtx(2, Math.max(sampleRate, Math.ceil(duration * sampleRate)), sampleRate);
              const decoded = await tmpCtx.decodeAudioData(raw).catch(() => null);
              if (decoded) {
                const off = new OfflineCtx(2, Math.max(sampleRate, Math.ceil(duration * sampleRate)), sampleRate);
                const src = off.createBufferSource();
                src.buffer = decoded;
                src.connect(off.destination);
                src.start(0);
                audioBuf = await off.startRendering();
              } else {
                audioBuf = await tmpCtx.startRendering();
              }
            }
          } catch {
            audioBuf = null;
          }

          if (audioBuf) {
            const aSup = await AudioEncoder.isConfigSupported({
              codec: 'mp4a.40.2',
              sampleRate: audioBuf.sampleRate,
              numberOfChannels: 2,
              bitrate: 128_000,
            }).catch(() => ({ supported: false }));

            if (aSup.supported) {
              const target = new ArrayBufferTarget();
              const muxer = new Muxer({
                target,
                video: { codec: 'avc', width: layout.width, height: layout.height },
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

              vEnc.configure({
                codec: chosenVideo,
                width: layout.width,
                height: layout.height,
                bitrate: 3_600_000,
                framerate: fps,
              });
              aEnc.configure({
                codec: 'mp4a.40.2',
                sampleRate: audioBuf.sampleRate,
                numberOfChannels: 2,
                bitrate: 128_000,
              });

              const ch0 = audioBuf.getChannelData(0);
              const ch1 = audioBuf.numberOfChannels > 1 ? audioBuf.getChannelData(1) : ch0;
              const chunkFrames = 1024;
              for (let off = 0; off < audioBuf.length; off += chunkFrames) {
                if (payload.signal?.aborted) throw new Error('ABORTED');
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

              const paintBrandedFrame = () => {
                ctx.drawImage(staticBg, 0, 0);
                const { x, y, w, h } = layout.videoRect;
                ctx.save();
                drawRoundedRectPath(ctx, x, y, w, h, 16);
                ctx.clip();
                ctx.fillStyle = '#000000';
                ctx.fillRect(x, y, w, h);
                drawCoverImage(ctx, video, natW, natH, x, y, w, h);
                ctx.restore();
                ctx.strokeStyle = theme.border;
                ctx.lineWidth = 1.5;
                drawRoundedRectPath(ctx, x, y, w, h, 16);
                ctx.stroke();
              };

              const frameCount = Math.max(1, Math.ceil(duration * fps));
              const durUs = Math.round(1_000_000 / fps);
              for (let i = 0; i < frameCount; i++) {
                if (payload.signal?.aborted) {
                  vEnc.close();
                  aEnc.close();
                  throw new Error('ABORTED');
                }
                if (encodeErr) throw encodeErr;
                await seekVideoReady(video, Math.min(duration, i / fps), i === 0);
                paintBrandedFrame();
                const vf = new VideoFrame(canvas, { timestamp: i * durUs, duration: durUs });
                vEnc.encode(vf, { keyFrame: i === 0 || i % (fps * 2) === 0 });
                vf.close();
                if (i % 4 === 0 || vEnc.encodeQueueSize > 8) {
                  payload.onProgress?.(Math.min(96, Math.max(3, Math.round(((i + 1) / frameCount) * 95))));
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
                payload.onProgress?.(100);
                triggerBrowserDownload(blob, `${payload.filenameStem}.mp4`);
                return { mode: 'branded_video', ext: 'mp4' };
              }
            }
          }
        }
      } catch (err) {
        if (err instanceof Error && err.message === 'ABORTED') throw err;
        // Fall through cleanly to MediaRecorder pipeline
      }
    }

    // 3. Wire canvas video stream + original video audio stream into MediaRecorder
    const canvasStream = canvas.captureStream(30);
    const tracks: MediaStreamTrack[] = [...canvasStream.getVideoTracks()];

    // Preserve original video audio via Web Audio API (silent locally, routed into recorder stream)
    try {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        audioCtx = new AudioCtx();
        const source = audioCtx.createMediaElementSource(video);
        const dest = audioCtx.createMediaStreamDestination();
        source.connect(dest);
        for (const t of dest.stream.getAudioTracks()) {
          tracks.push(t);
        }
      }
    } catch {
      // Fallback: try video.captureStream() audio tracks if available
      const vidStream = (video as HTMLVideoElement & { captureStream?: () => MediaStream }).captureStream?.();
      if (vidStream) {
        for (const t of vidStream.getAudioTracks()) tracks.push(t);
      }
    }

    const combinedStream = new MediaStream(tracks);
    const chunks: BlobPart[] = [];
    recorder = new MediaRecorder(combinedStream, {
      mimeType: format.mimeType,
      videoBitsPerSecond: 3_500_000,
    });
    recorder.ondataavailable = (ev) => {
      if (ev.data && ev.data.size > 0) chunks.push(ev.data);
    };

    const drawFrame = () => {
      ctx.drawImage(staticBg, 0, 0);
      const { x, y, w, h } = layout.videoRect;
      ctx.save();
      drawRoundedRectPath(ctx, x, y, w, h, 16);
      ctx.clip();
      ctx.fillStyle = '#000000';
      ctx.fillRect(x, y, w, h);
      drawCoverImage(ctx, video, natW, natH, x, y, w, h);
      ctx.restore();
      // Subtle frame stroke around video
      ctx.strokeStyle = theme.border;
      ctx.lineWidth = 1.5;
      drawRoundedRectPath(ctx, x, y, w, h, 16);
      ctx.stroke();
    };

    // Wait for frame 0 to seek and decode before starting MediaRecorder
    await seekVideoReady(video, 0, true);
    drawFrame();

    const recordingDone = new Promise<Blob>((resolve, reject) => {
      if (!recorder) return reject(new Error('Recorder unavailable'));
      recorder.onstop = () => {
        if (payload.signal?.aborted) {
          reject(new Error('ABORTED'));
          return;
        }
        resolve(new Blob(chunks, { type: format.mimeType }));
      };
      recorder.onerror = () => reject(new Error('Video recording failed.'));
    });

    const stopRecording = () => {
      if (rafId !== null) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
      video.pause();
      if (recorder && recorder.state !== 'inactive') {
        recorder.stop();
      }
    };

    payload.signal?.addEventListener('abort', stopRecording, { once: true });

    recorder.start(250);
    await video.play();

    const tick = () => {
      if (payload.signal?.aborted) {
        stopRecording();
        return;
      }
      drawFrame();
      const pct = Math.min(99, Math.max(1, Math.round((video.currentTime / duration) * 100)));
      payload.onProgress?.(pct);
      if (video.ended || video.currentTime >= duration) {
        stopRecording();
        return;
      }
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);

    const blob = await recordingDone;
    payload.onProgress?.(100);
    triggerBrowserDownload(blob, `${payload.filenameStem}.${format.ext}`);
    return { mode: 'branded_video', ext: format.ext };
  } catch (err) {
    if (err instanceof Error && err.message === 'ABORTED') {
      throw err;
    }
    // Graceful CORS fallback: download the original video file directly so save always works
    if (err instanceof Error && err.message === 'CORS_OR_DECODE') {
      const a = document.createElement('a');
      a.href = payload.videoUri;
      a.download = `${payload.filenameStem}.mp4`;
      a.rel = 'noopener noreferrer';
      document.body.appendChild(a);
      a.click();
      a.remove();
      return { mode: 'direct_video', ext: 'mp4' };
    }
    throw err;
  } finally {
    cleanup();
  }
}

export interface AudioVideoCardPayload {
  ost: OstTrack;
  authorName: string;
  authorHandle: string;
  authorAvatarUrl?: string | null;
  verified?: boolean;
  rating?: number | null;
  heading?: string | null;
  body?: string | null;
  photos?: string[];
  poll?: { question: string; options: { label: string; pct: number }[]; totalVotes: number } | null;
  dramaLabel?: string | null;
  dateLabel: string;
  statsLabel?: string | null;
  filenameStem: string;
  theme: VideoCardThemePalette;
  /** Cap export length (seconds); defaults to 30s or full song length (up to 300s). */
  maxDurationSec?: number;
  /** Loop audio when snippet duration is shorter than target length so it never cuts off at 17s. */
  loopAudio?: boolean;
  onProgress?: (pct: number) => void;
  signal?: AbortSignal;
}

export interface AudioVideoCardLayout {
  width: number;
  height: number;
  pad: number;
  headerY: number;
  headingLines: string[];
  headingY: number;
  bodyLines: string[];
  bodyY: number;
  bodyLineHeight: number;
  bodyFontSize: number;
  ostCardRect: { x: number; y: number; w: number; h: number };
  photoRects: { x: number; y: number; w: number; h: number }[];
  pollRect: { x: number; y: number; w: number; h: number } | null;
  dramaY: number | null;
  footerY: number;
}

/**
 * Computes exact pixel geometry for a branded OST / song post video card (with optional photos,
 * poll, drama chip, spinning vinyl + live equalizer player, and HALLYU watermark).
 */
export function computeAudioVideoCardLayout(input: {
  width?: number;
  heading?: string | null;
  body?: string | null;
  photoCount?: number;
  pollOptionsCount?: number;
  hasDrama?: boolean;
}): AudioVideoCardLayout {
  const width = toEvenDimension(input.width ?? 720, 480);
  const pad = 44;
  const contentWidth = width - pad * 2;
  const headerY = pad;
  let y = headerY + 74;

  const heading = (input.heading ?? '').trim();
  const headingLines = heading ? wrapCanvasLines(heading, Math.floor(contentWidth / 15.5)) : [];
  const headingY = y;
  if (headingLines.length > 0) {
    y += headingLines.length * 34 + 14;
  }

  const body = (input.body ?? '').trim();
  const isLong = body.length > 500;
  const bodyFontSize = isLong ? 20 : 23;
  const bodyLineHeight = isLong ? 30 : 34;
  const charsPerLine = Math.floor(contentWidth / (bodyFontSize * 0.56));
  const bodyLines = body ? wrapCanvasLines(body, charsPerLine) : [];
  const bodyY = y;
  if (bodyLines.length > 0) {
    y += bodyLines.length * bodyLineHeight + 20;
  }

  // Animated OST music card
  const ostCardRect = { x: pad, y, w: contentWidth, h: 132 };
  y += ostCardRect.h + 18;

  // Optional 1-4 photos
  const photoCount = Math.min(4, Math.max(0, input.photoCount ?? 0));
  const photoRects: { x: number; y: number; w: number; h: number }[] = [];
  if (photoCount === 1) {
    const h = Math.round(contentWidth * 0.56);
    photoRects.push({ x: pad, y, w: contentWidth, h });
    y += h + 18;
  } else if (photoCount > 1) {
    const gap = 10;
    const tileW = Math.floor((contentWidth - gap) / 2);
    const tileH = Math.round(tileW * 0.68);
    const rows = Math.ceil(photoCount / 2);
    for (let i = 0; i < photoCount; i++) {
      const col = i % 2;
      const row = Math.floor(i / 2);
      photoRects.push({
        x: pad + col * (tileW + gap),
        y: y + row * (tileH + gap),
        w: tileW,
        h: tileH,
      });
    }
    y += rows * tileH + (rows - 1) * gap + 18;
  }

  // Optional poll
  let pollRect: { x: number; y: number; w: number; h: number } | null = null;
  const pollCount = Math.min(4, Math.max(0, input.pollOptionsCount ?? 0));
  if (pollCount > 0) {
    const pollH = 54 + pollCount * 32;
    pollRect = { x: pad, y, w: contentWidth, h: pollH };
    y += pollH + 16;
  }

  let dramaY: number | null = null;
  if (input.hasDrama) {
    dramaY = y;
    y += 56;
  }

  const footerY = y + 8;
  const totalHeight = toEvenDimension(footerY + 62 + pad, 540);

  return {
    width,
    height: totalHeight,
    pad,
    headerY,
    headingLines,
    headingY,
    bodyLines,
    bodyY,
    bodyLineHeight,
    bodyFontSize,
    ostCardRect,
    photoRects,
    pollRect,
    dramaY,
    footerY,
  };
}

/**
 * Renders a post with an attached OST/song track into a branded animated Hallyu video card
 * (spinning vinyl/artwork, reactive waveform bars, live progress timer, and trimmed soundtrack
 * audio) and exports a downloadable `.mp4` or `.webm` video file on Web.
 */
export async function exportBrandedAudioPostVideoWeb(
  payload: AudioVideoCardPayload,
): Promise<VideoExportResult> {
  if (typeof document === 'undefined' || typeof MediaRecorder === 'undefined') {
    throw new Error('Video card export requires a modern browser.');
  }

  const format = pickSupportedVideoMimeType();
  const trim = clampTrimWindow(payload.ost.durationSec, payload.ost.trimStartSec, payload.ost.trimEndSec);
  const isFullSong = Boolean(payload.ost.fullLength || payload.ost.isFullLength || (payload.ost.durationSec && payload.ost.durationSec > 35));
  const fallbackMax = isFullSong ? Math.max(30, Math.min(300, payload.ost.durationSec ?? 300)) : 30;
  const maxDur = Math.max(5, Math.min(300, payload.maxDurationSec ?? fallbackMax));
  const rawClipSec = trim.clipDurationSec;
  const shouldLoop = payload.loopAudio ?? (rawClipSec < maxDur && rawClipSec < 28);
  const targetClipSec = shouldLoop ? maxDur : Math.max(4, Math.min(maxDur, rawClipSec));

  let audioCtx: AudioContext | null = null;
  let audioEl: HTMLAudioElement | null = null;
  let audioLoopHandler: (() => void) | null = null;
  let audioEndedHandler: (() => void) | null = null;
  let audioPlanStartSec = trim.startSec;
  let sourceNode: AudioBufferSourceNode | null = null;
  let analyser: AnalyserNode | null = null;
  let rafId: number | null = null;
  let recorder: MediaRecorder | null = null;

  const cleanup = () => {
    if (rafId !== null) {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
    try {
      sourceNode?.stop();
      sourceNode?.disconnect();
    } catch {
      // ignore
    }
    if (audioEl) {
      try {
        if (audioLoopHandler) audioEl.removeEventListener('timeupdate', audioLoopHandler);
        if (audioEndedHandler) audioEl.removeEventListener('ended', audioEndedHandler);
        audioEl.pause();
        audioEl.removeAttribute('src');
        audioEl.load();
      } catch {
        // ignore
      }
      audioLoopHandler = null;
      audioEndedHandler = null;
      audioEl = null;
    }
    if (audioCtx) {
      void audioCtx.close().catch(() => {});
      audioCtx = null;
    }
  };

  try {
    if (payload.signal?.aborted) throw new Error('ABORTED');

    const photos = (payload.photos ?? []).slice(0, 4);
    const layout = computeAudioVideoCardLayout({
      width: 720,
      heading: payload.heading,
      body: payload.body,
      photoCount: photos.length,
      pollOptionsCount: payload.poll?.options.length ?? 0,
      hasDrama: Boolean(payload.dramaLabel),
    });

    const canvas = document.createElement('canvas');
    canvas.width = layout.width;
    canvas.height = layout.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Could not initialize video renderer.');

    const [avatarImg, artworkImg, ...photoImgs] = await Promise.all([
      payload.authorAvatarUrl ? loadCorsImage(payload.authorAvatarUrl) : Promise.resolve(null),
      payload.ost.artworkUrl ? loadCorsImage(payload.ost.artworkUrl) : Promise.resolve(null),
      ...photos.map((uri) => loadCorsImage(uri)),
    ]);

    if (payload.signal?.aborted) throw new Error('ABORTED');

    // Pre-paint static card template
    const staticBg = document.createElement('canvas');
    staticBg.width = layout.width;
    staticBg.height = layout.height;
    const bgCtx = staticBg.getContext('2d')!;
    const { theme } = payload;

    const grad = bgCtx.createLinearGradient(0, 0, layout.width, layout.height);
    grad.addColorStop(0, theme.gradient[0]);
    grad.addColorStop(0.5, theme.gradient[1]);
    grad.addColorStop(1, theme.gradient[2]);
    bgCtx.fillStyle = grad;
    bgCtx.fillRect(0, 0, layout.width, layout.height);

    bgCtx.strokeStyle = theme.border;
    bgCtx.lineWidth = 2;
    drawRoundedRectPath(bgCtx, 1, 1, layout.width - 2, layout.height - 2, 24);
    bgCtx.stroke();

    // Author avatar
    const avSize = 54;
    const avX = layout.pad;
    const avY = layout.headerY;
    bgCtx.save();
    bgCtx.beginPath();
    bgCtx.arc(avX + avSize / 2, avY + avSize / 2, avSize / 2, 0, Math.PI * 2);
    bgCtx.closePath();
    bgCtx.clip();
    if (avatarImg) {
      drawCoverImage(bgCtx, avatarImg, avatarImg.naturalWidth, avatarImg.naturalHeight, avX, avY, avSize, avSize);
    } else {
      bgCtx.fillStyle = theme.surface;
      bgCtx.fillRect(avX, avY, avSize, avSize);
      bgCtx.fillStyle = theme.textPrimary;
      bgCtx.font = '700 22px system-ui, -apple-system, sans-serif';
      bgCtx.textAlign = 'center';
      bgCtx.textBaseline = 'middle';
      bgCtx.fillText((payload.authorName[0] || 'H').toUpperCase(), avX + avSize / 2, avY + avSize / 2);
      bgCtx.textAlign = 'left';
      bgCtx.textBaseline = 'alphabetic';
    }
    bgCtx.restore();

    const textX = avX + avSize + 16;
    bgCtx.fillStyle = theme.textPrimary;
    bgCtx.font = '700 22px system-ui, -apple-system, sans-serif';
    const nameText = payload.verified ? `${payload.authorName} ✓` : payload.authorName;
    bgCtx.fillText(nameText, textX, avY + 24);

    bgCtx.fillStyle = theme.textTertiary;
    bgCtx.font = '500 17px system-ui, -apple-system, sans-serif';
    bgCtx.fillText(`@${payload.authorHandle}`, textX, avY + 48);

    if (payload.rating && Number.isFinite(payload.rating)) {
      const rateStr = `★ ${payload.rating.toFixed(1)}/10`;
      bgCtx.font = '700 18px system-ui, -apple-system, sans-serif';
      bgCtx.fillStyle = theme.warm;
      bgCtx.textAlign = 'right';
      bgCtx.fillText(rateStr, layout.width - layout.pad, avY + 34);
      bgCtx.textAlign = 'left';
    }

    if (layout.headingLines.length > 0) {
      bgCtx.fillStyle = theme.textPrimary;
      bgCtx.font = '700 26px system-ui, -apple-system, sans-serif';
      layout.headingLines.forEach((line, idx) => {
        bgCtx.fillText(line, layout.pad, layout.headingY + 24 + idx * 34);
      });
    }

    if (layout.bodyLines.length > 0) {
      bgCtx.fillStyle = theme.textPrimary;
      bgCtx.font = `500 ${layout.bodyFontSize}px system-ui, -apple-system, sans-serif`;
      layout.bodyLines.forEach((line, idx) => {
        if (!line) return;
        bgCtx.fillText(line, layout.pad, layout.bodyY + layout.bodyFontSize + idx * layout.bodyLineHeight);
      });
    }

    // Photos if present
    layout.photoRects.forEach((rect, idx) => {
      const img = photoImgs[idx];
      bgCtx.save();
      drawRoundedRectPath(bgCtx, rect.x, rect.y, rect.w, rect.h, 14);
      bgCtx.clip();
      bgCtx.fillStyle = theme.surface;
      bgCtx.fillRect(rect.x, rect.y, rect.w, rect.h);
      if (img) {
        drawCoverImage(bgCtx, img, img.naturalWidth, img.naturalHeight, rect.x, rect.y, rect.w, rect.h);
      }
      bgCtx.restore();
    });

    // Optional poll
    if (layout.pollRect && payload.poll) {
      const pr = layout.pollRect;
      bgCtx.fillStyle = theme.surface;
      bgCtx.strokeStyle = theme.border;
      bgCtx.lineWidth = 1;
      drawRoundedRectPath(bgCtx, pr.x, pr.y, pr.w, pr.h, 14);
      bgCtx.fill();
      bgCtx.stroke();

      bgCtx.fillStyle = theme.textPrimary;
      bgCtx.font = '700 17px system-ui, -apple-system, sans-serif';
      bgCtx.fillText(payload.poll.question, pr.x + 16, pr.y + 30, pr.w - 32);

      payload.poll.options.slice(0, 4).forEach((opt, i) => {
        const oy = pr.y + 58 + i * 32;
        bgCtx.fillStyle = theme.textSecondary;
        bgCtx.font = '500 15px system-ui, -apple-system, sans-serif';
        bgCtx.fillText(opt.label, pr.x + 16, oy, pr.w - 86);
        if (payload.poll && payload.poll.totalVotes > 0) {
          bgCtx.fillStyle = theme.textTertiary;
          bgCtx.textAlign = 'right';
          bgCtx.fillText(`${opt.pct}%`, pr.x + pr.w - 16, oy);
          bgCtx.textAlign = 'left';
        }
      });
    }

    // Optional drama badge
    if (layout.dramaY !== null && payload.dramaLabel) {
      bgCtx.fillStyle = theme.surface;
      bgCtx.strokeStyle = theme.border;
      bgCtx.lineWidth = 1;
      drawRoundedRectPath(bgCtx, layout.pad, layout.dramaY, layout.width - layout.pad * 2, 44, 12);
      bgCtx.fill();
      bgCtx.stroke();
      bgCtx.fillStyle = theme.textPrimary;
      bgCtx.font = '600 16px system-ui, -apple-system, sans-serif';
      bgCtx.fillText(`🎬  ${payload.dramaLabel}`, layout.pad + 16, layout.dramaY + 28, layout.width - layout.pad * 2 - 32);
    }

    // Footer divider & copy
    bgCtx.strokeStyle = theme.border;
    bgCtx.lineWidth = 1;
    bgCtx.beginPath();
    bgCtx.moveTo(layout.pad, layout.footerY);
    bgCtx.lineTo(layout.width - layout.pad, layout.footerY);
    bgCtx.stroke();

    bgCtx.fillStyle = theme.textTertiary;
    bgCtx.font = '500 15px system-ui, -apple-system, sans-serif';
    bgCtx.fillText(payload.dateLabel, layout.pad, layout.footerY + 28);
    if (payload.statsLabel) {
      bgCtx.fillStyle = theme.textSecondary;
      bgCtx.font = '600 15px system-ui, -apple-system, sans-serif';
      bgCtx.fillText(payload.statsLabel, layout.pad, layout.footerY + 50);
    }

    bgCtx.fillStyle = theme.textPrimary;
    bgCtx.font = '800 18px system-ui, -apple-system, sans-serif';
    bgCtx.textAlign = 'right';
    bgCtx.fillText('HALLYU', layout.width - layout.pad - 14, layout.footerY + 34);
    bgCtx.textAlign = 'left';
    bgCtx.fillStyle = theme.accent;
    bgCtx.beginPath();
    bgCtx.arc(layout.width - layout.pad - 4, layout.footerY + 28, 4.5, 0, Math.PI * 2);
    bgCtx.fill();

    // Wire audio pipeline (prefer fetch + decodeAudioData for exact trim + clean MediaRecorder track)
    const canvasStream = canvas.captureStream(30);
    const tracks: MediaStreamTrack[] = [...canvasStream.getVideoTracks()];
    let durationSec = targetClipSec;
    let decodedAudioReady = false;

    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;

    if (AudioCtx && payload.ost.previewUrl) {
      try {
        audioCtx = new AudioCtx();
        const dest = audioCtx.createMediaStreamDestination();
        analyser = audioCtx.createAnalyser();
        analyser.fftSize = 64;

        try {
          const resp = await fetch(payload.ost.previewUrl, { mode: 'cors', signal: payload.signal });
          if (resp.ok) {
            const arr = await resp.arrayBuffer();
            const audioBuf = await audioCtx.decodeAudioData(arr);
            const bufDuration = audioBuf.duration || targetClipSec;
            const plan = computeAudioPlaybackPlan({
              mediaDurationSec: bufDuration,
              trimStartSec: trim.startSec,
              trimEndSec: trim.endSec,
              targetDurationSec: targetClipSec,
              loopAudio: payload.loopAudio ?? true,
            });
            audioPlanStartSec = plan.startSec;
            durationSec = plan.targetDurationSec;

            sourceNode = audioCtx.createBufferSource();
            sourceNode.buffer = audioBuf;
            if (plan.loop) {
              sourceNode.loop = true;
              sourceNode.loopStart = plan.loopStartSec;
              sourceNode.loopEnd = plan.loopEndSec;
            }
            sourceNode.connect(analyser);
            analyser.connect(dest);
            for (const t of dest.stream.getAudioTracks()) tracks.push(t);
            decodedAudioReady = true;
          }
        } catch {
          // Fall back to <audio> element capture below
        }

        if (!decodedAudioReady) {
          audioEl = document.createElement('audio');
          audioEl.crossOrigin = 'anonymous';
          audioEl.preload = 'auto';
          audioEl.src = payload.ost.previewUrl;
          await new Promise<void>((resolve) => {
            const t = setTimeout(resolve, 5000);
            audioEl?.addEventListener('canplay', () => { clearTimeout(t); resolve(); }, { once: true });
            audioEl?.addEventListener('error', () => { clearTimeout(t); resolve(); }, { once: true });
            audioEl?.load();
          });
          if (audioEl.readyState >= 2) {
            const elDur = Number.isFinite(audioEl.duration) && audioEl.duration > 0 ? audioEl.duration : targetClipSec;
            const plan = computeAudioPlaybackPlan({
              mediaDurationSec: elDur,
              trimStartSec: trim.startSec,
              trimEndSec: trim.endSec,
              targetDurationSec: targetClipSec,
              loopAudio: payload.loopAudio ?? true,
            });
            audioPlanStartSec = plan.startSec;
            durationSec = plan.targetDurationSec;
            audioEl.currentTime = plan.startSec;
            if (plan.loop) {
              audioEl.loop = true;
              audioLoopHandler = () => {
                if (audioEl && audioEl.currentTime >= plan.loopEndSec - 0.08) {
                  audioEl.currentTime = plan.loopStartSec;
                  if (audioEl.paused) void audioEl.play().catch(() => {});
                }
              };
              audioEndedHandler = () => {
                if (audioEl) {
                  audioEl.currentTime = plan.loopStartSec;
                  void audioEl.play().catch(() => {});
                }
              };
              audioEl.addEventListener('timeupdate', audioLoopHandler);
              audioEl.addEventListener('ended', audioEndedHandler);
            }
            const mediaSrc = audioCtx.createMediaElementSource(audioEl);
            mediaSrc.connect(analyser);
            analyser.connect(dest);
            for (const t of dest.stream.getAudioTracks()) tracks.push(t);
          }
        }
      } catch {
        // Proceed with synthesized visual equalizer if audio element refuses CORS capture
      }
    }

    const freqData = analyser ? new Uint8Array(analyser.frequencyBinCount) : null;
    const combinedStream = new MediaStream(tracks);
    const chunks: BlobPart[] = [];
    recorder = new MediaRecorder(combinedStream, {
      mimeType: format.mimeType,
      videoBitsPerSecond: 3_200_000,
    });
    recorder.ondataavailable = (ev) => {
      if (ev.data && ev.data.size > 0) chunks.push(ev.data);
    };

    const drawAudioFrame = (elapsedSec: number) => {
      ctx.drawImage(staticBg, 0, 0);
      const { x, y, w, h } = layout.ostCardRect;

      // OST Player Card container
      ctx.save();
      ctx.fillStyle = theme.surface;
      ctx.strokeStyle = theme.border;
      ctx.lineWidth = 1.5;
      drawRoundedRectPath(ctx, x, y, w, h, 18);
      ctx.fill();
      ctx.stroke();

      // Spinning circular album disc on left
      const discR = 42;
      const discCx = x + 18 + discR;
      const discCy = y + h / 2;
      ctx.save();
      ctx.translate(discCx, discCy);
      ctx.rotate(elapsedSec * 1.15);
      ctx.beginPath();
      ctx.arc(0, 0, discR, 0, Math.PI * 2);
      ctx.closePath();
      ctx.clip();
      ctx.fillStyle = '#181820';
      ctx.fillRect(-discR, -discR, discR * 2, discR * 2);
      if (artworkImg) {
        drawCoverImage(ctx, artworkImg, artworkImg.naturalWidth, artworkImg.naturalHeight, -discR, -discR, discR * 2, discR * 2);
      } else {
        ctx.fillStyle = theme.accent;
        ctx.font = '700 28px system-ui, -apple-system, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('♪', 0, 2);
      }
      ctx.restore();

      // Vinyl spindle ring
      ctx.strokeStyle = theme.border;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(discCx, discCy, discR, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = theme.canvasBg;
      ctx.beginPath();
      ctx.arc(discCx, discCy, 7, 0, Math.PI * 2);
      ctx.fill();

      // Track text & metadata
      const infoX = discCx + discR + 18;
      const infoW = w - (infoX - x) - 20;
      ctx.fillStyle = theme.accent;
      ctx.font = '800 11px system-ui, -apple-system, sans-serif';
      const badgeLabel = payload.ost.fullLength ? '♪ FULL TRACK' : '♪ SOUNDTRACK';
      ctx.fillText(badgeLabel, infoX, y + 28);

      ctx.fillStyle = theme.textPrimary;
      ctx.font = '700 19px system-ui, -apple-system, sans-serif';
      ctx.fillText(payload.ost.title, infoX, y + 53, infoW);

      ctx.fillStyle = theme.textSecondary;
      ctx.font = '500 15px system-ui, -apple-system, sans-serif';
      ctx.fillText(payload.ost.artist, infoX, y + 75, infoW);

      // Reactive 22-bar equalizer
      if (analyser && freqData) {
        analyser.getByteFrequencyData(freqData);
      }
      const barCount = 22;
      const barGap = 4;
      const eqW = Math.min(220, infoW * 0.56);
      const barW = Math.max(3, (eqW - (barCount - 1) * barGap) / barCount);
      const eqBaseY = y + h - 18;
      for (let i = 0; i < barCount; i++) {
        let energy = 0.25 + 0.55 * Math.abs(Math.sin(elapsedSec * 5.2 + i * 0.55) * Math.cos(elapsedSec * 2.1 + i * 0.3));
        if (freqData && freqData.length > 0) {
          const bin = freqData[Math.min(freqData.length - 1, Math.floor((i / barCount) * freqData.length))] ?? 0;
          if (bin > 4) energy = Math.max(0.18, Math.min(1, bin / 220));
        }
        const barH = Math.round(4 + energy * 18);
        ctx.fillStyle = i / barCount <= elapsedSec / durationSec ? theme.accent : theme.border;
        drawRoundedRectPath(ctx, infoX + i * (barW + barGap), eqBaseY - barH, barW, barH, 2);
        ctx.fill();
      }

      // Timestamp & mini progress bar on right side of bottom row
      const timerX = infoX + eqW + 14;
      const timerW = infoW - eqW - 14;
      if (timerW > 56) {
        const timeStr = `${formatTrackDuration(elapsedSec)} / ${formatTrackDuration(durationSec)}`;
        ctx.fillStyle = theme.textTertiary;
        ctx.font = '600 12px system-ui, -apple-system, sans-serif';
        ctx.textAlign = 'right';
        ctx.fillText(timeStr, infoX + infoW, y + h - 24);
        ctx.textAlign = 'left';

        const progY = y + h - 16;
        ctx.fillStyle = theme.border;
        drawRoundedRectPath(ctx, timerX, progY, timerW, 4, 2);
        ctx.fill();
        ctx.fillStyle = theme.accent;
        const pctW = Math.max(4, Math.min(timerW, timerW * (elapsedSec / Math.max(1, durationSec))));
        drawRoundedRectPath(ctx, timerX, progY, pctW, 4, 2);
        ctx.fill();
      }

      ctx.restore();
    };

    drawAudioFrame(0);

    const recordingDone = new Promise<Blob>((resolve, reject) => {
      if (!recorder) return reject(new Error('Recorder unavailable'));
      recorder.onstop = () => {
        if (payload.signal?.aborted) {
          reject(new Error('ABORTED'));
          return;
        }
        resolve(new Blob(chunks, { type: format.mimeType }));
      };
      recorder.onerror = () => reject(new Error('Video recording failed.'));
    });

    const stopRecording = () => {
      if (rafId !== null) {
        cancelAnimationFrame(rafId);
        rafId = null;
      }
      try {
        sourceNode?.stop();
      } catch {
        // ignore
      }
      audioEl?.pause();
      if (recorder && recorder.state !== 'inactive') {
        recorder.stop();
      }
    };

    payload.signal?.addEventListener('abort', stopRecording, { once: true });

    if (audioCtx && audioCtx.state === 'suspended') {
      await audioCtx.resume().catch(() => {});
    }

    recorder.start(250);
    if (decodedAudioReady && sourceNode) {
      sourceNode.start(0, audioPlanStartSec, durationSec);
    } else if (audioEl) {
      await audioEl.play().catch(() => {});
    }

    const startedAt = performance.now();
    const tick = () => {
      if (payload.signal?.aborted) {
        stopRecording();
        return;
      }
      const elapsedSec = Math.min(durationSec, (performance.now() - startedAt) / 1000);
      drawAudioFrame(elapsedSec);
      const pct = Math.min(99, Math.max(1, Math.round((elapsedSec / durationSec) * 100)));
      payload.onProgress?.(pct);
      if (elapsedSec >= durationSec) {
        stopRecording();
        return;
      }
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);

    const blob = await recordingDone;
    payload.onProgress?.(100);
    triggerBrowserDownload(blob, `${payload.filenameStem}.${format.ext}`);
    return { mode: 'branded_video', ext: format.ext };
  } catch (err) {
    if (err instanceof Error && err.message === 'ABORTED') {
      throw err;
    }
    throw err;
  } finally {
    cleanup();
  }
}

export interface ImageCardPayload {
  authorName: string;
  authorHandle: string;
  authorAvatarUrl?: string | null;
  verified?: boolean;
  rating?: number | null;
  heading?: string | null;
  body?: string | null;
  photos?: string[];
  posterUri?: string | null;
  ost?: Pick<OstTrack, 'title' | 'artist' | 'artworkUrl' | 'durationSec'> | null;
  poll?: { question: string; options: { label: string; pct: number }[]; totalVotes: number } | null;
  dramaLabel?: string | null;
  dateLabel: string;
  statsLabel?: string | null;
  filenameStem: string;
  theme: VideoCardThemePalette;
}

/**
 * Fast, X-style 2× Canvas PNG renderer for image/text/poll/OST post cards on Web.
 * Avoids DOM-cloning overhead & CORS image stripping from html2canvas and completes in milliseconds.
 */
export async function exportBrandedImagePostWeb(payload: ImageCardPayload): Promise<void> {
  if (typeof document === 'undefined') throw new Error('Canvas unavailable.');
  const photos = (payload.photos ?? []).slice(0, 4);
  const mediaPhotos = photos.length > 0 ? photos : payload.posterUri ? [payload.posterUri] : [];
  const scale = 2;

  const width = 640;
  const pad = 40;
  const contentWidth = width - pad * 2;
  let y = pad + 68;

  const heading = (payload.heading ?? '').trim();
  const headingLines = heading ? wrapCanvasLines(heading, Math.floor(contentWidth / 14)) : [];
  const headingY = y;
  if (headingLines.length > 0) y += headingLines.length * 32 + 12;

  const body = (payload.body ?? '').trim();
  const isLong = body.length > 550;
  const bodyFontSize = isLong ? 18 : 21;
  const bodyLineHeight = isLong ? 27 : 31;
  const bodyLines = body ? wrapCanvasLines(body, Math.floor(contentWidth / (bodyFontSize * 0.56))) : [];
  const bodyY = y;
  if (bodyLines.length > 0) y += bodyLines.length * bodyLineHeight + 18;

  let ostRect: { x: number; y: number; w: number; h: number } | null = null;
  if (payload.ost) {
    ostRect = { x: pad, y, w: contentWidth, h: 66 };
    y += ostRect.h + 14;
  }

  const photoRects: { x: number; y: number; w: number; h: number }[] = [];
  if (mediaPhotos.length === 1) {
    const h = Math.round(contentWidth * 0.62);
    photoRects.push({ x: pad, y, w: contentWidth, h });
    y += h + 16;
  } else if (mediaPhotos.length > 1) {
    const gap = 8;
    const tw = Math.floor((contentWidth - gap) / 2);
    const th = Math.round(tw * 0.72);
    const rows = Math.ceil(mediaPhotos.length / 2);
    for (let i = 0; i < mediaPhotos.length; i++) {
      photoRects.push({
        x: pad + (i % 2) * (tw + gap),
        y: y + Math.floor(i / 2) * (th + gap),
        w: tw,
        h: th,
      });
    }
    y += rows * th + (rows - 1) * gap + 16;
  }

  let pollRect: { x: number; y: number; w: number; h: number } | null = null;
  if (payload.poll && payload.poll.options.length > 0) {
    const count = Math.min(4, payload.poll.options.length);
    pollRect = { x: pad, y, w: contentWidth, h: 50 + count * 30 };
    y += pollRect.h + 14;
  }

  let dramaY: number | null = null;
  if (payload.dramaLabel) {
    dramaY = y;
    y += 52;
  }

  const footerY = y + 8;
  const totalHeight = footerY + 56 + pad;

  const canvas = document.createElement('canvas');
  canvas.width = width * scale;
  canvas.height = totalHeight * scale;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D unavailable.');
  ctx.scale(scale, scale);

  const [avatarImg, ostArtImg, ...photoImgs] = await Promise.all([
    payload.authorAvatarUrl ? loadCorsImage(payload.authorAvatarUrl) : Promise.resolve(null),
    payload.ost?.artworkUrl ? loadCorsImage(payload.ost.artworkUrl) : Promise.resolve(null),
    ...mediaPhotos.map((u) => loadCorsImage(u)),
  ]);

  const { theme } = payload;
  const grad = ctx.createLinearGradient(0, 0, width, totalHeight);
  grad.addColorStop(0, theme.gradient[0]);
  grad.addColorStop(0.5, theme.gradient[1]);
  grad.addColorStop(1, theme.gradient[2]);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, width, totalHeight);

  ctx.strokeStyle = theme.border;
  ctx.lineWidth = 1.5;
  drawRoundedRectPath(ctx, 1, 1, width - 2, totalHeight - 2, 22);
  ctx.stroke();

  const avSize = 48;
  ctx.save();
  ctx.beginPath();
  ctx.arc(pad + avSize / 2, pad + avSize / 2, avSize / 2, 0, Math.PI * 2);
  ctx.closePath();
  ctx.clip();
  if (avatarImg) {
    drawCoverImage(ctx, avatarImg, avatarImg.naturalWidth, avatarImg.naturalHeight, pad, pad, avSize, avSize);
  } else {
    ctx.fillStyle = theme.surface;
    ctx.fillRect(pad, pad, avSize, avSize);
    ctx.fillStyle = theme.textPrimary;
    ctx.font = '700 20px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText((payload.authorName[0] || 'H').toUpperCase(), pad + avSize / 2, pad + avSize / 2);
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
  }
  ctx.restore();

  const tx = pad + avSize + 14;
  ctx.fillStyle = theme.textPrimary;
  ctx.font = '700 20px system-ui, -apple-system, sans-serif';
  ctx.fillText(payload.verified ? `${payload.authorName} ✓` : payload.authorName, tx, pad + 21);
  ctx.fillStyle = theme.textTertiary;
  ctx.font = '500 15px system-ui, -apple-system, sans-serif';
  ctx.fillText(`@${payload.authorHandle}`, tx, pad + 43);

  if (payload.rating && Number.isFinite(payload.rating)) {
    ctx.font = '700 17px system-ui, -apple-system, sans-serif';
    ctx.fillStyle = theme.warm;
    ctx.textAlign = 'right';
    ctx.fillText(`★ ${payload.rating.toFixed(1)}/10`, width - pad, pad + 30);
    ctx.textAlign = 'left';
  }

  if (headingLines.length > 0) {
    ctx.fillStyle = theme.textPrimary;
    ctx.font = '700 24px system-ui, -apple-system, sans-serif';
    headingLines.forEach((line, idx) => ctx.fillText(line, pad, headingY + 22 + idx * 32));
  }

  if (bodyLines.length > 0) {
    ctx.fillStyle = theme.textPrimary;
    ctx.font = `500 ${bodyFontSize}px system-ui, -apple-system, sans-serif`;
    bodyLines.forEach((line, idx) => {
      if (line) ctx.fillText(line, pad, bodyY + bodyFontSize + idx * bodyLineHeight);
    });
  }

  if (ostRect && payload.ost) {
    ctx.fillStyle = theme.surface;
    ctx.strokeStyle = theme.border;
    ctx.lineWidth = 1;
    drawRoundedRectPath(ctx, ostRect.x, ostRect.y, ostRect.w, ostRect.h, 14);
    ctx.fill();
    ctx.stroke();

    const artR = 22;
    const acx = ostRect.x + 14 + artR;
    const acy = ostRect.y + ostRect.h / 2;
    ctx.save();
    ctx.beginPath();
    ctx.arc(acx, acy, artR, 0, Math.PI * 2);
    ctx.closePath();
    ctx.clip();
    if (ostArtImg) {
      drawCoverImage(ctx, ostArtImg, ostArtImg.naturalWidth, ostArtImg.naturalHeight, acx - artR, acy - artR, artR * 2, artR * 2);
    } else {
      ctx.fillStyle = 'rgba(225,29,72,0.18)';
      ctx.fillRect(acx - artR, acy - artR, artR * 2, artR * 2);
      ctx.fillStyle = theme.accent;
      ctx.font = '700 18px system-ui, -apple-system, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('♪', acx, acy + 1);
      ctx.textAlign = 'left';
      ctx.textBaseline = 'alphabetic';
    }
    ctx.restore();

    const ox = acx + artR + 12;
    ctx.fillStyle = theme.textPrimary;
    ctx.font = '700 16px system-ui, -apple-system, sans-serif';
    ctx.fillText(payload.ost.title, ox, ostRect.y + 28, ostRect.w - (ox - ostRect.x) - 16);
    ctx.fillStyle = theme.textTertiary;
    ctx.font = '500 13px system-ui, -apple-system, sans-serif';
    const sub = payload.ost.durationSec ? `${payload.ost.artist} · ${formatTrackDuration(payload.ost.durationSec)}` : `${payload.ost.artist} · OST`;
    ctx.fillText(sub, ox, ostRect.y + 48, ostRect.w - (ox - ostRect.x) - 16);
  }

  photoRects.forEach((rect, idx) => {
    const img = photoImgs[idx];
    ctx.save();
    drawRoundedRectPath(ctx, rect.x, rect.y, rect.w, rect.h, 14);
    ctx.clip();
    ctx.fillStyle = theme.surface;
    ctx.fillRect(rect.x, rect.y, rect.w, rect.h);
    if (img) drawCoverImage(ctx, img, img.naturalWidth, img.naturalHeight, rect.x, rect.y, rect.w, rect.h);
    ctx.restore();
  });

  if (pollRect && payload.poll) {
    ctx.fillStyle = theme.surface;
    ctx.strokeStyle = theme.border;
    ctx.lineWidth = 1;
    drawRoundedRectPath(ctx, pollRect.x, pollRect.y, pollRect.w, pollRect.h, 14);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = theme.textPrimary;
    ctx.font = '700 16px system-ui, -apple-system, sans-serif';
    ctx.fillText(payload.poll.question, pollRect.x + 14, pollRect.y + 28, pollRect.w - 28);
    payload.poll.options.slice(0, 4).forEach((opt, idx) => {
      const py = pollRect!.y + 54 + idx * 30;
      ctx.fillStyle = theme.textSecondary;
      ctx.font = '500 14px system-ui, -apple-system, sans-serif';
      ctx.fillText(opt.label, pollRect!.x + 14, py, pollRect!.w - 80);
      if (payload.poll && payload.poll.totalVotes > 0) {
        ctx.fillStyle = theme.textTertiary;
        ctx.textAlign = 'right';
        ctx.fillText(`${opt.pct}%`, pollRect!.x + pollRect!.w - 14, py);
        ctx.textAlign = 'left';
      }
    });
  }

  if (dramaY !== null && payload.dramaLabel) {
    ctx.fillStyle = theme.surface;
    ctx.strokeStyle = theme.border;
    ctx.lineWidth = 1;
    drawRoundedRectPath(ctx, pad, dramaY, contentWidth, 42, 12);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = theme.textPrimary;
    ctx.font = '600 15px system-ui, -apple-system, sans-serif';
    ctx.fillText(`🎬  ${payload.dramaLabel}`, pad + 14, dramaY + 26, contentWidth - 28);
  }

  ctx.strokeStyle = theme.border;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(pad, footerY);
  ctx.lineTo(width - pad, footerY);
  ctx.stroke();

  ctx.fillStyle = theme.textTertiary;
  ctx.font = '500 14px system-ui, -apple-system, sans-serif';
  ctx.fillText(payload.dateLabel, pad, footerY + 26);
  if (payload.statsLabel) {
    ctx.fillStyle = theme.textSecondary;
    ctx.font = '600 14px system-ui, -apple-system, sans-serif';
    ctx.fillText(payload.statsLabel, pad, footerY + 46);
  }

  ctx.fillStyle = theme.textPrimary;
  ctx.font = '800 17px system-ui, -apple-system, sans-serif';
  ctx.textAlign = 'right';
  ctx.fillText('HALLYU', width - pad - 12, footerY + 32);
  ctx.textAlign = 'left';
  ctx.fillStyle = theme.accent;
  ctx.beginPath();
  ctx.arc(width - pad - 3, footerY + 26, 4, 0, Math.PI * 2);
  ctx.fill();

  const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, 'image/png'));
  if (blob) {
    triggerBrowserDownload(blob, `${payload.filenameStem}.png`);
  } else {
    const a = document.createElement('a');
    a.href = canvas.toDataURL('image/png');
    a.download = `${payload.filenameStem}.png`;
    document.body.appendChild(a);
    a.click();
    a.remove();
  }
}
