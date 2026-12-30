// Voice notes for the Nari DM.
//
// The recording never touches a provider credential. It is posted to the `operator-voice` Edge
// Function, which holds the Rork AI gateway key as a function secret and routes speech-to-text
// and speech-out through the gateway (`transcription-model` / `speech-model` routes). The client
// only ever sees the transcript, Nari's reply (which arrives through the ordinary DM thread) and
// any synthesised audio the function returns.
//
// The gateway is the voice engine only: the transcript is handed to the same Nari DM, so thinking,
// tools, memory and permissions stay in Hallyu's own operator backend.

import { Audio } from '../av';
import * as FileSystem from 'expo-file-system/legacy';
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

export interface VoiceTurnToolUse {
  tool: string;
  ok: boolean;
  summary?: string;
  undo_id?: string | null;
}

export interface VoiceTurnHistoryItem {
  role: 'user' | 'assistant';
  content: string;
}

export interface VoiceTurnResponse {
  ok: boolean;
  transcript?: string;
  reply?: string;
  tools_used?: VoiceTurnToolUse[];
  tts_synthesized?: boolean;
  degraded_to_text?: boolean;
  audio_base64?: string | null;
  audio_mime_type?: string | null;
  fallback_reason?: string | null;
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

export async function checkMicPermission(): Promise<'granted' | 'denied' | 'prompt' | 'unknown'> {
  if (Platform.OS === 'web') {
    try {
      const nav = (globalThis as any).navigator;
      if (nav?.permissions?.query) {
        const res = await nav.permissions.query({ name: 'microphone' });
        if (res?.state === 'granted' || res?.state === 'denied' || res?.state === 'prompt') {
          return res.state;
        }
      }
    } catch {
      // permissions query not supported
    }
    return 'unknown';
  }
  try {
    const res = await Audio.getPermissionsAsync();
    if (res.granted) return 'granted';
    return res.canAskAgain === false ? 'denied' : 'prompt';
  } catch {
    return 'unknown';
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
  /** Whether the server holds the gateway voice key. Never returns the key itself. */
  status: () => callVoice<VoiceStatus>({ action: 'status' }),
  /** Status plus a real round-trip to the gateway catalog, so "configured" is proven, not assumed. */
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
  /** Transcribe (or accept a transcript) and run unified Nari agent synchronously with TTS. */
  turn: (input: { audioBase64?: string; mimeType?: string; transcript?: string; history?: VoiceTurnHistoryItem[] }) =>
    callVoice<VoiceTurnResponse>({
      action: 'voice_turn',
      audio_base64: input.audioBase64,
      mime_type: input.mimeType,
      transcript: input.transcript,
      history: input.history,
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
  meterTimer?: ReturnType<typeof setInterval>;
  audioCtx?: any;
}

export interface StartVoiceNoteOptions {
  onLevel?: (level: number) => void;
}

let nativeRecording: Audio.Recording | null = null;
let nativeStartedAt = 0;
let webRecorder: WebRecorderState | null = null;

export function isRecordingVoiceNote(): boolean {
  return Boolean(nativeRecording) || Boolean(webRecorder);
}

function cleanupWebMetering(state: WebRecorderState | null) {
  if (!state) return;
  if (state.meterTimer) {
    clearInterval(state.meterTimer);
    state.meterTimer = undefined;
  }
  if (state.audioCtx) {
    try {
      void state.audioCtx.close?.();
    } catch {
      // ignore
    }
    state.audioCtx = undefined;
  }
}

function friendlyWebMicError(err: unknown): VoiceError {
  const name = (err as { name?: string })?.name || '';
  const msg = (err as { message?: string })?.message || '';
  if (name === 'NotAllowedError' || name === 'PermissionDeniedError' || /denied|not allowed/i.test(msg)) {
    return new VoiceError(
      'Microphone access was blocked by the browser. Click the camera/mic icon in your address bar to allow microphone access, then try again.',
      403,
    );
  }
  if (name === 'NotFoundError' || name === 'DevicesNotFoundError' || /requested device not found/i.test(msg)) {
    return new VoiceError('No microphone device was found. Connect a mic or type your message instead.', 404);
  }
  if (name === 'NotReadableError' || name === 'TrackStartError') {
    return new VoiceError('Your microphone is busy in another app or tab. Close it and try again.', 409);
  }
  if (name === 'SecurityError') {
    return new VoiceError('Microphone recording requires a secure (HTTPS) connection.', 403);
  }
  return new VoiceError(msg || 'Could not start microphone recording.', 500);
}

export async function startVoiceNote(options?: StartVoiceNoteOptions): Promise<void> {
  if (isRecordingVoiceNote()) return;

  if (Platform.OS === 'web') {
    const nav = (globalThis as any).navigator;
    const MediaRecorderCtor = (globalThis as any).MediaRecorder;
    if (!nav?.mediaDevices?.getUserMedia || !MediaRecorderCtor) {
      throw new VoiceError('This browser cannot record audio. Try Chrome, Safari, or Edge over HTTPS.', 501);
    }
    let stream: any;
    try {
      stream = await nav.mediaDevices.getUserMedia({ audio: true });
    } catch (err) {
      throw friendlyWebMicError(err);
    }
    let recorder: any;
    try {
      recorder = new MediaRecorderCtor(stream);
    } catch (err) {
      stream?.getTracks?.().forEach((track: any) => track.stop());
      throw friendlyWebMicError(err);
    }
    const chunks: any[] = [];
    recorder.ondataavailable = (event: any) => {
      if (event?.data?.size) chunks.push(event.data);
    };
    recorder.start();

    let meterTimer: ReturnType<typeof setInterval> | undefined;
    let audioCtx: any;
    if (options?.onLevel) {
      try {
        const AudioCtxCtor = (globalThis as any).AudioContext || (globalThis as any).webkitAudioContext;
        if (AudioCtxCtor) {
          audioCtx = new AudioCtxCtor();
          const source = audioCtx.createMediaStreamSource(stream);
          const analyser = audioCtx.createAnalyser();
          analyser.fftSize = 256;
          source.connect(analyser);
          const data = new Uint8Array(analyser.frequencyBinCount);
          meterTimer = setInterval(() => {
            try {
              analyser.getByteTimeDomainData(data);
              let sum = 0;
              for (let i = 0; i < data.length; i += 1) {
                const v = (data[i] - 128) / 128;
                sum += v * v;
              }
              const rms = Math.sqrt(sum / data.length);
              const normalized = Math.min(1, Math.max(0, rms * 3.2));
              options.onLevel?.(normalized);
            } catch {
              // ignore metering error
            }
          }, 80);
        }
      } catch {
        // Web Audio metering unavailable; recording still proceeds
      }
    }

    webRecorder = {
      recorder,
      stream,
      chunks,
      startedAt: Date.now(),
      mimeType: String(recorder.mimeType || 'audio/webm'),
      meterTimer,
      audioCtx,
    };
    return;
  }

  const permission = await Audio.requestPermissionsAsync();
  if (!permission.granted) {
    throw new VoiceError('Microphone permission is required. Enable it in device Settings and try again.', 403);
  }
  await Audio.setAudioModeAsync({ allowsRecordingIOS: true, playsInSilentModeIOS: true });
  const recording = new Audio.Recording();
  await recording.prepareToRecordAsync({
    ...Audio.RecordingOptionsPresets.HIGH_QUALITY,
    isMeteringEnabled: true,
  });
  if (options?.onLevel) {
    recording.setProgressUpdateInterval(90);
    recording.setOnRecordingStatusUpdate((status) => {
      if (status.isRecording && typeof status.metering === 'number') {
        const normalized = Math.max(0, Math.min(1, (status.metering + 60) / 60));
        options.onLevel?.(normalized);
      }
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
    const state = webRecorder;
    const { recorder, stream, chunks, startedAt, mimeType } = state;
    webRecorder = null;
    cleanupWebMetering(state);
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
    const state = webRecorder;
    const { recorder, stream } = state;
    webRecorder = null;
    cleanupWebMetering(state);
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

