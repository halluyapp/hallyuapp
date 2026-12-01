// Voice notes for the Nari DM.
//
// The recording never touches a provider credential. It is posted to the `operator-voice` Edge
// Function, which holds `GEMINI_VOICE_API_KEY` as a function secret and talks to Gemini for
// speech-to-text and speech-out. The client only ever sees the transcript, Nari's reply (which
// arrives through the ordinary DM thread) and any synthesised audio the function returns.
//
// Gemini is the voice engine only: the transcript is handed to the same Nari DM, so thinking,
// tools, memory and permissions stay in Hallyu's own operator backend.

import { Audio } from 'expo-av';
import * as FileSystem from 'expo-file-system';
import { Platform } from 'react-native';
import { SUPABASE_ANON_KEY, SUPABASE_URL } from '../../constants/keys';
import { ensureBackendSessionToken } from './client';

export interface VoiceStatus {
  configured: boolean;
  stt_ready?: boolean;
  tts_ready?: boolean;
  voice_model?: string;
  endpoint?: string;
  note?: string;
  error?: string | null;
}

export interface VoiceTurnResponse {
  ok: boolean;
  transcript?: string;
  stage?: string;
  error?: string;
  [key: string]: unknown;
}

export interface VoiceClip {
  audioBase64: string;
  mimeType: string;
  durationMs: number;
}

export class VoiceError extends Error {
  readonly status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = 'VoiceError';
    this.status = status;
  }
}

async function callVoice<T>(payload: Record<string, unknown>): Promise<T> {
  if (!SUPABASE_URL || !SUPABASE_ANON_KEY) {
    throw new VoiceError('This build has no backend connection configured.', 0);
  }
  const token = await ensureBackendSessionToken();
  if (!token) {
    throw new VoiceError('Sign in to talk to Nari.', 401);
  }

  const response = await fetch(`${SUPABASE_URL}/functions/v1/operator-voice`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      apikey: SUPABASE_ANON_KEY,
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(payload),
  });

  const text = await response.text().catch(() => '');
  let parsed: (T & { error?: string }) | null = null;
  try {
    parsed = text ? (JSON.parse(text) as T & { error?: string }) : null;
  } catch {
    parsed = null;
  }

  if (!response.ok) {
    const message =
      parsed?.error ||
      text.slice(0, 300) ||
      `Voice request failed (${response.status})`;
    throw new VoiceError(message, response.status);
  }

  return (parsed ?? ({} as T)) as T;
}

export const voiceApi = {
  /** Whether the server holds the Gemini voice secret. Never returns the key itself. */
  status: () => callVoice<VoiceStatus>({ action: 'status' }),
  /** Status plus a real round-trip to Gemini, so "configured" is proven, not assumed. */
  healthProbe: () => callVoice<VoiceStatus>({ action: 'status', probe: true }),
  transcribe: (audioBase64: string, mimeType: string) =>
    callVoice<{ ok: boolean; transcript?: string; voice_model?: string; error?: string }>({
      action: 'transcribe',
      audio_base64: audioBase64,
      mime_type: mimeType,
    }),
  /** Spoken reply. Degrades honestly: tts_synthesized=false means read the text instead. */
  synthesize: (text: string, voiceName?: string) =>
    callVoice<{
      ok: boolean;
      tts_synthesized: boolean;
      degraded_to_text: boolean;
      audio_base64: string | null;
      audio_mime_type: string | null;
      voice_model?: string;
      fallback_reason?: string | null;
    }>({ action: 'synthesize', text, voice_name: voiceName }),
  /** Transcribe (or accept a transcript) and hand the turn to the same Nari DM. */
  turn: (input: { audioBase64?: string; mimeType?: string; transcript?: string }) =>
    callVoice<VoiceTurnResponse>({
      action: 'voice_turn',
      audio_base64: input.audioBase64,
      mime_type: input.mimeType,
      transcript: input.transcript,
    }),
};

// ── Recording ────────────────────────────────────────────────────────────────────────────────
//
// Native uses expo-av's recorder. Web has no file on disk to read back, so it uses MediaRecorder
// and base64-encodes the blob directly. Both produce the same shape for the Edge Function.

interface WebRecorderState {
  recorder: any;
  stream: any;
  chunks: any[];
  startedAt: number;
  mimeType: string;
  audioCtx?: any;
  levelTimer?: ReturnType<typeof setInterval>;
}

/** Live input level while recording, 0 (silence) … 1 (loud). Drives waveforms and silence detection. */
export type VoiceLevelListener = (level: number) => void;

export interface StartVoiceNoteOptions {
  onLevel?: VoiceLevelListener;
}

