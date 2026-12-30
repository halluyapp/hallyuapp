/**
 * Real waveform peak extraction + persistent AsyncStorage peak cache for audio lanes.
 *
 * - Web: Decodes via Web Audio API `AudioContext.decodeAudioData`, with RIFF/WAV fallback.
 * - Native & Data URIs: Parses genuine RIFF/WAVE PCM (8/16/24/32-bit int & IEEE float) directly.
 * - Fallback: When compressed remote audio cannot be decoded on a platform without a
 *   native extractor yet, renders deterministic `syntheticPeaks` and explicitly labels
 *   `source: 'synthetic'` via `waveformPeaksWithMeta`.
 */

import AsyncStorage from '@react-native-async-storage/async-storage';

export interface WaveformResult {
  peaks: number[];
  source: 'pcm' | 'synthetic';
}

const PERSIST_KEY = 'hallyu.studio.wavePeaks.v1';
const MAX_PERSIST_ENTRIES = 48;

const memCache = new Map<string, Promise<WaveformResult>>();
let persistIndexLoaded = false;
let persistIndex: Record<string, WaveformResult> = {};

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** Deterministic decorative peaks when compressed PCM decoding is unavailable. */
export function syntheticPeaks(seed: string, buckets = 96): number[] {
  let h = hash(seed);
  const out: number[] = [];
  for (let i = 0; i < buckets; i++) {
    h = (h * 1664525 + 1013904223) >>> 0;
    const base = 0.25 + (((h >>> 16) % 1000) / 1000) * 0.7;
    const env = 0.6 + 0.4 * Math.sin((i / buckets) * Math.PI * 3 + (h % 7));
    out.push(Math.max(0.08, Math.min(1, base * env)));
  }
  return out;
}

/**
 * Pure RIFF/WAVE PCM peak extractor (8-bit unsigned, 16/24/32-bit signed, 32-bit IEEE float).
 * Safe in Node tests, React Native JSI, and Web browsers without AudioContext.
 */
export function decodeWavPcmPeaks(bytes: Uint8Array, buckets = 96): number[] | null {
  if (bytes.byteLength < 44 || buckets <= 0) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const tag = (off: number) =>
    String.fromCharCode(bytes[off]!, bytes[off + 1]!, bytes[off + 2]!, bytes[off + 3]!);

  if (tag(0) !== 'RIFF' || tag(8) !== 'WAVE') return null;

  let offset = 12;
  let audioFormat = 1;
  let channels = 1;
  let bitsPerSample = 16;
  let dataStart = -1;
  let dataSize = 0;

  while (offset + 8 <= bytes.byteLength) {
    const id = tag(offset);
    const size = view.getUint32(offset + 4, true);
    const payloadStart = offset + 8;
    if (id === 'fmt ' && size >= 16 && payloadStart + 16 <= bytes.byteLength) {
      audioFormat = view.getUint16(payloadStart, true);
      channels = Math.max(1, view.getUint16(payloadStart + 2, true));
      bitsPerSample = view.getUint16(payloadStart + 14, true);
    } else if (id === 'data') {
      dataStart = payloadStart;
      dataSize = Math.min(size, bytes.byteLength - payloadStart);
      break;
    }
    offset = payloadStart + size + (size % 2);
  }

  if (dataStart < 0 || dataSize <= 0) return null;
  const bytesPerSample = Math.max(1, bitsPerSample >> 3);
  const frameSize = bytesPerSample * channels;
  const totalFrames = Math.floor(dataSize / frameSize);
  if (totalFrames <= 0) return null;

  const framesPerBucket = Math.max(1, Math.floor(totalFrames / buckets));
  const stride = Math.max(1, Math.floor(framesPerBucket / 64));
  const peaks: number[] = [];

  for (let b = 0; b < buckets; b++) {
    const fStart = b * framesPerBucket;
    const fEnd = b === buckets - 1 ? totalFrames : Math.min(totalFrames, fStart + framesPerBucket);
    let maxAbs = 0;
    for (let f = fStart; f < fEnd; f += stride) {
      const sampleOff = dataStart + f * frameSize;
      if (sampleOff + bytesPerSample > bytes.byteLength) break;
      let val = 0;
      if (audioFormat === 3 && bitsPerSample === 32) {
        val = Math.abs(view.getFloat32(sampleOff, true));
      } else if (bitsPerSample === 16) {
        val = Math.abs(view.getInt16(sampleOff, true)) / 32768;
      } else if (bitsPerSample === 8) {
        val = Math.abs((bytes[sampleOff]! - 128) / 128);
      } else if (bitsPerSample === 24 && sampleOff + 2 < bytes.byteLength) {
        const raw =
          bytes[sampleOff]! | (bytes[sampleOff + 1]! << 8) | (bytes[sampleOff + 2]! << 16);
        const signed = raw & 0x800000 ? raw | ~0xffffff : raw;
        val = Math.abs(signed) / 8388608;
      } else if (bitsPerSample === 32) {
        val = Math.abs(view.getInt32(sampleOff, true)) / 2147483648;
      }
      if (val > maxAbs) maxAbs = val;
    }
    peaks.push(Number(Math.min(1, maxAbs * 1.15).toFixed(3)));
  }

  return peaks;
}

