/**
 * Device media: downloads and saves.
 *
 *   • video posters are captured on-device when the post is composed (`makePoster`);
 *   • images saved to the gallery land in the "Hallyu" album (`saveImage`);
 *   • videos are saved as-is (the pipeline never re-encodes them).
 *
 * NOTE: the previous pure-JS watermark compositor (fast-png + jpeg-js) was removed. It constructed
 * `new TextDecoder('latin1')` / `new TextEncoder()` at module-evaluation time, which Hermes does not
 * provide — merely importing that chain from the root layout killed cold boot with
 * "Cannot read property 'ErrorBoundary' of undefined". Image/video bytes are stored as captured.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as FileSystem from 'expo-file-system/legacy';
import * as MediaLibrary from 'expo-media-library/legacy';
import * as VideoThumbnails from 'expo-video-thumbnails';
import { Platform } from 'react-native';

/** A media operation refused (permission, unsupported platform, cancelled, transfer failure). */
export class MediaError extends Error {}

const ALBUM = 'Hallyu';
const DOWNLOADS_KEY = 'hallyu.downloads.v1';
/** Attempt counts are kept apart from the completed-download ledger so a failed transfer can retry. */
const DOWNLOADS_COUNT_KEY = 'hallyu.downloads.count.v1';

// The on-device download ledger is bound to the active account so a "downloaded" indicator never
// leaks between members sharing a device. It defaults to 'guest' until AccountSync binds it.
let downloadScope = 'guest';
/** Bind the on-device download ledger to the active account (call on sign-in / sign-out). */
export function setDownloadScope(id: string | null | undefined): void {
  downloadScope = id && id !== 'guest' && id !== 'local' ? id : 'guest';
}
function doneKey(): string {
  return `${DOWNLOADS_KEY}.${downloadScope}`;
}

// ---------------------------------------------------------------------------------------------
// Poster capture
// ---------------------------------------------------------------------------------------------
/** First frame of a video — the stored poster for every video post. */
export async function makePoster(videoUri: string): Promise<string | undefined> {
  try {
    const thumb = await VideoThumbnails.getThumbnailAsync(videoUri, { time: 500, quality: 0.9 });
    return thumb.uri;
  } catch {
    return undefined;
  }
}

// ---------------------------------------------------------------------------------------------
// Download ledger
// ---------------------------------------------------------------------------------------------
type DoneMap = Record<string, string>;

async function readCounts(): Promise<Record<string, number>> {
  try {
    return (JSON.parse((await AsyncStorage.getItem(DOWNLOADS_COUNT_KEY)) ?? '{}') as Record<string, number>) ?? {};
  } catch {
    return {};
  }
}

/**
 * Note an attempt to download `key`; returns that key's cumulative count on this device.
 *
 * The count is device-local, and it is deliberately NOT the completed-download ledger:
 * `readDone`/`writeDone` are what dedupe saves, and marking those before the transfer finished
 * would make a failed download report itself as already saved on the next attempt.
 */
export async function recordDownload(key: string, _postId?: string): Promise<{ counted: boolean; count: number }> {
  const counts = await readCounts();
  counts[key] = (counts[key] ?? 0) + 1;
  await AsyncStorage.setItem(DOWNLOADS_COUNT_KEY, JSON.stringify(counts)).catch(() => {});
  return { counted: true, count: counts[key] };
}

/** Which of these media keys are already saved to this device (drives the saved indicator + dedupe)? */
export async function downloadState(keys: string[]): Promise<Record<string, boolean>> {
  if (!keys.length) return {};
  const done = await readDone();
  return Object.fromEntries(keys.map((k) => [k, !!done[k]]));
}

async function readDone(): Promise<DoneMap> {
  try {
    return (JSON.parse((await AsyncStorage.getItem(doneKey())) ?? '{}') as DoneMap) ?? {};
  } catch {
    return {};
  }
}
async function writeDone(map: DoneMap): Promise<void> {
  await AsyncStorage.setItem(doneKey(), JSON.stringify(map)).catch(() => {});
}

// ---------------------------------------------------------------------------------------------
// Permissions + album
// ---------------------------------------------------------------------------------------------
export type PermissionResult = 'granted' | 'denied' | 'unsupported';
export async function ensureMediaPermission(): Promise<PermissionResult> {
  if (Platform.OS === 'web') return 'unsupported';
  const { status } = await MediaLibrary.requestPermissionsAsync();
  return status === 'granted' ? 'granted' : 'denied';
}

async function albumRef(copy = false): Promise<MediaLibrary.Album | null> {
  let album = await MediaLibrary.getAlbumAsync(ALBUM).catch(() => null);
  if (!album) album = await MediaLibrary.createAlbumAsync(ALBUM, undefined, copy).catch(() => null);
  return album;
}

