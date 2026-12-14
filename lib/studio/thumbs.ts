/**
 * Bounded-memory filmstrip thumbnail extraction + genuine frame sampling for Nari Cut.
 *
 * Uses an LRU Map capped at MAX_CACHE_THUMBS entries so long multi-clip projects stay
 * comfortable inside 2 GB Android RAM budgets.
 */

const isBrowser = () => typeof document !== 'undefined';
const isReactNative = () => typeof navigator !== 'undefined' && navigator.product === 'ReactNative';

const MAX_CACHE_THUMBS = 180;
const cache = new Map<string, string>();
const pending = new Map<string, Promise<string | null>>();

const keyFor = (uri: string, atMs: number, width = 192) => `${uri}::${width}::${Math.round(atMs / 500)}`;

function putCache(k: string, val: string) {
  if (cache.has(k)) cache.delete(k);
  cache.set(k, val);
  if (cache.size > MAX_CACHE_THUMBS) {
    const oldest = cache.keys().next().value;
    if (oldest !== undefined) cache.delete(oldest);
  }
}

export function clearThumbCache(): void {
  cache.clear();
  pending.clear();
}

async function extractWeb(uri: string, atMs: number, width = 192, quality = 0.6): Promise<string | null> {
  if (typeof document === 'undefined') return null;
  // Support direct still images as well as video URLs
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
      try {
        v.load();
      } catch {
        /* ignore */
      }
      resolve(value);
    };
    const grab = () => {
      try {
        const w = width;
        const h = Math.max(1, Math.round((w * (v.videoHeight || 1280)) / (v.videoWidth || 720)));
        const c = document.createElement('canvas');
        c.width = w;
        c.height = h;
        const ctx = c.getContext('2d');
        if (!ctx) return finish(null);
        ctx.drawImage(v, 0, 0, w, h);
        finish(c.toDataURL('image/jpeg', quality));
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

async function extractImageWeb(uri: string, width = 320, quality = 0.68): Promise<string | null> {
  if (typeof document === 'undefined') return null;
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const h = Math.max(1, Math.round((width * (img.naturalHeight || 720)) / (img.naturalWidth || 720)));
        const c = document.createElement('canvas');
        c.width = width;
        c.height = h;
        const ctx = c.getContext('2d');
        if (!ctx) return resolve(null);
        ctx.drawImage(img, 0, 0, width, h);
        resolve(c.toDataURL('image/jpeg', quality));
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    setTimeout(() => resolve(null), 5000);
    img.src = uri;
  });
}

async function extractNative(uri: string, atMs: number): Promise<string | null> {
  if (!isReactNative()) return null;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    const { getThumbnailAsync } = require('expo-video-thumbnails') as typeof import('expo-video-thumbnails');
    const res = await getThumbnailAsync(uri, { time: Math.max(0, atMs), quality: 0.45 });
    return res.uri ?? null;
  } catch {
    return null;
  }
}

/** One thumbnail for a clip at a source position; LRU-cached. */
export function clipThumb(uri: string, atMs: number, still?: boolean): Promise<string | null> {
  const k = keyFor(uri, still ? 0 : atMs);
  const hit = cache.get(k);
  if (hit) {
    putCache(k, hit);
    return Promise.resolve(hit);
  }
  const inFlight = pending.get(k);
  if (inFlight) return inFlight;

  const job = (
    isBrowser()
      ? still
        ? extractImageWeb(uri, 192, 0.65)
        : extractWeb(uri, atMs, 192, 0.6)
      : still
        ? Promise.resolve(uri)
        : extractNative(uri, atMs)
  )
    .then((value) => {
      if (value) putCache(k, value);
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
export function clipThumbPlan(_uri: string, inMs: number, outMs: number): number[] {
  const span = Math.max(1, outMs - inMs);
  return [inMs + span * 0.15, inMs + span * 0.5, inMs + span * 0.85].map((t) => Math.round(t));
}

export interface SampledClipFrame {
  atMs: number;
  mimeType: string;
  base64Data: string;
}

/**
 * Sample compact JPEG frames from a clip for genuine multimodal AI inspection (Nari Cut).
 * Returns [] cleanly if the platform cannot decode base64 frames without failing.
 */
export async function sampleClipFramesBase64(
  uri: string,
  inMs: number,
  outMs: number,
  still?: boolean,
  maxFrames = 3,
): Promise<SampledClipFrame[]> {
  if (!isBrowser()) {
    if (!isReactNative()) return [];
    // Native frame sampling can return file URIs; reading raw bytes into base64 needs FileSystem
    try {
      const req = eval('require') as (id: string) => typeof import('expo-file-system');
      const FileSystem = req('expo-file-system');
      const times = still ? [0] : clipThumbPlan(uri, inMs, outMs).slice(0, maxFrames);
      const out: SampledClipFrame[] = [];
      for (const atMs of times) {
        const localUri = still ? uri : await extractNative(uri, atMs);
        if (!localUri) continue;
        const base64Data = await FileSystem.readAsStringAsync(localUri, { encoding: 'base64' as never });
        if (base64Data) out.push({ atMs, mimeType: 'image/jpeg', base64Data });
      }
      return out;
    } catch {
      return [];
    }
  }

  const times = still ? [inMs] : clipThumbPlan(uri, inMs, outMs).slice(0, maxFrames);
  const frames: SampledClipFrame[] = [];
  for (const atMs of times) {
    const dataUrl = still
      ? await extractImageWeb(uri, 360, 0.72)
      : await extractWeb(uri, atMs, 360, 0.72);
    if (!dataUrl || !dataUrl.includes('base64,')) continue;
    const [head, base64Data] = dataUrl.split('base64,');
    const mimeMatch = head?.match(/data:([^;]+);/);
    if (base64Data) {
      frames.push({ atMs, mimeType: mimeMatch?.[1] ?? 'image/jpeg', base64Data });
    }
  }
  return frames;
}
