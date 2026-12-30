/**
 * Native side of the render-host bridge: host HTML file, remote-media localisation,
 * and the export registry the native export engine talks to.
 */

import * as FileSystem from 'expo-file-system/legacy';
import type { StudioProject } from '../project';
import { RENDER_HOST_BYTES, RENDER_HOST_HTML } from './hostHtml';

const DIR = `${FileSystem.cacheDirectory ?? FileSystem.documentDirectory ?? ''}hallyu-cut/`;

let hostFile: Promise<string> | null = null;

/** Writes the bundled render host to disk once per build and returns its file:// URI. */
export function ensureHostFile(): Promise<string> {
  if (!hostFile) {
    hostFile = (async () => {
      await FileSystem.makeDirectoryAsync(DIR, { intermediates: true }).catch(() => undefined);
      const path = `${DIR}render-host-${RENDER_HOST_BYTES}.html`;
      const info = await FileSystem.getInfoAsync(path).catch(() => ({ exists: false }));
      if (!info.exists) await FileSystem.writeAsStringAsync(path, RENDER_HOST_HTML);
      return path;
    })().catch((e) => {
      hostFile = null;
      throw e;
    });
  }
  return hostFile;
}

/** iOS WKWebView must be granted read access to the app container to load picked clips. */
export function readAccessRoot(): string {
  const base = FileSystem.documentDirectory ?? FileSystem.cacheDirectory ?? 'file:///';
  return base.replace(/(Documents|Library\/Caches)\/?$/, '');
}

function hashKey(s: string): string {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0).toString(36);
}

const localCache = new Map<string, Promise<string>>();

/** Remote songs/clips are downloaded once so the render engine can mix them (no CORS issues). */
function localize(uri: string): Promise<string> {
  if (!/^https?:\/\//i.test(uri)) return Promise.resolve(uri);
  let p = localCache.get(uri);
  if (!p) {
    const ext = (uri.split('?')[0]!.match(/\.(mp3|m4a|aac|wav|mp4|mov|webm|jpg|jpeg|png|webp|gif)$/i)?.[1] ?? 'bin').toLowerCase();
    const path = `${DIR}media-${hashKey(uri)}.${ext}`;
    p = (async () => {
      await FileSystem.makeDirectoryAsync(DIR, { intermediates: true }).catch(() => undefined);
      const info = await FileSystem.getInfoAsync(path).catch(() => ({ exists: false }));
      if (info.exists) return path;
      const res = await FileSystem.downloadAsync(uri, path);
      return res.status >= 200 && res.status < 300 ? res.uri : uri;
    })().catch(() => uri);
    localCache.set(uri, p);
  }
  return p;
}

export async function localizeProject(project: StudioProject): Promise<StudioProject> {
  const clips = await Promise.all(project.clips.map(async (c) => ({ ...c, uri: await localize(c.uri) })));
  const overlays = await Promise.all(project.overlays.map(async (o) => (o.uri ? { ...o, uri: await localize(o.uri) } : o)));
  const audio = await Promise.all(project.audio.map(async (a) => ({ ...a, uri: await localize(a.uri) })));
  return { ...project, clips, overlays, audio };
}

/* ── export registry ─────────────────────────────────────────────────── */

export interface HostExportMeta {
  mime: string;
  bytes: number;
  durationMs: number;
  width: number;
  height: number;
  container: 'mp4' | 'webm';
}

export interface HostExporter {
  ready: boolean;
  caps: { mediaRecorder?: boolean; mp4?: boolean; webm?: boolean } | null;
  startExport(
    project: StudioProject,
    opts: { allowWebm: boolean; onProgress: (f: number) => void; onStage?: (s: string) => void; signal?: { aborted: boolean } },
  ): Promise<{ uri: string; meta: HostExportMeta }>;
}

const exporters: HostExporter[] = [];
const waiters = new Set<() => void>();

export function registerExporter(e: HostExporter): () => void {
  exporters.push(e);
  for (const w of waiters) w();
  return () => {
    const i = exporters.indexOf(e);
    if (i >= 0) exporters.splice(i, 1);
  };
}

export function notifyExporterReady() {
  for (const w of waiters) w();
}

export function currentExporter(): HostExporter | null {
  for (let i = exporters.length - 1; i >= 0; i--) if (exporters[i]!.ready) return exporters[i]!;
  return null;
}

/** Waits (up to timeoutMs) for a mounted, ready render host. */
export function waitForExporter(timeoutMs = 8000): Promise<HostExporter | null> {
  const now = currentExporter();
  if (now) return Promise.resolve(now);
  return new Promise((resolve) => {
    const check = () => {
      const e = currentExporter();
      if (e) {
        waiters.delete(check);
        clearTimeout(timer);
        resolve(e);
      }
    };
    const timer = setTimeout(() => {
      waiters.delete(check);
      resolve(null);
    }, timeoutMs);
    waiters.add(check);
  });
}

export const EXPORT_DIR = DIR;
