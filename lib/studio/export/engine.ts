/**
 * Export engine contract shared by web and native.
 *
 * No artificial duration cap: length is bounded solely by physical storage/byte ceilings
 * and hardware codec capabilities (WebCodecs / Media3 / AVFoundation), reported honestly via `supports()`.
 */

import type { StudioProject } from '../project';

export interface ExportResult {
  uri: string;
  mime: string;
  bytes: number;
  durationMs: number;
  width: number;
  height: number;
  container: 'mp4' | 'webm';
  encoder?: 'webcodecs' | 'mediarecorder' | 'media3' | 'avfoundation' | 'ffmpeg';
}

export interface ExportOptions {
  onProgress: (fraction: number) => void;
  onStage?: (stage: string) => void;
  signal?: { aborted: boolean };
  /** Allow WebM fallback container when exporting purely for local device download. */
  allowWebmFallback?: boolean;
}

export class ExportError extends Error {
  constructor(
    message: string,
    readonly code: 'unsupported' | 'cancelled' | 'too-large' | 'encode' | 'env',
  ) {
    super(message);
  }
}

export interface ExportEngine {
  id: 'web' | 'native';
  supports(project: StudioProject, opts?: { allowWebmFallback?: boolean }): {
    ok: boolean;
    notes: string[];
    canLocalDownload?: boolean;
    preferredEncoder?: 'webcodecs' | 'mediarecorder' | 'media3' | 'avfoundation' | 'ffmpeg';
  };
  export(project: StudioProject, opts: ExportOptions): Promise<ExportResult>;
}

/** Community upload bucket accepts video/mp4 + video/quicktime. */
export const MP4_MIME_CANDIDATES = [
  'video/mp4;codecs=avc1.42E01E,mp4a.40.2',
  'video/mp4',
] as const;

export const WEBM_MIME_CANDIDATES = [
  'video/webm;codecs=vp9,opus',
  'video/webm;codecs=vp8,opus',
  'video/webm',
] as const;

export function hasWebCodecsSupport(): boolean {
  return (
    typeof VideoEncoder !== 'undefined' &&
    typeof AudioEncoder !== 'undefined' &&
    typeof VideoFrame !== 'undefined' &&
    typeof AudioData !== 'undefined'
  );
}

export function pickMp4Mime(): string | null {
  if (typeof MediaRecorder === 'undefined') return null;
  for (const m of MP4_MIME_CANDIDATES) {
    try {
      if (MediaRecorder.isTypeSupported(m)) return m;
    } catch {
      /* keep probing */
    }
  }
  return null;
}

export function pickWebmMime(): string | null {
  if (typeof MediaRecorder === 'undefined') return null;
  for (const m of WEBM_MIME_CANDIDATES) {
    try {
      if (MediaRecorder.isTypeSupported(m)) return m;
    } catch {
      /* keep probing */
    }
  }
  return null;
}