/** Maps expo-av metering (dBFS, about -160…0) to 0…1 with a floor around -55 dB. */
function levelFromDb(db: number | undefined): number {
  if (typeof db !== 'number' || !Number.isFinite(db)) return 0;
  return Math.max(0, Math.min(1, (db + 55) / 50));
}

function stopWebLevel(state: WebRecorderState): void {
  if (state.levelTimer) clearInterval(state.levelTimer);
  try {
    state.audioCtx?.close?.();
  } catch {
    // ignore
  }
}

let nativeRecording: Audio.Recording | null = null;
let nativeStartedAt = 0;
let webRecorder: WebRecorderState | null = null;

export function isRecordingVoiceNote(): boolean {
  return Boolean(nativeRecording) || Boolean(webRecorder);
}

export async function startVoiceNote(options: StartVoiceNoteOptions = {}): Promise<void> {
  if (isRecordingVoiceNote()) return;
  const { onLevel } = options;

  if (Platform.OS === 'web') {
    const nav = (globalThis as any).navigator;
    const MediaRecorderCtor = (globalThis as any).MediaRecorder;
    if (!nav?.mediaDevices?.getUserMedia || !MediaRecorderCtor) {
      throw new VoiceError('This browser cannot record audio.', 501);
    }
    const stream = await nav.mediaDevices.getUserMedia({ audio: true });
    const recorder = new MediaRecorderCtor(stream);
    const chunks: any[] = [];
    recorder.ondataavailable = (event: any) => {
      if (event?.data?.size) chunks.push(event.data);
    };
    recorder.start();
    const state: WebRecorderState = {
      recorder,
      stream,
      chunks,
      startedAt: Date.now(),
      mimeType: String(recorder.mimeType || 'audio/webm'),
    };
    const AudioContextCtor = (globalThis as any).AudioContext || (globalThis as any).webkitAudioContext;
    if (onLevel && AudioContextCtor) {
      try {
        const audioCtx = new AudioContextCtor();
        const source = audioCtx.createMediaStreamSource(stream);
        const analyser = audioCtx.createAnalyser();
        analyser.fftSize = 512;
        source.connect(analyser);
        const data = new Uint8Array(analyser.fftSize);
        state.audioCtx = audioCtx;
        state.levelTimer = setInterval(() => {
          analyser.getByteTimeDomainData(data);
          let sum = 0;
          for (let i = 0; i < data.length; i += 1) {
            const v = (data[i] - 128) / 128;
            sum += v * v;
          }
          const rms = Math.sqrt(sum / data.length);
          onLevel(Math.max(0, Math.min(1, rms * 4)));
        }, 80);
      } catch {
        // Level metering is decorative; recording still works without it.
      }
    }
    webRecorder = state;
    return;
  }

  const permission = await Audio.requestPermissionsAsync();
  if (!permission.granted) {
    throw new VoiceError('Microphone permission is required to send a voice note.', 403);
  }
  await Audio.setAudioModeAsync({ allowsRecordingIOS: true, playsInSilentModeIOS: true });
  const recording = new Audio.Recording();
  await recording.prepareToRecordAsync({ ...Audio.RecordingOptionsPresets.HIGH_QUALITY, isMeteringEnabled: Boolean(onLevel) });
  if (onLevel) {
    recording.setProgressUpdateInterval(80);
    recording.setOnRecordingStatusUpdate((status) => {
      if (status.isRecording) onLevel(levelFromDb(status.metering));
    });
  }
  await recording.startAsync();
  nativeRecording = recording;
  nativeStartedAt = Date.now();
}

function mimeTypeFromUri(uri: string): string {
  const extension = uri.split('?')[0].split('.').pop()?.toLowerCase() ?? '';
  if (extension === 'm4a' || extension === 'mp4') return 'audio/mp4';
  if (extension === 'caf') return 'audio/x-caf';
  if (extension === '3gp') return 'audio/3gpp';
  if (extension === 'webm') return 'audio/webm';
  if (extension === 'wav') return 'audio/wav';
  return 'audio/mp4';
}

function base64FromBytes(bytes: Uint8Array): string {
  const btoaImpl = (globalThis as any).btoa as ((input: string) => string) | undefined;
  let binary = '';
  const chunkSize = 0x8000;
  for (let index = 0; index < bytes.length; index += chunkSize) {
    binary += String.fromCharCode(...Array.from(bytes.subarray(index, index + chunkSize)));
  }
  if (!btoaImpl) throw new VoiceError('This browser cannot encode audio.', 501);
  return btoaImpl(binary);
}

