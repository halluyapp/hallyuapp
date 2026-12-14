/**
 * Render host — runs inside the iOS/Android WebView (bundled by scripts/build-render-host.mjs).
 *
 * The same PreviewEngine + web export recorder the web app uses, driven over a tiny
 * message bridge. This is what makes phone previews show real filters/effects/transitions
 * and lets phones export a finished MP4 with the music mixed in.
 */

import { webEngine } from '../export/webEngine';
import type { StudioProject } from '../project';
import { PreviewEngine } from '../render/previewEngine';

type InMsg =
  | { t: 'project'; project: StudioProject }
  | { t: 'play' }
  | { t: 'pause' }
  | { t: 'seek'; ms: number }
  | { t: 'muted'; on: boolean }
  | { t: 'split'; on: boolean }
  | { t: 'export'; id: string; project: StudioProject; allowWebm?: boolean }
  | { t: 'cancelExport'; id: string };

declare global {
  interface Window {
    ReactNativeWebView?: { postMessage: (s: string) => void };
    __hcut?: (msg: InMsg) => void;
  }
}

function send(msg: Record<string, unknown>) {
  try {
    window.ReactNativeWebView?.postMessage(JSON.stringify(msg));
  } catch {
    /* bridge gone */
  }
}

const canvas = document.createElement('canvas');
canvas.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;display:block;object-fit:contain;background:#000';
document.body.appendChild(canvas);

const engine = new PreviewEngine(canvas, {
  onTime: (ms, playing) => send({ t: 'time', ms, playing }),
  onEnded: () => send({ t: 'ended' }),
});

(window as unknown as { __engine: PreviewEngine }).__engine = engine;

const exports = new Map<string, { aborted: boolean }>();

function toBase64(bytes: Uint8Array): string {
  let bin = '';
  const step = 0x8000;
  for (let i = 0; i < bytes.length; i += step) bin += String.fromCharCode.apply(null, Array.from(bytes.subarray(i, i + step)));
  return btoa(bin);
}

const pause = () => new Promise((r) => setTimeout(r, 0));

async function runExport(id: string, project: StudioProject, allowWebm: boolean) {
  const signal = { aborted: false };
  exports.set(id, signal);
  engine.pause();
  try {
    const result = await webEngine.export(project, {
      allowWebmFallback: allowWebm,
      signal,
      onProgress: (f) => send({ t: 'exportProgress', id, f: f * 0.92 }),
      onStage: (stage) => send({ t: 'exportStage', id, stage }),
    });
    send({ t: 'exportStage', id, stage: 'Saving to your phone' });
    const buf = new Uint8Array(await (await fetch(result.uri)).arrayBuffer());
    URL.revokeObjectURL(result.uri);
    const CHUNK = 384 * 1024; // raw bytes per chunk (multiple of 3 keeps base64 chunks concatenable)
    const n = Math.max(1, Math.ceil(buf.length / CHUNK));
    for (let i = 0; i < n; i++) {
      if (signal.aborted) throw Object.assign(new Error('Export cancelled.'), { code: 'cancelled' });
      send({ t: 'exportChunk', id, i, n, data: toBase64(buf.subarray(i * CHUNK, (i + 1) * CHUNK)) });
      send({ t: 'exportProgress', id, f: 0.92 + 0.08 * ((i + 1) / n) });
      await pause();
    }
    send({
      t: 'exportDone',
      id,
      meta: { mime: result.mime, bytes: result.bytes, durationMs: result.durationMs, width: result.width, height: result.height, container: result.container },
    });
  } catch (e) {
    const err = e as { message?: string; code?: string };
    send({ t: 'exportError', id, message: err?.message || 'Export failed', code: err?.code || 'encode' });
  } finally {
    exports.delete(id);
  }
}

window.__hcut = (msg: InMsg) => {
  switch (msg.t) {
    case 'project':
      engine.setProject(msg.project);
      break;
    case 'play':
      engine.play();
      break;
    case 'pause':
      engine.pause();
      break;
    case 'seek':
      engine.seek(msg.ms);
      break;
    case 'muted':
      engine.setMuted(msg.on);
      break;
    case 'split':
      engine.setSplitCompare(msg.on);
      break;
    case 'export':
      void runExport(msg.id, msg.project, Boolean(msg.allowWebm));
      break;
    case 'cancelExport': {
      const s = exports.get(msg.id);
      if (s) s.aborted = true;
      break;
    }
    default:
      break;
  }
};

window.addEventListener('error', (e) => send({ t: 'log', msg: String(e.message || e) }));
send({
  t: 'ready',
  caps: {
    mediaRecorder: typeof MediaRecorder !== 'undefined',
    mp4: typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported?.('video/mp4'),
    webm: typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported?.('video/webm'),
  },
});
