import { Audio } from 'expo-av';
import { Platform } from 'react-native';

/** Default length for a gallery photo turned into a Ken Burns slide. */
export const STILL_DURATION_MS = 2500;

/**
 * Resolve a media file's duration in ms. Web probes with a hidden video element;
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