export async function stopVoiceNote(): Promise<VoiceClip> {
  if (webRecorder) {
    const { recorder, stream, chunks, startedAt, mimeType } = webRecorder;
    stopWebLevel(webRecorder);
    webRecorder = null;
    const stopped = new Promise<void>((resolve) => {
      recorder.onstop = () => resolve();
    });
    recorder.stop();
    await stopped;
    stream?.getTracks?.().forEach((track: any) => track.stop());

    const BlobCtor = (globalThis as any).Blob;
    const blob = new BlobCtor(chunks, { type: mimeType });
    const buffer = await blob.arrayBuffer();
    if (!buffer?.byteLength) throw new VoiceError('Nothing was recorded.', 422);
    return {
      audioBase64: base64FromBytes(new Uint8Array(buffer)),
      mimeType: mimeType.split(';')[0] || 'audio/webm',
      durationMs: Date.now() - startedAt,
    };
  }

  const recording = nativeRecording;
  if (!recording) throw new VoiceError('No voice note is recording.', 409);
  nativeRecording = null;
  await recording.stopAndUnloadAsync();
  await Audio.setAudioModeAsync({ allowsRecordingIOS: false });
  const uri = recording.getURI();
  if (!uri) throw new VoiceError('The recording produced no audio.', 422);
  const audioBase64 = await FileSystem.readAsStringAsync(uri, {
    encoding: FileSystem.EncodingType.Base64,
  });
  if (!audioBase64) throw new VoiceError('The recording produced no audio.', 422);
  return {
    audioBase64,
    mimeType: mimeTypeFromUri(uri),
    durationMs: Date.now() - nativeStartedAt,
  };
}

export async function cancelVoiceNote(): Promise<void> {
  if (webRecorder) {
    const { recorder, stream } = webRecorder;
    stopWebLevel(webRecorder);
    webRecorder = null;
    try {
      recorder.stop();
    } catch {
      // already stopped
    }
    stream?.getTracks?.().forEach((track: any) => track.stop());
    return;
  }
  const recording = nativeRecording;
  nativeRecording = null;
  if (!recording) return;
  try {
    await recording.stopAndUnloadAsync();
  } catch {
    // already unloaded
  }
  await Audio.setAudioModeAsync({ allowsRecordingIOS: false }).catch(() => {});
}

// ── TTS Playback ────────────────────────────────────────────────────────────────────────────────

let activeWebAudio: any = null;
let activeNativeSound: Audio.Sound | null = null;

export async function stopVoicePlayback(): Promise<void> {
  if (activeWebAudio) {
    try {
      activeWebAudio.pause();
      activeWebAudio.currentTime = 0;
    } catch {
      // ignore
    }
    activeWebAudio = null;
  }
  if (activeNativeSound) {
    const sound = activeNativeSound;
    activeNativeSound = null;
    try {
      await sound.stopAsync();
      await sound.unloadAsync();
    } catch {
      // ignore
    }
  }
}

export async function playVoiceAudio(audioBase64: string, mimeType = 'audio/wav', onFinish?: () => void): Promise<void> {
  await stopVoicePlayback();

  if (Platform.OS === 'web') {
    const AudioCtor = (globalThis as any).Audio;
    if (!AudioCtor) throw new VoiceError('This browser cannot play audio.', 501);
    const audio = new AudioCtor(`data:${mimeType};base64,${audioBase64}`);
    activeWebAudio = audio;
    audio.onended = () => {
      if (activeWebAudio === audio) activeWebAudio = null;
      onFinish?.();
    };
    audio.onerror = () => {
      if (activeWebAudio === audio) activeWebAudio = null;
      onFinish?.();
    };
    await audio.play();
    return;
  }

  const ext = mimeType.includes('mp3') ? 'mp3' : mimeType.includes('ogg') ? 'ogg' : 'wav';
  const dir = FileSystem.cacheDirectory ?? FileSystem.documentDirectory;
  if (!dir) throw new VoiceError('Device cache directory unavailable for audio playback.', 500);
  const path = `${dir}nari-tts-${Date.now()}.${ext}`;
  await FileSystem.writeAsStringAsync(path, audioBase64, { encoding: FileSystem.EncodingType.Base64 });
  await Audio.setAudioModeAsync({ allowsRecordingIOS: false, playsInSilentModeIOS: true });
  const { sound } = await Audio.Sound.createAsync({ uri: path }, { shouldPlay: true });
  activeNativeSound = sound;
  sound.setOnPlaybackStatusUpdate((status) => {
    if ('didJustFinish' in status && status.didJustFinish) {
      if (activeNativeSound === sound) activeNativeSound = null;
      void sound.unloadAsync().catch(() => {});
      void FileSystem.deleteAsync(path, { idempotent: true }).catch(() => {});
      onFinish?.();
    }
  });
}

