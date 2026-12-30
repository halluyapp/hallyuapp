/**
 * expo-av compatibility layer (Expo SDK 54+ removed expo-av).
 *
 * Re-implements the small subset of the expo-av API Hallyu uses — `Audio.Sound`,
 * `Audio.Recording`, audio mode/permissions and the `AVPlaybackStatus` shape — on top of
 * `expo-audio`, so call sites keep their behaviour. Video playback lives in
 * `components/media/CrossPlatformVideo` (expo-video).
 */
import {
  AudioModule,
  RecordingPresets,
  createAudioPlayer,
  getRecordingPermissionsAsync,
  requestRecordingPermissionsAsync,
  setAudioModeAsync as setExpoAudioModeAsync,
  type AudioPlayer,
  type AudioStatus,
  type RecordingOptions,
} from 'expo-audio';
// eslint-disable-next-line import/no-unresolved
import { createRecordingOptions } from 'expo-audio/build/utils/options';

export type AVPlaybackStatusError = { isLoaded: false; error?: string };
export type AVPlaybackStatusSuccess = {
  isLoaded: true;
  uri?: string;
  positionMillis: number;
  durationMillis?: number;
  playableDurationMillis?: number;
  isPlaying: boolean;
  isBuffering: boolean;
  didJustFinish: boolean;
  isLooping: boolean;
  isMuted: boolean;
  volume: number;
  rate: number;
  shouldPlay: boolean;
  shouldCorrectPitch?: boolean;
  progressUpdateIntervalMillis?: number;
  audioPan?: number;
  pitchCorrectionQuality?: unknown;
};
export type AVPlaybackStatus = AVPlaybackStatusError | AVPlaybackStatusSuccess;

export type AVPlaybackSource = number | { uri: string; headers?: Record<string, string> } | string;
export type AVPlaybackStatusToSet = Partial<{
  shouldPlay: boolean;
  positionMillis: number;
  volume: number;
  isLooping: boolean;
  isMuted: boolean;
  rate: number;
  shouldCorrectPitch: boolean;
  progressUpdateIntervalMillis: number;
}>;

export enum InterruptionModeIOS {
  MixWithOthers = 0,
  DoNotMix = 1,
  DuckOthers = 2,
}
export enum InterruptionModeAndroid {
  DoNotMix = 1,
  DuckOthers = 2,
}

type LegacyAudioMode = Partial<{
  allowsRecordingIOS: boolean;
  playsInSilentModeIOS: boolean;
  staysActiveInBackground: boolean;
  shouldDuckAndroid: boolean;
  playThroughEarpieceAndroid: boolean;
  interruptionModeIOS: InterruptionModeIOS;
  interruptionModeAndroid: InterruptionModeAndroid;
}>;

async function setAudioModeAsync(mode: LegacyAudioMode): Promise<void> {
  const next: Record<string, unknown> = {};
  if (mode.allowsRecordingIOS !== undefined) next.allowsRecording = mode.allowsRecordingIOS;
  if (mode.playsInSilentModeIOS !== undefined) next.playsInSilentMode = mode.playsInSilentModeIOS;
  if (mode.staysActiveInBackground !== undefined) next.shouldPlayInBackground = mode.staysActiveInBackground;
  if (mode.playThroughEarpieceAndroid !== undefined) next.shouldRouteThroughEarpiece = mode.playThroughEarpieceAndroid;
  if (mode.interruptionModeIOS !== undefined) {
    next.interruptionMode =
      mode.interruptionModeIOS === InterruptionModeIOS.MixWithOthers
        ? 'mixWithOthers'
        : mode.interruptionModeIOS === InterruptionModeIOS.DuckOthers
          ? 'duckOthers'
          : 'doNotMix';
  }
  if (mode.interruptionModeAndroid !== undefined || mode.shouldDuckAndroid !== undefined) {
    next.interruptionModeAndroid =
      mode.interruptionModeAndroid === InterruptionModeAndroid.DoNotMix && !mode.shouldDuckAndroid
        ? 'doNotMix'
        : 'duckOthers';
  }
  try {
    await setExpoAudioModeAsync(next as any);
  } catch {
    // Audio mode is best-effort; playback still works with platform defaults.
  }
}

