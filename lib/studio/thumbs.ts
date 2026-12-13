/**
 * Filmstrip thumbnails for the timeline. The design shows real frames inside each
 * clip tile — this extracts them: web seeks a hidden video into a canvas, native asks
 * expo-video-thumbnails. Results are cached per (uri, second) so scrolling the
 * timeline never re-decodes.
 */

import { Platform } from 'react-native';
import { getThumbnailAsync } from 'expo-video-thumbnails';

const cache = new Map<string, string>();
const pending = new Map<string, Promise<string | null>>();

const keyFor = (uri: string, atMs: number) => `${uri}::${Math.round(atMs / 1000)}`;

async function extractWeb(uri: string, atMs: number): Promise<string | null> {
  if (typeof document === 'undefined') return null;
  return new Promise((resolve) => {
    const v = document.createElement('video');
    v.preload = 'auto';
    v.muted = true;
    v.crossOrigin = 'anonymous';
    let done = false;
    const finish = (value: string | null) => {
      if (done) return;
      done = true;
      v.removeAttribute('src');
      resolve(value);
    };
    const grab = () => {
      try {
        const w = 192;
        const h = Math.max(1, Math.round((w * (v.videoHeight || 1280)) / (v.videoWidth || 720)));
        const c = document.createElement('canvas');
        c.width = w;
        c.height = h;
        const ctx = c.getContext('2d');
        if (!ctx) return finish(null);
        ctx.drawImage(v, 0, 0, w, h);
        finish(c.toDataURL('image/jpeg', 0.6));
      } catch {
        finish(null);
      }
    };
    v.onloadeddata = () => {
      try {
        v.currentTime = Math.min(Math.max(0, atMs / 1000), Math.max(0, (v.duration || 1) - 0.05));
      } catch {
        grab();
      }
    };
    v.onseeked = grab;
    v.onerror = () => finish(null);
    setTimeout(() => finish(null), 6000);
    v.src = uri;
  });
}

async function extractNative(uri: string, atMs: number): Promise<string | null> {
  try {
    const res = await getThumbnailAsync(uri, { time: Math.max(0, atMs), quality: 0.4 });
    return res.uri ?? null;
  } catch {
    return null;
  }
}

/** One thumbnail for a clip at a source position; cached. */
export function clipThumb(uri: string, atMs: number): Promise<string | null> {
  const k = keyFor(uri, atMs);
  const hit = cache.get(k);
  if (hit) return Promise.resolve(hit);
  const inFlight = pending.get(k);
  if (inFlight) return inFlight;
  const job = (Platform.OS === 'web' ? extractWeb(uri, atMs) : extractNative(uri, atMs))
    .then((value) => {
      if (value) cache.set(k, value);
      pending.delete(k);
      return value;
    })
    .catch(() => {
      pending.delete(k);
      return null;
    });
  pending.set(k, job);
  return job;
}

/** Three evenly spaced thumbs across a clip's trim window. */
export function clipThumbPlan(uri: string, inMs: number, outMs: number): number[] {
  const span = Math.max(1, outMs - inMs);
  return [inMs + span * 0.15, inMs + span * 0.5, inMs + span * 0.85].map((t) => Math.round(t));
}
