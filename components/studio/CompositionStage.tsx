import { ResizeMode, Video } from 'expo-av';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { PanResponder, Platform, Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { colors, radius } from '../../constants/theme';
import { useSeasonal } from '../../lib/seasonal';
import { canvasSize, sourceTimeAt, type OverlayModel, type StudioProject, type Timeline } from '../../lib/studio/project';
import { drawFrame, overlayStateAt, OUTRO_MS, type FrameAssets } from '../../lib/studio/render/frame';
import { Text } from '../ui/Text';

interface Props {
  project: StudioProject;
  timeline: Timeline;
  timeMs: number;
  playing: boolean;
  muted?: boolean;
  splitCompare?: boolean;
  style?: StyleProp<ViewStyle>;
  selectedOverlayId?: string | null;
  onSelectOverlay?: (id: string | null) => void;
  update?: (fn: (draft: StudioProject) => StudioProject) => void;
  onGestureStart?: () => void;
  onDeleteOverlay?: (id: string) => void;
}

interface Box {
  w: number;
  h: number;
}

/**
 * Unified preview stage. Web renders via `drawFrame` (matching export output)
 * and synchronizes video + overlay media + background audio playback. Native
 * layers real expo-av players & React Native views using the same timeline math.
 */
export function CompositionStage(props: Props) {
  useSeasonal();
  const { project, timeline, timeMs, playing, muted = true, splitCompare = false, style } = props;
  const { width, height } = canvasSize(project);
  const aspect = width / height;

  const [outer, setOuter] = useState<Box>({ w: 0, h: 0 });
  const [repaintTick, setRepaintTick] = useState(0);

  const box = useMemo<Box>(() => {
    const maxW = outer.w > 0 ? outer.w : 320;
    const maxH = outer.h > 0 ? outer.h : 260;
    let w = maxH * aspect;
    let h = maxH;
    if (w > maxW) {
      w = maxW;
      h = maxW / aspect;
    }
    return { w: Math.max(120, Math.round(w)), h: Math.max(120, Math.round(h)) };
  }, [outer.w, outer.h, aspect]);

  const onOuterLayout = (e: { nativeEvent: { layout: { width: number; height: number } } }) => {
    const nw = Math.round(e.nativeEvent.layout.width);
    const nh = Math.round(e.nativeEvent.layout.height);
    setOuter((prev) => (prev.w === nw && prev.h === nh ? prev : { w: nw, h: nh }));
  };

  const overlaysHidden = Boolean(project.tracks?.hiddenTracks?.includes('overlay'));
  const overlaysLocked = Boolean(project.tracks?.lockedTracks?.includes('overlay'));

  const selected = overlaysHidden ? null : (project.overlays.find((o) => o.id === props.selectedOverlayId && !o.hidden) ?? null);
  const selectedState = selected && box.w > 0 ? overlayStateAt(selected, timeMs) : null;

  const hitTest = (px: number, py: number): string | null => {
    if (box.w <= 0 || overlaysHidden || overlaysLocked) return null;
    for (let i = project.overlays.length - 1; i >= 0; i--) {
      const o = project.overlays[i]!;
      if (o.hidden || o.locked) continue;
      const st = overlayStateAt(o, timeMs);
      if (!st) continue;
      const est = estimateBox(o, st.scale, box);
      const cx = st.x * box.w;
      const cy = st.y * box.h;
      if (px >= cx - est.w / 2 - 10 && px <= cx + est.w / 2 + 10 && py >= cy - est.h / 2 - 10 && py <= cy + est.h / 2 + 10) {
        return o.id;
      }
    }
    return null;
  };

  const chrome =
    props.selectedOverlayId && selected && selectedState && props.update && !selected.locked && !overlaysLocked ? (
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

  const bgColor = project.background?.type === 'solid' && project.background.color ? project.background.color : '#000';

  return (
    <View onLayout={onOuterLayout} style={[{ width: '100%', height: '100%', alignItems: 'center', justifyContent: 'center' }, style]}>
      <View
        style={{
          width: box.w,
          height: box.h,
          backgroundColor: bgColor,
          overflow: 'hidden',
          borderRadius: radius.sm,
        }}
      >
        <Pressable onPress={pressHandler} style={StyleSheet.absoluteFill} accessibilityLabel="Cut preview" />
        {Platform.OS === 'web' ? (
          <WebLayers
            project={project}
            timeline={timeline}
            timeMs={timeMs}
            playing={playing}
            muted={muted}
            splitCompare={splitCompare}
            repaintTick={repaintTick}
            onAssetLoaded={() => setRepaintTick((t) => t + 1)}
          />
        ) : (
          <NativeLayers project={project} timeline={timeline} timeMs={timeMs} playing={playing} muted={muted} box={box} onSelectOverlay={props.onSelectOverlay} />
        )}
        {chrome}
      </View>
    </View>
  );
}

/* ── selection chrome ───────────────────────────────────────────────────── */

function estimateBox(o: OverlayModel, scale: number, box: Box): { w: number; h: number } {
  const scaleUnit = (box.h || 700) / 700;
  if (o.kind === 'sticker') {
    const size = o.emoji ? 46 * scaleUnit * scale : Math.min((box.w || 360) * 0.6, ((o.text?.length ?? 4) * 18 + 36) * scaleUnit * scale);
    return { w: Math.max(44, size), h: Math.max(40, o.emoji ? size : 44 * scaleUnit * scale) };
  }
  if (o.kind === 'image' || o.kind === 'video') {
    const w = (box.w || 360) * 0.34 * scale;
    const h = (box.h || 640) * 0.34 * scale;
    return { w, h };
  }
  if (o.kind === 'shape') {
    const size = 120 * scaleUnit * scale;
    return { w: size * 1.4, h: size };
  }
  const fontSize = (o.style?.fontSize ?? 30) * scaleUnit * scale;
  const chars = (o.text ?? '').length || 1;
  return {
    w: Math.min((box.w || 360) * 0.92, chars * fontSize * 0.6 + fontSize * 0.7),
    h: fontSize * 1.65 + 10,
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
      onPanResponderGrant: () => {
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
      <View {...movePan.panHandlers} style={StyleSheet.absoluteFill} accessibilityLabel="Drag to move overlay" />
      <View pointerEvents="none" style={[styles.frame, { borderRadius: radius.xs, borderColor: colors.accent }]} />
      {corners.map(([px, py]) => (
        <View
          key={`${px}-${py}`}
          pointerEvents="none"
          style={[
            styles.corner,
            {
              borderColor: colors.accent,
              left: px ? undefined : -5,
              right: px ? -5 : undefined,
              top: py ? undefined : -5,
              bottom: py ? -5 : undefined,
            },
          ]}
        />
      ))}
      <View
        {...scalePan.panHandlers}
        style={[styles.corner, styles.scaleCorner, { borderColor: colors.accent }]}
        accessibilityLabel="Drag to scale overlay"
        accessibilityRole="adjustable"
      />
      <View
        {...rotatePan.panHandlers}
        style={[styles.rotateBtn, { backgroundColor: colors.accent }]}
        accessibilityLabel="Drag to rotate overlay"
        accessibilityRole="adjustable"
      >
        <Ionicons name="sync-outline" size={13} color="#fff" />
      </View>
      <Pressable onPress={onDelete} style={[styles.deleteBtn, { backgroundColor: colors.accent }]} accessibilityRole="button" accessibilityLabel="Delete overlay">
        <Ionicons name="close" size={13} color="#fff" />
      </Pressable>
    </View>
  );
}

/* ── web: canvas composition + media overlay assets + audio preview ──────── */

interface LayerProps {
  project: StudioProject;
  timeline: Timeline;
  timeMs: number;
  playing: boolean;
  muted: boolean;
  splitCompare?: boolean;
  repaintTick?: number;
  onAssetLoaded?: () => void;
}

function WebLayers({ project, timeline, timeMs, playing, muted, splitCompare = false, repaintTick = 0, onAssetLoaded }: LayerProps) {
  const hostRef = useRef<View | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const onAssetLoadedRef = useRef(onAssetLoaded);
  onAssetLoadedRef.current = onAssetLoaded;
  const assetsRef = useRef<FrameAssets>(new Map());
  const videosRef = useRef<Map<string, HTMLVideoElement>>(new Map());
  const audioRef = useRef<Map<string, HTMLAudioElement>>(new Map());
  const uriRef = useRef<Map<string, string>>(new Map());
  const audioUriRef = useRef<Map<string, string>>(new Map());
  const { width: outW, height: outH } = canvasSize(project);

  // Use lower canvas buffer resolution in proxy mode for snappy 2 GB RAM devices
  const scaleFactor = project.previewQuality === 'proxy' ? 0.5 : 1;
  const bufW = Math.max(240, Math.round(outW * scaleFactor));
  const bufH = Math.max(240, Math.round(outH * scaleFactor));

  useEffect(() => {
    const host = hostRef.current as unknown as HTMLElement | null;
    if (!host || typeof document === 'undefined') return;
    const canvas = document.createElement('canvas');
    canvas.style.width = '100%';
    canvas.style.height = '100%';
    canvas.style.display = 'block';
    canvas.width = bufW;
    canvas.height = bufH;
    host.appendChild(canvas);
    canvasRef.current = canvas;
    return () => {
      canvas.remove();
      canvasRef.current = null;
    };
  }, [bufW, bufH]);

  // Synchronize clip + media overlay (image/video PiP) assets
  useEffect(() => {
    if (typeof document === 'undefined') return;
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
        img.crossOrigin = 'anonymous';
        img.onload = () => onAssetLoadedRef.current?.();
        img.src = clip.uri;
        assets.set(clip.id, img);
        continue;
      }
      const v = document.createElement('video');
      v.onloadeddata = () => onAssetLoadedRef.current?.();
      v.src = clip.uri;
      v.preload = 'auto';
      v.playsInline = true;
      v.crossOrigin = 'anonymous';
      v.muted = muted;
      videos.set(clip.id, v);
      assets.set(clip.id, v);
    }

    for (const o of project.overlays) {
      if ((o.kind !== 'image' && o.kind !== 'video') || !o.uri) continue;
      seen.add(o.id);
      const existing = assets.get(o.id);
      if (existing && uriRef.current.get(o.id) === o.uri) continue;
      uriRef.current.set(o.id, o.uri);
      if (o.kind === 'image') {
        const img = document.createElement('img');
        img.crossOrigin = 'anonymous';
        img.onload = () => onAssetLoadedRef.current?.();
        img.src = o.uri;
        assets.set(o.id, img);
      } else {
        const v = document.createElement('video');
        v.onloadeddata = () => onAssetLoadedRef.current?.();
        v.src = o.uri;
        v.preload = 'auto';
        v.playsInline = true;
        v.crossOrigin = 'anonymous';
        v.muted = true;
        videos.set(o.id, v);
        assets.set(o.id, v);
      }
    }

    for (const id of Array.from(assets.keys())) {
      if (seen.has(id)) continue;
      videos.get(id)?.pause();
      videos.delete(id);
      assets.delete(id);
      uriRef.current.delete(id);
    }
  }, [project.clips, project.overlays, muted]);

  // Synchronize preview audio elements (music, voice, SFX)
  useEffect(() => {
    if (typeof Audio === 'undefined') return;
    const audios = audioRef.current;
    const seen = new Set<string>();
    for (const track of project.audio) {
      seen.add(track.id);
      if (audios.has(track.id) && audioUriRef.current.get(track.id) === track.uri) continue;
      audioUriRef.current.set(track.id, track.uri);
      const el = new Audio(track.uri);
      el.preload = 'auto';
      el.loop = track.loop;
      audios.set(track.id, el);
    }
    for (const id of Array.from(audios.keys())) {
      if (seen.has(id)) continue;
      audios.get(id)?.pause();
      audios.delete(id);
      audioUriRef.current.delete(id);
    }
  }, [project.audio]);

  useEffect(
    () => () => {
      for (const v of videosRef.current.values()) v.pause();
      for (const a of audioRef.current.values()) a.pause();
      videosRef.current.clear();
      audioRef.current.clear();
      assetsRef.current.clear();
      uriRef.current.clear();
      audioUriRef.current.clear();
    },
    [],
  );

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const videoTrackMuted = Boolean(project.tracks?.mutedTracks?.includes('video'));
    const audioTrackMuted = Boolean(project.tracks?.mutedTracks?.includes('audio'));
    const windows = timeline.windows;
    let activeIndex = 0;
    for (let i = 0; i < windows.length; i++) if (timeMs >= windows[i]!.startMs) activeIndex = i;
    const win = windows[activeIndex];
    const next = windows[activeIndex + 1];
    const trans = win?.clip.transitionOut;
    const inOverlap = !!next && !!trans && trans.durationMs > 0 && timeMs >= next.startMs;
    const wanted = new Set<string>(win ? [win.clip.id] : []);
    if (inOverlap && next) wanted.add(next.clip.id);

    // Also drive active video overlays
    const activeVideoOverlays = new Map<string, OverlayModel>();
    for (const o of project.overlays) {
      if (o.kind === 'video' && !o.hidden && timeMs >= o.startMs && timeMs <= o.endMs) {
        activeVideoOverlays.set(o.id, o);
        wanted.add(o.id);
      }
    }

    for (const [id, v] of videosRef.current) {
      const ov = activeVideoOverlays.get(id);
      const w = ov ? null : windows.find((x) => x.clip.id === id);
      if (wanted.has(id) && (w || ov)) {
        const expected = ov
          ? ((ov.sourceInMs ?? 0) + Math.max(0, timeMs - ov.startMs)) / 1000
          : sourceTimeAt(w!.clip, Math.max(0, timeMs - w!.startMs)) / 1000;
        const clipMuted = ov ? true : muted || videoTrackMuted || w!.clip.muted;
        v.muted = clipMuted;
        v.volume = clipMuted ? 0 : Math.min(1, Math.max(0, w?.clip.volume ?? 1));
        if (playing) {
          const speed = w ? (w.clip.reverse ? 1 : w.clip.speed) : 1;
          v.playbackRate = Math.max(0.25, Math.min(4, speed));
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

    // Drive timeline audio preview
    const hasVoiceNow = project.audio.some((t) => t.kind === 'voice' && !t.muted && timeMs >= t.startMs && timeMs <= t.startMs + t.durationMs);
    for (const track of project.audio) {
      const el = audioRef.current.get(track.id);
      if (!el) continue;
      const trackActive = playing && !muted && !audioTrackMuted && !track.muted && timeMs >= track.startMs && (track.loop || timeMs < track.startMs + track.durationMs);
      if (!trackActive) {
        if (!el.paused) el.pause();
        continue;
      }
      const localSec = ((track.inMs ?? 0) + Math.max(0, timeMs - track.startMs)) / 1000;
      const duckFactor = track.ducking && hasVoiceNow && track.kind === 'music' ? 0.32 : 1;
      el.volume = Math.min(1, Math.max(0, track.volume * duckFactor));
      const rate = Math.max(0.75, Math.min(1.5, track.pitch ?? 1));
      if (Math.abs(el.playbackRate - rate) > 0.01) el.playbackRate = rate;
      if (el.paused) {
        try {
          el.currentTime = localSec % Math.max(0.5, track.sourceDurationMs / 1000);
          void el.play();
        } catch {
          /* autoplay blocked */
        }
      }
    }

    drawFrame(ctx, canvas.width, canvas.height, project, timeline, timeMs, assetsRef.current, {
      light: project.previewQuality === 'proxy',
      splitCompare,
    });
  }, [project, timeline, timeMs, playing, muted, splitCompare, repaintTick]);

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
          contentFit={clip.fitMode === 'contain' ? 'contain' : clip.fitMode === 'fill' ? 'fill' : 'cover'}
          style={[StyleSheet.absoluteFill, { opacity, transform: [{ scale: zoom * (clip.scale ?? 1) }] }]}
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
        volume={muted || clip.muted ? 0 : clip.volume}
        resizeMode={clip.fitMode === 'contain' ? ResizeMode.CONTAIN : clip.fitMode === 'fill' ? ResizeMode.STRETCH : ResizeMode.COVER}
        style={[StyleSheet.absoluteFill, { opacity }]}
        useNativeControls={false}
      />
    );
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
            <View style={[styles.outroDot, { backgroundColor: colors.accent }]} />
          </View>
          <Text style={styles.outroTag}>CUT IT. SHARE IT.</Text>
        </View>
      </View>
    );
  }

  const overlaysHidden = Boolean(project.tracks?.hiddenTracks?.includes('overlay'));

  return (
    <>
      {win ? renderWindow(win, 1) : null}
      {inOverlap && next ? renderWindow(next, Math.min(1, Math.max(0, (timeMs - next.startMs) / Math.max(1, Math.min(trans!.durationMs, next.durationMs * 0.4))))) : null}

      {!overlaysHidden &&
        project.overlays.map((o) => {
          if (o.hidden) return null;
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

          if (o.kind === 'image' && o.uri) {
            return (
              <Pressable key={o.id} onLayout={onLayoutSize} style={[common, { width: box.w * 0.34, height: box.h * 0.34 }]} onPress={() => onSelectOverlay?.(o.id)}>
                <Image source={{ uri: o.uri }} style={StyleSheet.absoluteFill} contentFit="cover" />
              </Pressable>
            );
          }
          if (o.kind === 'shape') {
            return (
              <Pressable
                key={o.id}
                onLayout={onLayoutSize}
                style={[
                  common,
                  {
                    width: 140 * scaleUnit,
                    height: 90 * scaleUnit,
                    borderRadius: o.shape === 'circle' || o.shape === 'pill' ? 999 : 10,
                    backgroundColor: o.shapeColor ?? 'rgba(225,29,72,0.25)',
                    borderWidth: 2,
                    borderColor: o.shapeBorder ?? colors.accent,
                  },
                ]}
                onPress={() => onSelectOverlay?.(o.id)}
              />
            );
          }
          if (o.kind === 'text' || o.kind === 'caption') {
            const labelText = o.speaker ? `${o.speaker}: ${o.text ?? ''}` : (o.text ?? '');
            return (
              <Pressable key={o.id} onLayout={onLayoutSize} style={[common, { maxWidth: box.w * 0.88 }]} onPress={() => onSelectOverlay?.(o.id)} accessibilityLabel={`Text: ${labelText}`}>
                <Text
                  style={{
                    color: o.style?.color ?? '#fff',
                    fontSize: (o.style?.fontSize ?? 30) * scaleUnit,
                    fontWeight: String(o.style?.weight ?? '600') as '400' | '500' | '600' | '700' | '800',
                    fontStyle: o.style?.italic ? 'italic' : 'normal',
                    textAlign: o.style?.align ?? 'center',
                    backgroundColor: o.style?.boxColor ?? undefined,
                    paddingHorizontal: o.style?.boxColor ? 10 : 0,
                    paddingVertical: o.style?.boxColor ? 4 : 0,
                    borderRadius: 6,
                  }}
                >
                  {labelText}
                </Text>
              </Pressable>
            );
          }
          return (
            <Pressable key={o.id} onLayout={onLayoutSize} style={common} onPress={() => onSelectOverlay?.(o.id)} accessibilityLabel={`Sticker ${o.emoji ?? o.text ?? ''}`}>
              <Text style={{ fontSize: 44 * scaleUnit }}>{o.emoji ?? o.text}</Text>
            </Pressable>
          );
        })}

      {project.watermark ? (
        <View pointerEvents="none" style={styles.watermark}>
          <View style={[styles.watermarkDot, { backgroundColor: colors.accent }]} />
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