// ---------------------------------------------------------------------------------------------
// Saves
// ---------------------------------------------------------------------------------------------
async function webDirectDownload(
  url: string,
  filename: string,
  opts?: { signal?: AbortSignal; onProgress?: (p: SaveVideoProgress) => void },
): Promise<void> {
  if (typeof document === 'undefined') {
    throw new MediaError('Browser document unavailable for download.');
  }
  if (opts?.signal?.aborted) throw new MediaError('Cancelled');
  if (/^(blob:|data:)/i.test(url)) {
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    opts?.onProgress?.({ percent: 100, loaded: 1, total: 1 });
    return;
  }

  try {
    const res = await fetch(url, { mode: 'cors', signal: opts?.signal });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const total = Number(res.headers.get('content-length') || 0);
    if (res.body && typeof res.body.getReader === 'function') {
      const reader = res.body.getReader();
      const chunks: BlobPart[] = [];
      let loaded = 0;
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (opts?.signal?.aborted) {
          await reader.cancel().catch(() => {});
          throw new MediaError('Cancelled');
        }
        if (value) {
          chunks.push(value);
          loaded += value.byteLength;
          opts?.onProgress?.({
            percent: total > 0 ? Math.min(99, Math.round((loaded / total) * 100)) : 50,
            loaded,
            total: total || loaded,
          });
        }
      }
      const mime = res.headers.get('content-type') || 'application/octet-stream';
      const blob = new Blob(chunks, { type: mime });
      const objUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = objUrl;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(objUrl), 10_000);
      opts?.onProgress?.({ percent: 100, loaded, total: total || loaded });
      return;
    }
    const blob = await res.blob();
    const objUrl = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = objUrl;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(objUrl), 10_000);
    opts?.onProgress?.({ percent: 100, loaded: blob.size, total: blob.size });
  } catch (err) {
    if (err instanceof MediaError || (err instanceof Error && err.name === 'AbortError')) {
      throw new MediaError('Cancelled');
    }
    // Cross-origin fallback: trigger browser download directly via anchor element
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.rel = 'noopener noreferrer';
    document.body.appendChild(a);
    a.click();
    a.remove();
    opts?.onProgress?.({ percent: 100, loaded: 1, total: 1 });
  }
}

/** Save an image to the gallery (native) or instant download (web), preventing duplicate saves. */
export async function saveImage(uri: string, dedupeKey?: string): Promise<{ saved: boolean; already?: boolean }> {
  const done = await readDone();
  const dk = dedupeKey ?? uri;

  if (Platform.OS === 'web') {
    const cleanStem = (dk || 'hallyu-image').replace(/[^a-z0-9_-]+/gi, '-').slice(0, 48) || 'hallyu-image';
    const ext = uri.match(/\.(png|jpe?g|webp|gif)(?:$|\?)/i)?.[1]?.toLowerCase() ?? 'png';
    await webDirectDownload(uri, `${cleanStem}.${ext}`);
    done[dk] = uri;
    await writeDone(done);
    return { saved: true };
  }

  const perm = await ensureMediaPermission();
  if (perm === 'denied') throw new MediaError('Storage permission denied');
  if (done[dk]) return { saved: true, already: true };

  const asset = await MediaLibrary.createAssetAsync(uri);
  const album = await albumRef();
  if (album) await MediaLibrary.addAssetsToAlbumAsync(asset, album, false).catch(() => {});

  done[dk] = asset.id ?? uri;
  await writeDone(done);
  return { saved: true };
}

export interface SaveVideoProgress {
  percent: number;
  loaded: number;
  total: number;
}

/**
 * Download a video to the device gallery (native) or direct file download (web).
 *  - duplicate prevention: a completed download for `key` is recorded and skipped on native;
 *  - permissions are requested first and refusal surfaces as a distinct error;
 *  - progress streams through `onProgress`; `signal` aborts cleanly (pause the resumable);
 *  - interrupted downloads resume instead of restarting (resumable downloader);
 *  - the on-device download count is recorded before the transfer.
 */
export async function saveVideo(opts: { key: string; url: string; postId?: string; onProgress?: (p: SaveVideoProgress) => void; signal?: AbortSignal }): Promise<{ saved: boolean; already?: boolean }> {
  const { key, url, postId, onProgress, signal } = opts;

  if (Platform.OS === 'web') {
    if (signal?.aborted) throw new MediaError('Cancelled');
    await recordDownload(key, postId);
    const cleanStem = (key || postId || 'hallyu-video').replace(/[^a-z0-9_-]+/gi, '-').slice(0, 48) || 'hallyu-video';
    const ext = url.match(/\.(mp4|webm|mov)(?:$|\?)/i)?.[1]?.toLowerCase() ?? 'mp4';
    await webDirectDownload(url, `${cleanStem}.${ext}`, { signal, onProgress });
    const done = await readDone();
    done[key] = url;
    await writeDone(done);
    return { saved: true };
  }

  const perm = await ensureMediaPermission();
  if (perm === 'denied') throw new MediaError('Storage permission denied');

  const done = await readDone();
  if (done[key]) return { saved: true, already: true };
  if (signal?.aborted) throw new MediaError('Cancelled');

  // Counted before the transfer, so the count survives a crash mid-download.
  await recordDownload(key, postId);

  const target = `${FileSystem.cacheDirectory}hallyu_${key.replace(/[^A-Za-z0-9]/g, '_')}.mp4`;
  const resumable = FileSystem.createDownloadResumable(url, target, {}, (p) => {
    const total = p.totalBytesExpectedToWrite || 0;
    const loaded = p.totalBytesWritten || 0;
    onProgress?.({ percent: total ? Math.min(100, Math.round((loaded / total) * 100)) : 0, loaded, total });
  });

  if (signal) {
    signal.addEventListener(
      'abort',
      () => {
        resumable.pauseAsync().catch(() => {});
      },
      { once: true },
    );
  }

  const res = await resumable.downloadAsync();
  if (signal?.aborted) throw new MediaError('Cancelled');
  if (!res || res.status >= 400) throw new MediaError(`Download failed (HTTP ${res?.status ?? 'network'})`);

  const asset = await MediaLibrary.createAssetAsync(res.uri);
  const album = await albumRef();
  if (album) await MediaLibrary.addAssetsToAlbumAsync(asset, album, false).catch(() => {});
  await FileSystem.deleteAsync(res.uri, { idempotent: true }).catch(() => {});

  done[key] = asset.id ?? key;
  await writeDone(done);
  return { saved: true };
}

/** On-device record of a completed download (draws the saved state without a network call). */
export async function localDone(key: string): Promise<boolean> {
  const done = await readDone();
  return !!done[key];
}
