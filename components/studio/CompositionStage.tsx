import { ResizeMode, Video } from 'expo-av';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { PanResponder, Platform, Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { colors, radius } from '../../constants/theme';
import { Text } from '../ui/Text';
import { canvasSize, sourceTimeAt, type OverlayModel, type StudioProject, type Timeline } from '../../lib/studio/project';
import { drawFrame, overlayStateAt, OUTRO_MS, type FrameAssets } from '../../lib/studio/render/frame';

interface Props {
  project: StudioProject;
  timeline: Timeline;
  timeMs: number;
  playing: boolean;
  muted?: boolean;
  style?: StyleProp<ViewStyle>;
  /** Selected overlay + handlers drive the design's selection chrome. */
  selectedOverlayId?: string | null;
  onSelectOverlay?: (id: string | null) => void;
  update?: (fn: (draft: StudioProject) => StudioProject) => void;
  /** Called once per gesture so the editor can snapshot for undo. */
  onGestureStart?: () => void;
  onDeleteOverlay?: (id: string) => void;
}

interface Box {
  w: number;
  h: number;
}

/**
 * The preview stage. Web paints the exact composition on a canvas with the same
 * `drawFrame` the exporter uses (WYSIWYG); native stacks real players with the same
 * overlay windows. Both render the design's selection chrome — red frame with
 * handles, rotate button, delete — for the active overlay.
 */
export function CompositionStage(props: Props) {
  const { project, timeline, timeMs, playing, muted = true, style } = props;
  const { width, height } = canvasSize(project);
  const aspect = width / height;

  const [box, setBox] = useState<Box>({ w: 0, h: 0 });
  const onLayout = (e: { nativeEvent: { layout: { width: number; height: number } } }) =>
    setBox({ w: e.nativeEvent.layout.width, h: e.nativeEvent.layout.height });

  const selected = project.overlays.find((o) => o.id === props.selectedOverlayId) ?? null;
  const selectedState = selected && box.w > 0 ? overlayStateAt(selected, timeMs) : null;

  // Hit-test approximate overlay boxes (center-anchored) for tap-to-select.
  const hitTest = (px: number, py: number): string | null => {
    if (box.w <= 0) return null;
    for (let i = project.overlays.length - 1; i >= 0; i--) {
      const o = project.overlays[i]!;
      const st = overlayStateAt(o, timeMs);
      if (!st) continue;
      const est = estimateBox(o, st.scale, box);
      const cx = st.x * box.w;
      const cy = st.y * box.h;
      if (px >= cx - est.w / 2 - 8 && px <= cx + est.w / 2 + 8 && py >= cy - est.h / 2 - 8 && py <= cy + est.h / 2 + 8) return o.id;
    }
    return null;
  };

  const chrome = props.selectedOverlayId && selected && selectedState && props.update ? (
    <SelectionChrome
      overlay={selected}
      state={selectedState}
      box={box}
      timeMs={timeMs}
      update={props.update}
      onGestureStart={props.onGestureStart}
      onDelete={() => props.onDeleteOverlay?.(selected.id)}
    />
  ) : null;

  const pressHandler = (e: { nativeEvent: { locationX: number; locationY: number } }) => {
    props.onSelectOverlay?.(hitTest(e.nativeEvent.locationX, e.nativeEvent.locationY));
  };

  return (
    <Pressable
      onPress={pressHandler}
      onLayout={onLayout}
      style={[{ aspectRatio: aspect, backgroundColor: '#000', overflow: 'hidden', alignSelf: 'center', maxWidth: '100%', maxHeight: '100%' }, style]}
      accessibilityLabel="Cut preview"
    >
      {Platform.OS === 'web' ? (
        <WebLayers project={project} timeline={timeline} timeMs={timeMs} playing={playing} muted={muted} />
      ) : (
        <NativeLayers project={project} timeline={timeline} timeMs={timeMs} playing={playing} muted={muted} box={box} onSelectOverlay={props.onSelectOverlay} />
      )}
      {chrome}
    </Pressable>
  );
}

/* ── selection chrome ───────────────────────────────────────────────────── */

function estimateBox(o: OverlayModel, scale: number, box: Box): { w: number; h: number } {
  const scaleUnit = (box.h || 700) / 700;
  if (o.kind === 'sticker') {
    const size = 30 * scaleUnit * 2.2 * scale;
    return { w: size, h: size };
  }
  const fontSize = (o.style?.fontSize ?? 30) * scaleUnit * scale;
  const chars = (o.text ?? '').length || 1;
  return {
    w: Math.min((box.w || 360) * 0.92, chars * fontSize * 0.6 + fontSize * 0.7),
    h: fontSize * 1.55 + 8,
  };
}

function SelectionChrome({
  overlay,
  state,
  box,
  timeMs,
  update,
  onGestureStart,
  onDelete,
}: {
  overlay: OverlayModel;
  state: { x: number; y: number; scale: number; rotation: number; opacity: number };
  box: Box;
  timeMs: number;
  update: (fn: (draft: StudioProject) => StudioProject) => void;
  onGestureStart?: () => void;
  onDelete: () => void;
}) {
  void timeMs;
  const est = estimateBox(overlay, state.scale, box);
  const cx = state.x * box.w;
  const cy = state.y * box.h;

  // Stable responders: read live values through refs so re-renders mid-drag are safe.
  const live = useRef({ id: overlay.id, x: overlay.x, y: overlay.y, scale: overlay.scale, rotation: overlay.rotation, boxW: 1, boxH: 1 });
  live.current = { id: overlay.id, x: state.x, y: state.y, scale: state.scale, rotation: state.rotation, boxW: box.w || 1, boxH: box.h || 1 };
  const updateRef = useRef(update);
  updateRef.current = update;
  const startCb = useRef(onGestureStart);
  startCb.current = onGestureStart;

  const patchOverlay = (fn: (o: OverlayModel) => void) =>
    updateRef.current((draft) => {
      const o = draft.overlays.find((x) => x.id === live.current.id);
      if (o) fn(o);
      return draft;
    });

  const gesture = useRef({ mode: 'move' as 'move' | 'rotate' | 'scale', sx: 0, sy: 0, startVal: 0 });

  const responder = (mode: 'move' | 'rotate' | 'scale') =>
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderGrant: (e) => {
        gesture.current.mode = mode;
        gesture.current.sx = live.current.x;
        gesture.current.sy = live.current.y;
        gesture.current.startVal = mode === 'rotate' ? live.current.rotation : live.current.scale;
        startCb.current?.();
      },
      onPanResponderMove: (_, g) => {
        const l = live.current;
        if (mode === 'move') {
          const nx = Math.max(0.03, Math.min(0.97, gesture.current.sx + g.dx / l.boxW));
          const ny = Math.max(0.03, Math.min(0.97, gesture.current.sy + g.dy / l.boxH));
          patchOverlay((o) => {
            o.x = Number(nx.toFixed(4));
            o.y = Number(ny.toFixed(4));
          });
        } else if (mode === 'rotate') {
          const rot = Math.round(gesture.current.startVal + g.dy * 0.7);
          patchOverlay((o) => (o.rotation = rot));
        } else {
          const s = Math.max(0.3, Math.min(3.5, gesture.current.startVal * (1 + (g.dx + g.dy) / 220)));
          patchOverlay((o) => (o.scale = Number(s.toFixed(3))));
        }
      },
    });

  const movePan = useMemo(() => responder('move'), []);
  const rotatePan = useMemo(() => responder('rotate'), []);
  const scalePan = useMemo(() => responder('scale'), []);

  const corners: [number, number][] = [
    [0, 0],
    [1, 0],
    [0, 1],
    [1, 1],
  ];

  return (
    <View
      pointerEvents="box-none"
      style={{
        position: 'absolute',
        left: cx - est.w / 2,
        top: cy - est.h / 2,
        width: est.w,
        height: est.h,
        transform: [{ rotate: `${state.rotation}deg` }],
      }}
    >
      {/* body: drag to move */}
      <View {...movePan.panHandlers} style={StyleSheet.absoluteFill} accessibilityLabel="Drag to move overlay" />
      <View pointerEvents="none" style={[styles.frame, { borderRadius: radius.xs }]} />
      {corners.map(([px, py]) => (
        <View
          key={`${px}-${py}`}
          pointerEvents="none"
          style={[styles.corner, { left: px ? undefined : -5, right: px ? -5 : undefined, top: py ? undefined : -5, bottom: py ? -5 : undefined }]}
        />
      ))}
      {/* scale handle (bottom-right) */}
      <View
        {...scalePan.panHandlers}
        style={[styles.corner, styles.scaleCorner]}
        accessibilityLabel="Drag to scale overlay"
        accessibilityRole="adjustable"
      />
      {/* rotate button above the frame */}
      <View
        {...rotatePan.panHandlers}
        style={styles.rotateBtn}
        accessibilityLabel="Drag to rotate overlay"
        accessibilityRole="adjustable"
      >
        <Ionicons name="sync-outline" size={13} color="#fff" />
      </View>
      {/* delete */}
      <Pressable onPress={onDelete} style={styles.deleteBtn} accessibilityRole="button" accessibilityLabel="Delete overlay">
        <Ionicons name="close" size={13} color="#fff" />
      </Pressable>
    </View>
  );
}

