import { Ionicons } from '@expo/vector-icons';
import React, { useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { colors, radius } from '../../constants/theme';
import { useSeasonal } from '../../lib/seasonal';
import { snapTick } from '../../lib/studio/haptics';
import { canvasSize, type OverlayModel, type StudioProject, type Timeline } from '../../lib/studio/project';
import { clipElapsedAt, clipStateAt, writeClipTransform, writeOverlayTransform } from '../../lib/studio/keyframes';
import { overlayStateAt } from '../../lib/studio/render/frame';
import { RenderSurface } from './stage/RenderSurface';

interface Props {
  project: StudioProject;
  timeline: Timeline;
  timeMs: number;
  playing: boolean;
  muted?: boolean;
  splitCompare?: boolean;
  style?: StyleProp<ViewStyle>;
  selectedOverlayId?: string | null;
  /** When a clip is selected (and no text/sticker), stage gestures move / scale / rotate the clip itself. */
  selectedClipId?: string | null;
  onSelectOverlay?: (id: string | null) => void;
  update?: (fn: (draft: StudioProject) => StudioProject) => void;
  onGestureStart?: () => void;
  onDeleteOverlay?: (id: string) => void;
}

interface Box {
  w: number;
  h: number;
}

const SNAP = 0.018;

/**
 * Unified preview stage. The picture comes from the shared render engine (the exact
 * renderer the export uses) — a canvas on web, the render-host WebView on phones.
 * On top sits the CapCut-style touch layer: tap to select, drag to move, two-finger
 * pinch / rotate, centre snap guides, and a corner handle for one-finger scale+rotate.
 */
export function CompositionStage(props: Props) {
  useSeasonal();
  const { project, timeMs } = props;
  const { width, height } = canvasSize(project);
  const aspect = width / height;

  const [outer, setOuter] = useState<Box>({ w: 0, h: 0 });
  const [guides, setGuides] = useState<{ v: boolean; h: boolean }>({ v: false, h: false });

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
  const editable = Boolean(selected && selectedState && props.update && !selected.locked && !overlaysLocked);

  // Latest values for gesture callbacks (gestures are created once).
  const selectedClip = !selected && props.selectedClipId ? (project.clips.find((c) => c.id === props.selectedClipId) ?? null) : null;
  const clipActive = Boolean(selectedClip && props.update && !project.tracks?.lockedTracks?.includes('video'));
  const live = useRef({ props, box, selected, selectedState, editable, timeMs, selectedClip, clipActive });
  live.current = { props, box, selected, selectedState, editable, timeMs, selectedClip, clipActive };

  const hitTest = (px: number, py: number): string | null => {
    const { box: b } = live.current;
    const p = live.current.props.project;
    if (b.w <= 0 || overlaysHiddenOf(p) || overlaysLockedOf(p)) return null;
    for (let i = p.overlays.length - 1; i >= 0; i--) {
      const o = p.overlays[i]!;
      if (o.hidden || o.locked) continue;
      const st = overlayStateAt(o, live.current.timeMs);
      if (!st) continue;
      const est = estimateBox(o, st.scale, b);
      const cx = st.x * b.w;
      const cy = st.y * b.h;
      if (px >= cx - est.w / 2 - 12 && px <= cx + est.w / 2 + 12 && py >= cy - est.h / 2 - 12 && py <= cy + est.h / 2 + 12) return o.id;
    }
    return null;
  };

  const patch = (values: Partial<{ x: number; y: number; scale: number; rotation: number }>) => {
    const id = live.current.selected?.id;
    const upd = live.current.props.update;
    const t = live.current.timeMs;
    if (!id || !upd) return;
    upd((draft) => {
      const o = draft.overlays.find((x) => x.id === id);
      const st = o ? overlayStateAt(o, t) : null;
      if (o && st) writeOverlayTransform(o, t, { x: st.x, y: st.y, scale: st.scale, rotation: st.rotation, opacity: st.opacity }, values);
      return draft;
    });
  };

  const patchClip = (values: Partial<{ tx: number; ty: number; scale: number; spin: number }>) => {
    const cur = live.current;
    const id = cur.selectedClip?.id;
    const upd = cur.props.update;
    if (!id || !upd) return;
    upd((draft) => {
      const c = draft.clips.find((x) => x.id === id);
      const el = clipElapsedAt(draft, id, cur.timeMs);
      if (c && el !== null) writeClipTransform(c, el, values);
      return draft;
    });
  };

  const g = useRef({ x: 0, y: 0, scale: 1, rotation: 0, started: false, snapV: false, snapH: false, active: false, mode: 'overlay' as 'overlay' | 'clip' });

  const beginClip = () => {
    const cur = live.current;
    if (!cur.clipActive || !cur.selectedClip) return false;
    if (!g.current.active) {
      const el = clipElapsedAt(cur.props.project, cur.selectedClip.id, cur.timeMs) ?? 0;
      const st = clipStateAt(cur.selectedClip, el);
      g.current = { ...g.current, x: st.tx, y: st.ty, scale: st.scale, rotation: st.spin, active: true, snapV: false, snapH: false, mode: 'clip' };
      cur.props.onGestureStart?.();
    }
    return true;
  };

  const begin = () => {
    if (!live.current.selected && live.current.clipActive) return beginClip();
    const st = live.current.selectedState;
    if (!st) return false;
    if (!g.current.active) {
      g.current = { ...g.current, x: st.x, y: st.y, scale: st.scale, rotation: st.rotation, active: true, snapV: false, snapH: false, mode: 'overlay' };
      live.current.props.onGestureStart?.();
    }
    return true;
  };
  const end = () => {
    g.current.active = false;
    setGuides({ v: false, h: false });
  };

  const gestures = useMemo(() => {
    const tap = Gesture.Tap()
      .runOnJS(true)
      .maxDuration(260)
      .onEnd((e, ok) => {
        if (ok) live.current.props.onSelectOverlay?.(hitTest(e.x, e.y));
      });

    const pan = Gesture.Pan()
      .runOnJS(true)
      .maxPointers(1)
      .minDistance(3)
      .onStart((e) => {
        const cur = live.current;
        // Dragging a different overlay picks it up first.
        const hit = hitTest(e.x - e.translationX, e.y - e.translationY);
        if (hit && hit !== cur.selected?.id) {
          cur.props.onSelectOverlay?.(hit);
          g.current.started = false;
          return;
        }
        if (!hit && !cur.selected && cur.clipActive) {
          g.current.started = beginClip();
          return;
        }
        g.current.started = Boolean(cur.editable && hit) && begin();
      })
      .onUpdate((e) => {
        if (!g.current.started) return;
        const b = live.current.box;
        if (g.current.mode === 'clip') {
          let tx = g.current.x + e.translationX / b.w;
          let ty = g.current.y + e.translationY / b.h;
          const v = Math.abs(tx) < SNAP;
          const h = Math.abs(ty) < SNAP;
          if (v) tx = 0;
          if (h) ty = 0;
          if ((v && !g.current.snapV) || (h && !g.current.snapH)) snapTick();
          if (v !== g.current.snapV || h !== g.current.snapH) setGuides({ v, h });
          g.current.snapV = v;
          g.current.snapH = h;
          patchClip({ tx: Number(tx.toFixed(4)), ty: Number(ty.toFixed(4)) });
          return;
        }
        let nx = Math.max(0.02, Math.min(0.98, g.current.x + e.translationX / b.w));
        let ny = Math.max(0.02, Math.min(0.98, g.current.y + e.translationY / b.h));
        const v = Math.abs(nx - 0.5) < SNAP;
        const h = Math.abs(ny - 0.5) < SNAP;
        if (v) nx = 0.5;
        if (h) ny = 0.5;
        if ((v && !g.current.snapV) || (h && !g.current.snapH)) snapTick();
        if (v !== g.current.snapV || h !== g.current.snapH) setGuides({ v, h });
        g.current.snapV = v;
        g.current.snapH = h;
        patch({ x: Number(nx.toFixed(4)), y: Number(ny.toFixed(4)) });
      })
      .onFinalize(end);

    const pinch = Gesture.Pinch()
      .runOnJS(true)
      .onStart(() => {
        if (live.current.editable || (!live.current.selected && live.current.clipActive)) begin();
      })
      .onUpdate((e) => {
        if (!g.current.active) return;
        const s = Math.max(0.2, Math.min(6, g.current.scale * e.scale));
        if (g.current.mode === 'clip') patchClip({ scale: Number(s.toFixed(3)) });
        else patch({ scale: Number(s.toFixed(3)) });
      })
      .onFinalize(end);

    const rotate = Gesture.Rotation()
      .runOnJS(true)
      .onStart(() => {
        if (live.current.editable || (!live.current.selected && live.current.clipActive)) begin();
      })
      .onUpdate((e) => {
        if (!g.current.active) return;
        let deg = g.current.rotation + (e.rotation * 180) / Math.PI;
        const near = Math.round(deg / 90) * 90;
        if (Math.abs(deg - near) < 4) deg = near;
        if (g.current.mode === 'clip') patchClip({ spin: Math.round(deg) });
        else patch({ rotation: Math.round(deg) });
      })
      .onFinalize(end);

    return Gesture.Exclusive(Gesture.Simultaneous(pan, pinch, rotate), tap);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const bgColor = project.background?.type === 'solid' && project.background.color ? project.background.color : '#000';

  return (
    <View onLayout={onOuterLayout} style={[{ width: '100%', height: '100%', alignItems: 'center', justifyContent: 'center' }, props.style]}>
      <View style={{ width: box.w, height: box.h, backgroundColor: bgColor, overflow: 'hidden', borderRadius: radius.sm }}>
        <RenderSurface project={project} />
        <GestureDetector gesture={gestures}>
          <View style={StyleSheet.absoluteFill} accessibilityLabel="Cut preview — tap text or stickers to select, drag to move, pinch to resize, twist to rotate" />
        </GestureDetector>
        {guides.v ? <View pointerEvents="none" style={[styles.guideV, { left: box.w / 2 - 0.5 }]} /> : null}
        {guides.h ? <View pointerEvents="none" style={[styles.guideH, { top: box.h / 2 - 0.5 }]} /> : null}
        {clipActive ? <View pointerEvents="none" style={styles.clipFrame} /> : null}
        {editable && selected && selectedState ? (
          <SelectionChrome
            overlay={selected}
            state={selectedState}
            timeMs={timeMs}
            box={box}
            onGestureStart={props.onGestureStart}
            update={props.update!}
            onDelete={() => props.onDeleteOverlay?.(selected.id)}
          />
        ) : null}
      </View>
    </View>
  );
}

function overlaysHiddenOf(p: StudioProject) {
  return Boolean(p.tracks?.hiddenTracks?.includes('overlay'));
}
function overlaysLockedOf(p: StudioProject) {
  return Boolean(p.tracks?.lockedTracks?.includes('overlay'));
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
  timeMs,
  box,
  update,
  onGestureStart,
  onDelete,
}: {
  overlay: OverlayModel;
  state: { x: number; y: number; scale: number; rotation: number; opacity: number };
  timeMs: number;
  box: Box;
  update: (fn: (draft: StudioProject) => StudioProject) => void;
  onGestureStart?: () => void;
  onDelete: () => void;
}) {
  const est = estimateBox(overlay, state.scale, box);
  const cx = state.x * box.w;
  const cy = state.y * box.h;
  const live = useRef({ id: overlay.id, cx, cy, scale: state.scale, rotation: state.rotation, update, onGestureStart, timeMs });
  live.current = { id: overlay.id, cx, cy, scale: state.scale, rotation: state.rotation, update, onGestureStart, timeMs };
  const start = useRef({ dist: 1, angle: 0, scale: 1, rotation: 0 });

  // One-finger scale + rotate from the corner handle (CapCut's bottom-right knob).
  const knob = useMemo(
    () =>
      Gesture.Pan()
        .runOnJS(true)
        .minDistance(0)
        .onStart(() => {
          const l = live.current;
          start.current = { dist: 0, angle: 0, scale: l.scale, rotation: l.rotation };
          l.onGestureStart?.();
        })
        .onUpdate((e) => {
          const l = live.current;
          // Vector from overlay centre to the finger, using the handle's starting offset.
          const hx = est.w / 2 + e.translationX;
          const hy = est.h / 2 + e.translationY;
          const r0 = Math.hypot(est.w / 2, est.h / 2) || 1;
          const a0 = Math.atan2(est.h / 2, est.w / 2);
          const r = Math.hypot(hx, hy);
          const a = Math.atan2(hy, hx);
          const s = Math.max(0.2, Math.min(6, start.current.scale * (r / r0)));
          let rot = start.current.rotation + ((a - a0) * 180) / Math.PI;
          const near = Math.round(rot / 90) * 90;
          if (Math.abs(rot - near) < 4) rot = near;
          l.update((draft) => {
            const o = draft.overlays.find((x) => x.id === l.id);
            const st = o ? overlayStateAt(o, l.timeMs) : null;
            if (o && st) {
              writeOverlayTransform(
                o,
                l.timeMs,
                { x: st.x, y: st.y, scale: st.scale, rotation: st.rotation, opacity: st.opacity },
                { scale: Number(s.toFixed(3)), rotation: Math.round(rot) },
              );
            }
            return draft;
          });
        }),
    // est changes with scale; recreate when the box size changes meaningfully
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [Math.round(est.w / 8), Math.round(est.h / 8)],
  );

  return (
    <View
      pointerEvents="box-none"
      style={{ position: 'absolute', left: cx - est.w / 2, top: cy - est.h / 2, width: est.w, height: est.h, transform: [{ rotate: `${state.rotation}deg` }] }}
    >
      <View pointerEvents="none" style={styles.frame} />
      <GestureDetector gesture={knob}>
        <View style={styles.knob} accessibilityRole="adjustable" accessibilityLabel="Drag to resize and rotate">
          <Ionicons name="resize" size={13} color="#111" />
        </View>
      </GestureDetector>
      <Pressable onPress={onDelete} hitSlop={8} style={styles.deleteBtn} accessibilityRole="button" accessibilityLabel="Delete">
        <Ionicons name="close" size={14} color="#111" />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  frame: { ...StyleSheet.absoluteFillObject, borderWidth: 1.5, borderColor: '#fff', borderRadius: 2 },
  knob: {
    position: 'absolute',
    right: -14,
    bottom: -14,
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: '#fff',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOpacity: 0.35,
    shadowRadius: 4,
    elevation: 3,
  },
  deleteBtn: {
    position: 'absolute',
    top: -14,
    left: -14,
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: '#fff',
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 3,
  },
  guideV: { position: 'absolute', top: 0, bottom: 0, width: 1, backgroundColor: colors.accent },
  clipFrame: { ...StyleSheet.absoluteFillObject, borderWidth: 2, borderColor: '#fff', borderRadius: radius.sm },
  guideH: { position: 'absolute', left: 0, right: 0, height: 1, backgroundColor: colors.accent },
});
