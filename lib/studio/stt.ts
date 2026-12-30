/**
 * Hallyu Cut — Auto-Captions Speech-to-Text (STT) Extractor & Parser.
 *
 * Extracts audible speech from timeline voiceover/audio/video tracks, encodes compact
 * 16 kHz mono WAV chunks, transcribes via `operator-voice` (`action: 'transcribe'`),
 * and builds multi-line karaoke `OverlayModel` captions aligned to timeline milliseconds.
 */

import * as FileSystem from 'expo-file-system/legacy';
import { Platform } from 'react-native';
import { gatewayTranscribeAudio } from '../api/aiGateway';
import { buildTimeline, type OverlayModel, type StudioProject } from './project';
import { encodeMonoWavBase64, parseTranscriptToCaptions, STT_LANGUAGES } from './sttCore';

export { encodeMonoWavBase64, parseTranscriptToCaptions, STT_LANGUAGES };
export type { SttLanguageOption, SttSegment } from './sttCore';

async function decodeUrlToMono16k(uri: string, targetRate = 16_000): Promise<Float32Array | null> {
  if (typeof window === 'undefined' || typeof fetch === 'undefined') return null;
  const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return null;
  const res = await fetch(uri);
  if (!res.ok) return null;
  const arrayBuf = await res.arrayBuffer();
  const ctx = new AudioCtx();
  try {
    const decoded = await ctx.decodeAudioData(arrayBuf.slice(0));
    const outLen = Math.max(1, Math.ceil(decoded.duration * targetRate));
    const offline = new OfflineAudioContext(1, outLen, targetRate);
    const src = offline.createBufferSource();
    src.buffer = decoded;
    src.connect(offline.destination);
    src.start(0);
    const rendered = await offline.startRendering();
    return rendered.getChannelData(0);
  } catch {
    return null;
  } finally {
    await ctx.close().catch(() => undefined);
  }
}

interface AudioChunk {
  base64: string;
  mimeType: string;
  startMs: number;
  endMs: number;
}

async function extractWebAudioChunks(project: StudioProject): Promise<AudioChunk[]> {
  const tl = buildTimeline(project);
  const totalMs = Math.max(0, tl.totalMs);
  if (totalMs <= 0) return [];

  const rate = 16_000;
  const totalSamples = Math.max(1, Math.ceil((totalMs / 1000) * rate));
  const mix = new Float32Array(totalSamples);
  const videoTrackMuted = Boolean(project.tracks?.mutedTracks?.includes('video'));
  const audioTrackMuted = Boolean(project.tracks?.mutedTracks?.includes('audio'));
  let hasAnySource = false;

  // Decode video clip dialogue (non-still, non-muted)
  if (!videoTrackMuted) {
    for (const w of tl.windows) {
      if (w.clip.still || w.clip.muted || !w.clip.uri) continue;
      const pcm = await decodeUrlToMono16k(w.clip.uri, rate);
      if (!pcm) continue;
      hasAnySource = true;
      const startSample = Math.floor((w.startMs / 1000) * rate);
      const count = Math.floor((w.durationMs / 1000) * rate);
      const srcOffset = Math.floor((w.clip.inMs / 1000) * rate);
      for (let i = 0; i < count; i += 1) {
        const dstIdx = startSample + i;
        const srcIdx = Math.floor(srcOffset + i * (w.clip.speed || 1));
        if (dstIdx >= 0 && dstIdx < mix.length && srcIdx >= 0 && srcIdx < pcm.length) {
          mix[dstIdx] += (pcm[srcIdx] ?? 0) * (w.clip.volume ?? 1);
        }
      }
    }
  }

  // Decode voice & imported audio tracks (voice/music) — prioritize voiceover if present
  const voiceTracks = project.audio.filter((a) => a.kind === 'voice' && !a.muted && !audioTrackMuted);
  const fallbackMusic = voiceTracks.length === 0
    ? project.audio.filter((a) => a.kind === 'music' && !a.muted && !audioTrackMuted)
    : [];
  const candidateAudio = [...voiceTracks, ...fallbackMusic];

  for (const track of candidateAudio) {
    if (!track.uri) continue;
    const pcm = await decodeUrlToMono16k(track.uri, rate);
    if (!pcm) continue;
    hasAnySource = true;
    const startSample = Math.floor((track.startMs / 1000) * rate);
    const count = Math.floor((track.durationMs / 1000) * rate);
    const srcOffset = Math.floor(((track.inMs ?? 0) / 1000) * rate);
    for (let i = 0; i < count; i += 1) {
      const dstIdx = startSample + i;
      const srcIdx = (srcOffset + i) % Math.max(1, pcm.length);
      if (dstIdx >= 0 && dstIdx < mix.length) {
        mix[dstIdx] += (pcm[srcIdx] ?? 0) * (track.volume ?? 1);
      }
    }
  }

  if (!hasAnySource) return [];

  let peak = 0;
  for (let i = 0; i < mix.length; i += 1) {
    const abs = Math.abs(mix[i] ?? 0);
    if (abs > peak) peak = abs;
  }
  if (peak < 0.004) return [];

  // Normalize & chunk into <= 24s WAV pieces (< ~800 KB binary each)
  const norm = peak > 1 ? 0.92 / peak : 1;
  if (norm !== 1) {
    for (let i = 0; i < mix.length; i += 1) mix[i] *= norm;
  }

  const chunkMs = 24_000;
  const samplesPerChunk = Math.floor((chunkMs / 1000) * rate);
  const chunks: AudioChunk[] = [];
  for (let startSample = 0; startSample < mix.length; startSample += samplesPerChunk) {
    const endSample = Math.min(mix.length, startSample + samplesPerChunk);
    const slice = mix.subarray(startSample, endSample);
    let chunkPeak = 0;
    for (let i = 0; i < slice.length; i += 1) {
      const a = Math.abs(slice[i] ?? 0);
      if (a > chunkPeak) chunkPeak = a;
    }
    if (chunkPeak < 0.004) continue;
    chunks.push({
      base64: encodeMonoWavBase64(slice, rate),
      mimeType: 'audio/wav',
      startMs: Math.round((startSample / rate) * 1000),
      endMs: Math.round((endSample / rate) * 1000),
    });
  }
  return chunks;
}

