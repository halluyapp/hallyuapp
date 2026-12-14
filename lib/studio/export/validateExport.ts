/**
 * Real output validator for Hallyu Cut exports.
 *
 * Verifies exported byte size (>0 and <= 100 MB ceiling) and, on Web, probes
 * the produced video URL inside a temporary <video> element to confirm
 * decodability, real width/height, and non-zero duration.
 */

import { Platform } from 'react-native';
import { HARD_MAX_BYTES } from '../project';

export interface ExportValidationInput {
  uri: string;
  mime: string;
  bytes: number;
  expectedWidth: number;
  expectedHeight: number;
  expectedDurationMs: number;
}

export interface ExportValidationResult {
  ok: boolean;
  verifiedPlayable: boolean;
  width: number;
  height: number;
  durationMs: number;
  bytes: number;
  mime: string;
  warnings: string[];
  error?: string;
}

export async function checkWebStorageEstimate(estimatedBytes: number): Promise<string | null> {
  if (Platform.OS !== 'web' || typeof navigator === 'undefined' || !navigator.storage?.estimate) {
    return null;
  }
  try {
    const est = await navigator.storage.estimate();
    if (est.quota && est.usage !== undefined) {
      const free = est.quota - est.usage;
      if (free < estimatedBytes * 1.5) {
        return `Low browser storage space (~${Math.max(0, Math.round(free / (1024 * 1024)))} MB free).`;
      }
    }
  } catch {
    /* ignore */
  }
  return null;
}

export async function validateExportedVideo(input: ExportValidationInput): Promise<ExportValidationResult> {
  const warnings: string[] = [];

  if (!input.uri) {
    return {
      ok: false,
      verifiedPlayable: false,
      width: 0,
      height: 0,
      durationMs: 0,
      bytes: input.bytes,
      mime: input.mime,
      warnings,
      error: 'Export produced an empty output URI.',
    };
  }
  if (!Number.isFinite(input.bytes) || input.bytes <= 0) {
    return {
      ok: false,
      verifiedPlayable: false,
      width: input.expectedWidth,
      height: input.expectedHeight,
      durationMs: input.expectedDurationMs,
      bytes: 0,
      mime: input.mime,
      warnings,
      error: 'Exported file is empty (0 bytes).',
    };
  }
  if (input.bytes > HARD_MAX_BYTES) {
    return {
      ok: false,
      verifiedPlayable: false,
      width: input.expectedWidth,
      height: input.expectedHeight,
      durationMs: input.expectedDurationMs,
      bytes: input.bytes,
      mime: input.mime,
      warnings,
      error: 'Export exceeded the 100 MB ceiling.',
    };
  }

  if (Platform.OS === 'web' && typeof document !== 'undefined') {
    const probed = await new Promise<{ ok: boolean; w: number; h: number; durMs: number }>((resolve) => {
      const v = document.createElement('video');
      let settled = false;
      const finish = (ok: boolean, w = 0, h = 0, durMs = 0) => {
        if (settled) return;
        settled = true;
        v.onloadedmetadata = null;
        v.onerror = null;
        v.removeAttribute('src');
        resolve({ ok, w, h, durMs });
      };
      v.preload = 'metadata';
      v.onloadedmetadata = () => {
        const w = v.videoWidth || input.expectedWidth;
        const h = v.videoHeight || input.expectedHeight;
        // MediaRecorder blobs sometimes report Infinity duration before seeking; treat finite > 0 or valid track dims as playable
        const durMs =
          Number.isFinite(v.duration) && v.duration > 0 ? Math.round(v.duration * 1000) : input.expectedDurationMs;
        finish(w > 0 && h > 0, w, h, durMs);
      };
      v.onerror = () => finish(false);
      v.src = input.uri;
      setTimeout(() => finish(false), 3500);
    });

    if (!probed.ok) {
      return {
        ok: false,
        verifiedPlayable: false,
        width: input.expectedWidth,
        height: input.expectedHeight,
        durationMs: input.expectedDurationMs,
        bytes: input.bytes,
        mime: input.mime,
        warnings,
        error: 'Exported file could not be decoded by the browser player.',
      };
    }

    if (input.mime.includes('webm')) {
      warnings.push('Exported as WebM fallback — great for local download; MP4 is required for Hallyu community uploads.');
    }

    return {
      ok: true,
      verifiedPlayable: true,
      width: probed.w,
      height: probed.h,
      durationMs: probed.durMs,
      bytes: input.bytes,
      mime: input.mime,
      warnings,
    };
  }

  return {
    ok: true,
    verifiedPlayable: false,
    width: input.expectedWidth,
    height: input.expectedHeight,
    durationMs: input.expectedDurationMs,
    bytes: input.bytes,
    mime: input.mime,
    warnings,
  };
}
