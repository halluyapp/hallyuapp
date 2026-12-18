export interface SupportedVideoFormat {
  mimeType: string;
  ext: 'mp4' | 'webm';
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
