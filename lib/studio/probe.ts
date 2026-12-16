import { Audio } from 'expo-av';
import { Platform } from 'react-native';

/** Default length for a gallery photo turned into a Ken Burns slide. */
export const STILL_DURATION_MS = 2500;

/**
 * Resolve a video/media file's duration in ms. Web probes with a hidden video element;
 * native asks expo-av. Falls back to a sane default so one unreadable file never
 * blocks the whole import.
 */
export function probeDurationMs(uri: string, still = false): Promise<number> {
  if (still) return Promise.resolve(STILL_DURATION_MS);
  if (Platform.OS === 'web') {
    return new Promise((resolve) => {
      const el = document.createElement('video');
      const done = (ms: number) => {
        el.removeAttribute('src');
        resolve(ms);
      };
      el.preload = 'metadata';
      el.onloadedmetadata = () => done(Number.isFinite(el.duration) && el.duration > 0 ? Math.round(el.duration * 1000) : 3000);
      el.onerror = () => done(3000);
      el.src = uri;
      setTimeout(() => done(Number.isFinite(el.duration) && el.duration > 0 ? Math.round(el.duration * 1000) : 3000), 6000);
    });
  }
  return Audio.Sound.createAsync({ uri }, { shouldPlay: false })
    .then(async ({ sound, status }) => {
      try {
        const ms = status.isLoaded && status.durationMillis ? status.durationMillis : 3000;
        await sound.unloadAsync();
        return ms;
      } catch {
        return 3000;
      }
    })
    .catch(() => 3000);
}

/**
 * Probe exact duration (ms) of any audio asset (WAV, MP3, M4A, OGG, WebM Opus) without
 * any 17s or 30s cap. Uses `<audio>` metadata + WebAudio `decodeAudioData` fallback on Web,
 * and `Audio.Sound` on Native.
 */
export async function probeAudioDurationMs(uri: string, fallbackMs = 30_000): Promise<number> {
  if (!uri) return fallbackMs;
  if (Platform.OS === 'web' && typeof document !== 'undefined') {
    const metaMs = await new Promise<number | null>((resolve) => {
      const el =
        typeof window !== 'undefined' && typeof window.Audio !== 'undefined'
          ? new window.Audio()
          : document.createElement('audio');
      let settled = false;
      const done = (ms: number | null) => {
        if (settled) return;
        settled = true;
        el.onloadedmetadata = null;
        el.onerror = null;
        el.removeAttribute('src');
        resolve(ms);
      };
      el.preload = 'metadata';
      el.onloadedmetadata = () => {
        if (Number.isFinite(el.duration) && el.duration > 0) {
          done(Math.round(el.duration * 1000));
        } else {
          done(null);
        }
      };
      el.onerror = () => done(null);
      el.src = uri;
      setTimeout(() => done(Number.isFinite(el.duration) && el.duration > 0 ? Math.round(el.duration * 1000) : null), 4500);
    });
    if (metaMs && metaMs > 0) return metaMs;

    try {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        const res = await fetch(uri);
        if (res.ok) {
          const buf = await res.arrayBuffer();
          const ctx = new AudioCtx();
          try {
            const decoded = await ctx.decodeAudioData(buf.slice(0));
            if (decoded.duration > 0) return Math.round(decoded.duration * 1000);
          } finally {
            await ctx.close().catch(() => undefined);
          }
        }
      }
    } catch {
      /* ignore decode fallback error */
    }
    return fallbackMs;
  }

  try {
    const { sound, status } = await Audio.Sound.createAsync({ uri }, { shouldPlay: false });
    try {
      const ms = status.isLoaded && status.durationMillis ? status.durationMillis : fallbackMs;
      await sound.unloadAsync();
      return ms;
    } catch {
      return fallbackMs;
    }
  } catch {
    return fallbackMs;
  }
}
