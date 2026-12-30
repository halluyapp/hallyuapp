/**
 * Phone render surface: the shared PreviewEngine running inside a WebView.
 *
 * The WebView loads the bundled render host (lib/studio/renderHost) from a local file so
 * it can read picked clips directly. It plays the preview with every filter/effect/
 * transition the export uses, mixes the audio, reports the clock back to `playback`, and
 * records the final MP4 when the publish screen asks for an export.
 */
import * as FileSystem from 'expo-file-system/legacy';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Platform, StyleSheet, View } from 'react-native';
import { WebView as RNWebView, type WebViewMessageEvent } from 'react-native-webview';

// react-native-webview's class typings predate React 19's JSX types; keep the runtime component.
const WebView = RNWebView as unknown as React.ComponentType<any>;
import { playback, type StageController } from '../../../lib/studio/playback';
import type { StudioProject } from '../../../lib/studio/project';
import {
  EXPORT_DIR,
  ensureHostFile,
  localizeProject,
  notifyExporterReady,
  readAccessRoot,
  registerExporter,
  type HostExporter,
  type HostExportMeta,
} from '../../../lib/studio/renderHost/bridge';

interface Pending {
  chunks: string[];
  onProgress: (f: number) => void;
  onStage?: (s: string) => void;
  resolve: (v: { uri: string; meta: HostExportMeta }) => void;
  reject: (e: Error & { code?: string }) => void;
}

