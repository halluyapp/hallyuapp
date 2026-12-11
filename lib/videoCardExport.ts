/**
 * X-style Branded Video Card Exporter.
 *
 * Renders a video post inside the exact Hallyu branded card format (theme gradient, author
 * header, bold title, full un-truncated post body, playing video frame with preserved audio,
 * optional OST / drama strip, timestamp, engagement stats, and HALLYU watermark) and exports
 * a downloadable `.mp4` or `.webm` video file on Web.
 */
import type { Post } from './model';
import { videoUrl } from './video';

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
  const maxDur = Math.max(5, Math.min(180, payload.maxDurationSec ?? 90));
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

    // Draw initial frame before recording starts
    video.currentTime = 0;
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
