/**
 * Genuine multimodal evidence extractor for Nari Cut.
 *
 * Samples real frames (JPEG base64) from active clips and computes audio beat
 * markers from timeline tracks when user consent (`inspectFootage`) is enabled.
 * Never fabricates frame knowledge when extraction is disabled or unavailable.
 */

import type { GatewayImageAttachment } from '../api/aiGateway';
import { detectBeatMarkersMs } from './operations';
import { clipDurationMs, type StudioProject } from './project';
import { sampleClipFramesBase64 } from './thumbs';
import { waveformPeaks } from './waveform';

export interface ClipEvidenceSummary {
  clipId: string;
  index: number;
  label?: string;
  still: boolean;
  sourceDurationMs: number;
  inMs: number;
  outMs: number;
  playbackDurationMs: number;
  speed: number;
  filterId: string;
  effects: string[];
  sampledFrameCount: number;
}

export interface AnalyzedProjectEvidence {
  analysisMode: 'multimodal' | 'metadata_only';
  frames: GatewayImageAttachment[];
  frameLabels: string[];
  beatMarkersMs: number[];
  clipSummaries: ClipEvidenceSummary[];
  unavailableReason?: string;
}

export interface AnalyzeOptions {
  inspectFootage: boolean;
  onStage?: (stage: string) => void;
  signal?: AbortSignal;
}

export async function analyzeProjectForNari(
  project: StudioProject,
  opts: AnalyzeOptions,
): Promise<AnalyzedProjectEvidence> {
  const frames: GatewayImageAttachment[] = [];
  const frameLabels: string[] = [];
  const clipSummaries: ClipEvidenceSummary[] = [];
  let unavailableReason: string | undefined;

  if (opts.signal?.aborted) throw new Error('Cancelled');

  if (opts.inspectFootage && project.clips.length > 0) {
    opts.onStage?.('Sampling frames from your clips…');
    // Stay strictly under lightweight gateway payload budgets (max ~6 frames total)
    const maxClips = Math.min(project.clips.length, 4);
    const perClip = maxClips <= 2 ? 2 : 1;

    for (let i = 0; i < project.clips.length; i++) {
      if (opts.signal?.aborted) throw new Error('Cancelled');
      const clip = project.clips[i]!;
      let countForClip = 0;

      if (i < maxClips && !clip.missing) {
        try {
          const sampled = await sampleClipFramesBase64(clip.uri, clip.inMs, clip.outMs, Boolean(clip.still), perClip);
          for (const s of sampled) {
            frames.push({ mimeType: s.mimeType, base64Data: s.base64Data });
            frameLabels.push(`Frame ${frames.length}: clip ${i + 1} (id=${clip.id}) at ${Math.round(s.atMs)}ms`);
            countForClip += 1;
          }
        } catch {
          /* continue collecting what can be decoded */
        }
      }

      clipSummaries.push({
        clipId: clip.id,
        index: i,
        label: clip.label,
        still: Boolean(clip.still),
        sourceDurationMs: clip.sourceDurationMs,
        inMs: clip.inMs,
        outMs: clip.outMs,
        playbackDurationMs: clipDurationMs(clip),
        speed: clip.speed,
        filterId: clip.filterId,
        effects: [...clip.effects],
        sampledFrameCount: countForClip,
      });
    }

    if (frames.length === 0) {
      unavailableReason = 'No decodable video/image frames could be extracted on this device; planned from timeline metadata only.';
    }
  } else {
    unavailableReason = opts.inspectFootage
      ? 'No clips loaded yet.'
      : 'Footage frame inspection turned off by user; planned from clip durations & metadata only.';
    project.clips.forEach((clip, i) => {
      clipSummaries.push({
        clipId: clip.id,
        index: i,
        label: clip.label,
        still: Boolean(clip.still),
        sourceDurationMs: clip.sourceDurationMs,
        inMs: clip.inMs,
        outMs: clip.outMs,
        playbackDurationMs: clipDurationMs(clip),
        speed: clip.speed,
        filterId: clip.filterId,
        effects: [...clip.effects],
        sampledFrameCount: 0,
      });
    });
  }

  // Compute waveform beat peaks from active audio tracks when available
  opts.onStage?.('Reading audio beats…');
  let beatMarkersMs: number[] = [];
  const music = project.audio.find((a) => a.kind === 'music' && !a.muted) ?? project.audio[0];
  if (music) {
    if (music.beatMarkersMs && music.beatMarkersMs.length > 0) {
      beatMarkersMs = music.beatMarkersMs;
    } else {
      try {
        const peaks = await waveformPeaks(music.uri, 120);
        beatMarkersMs = detectBeatMarkersMs(peaks, music.durationMs, 380).map((b) => Math.round(b + music.startMs));
      } catch {
        beatMarkersMs = [];
      }
    }
  }

  return {
    analysisMode: frames.length > 0 ? 'multimodal' : 'metadata_only',
    frames,
    frameLabels,
    beatMarkersMs,
    clipSummaries,
    unavailableReason,
  };
}
