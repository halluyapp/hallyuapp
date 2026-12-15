import { Platform } from 'react-native';

export interface NativeExportClipSpec {
  id: string;
  uri: string;
  still: boolean;
  inMs: number;
  outMs: number;
  speed: number;
  reverse: boolean;
  volume: number;
  muted: boolean;
  rotate: number;
  flipH: boolean;
  flipV: boolean;
  exposure: number;
  contrast: number;
  saturation: number;
  temperature: number;
  vignette: number;
}

export interface NativeExportAudioSpec {
  id: string;
  kind: 'music' | 'voice' | 'sfx';
  uri: string;
  startMs: number;
  inMs: number;
  durationMs: number;
  sourceDurationMs: number;
  volume: number;
  fadeInMs: number;
  fadeOutMs: number;
  loop: boolean;
  ducking: boolean;
  speed: number;
  pitch: number;
  voiceEffect: string;
  noiseReduction: number;
  voiceIsolation: number;
}

export interface NativeExportOverlaySpec {
  id: string;
  kind: string;
  text: string;
  x: number;
  y: number;
  scale: number;
  rotation: number;
  opacity: number;
  startMs: number;
  endMs: number;
  fontSize: number;
  color: string;
  boxColor?: string | null;
}

export interface NativeExportJobSpec {
  outPath: string;
  width: number;
  height: number;
  fps: number;
  bitrateBps: number;
  codec: 'h264' | 'hevc';
  totalMs: number;
  clips: NativeExportClipSpec[];
  audio: NativeExportAudioSpec[];
  overlays: NativeExportOverlaySpec[];
}

export interface NativeExportOutput {
  uri: string;
  bytes: number;
  durationMs: number;
  width: number;
  height: number;
  encoder: 'media3' | 'avfoundation';
}

interface NativeModuleBridge {
  isSupported(): boolean;
  exportProject(specJson: string): Promise<NativeExportOutput>;
  getProgress(): number;
  cancelExport(): void;
}

let cachedMod: NativeModuleBridge | null | undefined;

export function getNativeExportModule(): NativeModuleBridge | null {
  if (Platform.OS === 'web') return null;
  if (cachedMod !== undefined) return cachedMod;
  try {
    // Late-bound require so Expo Go / Web never fail when the custom dev client binary isn't linked yet
    const req = eval('require') as (id: string) => { requireOptionalNativeModule?: <T>(name: string) => T | null };
    const core = req('expo-modules-core');
    const mod = core?.requireOptionalNativeModule?.<NativeModuleBridge>('HallyuNativeExport') ?? null;
    cachedMod = mod && typeof mod.exportProject === 'function' ? mod : null;
  } catch {
    cachedMod = null;
  }
  return cachedMod;
}