function toAudioSource(source: AVPlaybackSource): any {
  if (typeof source === 'string') return { uri: source };
  return source;
}

function toLegacyStatus(player: AudioPlayer, s?: AudioStatus, extra?: Partial<AVPlaybackStatusSuccess>): AVPlaybackStatus {
  const st: any = s ?? player.currentStatus ?? {};
  const loaded = Boolean(st.isLoaded ?? player.isLoaded);
  if (!loaded) return { isLoaded: false };
  const duration = Number(st.duration ?? player.duration ?? 0);
  return {
    isLoaded: true,
    positionMillis: Math.max(0, Math.round(Number(st.currentTime ?? player.currentTime ?? 0) * 1000)),
    durationMillis: Number.isFinite(duration) && duration > 0 ? Math.round(duration * 1000) : undefined,
    isPlaying: Boolean(st.playing ?? player.playing),
    isBuffering: Boolean(st.isBuffering ?? player.isBuffering),
    didJustFinish: Boolean(st.didJustFinish),
    isLooping: Boolean(st.loop ?? player.loop),
    isMuted: Boolean(st.mute ?? player.muted),
    volume: Number(player.volume ?? 1),
    rate: Number(st.playbackRate ?? player.playbackRate ?? 1),
    shouldPlay: Boolean(st.playing ?? player.playing),
    shouldCorrectPitch: Boolean(st.shouldCorrectPitch ?? player.shouldCorrectPitch),
    ...extra,
  };
}

function waitForLoad(player: AudioPlayer, timeoutMs = 8000): Promise<void> {
  if (player.isLoaded) return Promise.resolve();
  return new Promise((resolve) => {
    let done = false;
    const finish = () => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      sub.remove();
      resolve();
    };
    const sub = player.addListener('playbackStatusUpdate', (s: AudioStatus) => {
      if (s.isLoaded) finish();
    });
    const timer = setTimeout(finish, timeoutMs);
  });
}

class Sound {
  private player: AudioPlayer | null;
  private statusCb: ((status: AVPlaybackStatus) => void) | null = null;
  private sub: { remove: () => void } | null = null;

  constructor(player: AudioPlayer) {
    this.player = player;
    this.sub = player.addListener('playbackStatusUpdate', (s: AudioStatus) => {
      if (this.player) this.statusCb?.(toLegacyStatus(this.player, s));
    });
  }

  static async createAsync(
    source: AVPlaybackSource,
    initialStatus: AVPlaybackStatusToSet = {},
    onPlaybackStatusUpdate?: ((status: AVPlaybackStatus) => void) | null,
    _downloadFirst?: boolean,
  ): Promise<{ sound: Sound; status: AVPlaybackStatus }> {
    const player = createAudioPlayer(toAudioSource(source), {
      updateInterval: initialStatus.progressUpdateIntervalMillis ?? 250,
    } as any);
    const sound = new Sound(player);
    if (onPlaybackStatusUpdate) sound.setOnPlaybackStatusUpdate(onPlaybackStatusUpdate);
    await waitForLoad(player);
    await sound.setStatusAsync(initialStatus);
    return { sound, status: toLegacyStatus(player) };
  }

  private requirePlayer(): AudioPlayer {
    if (!this.player) throw new Error('Cannot complete operation because sound is not loaded.');
    return this.player;
  }

  setOnPlaybackStatusUpdate(cb: ((status: AVPlaybackStatus) => void) | null) {
    this.statusCb = cb;
  }

  async getStatusAsync(): Promise<AVPlaybackStatus> {
    return this.player ? toLegacyStatus(this.player) : { isLoaded: false };
  }

