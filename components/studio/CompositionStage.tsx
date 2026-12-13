import { ResizeMode, Video } from 'expo-av';
import { Image } from 'expo-image';
import React, { useEffect, useRef, useState } from 'react';
import { Platform, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { colors, radius } from '../../constants/theme';
import { Text } from '../ui/Text';
import { canvasSize, sourceTimeAt, type StudioProject, type Timeline } from '../../lib/studio/project';
import { drawFrame, overlayStateAt, OUTRO_MS, type FrameAssets } from '../../lib/studio/render/frame';

interface Props {
  project: StudioProject;
  timeline: Timeline;
  timeMs: number;
  playing: boolean;
  muted?: boolean;
  style?: StyleProp<ViewStyle>;
}

/**
 * The preview stage. Web renders the exact composition on a canvas with the same
 * `drawFrame` the exporter uses (WYSIWYG); native stacks real players with the same
 * overlay windows and an approximated grade — documented divergence until expo-gl lands.
 */
export function CompositionStage({ project, timeline, timeMs, playing, muted = true, style }: Props) {
  const { width, height } = canvasSize(project);
  const aspect = width / height;
  if (Platform.OS === 'web') {
    return <WebStage project={project} timeline={timeline} timeMs={timeMs} playing={playing} muted={muted} aspect={aspect} outW={width} outH={height} style={style} />;
  }
  return <NativeStage project={project} timeline={timeline} timeMs={timeMs} playing={playing} muted={muted} aspect={aspect} style={style} />;
}

/* ── web: canvas composition ─────────────────────────────────────────────── */

interface StageCommon {
  project: StudioProject;
  timeline: Timeline;
  timeMs: number;
  playing: boolean;
  muted: boolean;
  aspect: number;
  style?: StyleProp<ViewStyle>;
}

function WebStage({ project, timeline, timeMs, playing, muted, aspect, outW, outH, style }: StageCommon & { outW: number; outH: number }) {
  const hostRef = useRef<View | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const assetsRef = useRef<FrameAssets>(new Map());
  const videosRef = useRef<Map<string, HTMLVideoElement>>(new Map());
  const uriRef = useRef<Map<string, string>>(new Map());

  // Mount the canvas into the RNW host node once.
  useEffect(() => {
    const host = hostRef.current as unknown as HTMLElement | null;
    if (!host || typeof document === 'undefined') return;
    const canvas = document.createElement('canvas');
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    canvas.style.display = 'block';
    canvas.width = outW;
    canvas.height = outH;
    host.appendChild(canvas);
    canvasRef.current = canvas;
    return () => {
      canvas.remove();
      canvasRef.current = null;
    };
  }, [outW, outH]);

  // Keep one hidden element per clip; refresh when clip URIs change.
  useEffect(() => {
    const assets = assetsRef.current;
    const videos = videosRef.current;
    const seen = new Set<string>();
    for (const clip of project.clips) {
      seen.add(clip.id);
      const existing = assets.get(clip.id);
      if (existing && uriRef.current.get(clip.id) === clip.uri) continue;
      uriRef.current.set(clip.id, clip.uri);
      if (clip.still) {
        const img = document.createElement('img');
        img.src = clip.uri;
        assets.set(clip.id, img);
        continue;
      }
      const v = document.createElement('video');
      v.src = clip.uri;
      v.preload = 'auto';
      v.playsInline = true;
      v.crossOrigin = 'anonymous';
      v.muted = muted;
      videos.set(clip.id, v);
      assets.set(clip.id, v);
    }
    for (const id of Array.from(assets.keys())) {
      if (seen.has(id)) continue;
      videos.get(id)?.pause();
      videos.delete(id);
      assets.delete(id);
      uriRef.current.delete(id);
    }
  }, [project.clips, muted]);

  useEffect(
    () => () => {
      for (const v of videosRef.current.values()) v.pause();
      videosRef.current.clear();
      assetsRef.current.clear();
      uriRef.current.clear();
    },
    [],
  );

  // Sync players to the playhead and paint the frame.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const windows = timeline.windows;
    let activeIndex = 0;
    for (let i = 0; i < windows.length; i++) if (timeMs >= windows[i]!.startMs) activeIndex = i;
    const win = windows[activeIndex];
    const next = windows[activeIndex + 1];
    const trans = win?.clip.transitionOut;
    const inOverlap = !!next && !!trans && trans.durationMs > 0 && timeMs >= next.startMs;
    const wanted = new Set<string>(win ? [win.clip.id] : []);
    if (inOverlap && next) wanted.add(next.clip.id);

    for (const [id, v] of videosRef.current) {
      const w = windows.find((x) => x.clip.id === id);
      if (!w) continue;
      const clip = w.clip;
      if (wanted.has(id)) {
        const expected = sourceTimeAt(clip, Math.max(0, timeMs - w.startMs)) / 1000;
        v.muted = muted;
        if (playing) {
          v.playbackRate = clip.speed;
          if (v.paused) {
            try {
              if (Math.abs(v.currentTime - expected) > 0.3) v.currentTime = expected;
              void v.play();
            } catch {
              /* autoplay policy — preview stays silent until user enables sound */
            }
          } else if (Math.abs(v.currentTime - expected) > 0.6) {
            try {
              v.currentTime = expected;
            } catch {
              /* ignore */
            }
          }
        } else {
          if (!v.paused) v.pause();
          if (Math.abs(v.currentTime - expected) > 0.15) {
            try {
              v.currentTime = expected;
            } catch {
              /* ignore */
            }
          }
        }
      } else if (!v.paused) {
        v.pause();
      }
    }

    drawFrame(ctx, canvas.width, canvas.height, project, timeline, timeMs, assetsRef.current);
  }, [project, timeline, timeMs, playing, muted]);

  return (
    <View
      ref={hostRef}
      style={[{ aspectRatio: aspect, backgroundColor: '#000', overflow: 'hidden', alignSelf: 'center', maxWidth: '100%', maxHeight: '100%' }, style]}
      accessibilityLabel="Cut preview"
    />
  );
}