export function RenderSurface({ project, role = 'preview' }: { project: StudioProject; role?: 'preview' | 'export' }) {
  const webRef = useRef<RNWebView | null>(null);
  const [hostUri, setHostUri] = useState<string | null>(null);
  const readyRef = useRef(false);
  const queue = useRef<string[]>([]);
  const pending = useRef(new Map<string, Pending>());
  const exporterRef = useRef<HostExporter | null>(null);

  useEffect(() => {
    let alive = true;
    ensureHostFile()
      .then((uri) => alive && setHostUri(uri))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, []);

  const post = (msg: unknown) => {
    const js = `window.__hcut&&window.__hcut(${JSON.stringify(msg)});true;`;
    if (!readyRef.current || !webRef.current) {
      queue.current.push(js);
      return;
    }
    webRef.current.injectJavaScript(js);
  };

  // Project sync (debounced; remote media localised first).
  const seq = useRef(0);
  useEffect(() => {
    const my = ++seq.current;
    const t = setTimeout(() => {
      void localizeProject(project).then((p) => {
        if (my === seq.current) post({ t: 'project', project: p });
      });
    }, 40);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [project]);

  // Preview controller.
  const ctrl = useMemo<StageController>(
    () => ({
      play: () => post({ t: 'play' }),
      pause: () => post({ t: 'pause' }),
      seek: (ms) => post({ t: 'seek', ms }),
      setMuted: (on) => post({ t: 'muted', on }),
      setSplitCompare: (on) => post({ t: 'split', on }),
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  useEffect(() => {
    if (role !== 'preview') return;
    playback.attach(ctrl);
    return () => playback.detach(ctrl);
  }, [ctrl, role]);

  // Exporter registration.
  useEffect(() => {
    const exporter: HostExporter = {
      ready: false,
      caps: null,
      startExport: async (proj, opts) => {
        const local = await localizeProject(proj);
        const id = `x${Date.now().toString(36)}`;
        return new Promise((resolve, reject) => {
          pending.current.set(id, { chunks: [], onProgress: opts.onProgress, onStage: opts.onStage, resolve, reject });
          post({ t: 'export', id, project: local, allowWebm: opts.allowWebm });
          if (opts.signal) {
            const poll = setInterval(() => {
              if (!pending.current.has(id)) clearInterval(poll);
              else if (opts.signal?.aborted) {
                clearInterval(poll);
                post({ t: 'cancelExport', id });
              }
            }, 250);
          }
        });
      },
    };
    exporterRef.current = exporter;
    const unregister = registerExporter(exporter);
    return () => {
      unregister();
      for (const p of pending.current.values()) p.reject(Object.assign(new Error('Export interrupted.'), { code: 'cancelled' }));
      pending.current.clear();
    };
  }, []);

  const onMessage = async (e: WebViewMessageEvent) => {
    let msg: { t: string; [k: string]: unknown };
    try {
      msg = JSON.parse(e.nativeEvent.data);
    } catch {
      return;
    }
    switch (msg.t) {
      case 'ready': {
        readyRef.current = true;
        const ex = exporterRef.current;
        if (ex) {
          ex.ready = true;
          ex.caps = (msg.caps as HostExporter['caps']) ?? null;
          notifyExporterReady();
        }
        const q = queue.current.splice(0);
        // Only the latest project message matters; keep order for the rest.
        for (const js of q) webRef.current?.injectJavaScript(js);
        if (role === 'preview') {
          webRef.current?.injectJavaScript(`window.__hcut&&window.__hcut(${JSON.stringify({ t: 'muted', on: playback.muted })});true;`);
          webRef.current?.injectJavaScript(`window.__hcut&&window.__hcut(${JSON.stringify({ t: 'seek', ms: playback.ms })});true;`);
        }
        break;
      }
      case 'time':
        if (role === 'preview') playback.report(Number(msg.ms) || 0, Boolean(msg.playing));
        break;
      case 'ended':
        if (role === 'preview') playback.report(playback.ms, false);
        break;
      case 'exportStage':
        pending.current.get(String(msg.id))?.onStage?.(String(msg.stage));
        break;
      case 'exportProgress':
        pending.current.get(String(msg.id))?.onProgress(Number(msg.f) || 0);
        break;
      case 'exportChunk': {
        const p = pending.current.get(String(msg.id));
        if (p) p.chunks[Number(msg.i)] = String(msg.data);
        break;
      }
      case 'exportDone': {
        const id = String(msg.id);
        const p = pending.current.get(id);
        if (!p) break;
        pending.current.delete(id);
        try {
          const meta = msg.meta as HostExportMeta;
          await FileSystem.makeDirectoryAsync(EXPORT_DIR, { intermediates: true }).catch(() => undefined);
          const uri = `${EXPORT_DIR}cut-${Date.now()}.${meta.container}`;
          const b64 = p.chunks.join('');
          p.chunks.length = 0;
          await FileSystem.writeAsStringAsync(uri, b64, { encoding: FileSystem.EncodingType.Base64 });
          p.resolve({ uri, meta });
        } catch (err) {
          p.reject(Object.assign(new Error((err as Error)?.message || 'Could not save the export.'), { code: 'encode' }));
        }
        break;
      }
      case 'exportError': {
        const id = String(msg.id);
        const p = pending.current.get(id);
        if (!p) break;
        pending.current.delete(id);
        p.reject(Object.assign(new Error(String(msg.message || 'Export failed')), { code: String(msg.code || 'encode') }));
        break;
      }
      default:
        break;
    }
  };

  if (!hostUri) return <View style={[StyleSheet.absoluteFill, { backgroundColor: '#000' }]} />;

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="none">
      <WebView
        ref={webRef}
        source={{ uri: hostUri }}
        originWhitelist={['*']}
        allowFileAccess
        allowFileAccessFromFileURLs
        allowUniversalAccessFromFileURLs
        allowingReadAccessToURL={Platform.OS === 'ios' ? readAccessRoot() : undefined}
        mediaPlaybackRequiresUserAction={false}
        allowsInlineMediaPlayback
        javaScriptEnabled
        domStorageEnabled
        scrollEnabled={false}
        bounces={false}
        overScrollMode="never"
        androidLayerType="hardware"
        setSupportMultipleWindows={false}
        onMessage={(e: WebViewMessageEvent) => void onMessage(e)}
        onContentProcessDidTerminate={() => webRef.current?.reload()}
        onRenderProcessGone={() => {
          readyRef.current = false;
          webRef.current?.reload();
        }}
        style={styles.web}
        containerStyle={styles.web}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  web: { flex: 1, backgroundColor: '#000' },
});