  async setStatusAsync(status: AVPlaybackStatusToSet): Promise<AVPlaybackStatus> {
    const p = this.requirePlayer();
    if (status.volume !== undefined) p.volume = status.volume;
    if (status.isLooping !== undefined) p.loop = status.isLooping;
    if (status.isMuted !== undefined) p.muted = status.isMuted;
    if (status.rate !== undefined) p.setPlaybackRate(status.rate);
    if (status.positionMillis !== undefined && status.positionMillis > 0) {
      await p.seekTo(status.positionMillis / 1000).catch(() => {});
    }
    if (status.shouldPlay === true) p.play();
    if (status.shouldPlay === false) p.pause();
    return toLegacyStatus(p);
  }

  async playAsync() {
    const p = this.requirePlayer();
    p.play();
    return toLegacyStatus(p, undefined, { isPlaying: true, shouldPlay: true });
  }
  async replayAsync(status: AVPlaybackStatusToSet = {}) {
    const p = this.requirePlayer();
    await p.seekTo(0).catch(() => {});
    return this.setStatusAsync({ ...status, shouldPlay: true });
  }
  async playFromPositionAsync(positionMillis: number) {
    const p = this.requirePlayer();
    await p.seekTo(positionMillis / 1000).catch(() => {});
    p.play();
    return toLegacyStatus(p);
  }
  async pauseAsync() {
    const p = this.requirePlayer();
    p.pause();
    return toLegacyStatus(p, undefined, { isPlaying: false, shouldPlay: false });
  }
  async stopAsync() {
    const p = this.requirePlayer();
    p.pause();
    await p.seekTo(0).catch(() => {});
    return toLegacyStatus(p, undefined, { isPlaying: false, shouldPlay: false, positionMillis: 0 });
  }
  async setPositionAsync(positionMillis: number) {
    const p = this.requirePlayer();
    await p.seekTo(positionMillis / 1000).catch(() => {});
    return toLegacyStatus(p);
  }
  async setVolumeAsync(volume: number) {
    const p = this.requirePlayer();
    p.volume = volume;
    return toLegacyStatus(p);
  }
  async setRateAsync(rate: number, _shouldCorrectPitch?: boolean) {
    const p = this.requirePlayer();
    p.setPlaybackRate(rate);
    return toLegacyStatus(p);
  }
  async setIsLoopingAsync(isLooping: boolean) {
    const p = this.requirePlayer();
    p.loop = isLooping;
    return toLegacyStatus(p);
  }
  async setIsMutedAsync(isMuted: boolean) {
    const p = this.requirePlayer();
    p.muted = isMuted;
    return toLegacyStatus(p);
  }
  async unloadAsync(): Promise<AVPlaybackStatus> {
    const p = this.player;
    this.player = null;
    this.statusCb = null;
    this.sub?.remove();
    this.sub = null;
    if (p) {
      try {
        p.pause();
      } catch {
        // ignore
      }
      try {
        p.remove();
      } catch {
        // ignore
      }
    }
    return { isLoaded: false };
  }
}

export type RecordingStatus = {
  canRecord: boolean;
  isRecording: boolean;
  isDoneRecording: boolean;
  durationMillis: number;
  metering?: number;
  uri?: string | null;
};

type LegacyRecordingOptions = RecordingOptions & { isMeteringEnabled?: boolean; keepAudioActiveHint?: boolean };

const HIGH_QUALITY: LegacyRecordingOptions = { ...RecordingPresets.HIGH_QUALITY };
const LOW_QUALITY: LegacyRecordingOptions = { ...RecordingPresets.LOW_QUALITY };

class Recording {
  private recorder: any = null;
  private statusCb: ((status: RecordingStatus) => void) | null = null;
  private intervalMs = 500;
  private timer: ReturnType<typeof setInterval> | null = null;
  private done = false;
  private uri: string | null = null;

