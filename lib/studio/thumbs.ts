/**
 * Bounded-memory + persistent filmstrip thumbnail cache & genuine frame sampling for Hallyu Cut.
 *
 * Keeps an in-memory 180-entry LRU backed by disk caching on native (`expo-file-system`)
 * and Web `CacheStorage` (falling back safely on restricted origins) so scrubbing and
 * re-opening projects don't re-decode already sampled video frames.
 */

const isBrowser = () => typeof document !== 'undefined';
const isReactNative = () => typeof navigator !== 'undefined' && navigator.product === 'ReactNative';

const MAX_CACHE_THUMBS = 180;
const WEB_PERSIST_CACHE = 'hallyu-thumbs-v1';
const cache = new Map<string, string>();
const pending = new Map<string, Promise<string | null>>();

export const thumbCacheKey = (uri: string, atMs: number, width = 192) =>
  `${uri}::${width}::${Math.round(atMs / 500)}`;

function hashHex(s: string): string {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}

function putCache(k: string, val: string) {
  if (cache.has(k)) cache.delete(k);
  cache.set(k, val);
  if (cache.size > MAX_CACHE_THUMBS) {
    const oldest = cache.keys().next().value;
    if (oldest !== undefined) cache.delete(oldest);
  }
}

export function getThumbCacheStats() {
  return {
    memoryEntries: cache.size,
    maxMemoryEntries: MAX_CACHE_THUMBS,
    persistentSupported:
      (isBrowser() && typeof caches !== 'undefined') || isReactNative(),
  };
}

function getNativeFs(): typeof import('expo-file-system/legacy') | null {
  if (!isReactNative()) return null;
  try {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    return require('expo-file-system/legacy') as typeof import('expo-file-system/legacy');
  } catch {
    return null;
  }
}

async function readPersistentThumb(k: string): Promise<string | null> {
  const safeId = hashHex(k);
  if (isBrowser() && typeof caches !== 'undefined') {
    try {
      const store = await caches.open(WEB_PERSIST_CACHE);
      const res = await store.match(`https://hallyu-thumb.local/${safeId}`);
      if (res) {
        const text = await res.text();
        if (text.startsWith('data:image/')) return text;
      }
    } catch {
      /* CacheStorage unavailable */
    }
    return null;
  }
  const fs = getNativeFs();
  if (fs?.cacheDirectory) {
    try {
      const target = `${fs.cacheDirectory}hallyu-thumbs/${safeId}.jpg`;
      const info = await fs.getInfoAsync(target);
      if (info.exists) return target;
    } catch {
      /* ignore */
    }
  }
  return null;
}

async function writePersistentThumb(k: string, value: string): Promise<string> {
  const safeId = hashHex(k);
  if (isBrowser() && typeof caches !== 'undefined' && value.startsWith('data:image/')) {
    try {
      const store = await caches.open(WEB_PERSIST_CACHE);
      await store.put(
        `https://hallyu-thumb.local/${safeId}`,
        new Response(value, { headers: { 'Content-Type': 'text/plain' } }),
      );
    } catch {
      /* storage quota best-effort */
    }
    return value;
  }
  const fs = getNativeFs();
  if (fs?.cacheDirectory && value && !value.startsWith('data:')) {
    try {
      const dir = `${fs.cacheDirectory}hallyu-thumbs/`;
      const dirInfo = await fs.getInfoAsync(dir);
      if (!dirInfo.exists) await fs.makeDirectoryAsync(dir, { intermediates: true });
      const target = `${dir}${safeId}.jpg`;
      if (value !== target) {
        await fs.copyAsync({ from: value, to: target });
      }
      return target;
    } catch {
      /* fall back to original native temp URI */
    }
  }
  return value;
}

export function clearThumbCache(): void {
  cache.clear();
  pending.clear();
  if (isBrowser() && typeof caches !== 'undefined') {
    void caches.delete(WEB_PERSIST_CACHE).catch(() => undefined);
  }
  const fs = getNativeFs();
  if (fs?.cacheDirectory) {
    void fs.deleteAsync(`${fs.cacheDirectory}hallyu-thumbs/`, { idempotent: true }).catch(() => undefined);
  }
}

async function extractWeb(uri: string, atMs: number, width = 192, quality = 0.6): Promise<string | null> {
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

/** One thumbnail for a clip at a source position; memory + persistent cached. */
export function clipThumb(uri: string, atMs: number, still?: boolean): Promise<string | null> {
  const k = thumbCacheKey(uri, still ? 0 : atMs);
  const hit = cache.get(k);
  if (hit) {
    putCache(k, hit);
    return Promise.resolve(hit);
  }
  const inFlight = pending.get(k);
  if (inFlight) return inFlight;

  const job = (async (): Promise<string | null> => {
    const persisted = await readPersistentThumb(k);
    if (persisted) {
      putCache(k, persisted);
      return persisted;
    }

    const raw = isBrowser()
      ? still
        ? await extractImageWeb(uri, 192, 0.65)
        : await extractWeb(uri, atMs, 192, 0.6)
      : still
        ? uri
        : await extractNative(uri, atMs);

    if (!raw) return null;
    const stored = await writePersistentThumb(k, raw);
    putCache(k, stored);
    return stored;
  })()
    .catch(() => null)
    .finally(() => {
      pending.delete(k);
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
    try {
      const fs = getNativeFs();
      if (!fs) return [];
      const times = still ? [0] : clipThumbPlan(uri, inMs, outMs).slice(0, maxFrames);
      const out: SampledClipFrame[] = [];
      for (const atMs of times) {
        const localUri = still ? uri : await clipThumb(uri, atMs, false);
        if (!localUri) continue;
        const base64Data = await fs.readAsStringAsync(localUri, { encoding: 'base64' as never });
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
