/**
 * Waveform peaks for the audio lanes (design: real waveforms in the OST strip).
 *
 * Web: decode the preview with the Web Audio API and bucket absolute peaks.
 * Native has no PCM access without extra deps, so it renders deterministic
 * pseudo-peaks seeded from the uri — visually a waveform, honestly labeled in code.
 */

const cache = new Map<string, Promise<number[]>>();

async function peaksFromWeb(uri: string, buckets: number): Promise<number[] | null> {
  try {
    const res = await fetch(uri);
    const buf = await res.arrayBuffer();
    const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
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
      peaks.push(Math.min(1, max * 1.4));
    }
    void ctx.close();
    return peaks;
  } catch {
    return null;
  }
}

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** Deterministic decorative peaks (native fallback / decode failure). */
export function syntheticPeaks(seed: string, buckets = 96): number[] {
  let h = hash(seed);
  const out: number[] = [];
  for (let i = 0; i < buckets; i++) {
    h = (h * 1664525 + 1013904223) >>> 0;
    const base = 0.25 + ((h >>> 16) % 1000) / 1000 * 0.7;
    const env = 0.6 + 0.4 * Math.sin((i / buckets) * Math.PI * 3 + (h % 7));
    out.push(Math.max(0.08, Math.min(1, base * env)));
  }
  return out;
}

/** Peaks for a track uri, cached; falls back to synthetic peaks. */
export function waveformPeaks(uri: string, buckets = 96): Promise<number[]> {
  const k = `${uri}::${buckets}`;
  const hit = cache.get(k);
  if (hit) return hit;
  const hasWebAudio =
    typeof window !== 'undefined' &&
    ('AudioContext' in window || 'webkitAudioContext' in window);
  const job = hasWebAudio
    ? peaksFromWeb(uri, buckets).then((p) => p ?? syntheticPeaks(uri, buckets))
    : Promise.resolve(syntheticPeaks(uri, buckets));
  const wrapped = job.catch(() => syntheticPeaks(uri, buckets));
  cache.set(k, wrapped);
  return wrapped;
}
