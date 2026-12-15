/**
 * On-device export runner (iOS/Android bundle only).
 *
 * Dual-tier native export:
 *   1. Hardware-accelerated `HallyuNativeExport` module:
 *        • Android: AndroidX Media3 `Transformer` (hardware AVC/HEVC + OpenGL/Effect pipeline)
 *        • iOS: `AVFoundation` (`AVMutableComposition` + CoreImage + `AVAssetExportSession`)
 *   2. Optional `FFmpegKit` fallback via `buildFfmpegGraph` when running on a custom binary
 *      with FFmpeg linked, or honest `unsupported` status when in Expo Go / unlinked web.
 */

import { Platform } from 'react-native';
import { getNativeExportModule, type NativeExportJobSpec } from '../../../modules/hallyu-native-export';
import { effectiveGrade } from '../catalogs';
import { AUDIO_BITRATE_BPS, BITRATE_BPS, buildTimeline, canvasSize, estimateExportBytes, type StudioProject } from '../project';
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

let cachedFfmpeg: FFmpegModule | null | undefined;

function loadFFmpeg(): FFmpegModule | null {
  if (cachedFfmpeg !== undefined) return cachedFfmpeg;
  try {
    const req = eval('require') as (id: string) => unknown;
    cachedFfmpeg = req('react-native-ffmpeg') as FFmpegModule;
  } catch {
    cachedFfmpeg = null;
  }
  return cachedFfmpeg;
}

function stripFileScheme(uri: string): string {
  return uri.startsWith('file://') ? uri.replace('file://', '') : uri;
}

function buildNativeJobSpec(project: StudioProject, outPath: string): NativeExportJobSpec {
  const timeline = buildTimeline(project);
  const { width, height } = canvasSize(project);
  const fps = project.exportSettings?.fps ?? project.fps ?? 30;
  const bitrateBps = project.exportSettings?.bitrateBps ?? BITRATE_BPS[project.quality];
  const codec = project.exportSettings?.codec ?? 'h264';
  const videoMuted = Boolean(project.tracks?.mutedTracks?.includes('video'));
  const audioMuted = Boolean(project.tracks?.mutedTracks?.includes('audio'));
  const overlaysHidden = Boolean(project.tracks?.hiddenTracks?.includes('overlay'));

  return {
    outPath,
    width,
    height,
    fps,
    bitrateBps,
    codec,
    totalMs: Math.max(250, timeline.totalMs),
    clips: project.clips.map((c) => {
      const g = effectiveGrade(c.filterId, c.grade, c.filterIntensity ?? 1);
      return {
        id: c.id,
        uri: c.uri,
        still: Boolean(c.still),
        inMs: c.inMs,
        outMs: c.outMs,
        speed: c.speed,
        reverse: Boolean(c.reverse),
        volume: c.volume,
        muted: Boolean(c.muted || videoMuted),
        rotate: c.rotate,
        flipH: Boolean(c.flipH),
        flipV: Boolean(c.flipV),
        exposure: g.exposure,
        contrast: g.contrast,
        saturation: g.saturation,
        temperature: g.temperature,
        vignette: g.vignette,
      };
    }),
    audio: audioMuted
      ? []
      : project.audio
          .filter((a) => !a.muted && a.volume > 0 && Boolean(a.uri))
          .map((a) => ({
            id: a.id,
            kind: a.kind,
            uri: a.uri,
            startMs: a.startMs,
            inMs: a.inMs ?? 0,
            durationMs: a.durationMs,
            sourceDurationMs: a.sourceDurationMs,
            volume: a.volume,
            fadeInMs: a.fadeInMs,
            fadeOutMs: a.fadeOutMs,
            loop: a.loop,
            ducking: Boolean(a.ducking),
            speed: a.speed ?? 1,
            pitch: a.pitch ?? 1,
            voiceEffect: a.voiceEffect ?? 'none',
            noiseReduction: a.noiseReduction ?? 0,
            voiceIsolation: a.voiceIsolation ?? 0,
          })),
    overlays: overlaysHidden
      ? []
      : project.overlays
          .filter((o) => !o.hidden && Boolean(o.text?.trim()))
          .map((o) => ({
            id: o.id,
            kind: o.kind,
            text: o.speaker ? `${o.speaker}: ${o.text}` : (o.text ?? ''),
            x: o.x,
            y: o.y,
            scale: o.scale,
            rotation: o.rotation,
            opacity: o.opacity,
            startMs: o.startMs,
            endMs: o.endMs,
            fontSize: o.style?.fontSize ?? 30,
            color: o.style?.color ?? '#FFFFFF',
            boxColor: o.style?.boxColor ?? null,
          })),
  };
}