/* ── native: stacked players + overlay views ─────────────────────────────── */

function NativeStage({ project, timeline, timeMs, playing, muted, aspect, style }: StageCommon) {
  const [box, setBox] = useState({ w: 0, h: 700 });
  const vidsRef = useRef<Map<string, Video>>(new Map());
  const sizesRef = useRef<Record<string, { w: number; h: number }>>({});
  const [, setSizesTick] = useState(0);

  const windows = timeline.windows;
  let activeIndex = 0;
  for (let i = 0; i < windows.length; i++) if (timeMs >= windows[i]!.startMs) activeIndex = i;
  const win = windows[activeIndex];
  const next = windows[activeIndex + 1];
  const trans = win?.clip.transitionOut;
  const inOverlap = !!next && !!trans && trans.durationMs > 0 && timeMs >= next.startMs;

  // Scrub seeking while paused.
  useEffect(() => {
    if (playing) return;
    for (const w of windows) {
      const v = vidsRef.current.get(w.clip.id);
      if (!v) continue;
      const expected = Math.round(sourceTimeAt(w.clip, Math.max(0, timeMs - w.startMs)));
      void v.getStatusAsync?.().then((st) => {
        if (st.isLoaded && Math.abs(st.positionMillis - expected) > 300) void v.setPositionAsync(expected);
      }).catch(() => undefined);
    }
  }, [timeMs, playing, windows]);

  useEffect(
    () => () => {
      vidsRef.current.clear();
    },
    [],
  );

  const renderWindow = (w: (typeof windows)[number], opacity: number) => {
    const clip = w.clip;
    const elapsed = Math.max(0, timeMs - w.startMs);
    if (clip.still) {
      const p = Math.min(1, Math.max(0, elapsed / Math.max(1, clip.outMs - clip.inMs)));
      const zoom = clip.kenBurns ? clip.kenBurns.from + (clip.kenBurns.to - clip.kenBurns.from) * p : 1;
      return (
        <Image
          key={`${clip.id}-still`}
          source={{ uri: clip.uri }}
          contentFit="cover"
          style={[StyleSheet.absoluteFill, { opacity, transform: [{ scale: zoom }] }]}
        />
      );
    }
    return (
      <Video
        key={clip.id}
        ref={(v) => {
          if (v) vidsRef.current.set(clip.id, v);
          else vidsRef.current.delete(clip.id);
        }}
        source={{ uri: clip.uri }}
        shouldPlay={playing}
        isLooping={false}
        rate={clip.speed}
        volume={muted ? 0 : clip.volume}
        resizeMode={ResizeMode.COVER}
        style={[StyleSheet.absoluteFill, { opacity }]}
        useNativeControls={false}
      />
    );
  };

  const activeClip = win?.clip;

  const tintFor = (): string | null => {
    if (!activeClip) return null;
    const presetTint: Record<string, string> = {
      'hallyu-rose': 'rgba(225,29,72,0.12)',
      'drama-warm': 'rgba(255,170,70,0.14)',
      'golden-hour': 'rgba(255,190,80,0.16)',
      'seoul-nights': 'rgba(60,90,255,0.12)',
      'cold-blue': 'rgba(80,140,255,0.16)',
      melodrama: 'rgba(140,150,170,0.10)',
      thriller: 'rgba(90,200,120,0.12)',
      nostalgia: 'rgba(255,220,160,0.12)',
      vhs: 'rgba(255,120,220,0.10)',
      pastel: 'rgba(255,230,240,0.12)',
      neon: 'rgba(255,60,160,0.10)',
      kodak: 'rgba(255,180,110,0.12)',
      bloom: 'rgba(255,255,255,0.08)',
      noir: 'rgba(120,120,120,0.10)',
      bw: 'rgba(140,140,140,0.10)',
    };
    return presetTint[activeClip.filterId] ?? null;
  };

  const total = timeline.totalMs;
  if (project.outro && timeMs >= total) {
    const p = Math.min(1, (timeMs - total) / OUTRO_MS);
    const a = p < 0.3 ? p / 0.3 : p > 0.85 ? (1 - p) / 0.15 : 1;
    return (
      <View style={[{ aspectRatio: aspect, backgroundColor: '#000', alignItems: 'center', justifyContent: 'center', overflow: 'hidden', alignSelf: 'center', maxWidth: '100%', maxHeight: '100%' }, style]} accessibilityLabel="Cut preview">
        <View style={{ opacity: Math.max(0, Math.min(1, a)), alignItems: 'center' }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <Text style={styles.outroWord}>Hallyu</Text>
            <View style={styles.outroDot} />
          </View>
          <Text style={styles.outroTag}>CUT IT. SHARE IT.</Text>
        </View>
      </View>
    );
  }

  return (
    <View
      onLayout={(e) => setBox({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height })}
      style={[{ aspectRatio: aspect, backgroundColor: '#000', overflow: 'hidden', alignSelf: 'center', maxWidth: '100%', maxHeight: '100%' }, style]}
      accessibilityLabel="Cut preview"
    >
      {win ? renderWindow(win, 1) : null}
      {inOverlap && next ? renderWindow(next, Math.min(1, Math.max(0, (timeMs - next.startMs) / Math.max(1, Math.min(trans!.durationMs, next.durationMs * 0.4))))) : null}
      {tintFor() ? <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: tintFor()! }]} /> : null}

      {project.overlays.map((o) => {
        const st = overlayStateAt(o, timeMs);
        if (!st || box.w === 0) return null;
        const size = sizesRef.current[o.id];
        const left = st.x * box.w - (size?.w ?? 0) / 2;
        const top = st.y * box.h - (size?.h ?? 0) / 2;
        const scaleUnit = box.h / 700;
        const common = {
          position: 'absolute' as const,
          left,
          top,
          opacity: st.opacity,
          transform: [{ scale: st.scale * (size ? 1 : 1) }, { rotate: `${st.rotation}deg` }],
        };
        if (o.kind === 'text') {
          return (
            <View
              key={o.id}
              onLayout={(e) => {
                const { width: mw, height: mh } = e.nativeEvent.layout;
                if (sizesRef.current[o.id]?.w !== mw || sizesRef.current[o.id]?.h !== mh) {
                  sizesRef.current[o.id] = { w: mw, h: mh };
                  setSizesTick((t) => t + 1);
                }
              }}
              style={common}
            >
              <Text
                style={{
                  color: o.style?.color ?? '#fff',
                  fontSize: (o.style?.fontSize ?? 30) * scaleUnit,
                  fontWeight: String(o.style?.weight ?? '600') as '400' | '500' | '600' | '700' | '800',
                  textAlign: o.style?.align ?? 'center',
                  textShadowColor: o.style?.shadow ? 'rgba(0,0,0,0.75)' : undefined,
                  textShadowOffset: o.style?.shadow ? { width: 0, height: 2 } : undefined,
                  textShadowRadius: o.style?.shadow ? 6 : undefined,
                }}
              >
                {o.text}
              </Text>
            </View>
          );
        }
        return (
          <View
            key={o.id}
            onLayout={(e) => {
              const { width: mw, height: mh } = e.nativeEvent.layout;
              if (sizesRef.current[o.id]?.w !== mw || sizesRef.current[o.id]?.h !== mh) {
                sizesRef.current[o.id] = { w: mw, h: mh };
                setSizesTick((t) => t + 1);
              }
            }}
            style={common}
          >
            <Text style={{ fontSize: 44 * scaleUnit }}>{o.emoji}</Text>
          </View>
        );
      })}

      {project.watermark ? (
        <View pointerEvents="none" style={styles.watermark}>
          <View style={styles.watermarkDot} />
          <Text style={styles.watermarkText}>Hallyu Cut</Text>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  watermark: {
    position: 'absolute',
    right: 12,
    bottom: 12,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: 'rgba(10,10,12,0.6)',
    borderRadius: radius.full,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  watermarkDot: { width: 8, height: 8, borderRadius: 4, backgroundColor: colors.accent },
  watermarkText: { color: '#fff', fontSize: 12, fontWeight: '700' },
  outroWord: { color: '#fff', fontSize: 40, fontWeight: '800' },
  outroDot: { width: 10, height: 10, borderRadius: 5, backgroundColor: colors.accent },
  outroTag: { color: 'rgba(255,255,255,0.72)', fontSize: 13, fontWeight: '600', letterSpacing: 2, marginTop: 10 },
});
