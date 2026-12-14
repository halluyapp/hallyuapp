/**
 * On-device export (iOS / Android).
 *
 * Runs the exact web export recorder inside the render-host WebView (same renderer as the
 * preview), so phones export filters, effects, transitions, text and the mixed soundtrack.
 * The publish screen keeps a render host mounted; this engine waits for it.
 */

import { estimateExportBytes, type StudioProject } from '../project';
import { currentExporter, waitForExporter } from '../renderHost/bridge';
import { ExportError, type ExportEngine, type ExportOptions, type ExportResult } from './engine';

export const nativeEngine: ExportEngine = {
  id: 'native',

  supports(project: StudioProject, opts?: { allowWebmFallback?: boolean }) {
    const notes: string[] = [];
    const budget = estimateExportBytes(project);
    if (!budget.ok) notes.push('This cut is over the 100 MB ceiling — trim clips or drop to 720p.');
    else notes.push(`Estimated size: ${(budget.estimatedBytes / (1024 * 1024)).toFixed(1)} MB of 100 MB.`);
    const ex = currentExporter();
    const caps = ex?.caps;
    // Before the host reports in, assume support; export() reports the real reason if not.
    const canMp4 = caps ? Boolean(caps.mediaRecorder && caps.mp4) : true;
    const canWebm = caps ? Boolean(caps.mediaRecorder && caps.webm) : true;
    if (caps && !caps.mediaRecorder) notes.unshift('This phone’s system WebView is too old to record video — update “Android System WebView” from the Play Store.');
    const ok = budget.ok && (canMp4 || (Boolean(opts?.allowWebmFallback) && canWebm));
    return { ok, notes, canLocalDownload: canMp4 || canWebm };
  },

  async export(project: StudioProject, opts: ExportOptions): Promise<ExportResult> {
    if (project.clips.length === 0) throw new ExportError('Add at least one clip before exporting.', 'env');
    opts.onStage?.('Starting the renderer');
    const ex = await waitForExporter();
    if (!ex) throw new ExportError('The renderer did not start. Close and reopen the export screen.', 'env');
    try {
      const { uri, meta } = await ex.startExport(project, {
        allowWebm: Boolean(opts.allowWebmFallback),
        onProgress: opts.onProgress,
        onStage: opts.onStage,
        signal: opts.signal,
      });
      return { uri, mime: meta.mime, bytes: meta.bytes, durationMs: meta.durationMs, width: meta.width, height: meta.height, container: meta.container };
    } catch (e) {
      const err = e as { message?: string; code?: string };
      const code = (['unsupported', 'cancelled', 'too-large', 'encode', 'env'] as const).find((c) => c === err.code) ?? 'encode';
      throw new ExportError(err.message || 'Export failed', code);
    }
  },
};