export interface AutoCaptionsOptions {
  language?: string;
  karaoke?: boolean;
  onStage?: (stage: string) => void;
  signal?: AbortSignal;
}

/**
 * Run real Speech-to-Text on the project's spoken audio/dialogue and return timed
 * karaoke `OverlayModel` captions ready to insert into `project.overlays`.
 */
export async function generateAutoCaptions(
  project: StudioProject,
  opts: AutoCaptionsOptions = {},
): Promise<{ captions: OverlayModel[]; model: string }> {
  const { language = 'auto', karaoke = true, onStage, signal } = opts;
  const langSpec = STT_LANGUAGES.find((l) => l.id === language) ?? STT_LANGUAGES[0]!;

  onStage?.('Extracting audio track…');
  let chunks: AudioChunk[] = [];

  if (Platform.OS === 'web') {
    chunks = await extractWebAudioChunks(project);
    if (chunks.length === 0) {
      throw new Error(
        'No audible speech or voiceover found in this timeline. Unmute a clip with dialogue or record/import a voiceover first.',
      );
    }
  } else {
    const voiceTrack = project.audio.find((a) => (a.kind === 'voice' || a.kind === 'music') && !a.muted && a.uri);
    if (!voiceTrack) {
      throw new Error(
        'On mobile, record a Voiceover or add an audio track first to run Auto-Captions (video audio demuxing runs automatically on Web).',
      );
    }
    const base64 = await FileSystem.readAsStringAsync(voiceTrack.uri, {
      encoding: FileSystem.EncodingType.Base64,
    });
    const lower = voiceTrack.uri.toLowerCase();
    const mimeType = lower.endsWith('.wav') ? 'audio/wav' : lower.endsWith('.mp3') ? 'audio/mpeg' : 'audio/mp4';
    chunks = [{
      base64,
      mimeType,
      startMs: Math.max(0, voiceTrack.startMs),
      endMs: Math.max(voiceTrack.startMs + 800, voiceTrack.startMs + voiceTrack.durationMs),
    }];
  }

  const allCaptions: OverlayModel[] = [];
  let model = 'stt';

  for (let idx = 0; idx < chunks.length; idx += 1) {
    if (signal?.aborted) throw new Error('Cancelled');
    const c = chunks[idx]!;
    const durationMs = Math.max(500, c.endMs - c.startMs);
    onStage?.(chunks.length > 1 ? `Transcribing part ${idx + 1}/${chunks.length}…` : 'Transcribing spoken words…');

    const prompt = [
      `Transcribe the spoken dialogue cleanly for short video captions (${langSpec.hint}).`,
      `Clip window duration is ${durationMs}ms.`,
      'Reply ONLY with a JSON array of timed caption lines:',
      '[{"startMs":0,"endMs":2200,"text":"First subtitle line"}]',
      'Rules: Keep timestamps in milliseconds inside 0..durationMs, keep each caption concise (under 10 words), never invent dialogue if the clip only contains silence or non-verbal music noise (return [] instead).',
    ].join(' ');

    const res = await gatewayTranscribeAudio({
      audioBase64: c.base64,
      mimeType: c.mimeType,
      prompt,
      signal,
    });
    model = res.model;
    const parsed = parseTranscriptToCaptions(res.transcript, c.startMs, c.endMs, karaoke);
    allCaptions.push(...parsed);
  }

  if (allCaptions.length === 0) {
    throw new Error('No clear spoken dialogue detected in the audio.');
  }
  return { captions: allCaptions, model };
}