function decodeBase64ToBytes(b64: string): Uint8Array | null {
  try {
    if (typeof atob === 'function') {
      const bin = atob(b64);
      const out = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
      return out;
    }
    if (typeof Buffer !== 'undefined') {
      return new Uint8Array(Buffer.from(b64, 'base64'));
    }
    return null;
  } catch {
    return null;
  }
}

async function ensurePersistLoaded(): Promise<void> {
  if (persistIndexLoaded) return;
  persistIndexLoaded = true;
  try {
    const raw = await AsyncStorage.getItem(PERSIST_KEY);
    if (!raw) return;
    const parsed = JSON.parse(raw) as Record<string, WaveformResult>;
    if (parsed && typeof parsed === 'object') persistIndex = parsed;
  } catch {
    /* AsyncStorage unavailable */
  }
}

async function savePersistEntry(key: string, val: WaveformResult): Promise<void> {
  if (val.source !== 'pcm') return;
  try {
    persistIndex[key] = val;
    const keys = Object.keys(persistIndex);
    if (keys.length > MAX_PERSIST_ENTRIES) {
      delete persistIndex[keys[0]!];
    }
    await AsyncStorage.setItem(PERSIST_KEY, JSON.stringify(persistIndex));
  } catch {
    /* quota best-effort */
  }
}

async function peaksFromWeb(uri: string, buckets: number): Promise<number[] | null> {
  try {
    const res = await fetch(uri);
    const buf = await res.arrayBuffer();
    const wav = decodeWavPcmPeaks(new Uint8Array(buf), buckets);
    if (wav) return wav;
    const Ctx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return null;
    const ctx = new Ctx();
    const audio = await ctx.decodeAudioData(buf);
    const data = audio.getChannelData(0);
    const step = Math.max(1, Math.floor(data.length / buckets));
    const peaks: number[] = [];
    for (let i = 0; i < buckets; i++) {
      let max = 0;
      const start = i * step;
      for (let j = start; j < start + step && j < data.length; j += 4) {
        const v = Math.abs(data[j]!);
        if (v > max) max = v;
      }
      peaks.push(Number(Math.min(1, max * 1.4).toFixed(3)));
    }
    void ctx.close();
    return peaks;
  } catch {
    return null;
  }
}

async function peaksFromWavUri(uri: string, buckets: number): Promise<number[] | null> {
  try {
    if (uri.startsWith('data:') && uri.includes('base64,')) {
      const b64 = uri.split('base64,')[1];
      const bytes = b64 ? decodeBase64ToBytes(b64) : null;
      return bytes ? decodeWavPcmPeaks(bytes, buckets) : null;
    }
    if (
      typeof navigator !== 'undefined' &&
      navigator.product === 'ReactNative' &&
      uri.toLowerCase().includes('.wav')
    ) {
      // eslint-disable-next-line @typescript-eslint/no-require-imports
      const FileSystem = require('expo-file-system/legacy') as typeof import('expo-file-system/legacy');
      const b64 = await FileSystem.readAsStringAsync(uri, { encoding: 'base64' as never });
      const bytes = decodeBase64ToBytes(b64);
      return bytes ? decodeWavPcmPeaks(bytes, buckets) : null;
    }
  } catch {
    /* fall through */
  }
  return null;
}

/** Extract waveform peaks together with source provenance (`'pcm'` vs `'synthetic'`). */
export function waveformPeaksWithMeta(uri: string, buckets = 96): Promise<WaveformResult> {
  const k = `${uri}::${buckets}`;
  const hit = memCache.get(k);
  if (hit) return hit;

  const job = (async (): Promise<WaveformResult> => {
    await ensurePersistLoaded();
    const persisted = persistIndex[k];
    if (persisted?.peaks?.length === buckets) return persisted;

    const directWav = await peaksFromWavUri(uri, buckets);
    if (directWav) {
      const res: WaveformResult = { peaks: directWav, source: 'pcm' };
      await savePersistEntry(k, res);
      return res;
    }

    const hasWebAudio =
      typeof window !== 'undefined' &&
      ('AudioContext' in window || 'webkitAudioContext' in window);
    if (hasWebAudio) {
      const decoded = await peaksFromWeb(uri, buckets);
      if (decoded) {
        const res: WaveformResult = { peaks: decoded, source: 'pcm' };
        await savePersistEntry(k, res);
        return res;
      }
    }

    return { peaks: syntheticPeaks(uri, buckets), source: 'synthetic' };
  })().catch((): WaveformResult => ({ peaks: syntheticPeaks(uri, buckets), source: 'synthetic' }));

  memCache.set(k, job);
  return job;
}

/** Peaks for a track uri, cached; falls back to synthetic peaks. */
export function waveformPeaks(uri: string, buckets = 96): Promise<number[]> {
  return waveformPeaksWithMeta(uri, buckets).then((r) => r.peaks);
}
