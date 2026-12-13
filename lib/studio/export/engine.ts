/**
 * Export engine contract shared by web and native.
 *
 * There is deliberately no maximum-duration rule anywhere in this file: a cut can be
 * as long as the 100 MB storage ceiling and the member's byte budget allow. The only
 * gates are physical (bytes) and browser/device capability, reported honestly through
 * `supports()`.
 */

import type { StudioProject } from '../project';

export interface ExportResult {
  uri: string;
  mime: string;
  bytes: number;
  durationMs: number;
  width: number;
  height: number;
}

export interface ExportOptions {
  onProgress: (fraction: number) => void;
  onStage?: (stage: string) => void;
  signal?: { aborted: boolean };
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
  /** Capability notes the publish screen shows before exporting. */
  supports(project: StudioProject): { ok: boolean; notes: string[] };
  export(project: StudioProject, opts: ExportOptions): Promise<ExportResult>;
}

/** MP4 or nothing: the storage bucket accepts video/mp4 + video/quicktime only. */
export const MP4_MIME_CANDIDATES = [
  'video/mp4;codecs=avc1.42E01E,mp4a.40.2',
  'video/mp4',
] as const;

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