/* ── web: canvas composition ─────────────────────────────────────────────── */

interface LayerProps {
  project: StudioProject;
  timeline: Timeline;
  timeMs: number;
  playing: boolean;
  muted: boolean;
}

function WebLayers({ project, timeline, timeMs, playing, muted }: LayerProps) {
  const hostRef = useRef<View | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const assetsRef = useRef<FrameAssets>(new Map());
  const videosRef = useRef<Map<string, HTMLVideoElement>>(new Map());
  const uriRef = useRef<Map<string, string>>(new Map());
  const { width: outW, height: outH } = canvasSize(project);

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
              /* autoplay policy */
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

  return <View ref={hostRef} style={StyleSheet.absoluteFill} pointerEvents="none" />;
}

/* ── native: stacked players + overlay views ─────────────────────────────── */

function NativeLayers({
  project,
  timeline,
  timeMs,
  playing,
  muted,
  box,
  onSelectOverlay,
}: LayerProps & { box: Box; onSelectOverlay?: (id: string | null) => void }) {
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

  useEffect(() => {
    if (playing) return;
    for (const w of windows) {
      const v = vidsRef.current.get(w.clip.id);
      if (!v) continue;
      const expected = Math.round(sourceTimeAt(w.clip, Math.max(0, timeMs - w.startMs)));
      void v
        .getStatusAsync?.()
        .then((st) => {
          if (st.isLoaded && Math.abs(st.positionMillis - expected) > 300) void v.setPositionAsync(expected);
        })
        .catch(() => undefined);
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
      <View style={[StyleSheet.absoluteFill, { backgroundColor: '#000', alignItems: 'center', justifyContent: 'center' }]}>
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
    <>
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
          transform: [{ scale: st.scale }, { rotate: `${st.rotation}deg` }],
        };
        const onLayoutSize = (e: { nativeEvent: { layout: { width: number; height: number } } }) => {
          const { width: mw, height: mh } = e.nativeEvent.layout;
          if (sizesRef.current[o.id]?.w !== mw || sizesRef.current[o.id]?.h !== mh) {
            sizesRef.current[o.id] = { w: mw, h: mh };
            setSizesTick((t) => t + 1);
          }
        };
        if (o.kind === 'text') {
          return (
            <Pressable key={o.id} onLayout={onLayoutSize} style={common} onPress={() => onSelectOverlay?.(o.id)} accessibilityLabel={`Text: ${o.text}`}>
              <Text
                style={{
                  color: o.style?.color ?? '#fff',
                  fontSize: (o.style?.fontSize ?? 30) * scaleUnit,
                  fontWeight: String(o.style?.weight ?? '600') as '400' | '500' | '600' | '700' | '800',
                  fontStyle: o.style?.italic ? 'italic' : 'normal',
                  textAlign: o.style?.align ?? 'center',
                  textShadowColor: o.style?.shadow ? 'rgba(0,0,0,0.75)' : undefined,
                  textShadowOffset: o.style?.shadow ? { width: 0, height: 2 } : undefined,
                  textShadowRadius: o.style?.shadow ? 6 : undefined,
                }}
              >
                {o.text}
              </Text>
            </Pressable>
          );
        }
        return (
          <Pressable key={o.id} onLayout={onLayoutSize} style={common} onPress={() => onSelectOverlay?.(o.id)} accessibilityLabel={`Sticker ${o.emoji}`}>
            <Text style={{ fontSize: 44 * scaleUnit }}>{o.emoji}</Text>
          </Pressable>
        );
      })}

      {project.watermark ? (
        <View pointerEvents="none" style={styles.watermark}>
          <View style={styles.watermarkDot} />
          <Text style={styles.watermarkText}>Hallyu Cut</Text>
        </View>
      ) : null}
    </>
  );
}

const styles = StyleSheet.create({
  frame: {
    ...StyleSheet.absoluteFillObject,
    borderWidth: 1.5,
    borderColor: colors.accent,
    borderStyle: 'dashed',
  },
  corner: {
    position: 'absolute',
    width: 10,
    height: 10,
    backgroundColor: '#fff',
    borderWidth: 2,
    borderColor: colors.accent,
    borderRadius: 2,
    zIndex: 2,
  },
  scaleCorner: { right: -6, bottom: -6, left: undefined, top: undefined, zIndex: 3 },
  rotateBtn: {
    position: 'absolute',
    top: -30,
    left: '50%',
    marginLeft: -13,
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 4,
  },
  deleteBtn: {
    position: 'absolute',
    top: -14,
    right: -14,
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 4,
  },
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