export const nativeEngine: ExportEngine = {
  id: 'native',

  supports(project: StudioProject) {
    const notes: string[] = [];
    const nativeMod = getNativeExportModule();
    const ffmpegMod = loadFFmpeg();

    if (!nativeMod && !ffmpegMod) {
      return {
        ok: false,
        notes: [
          Platform.OS === 'android'
            ? 'Media3 Transformer native export requires an EAS development build — use Web export meanwhile.'
            : 'AVFoundation native export requires an EAS development build — use Web export meanwhile.',
        ],
      };
    }

    const budget = estimateExportBytes(project);
    if (!budget.ok) notes.push('This cut exceeds the 100 MB storage ceiling.');
    else notes.push(`Estimated size: ${(budget.estimatedBytes / (1024 * 1024)).toFixed(1)} MB of 100 MB.`);

    if (nativeMod) {
      notes.push(
        Platform.OS === 'android'
          ? 'Hardware export: AndroidX Media3 Transformer (H.264/HEVC + AAC).'
          : 'Hardware export: iOS AVFoundation + CoreImage composition (MP4).',
      );
      return {
        ok: budget.ok,
        preferredEncoder: Platform.OS === 'android' ? 'media3' : 'avfoundation',
        notes,
      };
    }

    notes.push('Using on-device FFmpeg pipeline.');
    return { ok: budget.ok, preferredEncoder: 'ffmpeg', notes };
  },

  async export(project: StudioProject, opts: ExportOptions): Promise<ExportResult> {
    const nativeMod = getNativeExportModule();
    const ffmpegMod = loadFFmpeg();
    if (!nativeMod && !ffmpegMod) {
      throw new ExportError('Native export module is unavailable in Expo Go. Build with EAS Dev Client or export on Web.', 'unsupported');
    }
    if (opts.signal?.aborted) throw new ExportError('Export cancelled.', 'cancelled');

    const req = eval('require') as (id: string) => typeof import('expo-file-system');
    const FileSystem = req('expo-file-system');
    const dir = `${FileSystem.cacheDirectory ?? FileSystem.documentDirectory ?? ''}hallyu-cut/`;
    await FileSystem.makeDirectoryAsync(dir, { intermediates: true }).catch(() => undefined);
    const outPath = stripFileScheme(`${dir}cut-${Date.now()}.mp4`);

    if (nativeMod) {
      opts.onStage?.(Platform.OS === 'android' ? 'Hardware encoding (Media3 Transformer)' : 'Hardware encoding (AVFoundation)');
      const spec = buildNativeJobSpec(project, outPath);
      const timer = setInterval(() => {
        if (opts.signal?.aborted) {
          nativeMod.cancelExport();
          return;
        }
        try {
          opts.onProgress(Math.min(0.98, Math.max(0, nativeMod.getProgress())));
        } catch {
          /* ignore */
        }
      }, 160);

      try {
        const res = await nativeMod.exportProject(JSON.stringify(spec));
        if (opts.signal?.aborted) throw new ExportError('Export cancelled.', 'cancelled');
        opts.onProgress(1);
        return {
          uri: res.uri.startsWith('file://') ? res.uri : `file://${res.uri}`,
          mime: 'video/mp4',
          bytes: res.bytes,
          durationMs: res.durationMs,
          width: res.width,
          height: res.height,
          container: 'mp4',
          encoder: res.encoder,
        };
      } catch (e) {
        if (opts.signal?.aborted) throw new ExportError('Export cancelled.', 'cancelled');
        throw e instanceof ExportError ? e : new ExportError((e as Error)?.message || 'Hardware export failed.', 'encode');
      } finally {
        clearInterval(timer);
      }
    }

    // FFmpegKit fallback
    opts.onStage?.('Transcoding on device (FFmpeg)');
    const clipPaths: Record<string, string> = {};
    for (const clip of project.clips) {
      if (clip.still) throw new ExportError('Still-image clips require Media3/AVFoundation or Web export.', 'unsupported');
      clipPaths[clip.id] = stripFileScheme(clip.uri);
    }
    const audioPaths: Record<string, string> = {};
    for (const track of project.audio) audioPaths[track.id] = stripFileScheme(track.uri);

    const fontPath = Platform.OS === 'ios' ? '/System/Library/Fonts/Supplemental/Arial.ttf' : '/system/fonts/Roboto.ttf';
    const { args, unsupported } = buildFfmpegGraph(project, { clipPaths, audioPaths, fontPath, outPath });

    opts.onStage?.('Rendering effects & mixing audio');
    const started = Date.now();
    const estMs = Math.max(6000, ((estimateExportBytes(project).estimatedBytes * 8) / (BITRATE_BPS[project.quality] + AUDIO_BITRATE_BPS)) * 1500);
    const timer = setInterval(() => {
      if (opts.signal?.aborted) return;
      opts.onProgress(Math.min(0.97, (Date.now() - started) / estMs));
    }, 350);

    try {
      const session = await ffmpegMod!.FFmpegKit.executeWithArguments(args);
      const rc = await session.getReturnCode();
      const ok = typeof rc === 'string' ? rc === '0' : !!rc && typeof rc.isSuccess === 'function' ? rc.isSuccess() : false;
      if (opts.signal?.aborted) throw new ExportError('Export cancelled.', 'cancelled');
      if (!ok) throw new ExportError(`Encoder failed${unsupported.length ? ` (unsupported: ${unsupported.slice(0, 3).join(', ')})` : ''}`, 'encode');
      const info = await FileSystem.getInfoAsync(outPath.startsWith('file://') ? outPath : `file://${outPath}`);
      if (!info.exists) throw new ExportError('Encoder produced no file.', 'encode');
      const { width, height } = canvasSize(project);
      opts.onProgress(1);
      return {
        uri: outPath.startsWith('file://') ? outPath : `file://${outPath}`,
        mime: 'video/mp4',
        bytes: info.size ?? 0,
        durationMs: buildTimeline(project).totalMs,
        width,
        height,
        container: 'mp4',
        encoder: 'ffmpeg',
      };
    } finally {
      clearInterval(timer);
    }
  },
};