  static async createAsync(
    options: LegacyRecordingOptions = HIGH_QUALITY,
    onRecordingStatusUpdate?: ((status: RecordingStatus) => void) | null,
    progressUpdateIntervalMillis?: number | null,
  ): Promise<{ recording: Recording; status: RecordingStatus }> {
    const recording = new Recording();
    if (progressUpdateIntervalMillis) recording.setProgressUpdateInterval(progressUpdateIntervalMillis);
    if (onRecordingStatusUpdate) recording.setOnRecordingStatusUpdate(onRecordingStatusUpdate);
    await recording.prepareToRecordAsync(options);
    await recording.startAsync();
    return { recording, status: await recording.getStatusAsync() };
  }

  setProgressUpdateInterval(ms: number) {
    this.intervalMs = Math.max(30, ms);
    if (this.timer) {
      this.stopTimer();
      this.startTimer();
    }
  }

  setOnRecordingStatusUpdate(cb: ((status: RecordingStatus) => void) | null) {
    this.statusCb = cb;
  }

  private snapshot(): RecordingStatus {
    if (!this.recorder) {
      return { canRecord: false, isRecording: false, isDoneRecording: this.done, durationMillis: 0, uri: this.uri };
    }
    let st: any = {};
    try {
      st = this.recorder.getStatus?.() ?? {};
    } catch {
      st = {};
    }
    return {
      canRecord: Boolean(st.canRecord ?? !this.done),
      isRecording: Boolean(st.isRecording ?? this.recorder.isRecording),
      isDoneRecording: this.done,
      durationMillis: Number(st.durationMillis ?? (this.recorder.currentTime ?? 0) * 1000),
      metering: typeof st.metering === 'number' ? st.metering : undefined,
      uri: st.url ?? this.recorder.uri ?? this.uri,
    };
  }

  private startTimer() {
    if (!this.statusCb || this.timer) return;
    this.timer = setInterval(() => this.statusCb?.(this.snapshot()), this.intervalMs);
  }
  private stopTimer() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  async prepareToRecordAsync(options: LegacyRecordingOptions = HIGH_QUALITY): Promise<RecordingStatus> {
    const { keepAudioActiveHint: _k, ...rest } = options as any;
    const opts = { ...rest, isMeteringEnabled: Boolean(options.isMeteringEnabled) };
    const Ctor = (AudioModule as any).AudioRecorder;
    this.recorder = new Ctor(createRecordingOptions(opts as any));
    await this.recorder.prepareToRecordAsync(opts);
    return this.snapshot();
  }

  async startAsync(): Promise<RecordingStatus> {
    if (!this.recorder) throw new Error('Recording is not prepared.');
    this.recorder.record();
    this.startTimer();
    return this.snapshot();
  }

  async pauseAsync(): Promise<RecordingStatus> {
    this.recorder?.pause?.();
    return this.snapshot();
  }

  async getStatusAsync(): Promise<RecordingStatus> {
    return this.snapshot();
  }

  getURI(): string | null {
    return this.uri ?? this.recorder?.uri ?? null;
  }

  async stopAndUnloadAsync(): Promise<RecordingStatus> {
    this.stopTimer();
    const r = this.recorder;
    if (!r) return this.snapshot();
    try {
      await r.stop();
    } finally {
      this.uri = r.uri ?? this.uri;
      this.done = true;
      const status = this.snapshot();
      this.recorder = null;
      try {
        r.release?.();
      } catch {
        // ignore
      }
      this.statusCb = null;
      return { ...status, isRecording: false, isDoneRecording: true, uri: this.uri };
    }
  }
}

// eslint-disable-next-line import/export -- value + type namespace merge mirrors the expo-av API shape.
export const Audio = {
  Sound,
  Recording,
  setAudioModeAsync,
  getPermissionsAsync: getRecordingPermissionsAsync,
  requestPermissionsAsync: requestRecordingPermissionsAsync,
  RecordingOptionsPresets: { HIGH_QUALITY, LOW_QUALITY },
};

// Type namespace so `Audio.Sound` / `Audio.Recording` still work as types at call sites.
// eslint-disable-next-line @typescript-eslint/no-namespace, import/export
export declare namespace Audio {
  type Sound = InstanceType<typeof Sound>;
  type Recording = InstanceType<typeof Recording>;
}
