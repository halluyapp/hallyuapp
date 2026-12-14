/**
 * On-device export runner (iOS/Android bundle only).
 *
 * Uses the timeline → ffmpeg transpiler from `ffmpegGraph.ts` and executes it through
 * ffmpeg-kit when the native binary is present. The dependency is required through an
 * indirect specifier so Metro never hard-fails when it isn't installed yet: the engine
 * reports `unsupported` instead, and the publish screen shows the honest note.
 */

import { Platform } from 'react-native';
import { estimateExportBytes, type StudioProject } from '../project';
import { buildFfmpegGraph } from './ffmpegGraph';
import { ExportError, type ExportEngine, type ExportOptions, type ExportResult } from './engine';

interface FFmpegModule {
  FFmpegKit: {
    executeWithArguments: (args: string[]) => Promise<{
      getReturnCode: () => Promise<{ isSuccess: () => boolean } | string | null>;
      getOutput: () => Promise<string>;
    }>;
  };
}

let cached: FFmpegModule | null | undefined;

function loadFFmpeg(): FFmpegModule | null {
  if (cached !== undefined) return cached;
  try {
    // Indirect require: keeps web/Metro static resolution from demanding the package.
    const req = eval('require') as (id: string) => unknown;
    cached = req('react-native-ffmpeg') as FFmpegModule;
  } catch {
    cached = null;
  }
  return cached;
}

function stripFileScheme(uri: string): string {
  return uri.startsWith('file://') ? uri.replace('file://', '') : uri;
}

export const nativeEngine: ExportEngine = {
  id: 'native',

  supports(project: StudioProject) {
    const notes: string[] = [];
    if (!loadFFmpeg()) {
      return { ok: false, notes: ['On-device export needs the native renderer (M7) — export from the web app meanwhile.'] };
    }
    const budget = estimateExportBytes(project);
    if (!budget.ok) notes.push('This cut is over the 100 MB storage ceiling.');
    else notes.push(`Estimated size: ${(budget.estimatedBytes / (1024 * 1024)).toFixed(1)} MB of 100 MB.`);
    notes.push('Procedural effects render approximately on device.');
    return { ok: budget.ok, notes };
  },

  async export(project: StudioProject, opts: ExportOptions): Promise<ExportResult> {
    const mod = loadFFmpeg();
    if (!mod) throw new ExportError('On-device export needs the native renderer (M7).', 'unsupported');
    if (opts.signal?.aborted) throw new ExportError('Export cancelled.', 'cancelled');

    opts.onStage?.('Transcoding on device');
    const req = eval('require') as (id: string) => typeof import('expo-file-system');
    const FileSystem = req('expo-file-system');
    const dir = `${FileSystem.cacheDirectory ?? FileSystem.documentDirectory ?? ''}hallyu-cut/`;
    await FileSystem.makeDirectoryAsync(dir, { intermediates: true }).catch(() => undefined);
    const outPath = `${dir}cut-${Date.now()}.mp4`;

    const clipPaths: Record<string, string> = {};
    for (const clip of project.clips) {
      if (clip.still) throw new ExportError('Still-image clips export on the web engine for now.', 'unsupported');
      clipPaths[clip.id] = stripFileScheme(clip.uri);
    }
    const audioPaths: Record<string, string> = {};
    for (const track of project.audio) audioPaths[track.id] = stripFileScheme(track.uri);

    const fontPath = Platform.OS === 'ios' ? '/System/Library/Fonts/Supplemental/Arial.ttf' : '/system/fonts/Roboto.ttf';
    const { args, unsupported } = buildFfmpegGraph(project, { clipPaths, audioPaths, fontPath, outPath });

    opts.onStage?.('Rendering effects');
    let last = 0;
    const started = Date.now();
    const timer = setInterval(() => {
      if (opts.signal?.aborted) return;
      last = Math.min(0.97, (Date.now() - started) / Math.max(6000, (estimateExportBytes(project).estimatedBytes / 500_000) * 8));
      opts.onProgress(last);
    }, 400);
    try {
      const session = await mod.FFmpegKit.executeWithArguments(args);
      const rc = await session.getReturnCode();
      const ok = typeof rc === 'string' ? rc === '0' : !!rc && typeof rc.isSuccess === 'function' ? rc.isSuccess() : false;
      if (opts.signal?.aborted) throw new ExportError('Export cancelled.', 'cancelled');
      if (!ok) throw new ExportError(`Encoder failed${unsupported.length ? ` (unsupported: ${unsupported.slice(0, 3).join(', ')})` : ''}`, 'encode');
      const info = await FileSystem.getInfoAsync(outPath);
      if (!info.exists) throw new ExportError('Encoder produced no file.', 'encode');
      opts.onProgress(1);
      return {
        uri: outPath,
        mime: 'video/mp4',
        bytes: info.size ?? 0,
        durationMs: project.clips.reduce((sum, c) => sum + (c.outMs - c.inMs) / c.speed, 0),
        width: 0,
        height: 0,
        container: 'mp4',
      };
    } finally {
      clearInterval(timer);
    }
  },
};
