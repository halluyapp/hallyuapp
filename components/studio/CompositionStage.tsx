import type { ComponentRef } from 'react';
import { CrossPlatformVideo, type CrossPlatformVideoHandle } from '../media/CrossPlatformVideo';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { PanResponder, Platform, Pressable, StyleSheet, TextInput, View, type StyleProp, type ViewStyle } from 'react-native';
import { colors, radius } from '../../constants/theme';
import { useSeasonal } from '../../lib/seasonal';
import { extractLocalPoint } from '../../lib/studio/eventCoords';
import { audioVolumeAt, overlayStateAt } from '../../lib/studio/keyframes';
import { canvasSize, sourceTimeAt, type OverlayModel, type StudioProject, type Timeline } from '../../lib/studio/project';
import { Animated, useStageChromeMotion } from '../../lib/studio/reanimatedTimeline';
import { drawFrame, OUTRO_MS, sampleStagePixelHex, type FrameAssets } from '../../lib/studio/render/frame';
import { createFrameTelemetry, type TelemetrySnapshot } from '../../lib/studio/render/perfBenchmark';
import { getSkiaCapability } from '../../lib/studio/skiaCapability';
import { safeZoneInsets, snapNormalizedStageCoord } from '../../lib/studio/timelineMath';
import { SkiaStage } from './SkiaStage';
import { Text } from '../ui/Text';

interface Props {
  project: StudioProject;
  timeline: Timeline;
  timeMs: number;
  playing: boolean;
  muted?: boolean;
  splitCompare?: boolean;
  showSafeZones?: boolean;
  eyedropperActive?: boolean;
  onPickColor?: (hex: string) => void;
  onCancelEyedropper?: () => void;
  onTelemetry?: (snap: TelemetrySnapshot) => void;
  style?: StyleProp<ViewStyle>;
  selectedOverlayId?: string | null;
  onSelectOverlay?: (id: string | null) => void;
  update?: (fn: (draft: StudioProject) => StudioProject) => void;
  onGestureStart?: () => void;
  onGestureEnd?: () => void;
  onDeleteOverlay?: (id: string) => void;
}

interface Box {
  w: number;
  h: number;
}

interface AlignGuides {
  x: 'center' | 'safe-min' | 'safe-max' | null;
  y: 'center' | 'safe-min' | 'safe-max' | null;
}

/**
 * Unified preview stage. Web renders via `drawFrame` (matching export output)
 * and synchronizes video + overlay media + background audio playback. Native
 * layers real expo-av players & React Native views using the same timeline math.
 *
 * Phase 2 additions:
 * - Stage viewport zoom/pan + Fit Reset
 * - 9:16 & multi-ratio social safe-zone overlay
 * - Live snapping alignment guides during overlay drag
 * - Accurate overlay bounds measurement
 * - Direct-on-video inline text editing via double-tap or Edit pill
 */
export function CompositionStage(props: Props) {
  useSeasonal();
  const { project, timeline, timeMs, playing, muted = true, splitCompare = false, showSafeZones = false, style } = props;
  const { width, height } = canvasSize(project);
  const aspect = width / height;

  const [outer, setOuter] = useState<Box>({ w: 0, h: 0 });
  const [repaintTick, setRepaintTick] = useState(0);
  const [stageZoom, setStageZoom] = useState(1);
  const [stagePan, setStagePan] = useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const [alignGuides, setAlignGuides] = useState<AlignGuides>({ x: null, y: null });
  const [inlineEditId, setInlineEditId] = useState<string | null>(null);
  const [measuredBoxes, setMeasuredBoxes] = useState<Record<string, Box>>({});
  const lastTapRef = useRef<{ id: string | null; ts: number }>({ id: null, ts: 0 });
  const viewportRef = useRef<ComponentRef<typeof View>>(null);
  const webSampleRef = useRef<((nx: number, ny: number) => string) | null>(null);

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

  useEffect(() => {
    if (stageZoom <= 1 && (stagePan.x !== 0 || stagePan.y !== 0)) {
      setStagePan({ x: 0, y: 0 });
    }
  }, [stageZoom, stagePan.x, stagePan.y]);

  // Web trackpad/Ctrl+wheel zoom on stage viewport
  useEffect(() => {
    if (Platform.OS !== 'web') return;
    const node = viewportRef.current as unknown as HTMLElement | null;
    if (!node || typeof node.addEventListener !== 'function') return;
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      const nextFactor = e.deltaY < 0 ? 1.12 : 0.89;
      setStageZoom((z) => Number(Math.max(1, Math.min(3, z * nextFactor)).toFixed(2)));
    };
    node.addEventListener('wheel', onWheel, { passive: false });
    return () => node.removeEventListener('wheel', onWheel);
  }, []);

  const onOuterLayout = (e: { nativeEvent: { layout: { width: number; height: number } } }) => {
    const nw = Math.round(e.nativeEvent.layout.width);
    const nh = Math.round(e.nativeEvent.layout.height);
    setOuter((prev) => (prev.w === nw && prev.h === nh ? prev : { w: nw, h: nh }));
  };

  const overlaysHidden = Boolean(project.tracks?.hiddenTracks?.includes('overlay'));
  const overlaysLocked = Boolean(project.tracks?.lockedTracks?.includes('overlay'));

  const selected = overlaysHidden ? null : (project.overlays.find((o) => o.id === props.selectedOverlayId && !o.hidden) ?? null);
  const selectedState = selected && box.w > 0 ? overlayStateAt(selected, timeMs) : null;
  const inlineOverlay = overlaysHidden ? null : (project.overlays.find((o) => o.id === inlineEditId && !o.hidden) ?? null);

  useEffect(() => {
    if (inlineEditId && (!inlineOverlay || inlineOverlay.id !== props.selectedOverlayId)) {
      setInlineEditId(null);
    }
  }, [inlineEditId, inlineOverlay, props.selectedOverlayId]);

  const hitTest = (px: number, py: number): string | null => {
    if (box.w <= 0 || overlaysHidden || overlaysLocked) return null;
    for (let i = project.overlays.length - 1; i >= 0; i--) {
      const o = project.overlays[i]!;
      if (o.hidden || o.locked) continue;
      const st = overlayStateAt(o, timeMs);
      if (!st) continue;
      const est = measuredBoxes[o.id] ?? estimateBox(o, st.scale, box);
      const cx = st.x * box.w;
      const cy = st.y * box.h;
      if (px >= cx - est.w / 2 - 10 && px <= cx + est.w / 2 + 10 && py >= cy - est.h / 2 - 10 && py <= cy + est.h / 2 + 10) {
        return o.id;
      }
    }
    return null;
  };

  const pressHandler = (e: Parameters<typeof extractLocalPoint>[0]) => {
    const pt = extractLocalPoint(e);
    if (props.eyedropperActive) {
      if (pt && box.w > 0 && box.h > 0 && webSampleRef.current) {
        const hex = webSampleRef.current(pt.x / box.w, pt.y / box.h);
        props.onPickColor?.(hex);
      } else {
        props.onPickColor?.('#00B140');
      }
      return;
    }
    if (!pt) {
      props.onSelectOverlay?.(null);
      setInlineEditId(null);
      return;
    }
    const hitId = hitTest(pt.x, pt.y);
    const now = Date.now();
    if (hitId && lastTapRef.current.id === hitId && now - lastTapRef.current.ts < 350) {
      const hitOv = project.overlays.find((o) => o.id === hitId);
      if (hitOv && (hitOv.kind === 'text' || hitOv.kind === 'caption')) {
        setInlineEditId(hitId);
      }
    }
    lastTapRef.current = { id: hitId, ts: now };
    props.onSelectOverlay?.(hitId);
  };

  const panLiveRef = useRef({ zoom: stageZoom, startX: 0, startY: 0 });
  panLiveRef.current.zoom = stageZoom;
  const stagePanResponder = useMemo(
    () =>
      PanResponder.create({
        onMoveShouldSetPanResponder: (_, g) => panLiveRef.current.zoom > 1.01 && (Math.abs(g.dx) > 6 || Math.abs(g.dy) > 6),
        onPanResponderGrant: () => {
          panLiveRef.current.startX = stagePan.x;
          panLiveRef.current.startY = stagePan.y;
        },
        onPanResponderMove: (_, g) => {
          const maxShift = 160 * (panLiveRef.current.zoom - 1);
          setStagePan({
            x: Math.max(-maxShift, Math.min(maxShift, panLiveRef.current.startX + g.dx)),
            y: Math.max(-maxShift, Math.min(maxShift, panLiveRef.current.startY + g.dy)),
          });
        },
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  const chrome =
    props.selectedOverlayId && selected && selectedState && props.update && !selected.locked && !overlaysLocked && inlineEditId !== selected.id ? (
      <SelectionChrome
        overlay={selected}
        state={selectedState}
        box={box}
        measured={measuredBoxes[selected.id]}
        timeMs={timeMs}
        update={props.update}
        onGestureStart={props.onGestureStart}
        onGestureEnd={() => {
          setAlignGuides({ x: null, y: null });
          props.onGestureEnd?.();
        }}
        onSnapGuide={setAlignGuides}
        onStartInlineEdit={() => setInlineEditId(selected.id)}
        onDelete={() => props.onDeleteOverlay?.(selected.id)}
      />
    ) : null;

  const bgColor = project.background?.type === 'solid' && project.background.color ? project.background.color : '#000';
  const safe = safeZoneInsets(project.ratio);

  return (
    <View ref={viewportRef} onLayout={onOuterLayout} style={[{ width: '100%', height: '100%', alignItems: 'center', justifyContent: 'center', overflow: 'hidden' }, style]}>
      <View
        {...stagePanResponder.panHandlers}
        style={{
          width: box.w,
          height: box.h,
          backgroundColor: bgColor,
          overflow: 'hidden',
          borderRadius: radius.sm,
          transform: [{ translateX: stagePan.x }, { translateY: stagePan.y }, { scale: stageZoom }],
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
            onTelemetry={props.onTelemetry}
            onRegisterSampler={(fn) => {
              webSampleRef.current = fn;
            }}
          />
        ) : (
          <NativeLayers
            project={project}
            timeline={timeline}
            timeMs={timeMs}
            playing={playing}
            muted={muted}
            splitCompare={splitCompare}
            box={box}
            onTelemetry={props.onTelemetry}
            onSelectOverlay={props.onSelectOverlay}
            onMeasureOverlay={(id, mBox) =>
              setMeasuredBoxes((prev) =>
                prev[id]?.w === mBox.w && prev[id]?.h === mBox.h ? prev : { ...prev, [id]: mBox },
              )
            }
          />
        )}

        {/* 9:16 & Ratio Social Safe Zones */}
        {showSafeZones ? (
          <View pointerEvents="none" style={StyleSheet.absoluteFill} accessibilityLabel="Social media safe zone guide">
            <View style={[styles.safeBand, { top: 0, left: 0, right: 0, height: `${safe.topPct * 100}%`, borderBottomWidth: 1 }]} />
            <View style={[styles.safeBand, { bottom: 0, left: 0, right: 0, height: `${safe.bottomPct * 100}%`, borderTopWidth: 1 }]} />
            {safe.actionRailRightPct > 0 ? (
              <View style={[styles.safeBand, { top: `${safe.topPct * 100}%`, bottom: `${safe.bottomPct * 100}%`, right: 0, width: `${safe.actionRailRightPct * 100}%`, borderLeftWidth: 1 }]} />
            ) : null}
            <View
              style={[
                styles.safeBox,
                {
                  top: `${safe.topPct * 100}%`,
                  bottom: `${safe.bottomPct * 100}%`,
                  left: `${safe.leftPct * 100}%`,
                  right: `${safe.rightPct * 100}%`,
                },
              ]}
            />
            <View style={styles.safeBadge}>
              <Text style={styles.safeBadgeTxt}>{project.ratio} SAFE</Text>
            </View>
          </View>
        ) : null}

        {/* Live Magnetic Alignment Guides */}
        {alignGuides.x ? (
          <View
            pointerEvents="none"
            style={[
              styles.alignGuideV,
              {
                left: alignGuides.x === 'center' ? '50%' : alignGuides.x === 'safe-min' ? '10%' : '90%',
                backgroundColor: alignGuides.x === 'center' ? '#38BDF8' : '#F472B6',
              },
            ]}
          />
        ) : null}
        {alignGuides.y ? (
          <View
            pointerEvents="none"
            style={[
              styles.alignGuideH,
              {
                top: alignGuides.y === 'center' ? '50%' : alignGuides.y === 'safe-min' ? '10%' : '90%',
                backgroundColor: alignGuides.y === 'center' ? '#38BDF8' : '#F472B6',
              },
            ]}
          />
        ) : null}

        {chrome}

        {/* Direct-on-video inline text editor */}
        {inlineOverlay && props.update ? (
          <View style={styles.inlineEditorBackdrop} pointerEvents="box-none">
            <View style={styles.inlineEditorCard}>
              <View style={styles.inlineEditorHead}>
                <Text style={styles.inlineEditorTitle}>Edit {inlineOverlay.kind === 'caption' ? 'Caption' : 'Text'} On Stage</Text>
                <Pressable
                  onPress={() => setInlineEditId(null)}
                  style={styles.inlineDoneBtn}
                  accessibilityRole="button"
                  accessibilityLabel="Finish inline text edit"
                >
                  <Ionicons name="checkmark" size={14} color="#fff" />
                  <Text style={styles.inlineDoneTxt}>Done</Text>
                </Pressable>
              </View>
              <TextInput
                autoFocus
                multiline
                value={inlineOverlay.text ?? ''}
                onChangeText={(txt) =>
                  props.update?.((d) => ({
                    ...d,
                    overlays: d.overlays.map((o) => (o.id === inlineOverlay.id ? { ...o, text: txt } : o)),
                  }))
                }
                placeholder="Type caption or title…"
                placeholderTextColor="rgba(255,255,255,0.45)"
                style={styles.inlineInput}
                accessibilityLabel="Inline video text input"
              />
            </View>
          </View>
        ) : null}
        {/* Interactive Eyedropper HUD */}
        {props.eyedropperActive ? (
          <View style={styles.eyedropHud} pointerEvents="box-none" accessibilityLabel="Chroma eyedropper mode">
            <View style={styles.eyedropPill}>
              <Ionicons name="eyedrop" size={14} color={colors.accent} />
              <Text style={styles.eyedropTxt}>Tap video frame to sample Chroma color</Text>
              {props.onCancelEyedropper ? (
                <Pressable onPress={props.onCancelEyedropper} hitSlop={8} accessibilityRole="button" accessibilityLabel="Cancel eyedropper">
                  <Ionicons name="close-circle" size={16} color="#fff" />
                </Pressable>
              ) : null}
            </View>
          </View>
        ) : null}
      </View>

      {/* Stage Viewport Zoom HUD */}
      <View style={styles.zoomHud} pointerEvents="box-none">
        {stageZoom > 1.01 ? (
          <Pressable
            onPress={() => {
              setStageZoom(1);
              setStagePan({ x: 0, y: 0 });
            }}
            style={styles.zoomPill}
            accessibilityRole="button"
            accessibilityLabel="Reset preview zoom"
          >
            <Ionicons name="scan-outline" size={12} color="#fff" />
            <Text style={styles.zoomTxt}>{stageZoom.toFixed(1)}× Fit</Text>
          </Pressable>
        ) : (
          <Pressable
            onPress={() => setStageZoom(1.5)}
            style={styles.zoomMiniBtn}
            accessibilityRole="button"
            accessibilityLabel="Zoom preview 1.5x"
          >
            <Ionicons name="search-outline" size={13} color="rgba(255,255,255,0.8)" />
          </Pressable>
        )}
      </View>
    </View>
  );
}

/* ── selection chrome ───────────────────────────────────────────────────── */

export function estimateBox(o: OverlayModel, scale: number, box: Box): { w: number; h: number } {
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
  const fullText = o.speaker ? `${o.speaker}: ${o.text ?? ''}` : (o.text ?? '');
  const lines = fullText.split('\n');
  const maxWidth = (box.w || 360) * 0.88;
  const avgCharW = fontSize * 0.56 + (o.style?.letterSpacing ?? 0) * scaleUnit * scale;
  let longestLinePx = fontSize * 2;
  let wrappedLineCount = 0;
  for (const line of lines) {
    const rawW = Math.max(fontSize, line.length * avgCharW + fontSize * 0.9);
    const lineRows = Math.max(1, Math.ceil(rawW / maxWidth));
    wrappedLineCount += lineRows;
    longestLinePx = Math.max(longestLinePx, Math.min(maxWidth, rawW));
  }
  const padY = o.style?.boxColor ? 16 * scaleUnit * scale : 8;
  return {
    w: Math.max(56, longestLinePx),
    h: Math.max(36, wrappedLineCount * fontSize * (o.style?.lineHeight ?? 1.25) + padY),
  };
}

function SelectionChrome({
  overlay,
  state,
  box,
  measured,
  timeMs,
  update,
  onGestureStart,
  onGestureEnd,
  onSnapGuide,
  onStartInlineEdit,
  onDelete,
}: {
  overlay: OverlayModel;
  state: { x: number; y: number; scale: number; rotation: number; opacity: number };
  box: Box;
  measured?: Box;
  timeMs: number;
  update: (fn: (draft: StudioProject) => StudioProject) => void;
  onGestureStart?: () => void;
  onGestureEnd?: () => void;
  onSnapGuide?: (guides: AlignGuides) => void;
  onStartInlineEdit?: () => void;
  onDelete: () => void;
}) {
  void timeMs;
  const est = measured && measured.w > 20 && measured.h > 20 ? measured : estimateBox(overlay, state.scale, box);
  const cx = state.x * box.w;
  const cy = state.y * box.h;
  const chromeMotion = useStageChromeMotion(cx - est.w / 2, cy - est.h / 2, state.rotation);

  const live = useRef({ id: overlay.id, x: overlay.x, y: overlay.y, scale: overlay.scale, rotation: overlay.rotation, boxW: 1, boxH: 1 });
  live.current = { id: overlay.id, x: state.x, y: state.y, scale: state.scale, rotation: state.rotation, boxW: box.w || 1, boxH: box.h || 1 };
  const updateRef = useRef(update);
  updateRef.current = update;
  const startCb = useRef(onGestureStart);
  startCb.current = onGestureStart;
  const endCb = useRef(onGestureEnd);
  endCb.current = onGestureEnd;
  const snapCb = useRef(onSnapGuide);
  snapCb.current = onSnapGuide;
  const editCb = useRef(onStartInlineEdit);
  editCb.current = onStartInlineEdit;
  const lastTapRef = useRef(0);

  const patchOverlay = (fn: (o: OverlayModel) => void) =>
    updateRef.current((draft) => {
      const o = draft.overlays.find((x) => x.id === live.current.id);
      if (o) fn(o);
      return draft;
    });

  const gesture = useRef({ mode: 'move' as 'move' | 'rotate' | 'scale', sx: 0, sy: 0, startVal: 0, moved: false });

  const responderRef = useRef((mode: 'move' | 'rotate' | 'scale') =>
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderGrant: () => {
        gesture.current.mode = mode;
        gesture.current.sx = live.current.x;
        gesture.current.sy = live.current.y;
        gesture.current.startVal = mode === 'rotate' ? live.current.rotation : live.current.scale;
        gesture.current.moved = false;
        chromeMotion.reset();
        startCb.current?.();
      },
      onPanResponderMove: (_, g) => {
        const l = live.current;
        if (Math.abs(g.dx) > 3 || Math.abs(g.dy) > 3) gesture.current.moved = true;
        if (mode === 'move') {
          const rawX = gesture.current.sx + g.dx / l.boxW;
          const rawY = gesture.current.sy + g.dy / l.boxH;
          const snapX = snapNormalizedStageCoord(rawX, 0.02);
          const snapY = snapNormalizedStageCoord(rawY, 0.02);
          snapCb.current?.({ x: snapX.snappedTo, y: snapY.snappedTo });
          patchOverlay((o) => {
            o.x = snapX.value;
            o.y = snapY.value;
          });
        } else if (mode === 'rotate') {
          const rot = Math.round(gesture.current.startVal + g.dy * 0.7);
          chromeMotion.rotDeltaSV.value = rot - l.rotation;
          patchOverlay((o) => (o.rotation = rot));
        } else {
          const s = Math.max(0.3, Math.min(3.5, gesture.current.startVal * (1 + (g.dx + g.dy) / 220)));
          chromeMotion.scaleMultSV.value = s / Math.max(0.01, l.scale);
          patchOverlay((o) => (o.scale = Number(s.toFixed(3))));
        }
      },
      onPanResponderRelease: () => {
        chromeMotion.reset();
        snapCb.current?.({ x: null, y: null });
        if (mode === 'move' && !gesture.current.moved && (overlay.kind === 'text' || overlay.kind === 'caption')) {
          const now = Date.now();
          if (now - lastTapRef.current < 360) editCb.current?.();
          lastTapRef.current = now;
        }
        endCb.current?.();
      },
      onPanResponderTerminate: () => {
        chromeMotion.reset();
        snapCb.current?.({ x: null, y: null });
        endCb.current?.();
      },
    }),
  );

  const movePan = useMemo(() => responderRef.current('move'), []);
  const rotatePan = useMemo(() => responderRef.current('rotate'), []);
  const scalePan = useMemo(() => responderRef.current('scale'), []);

  const corners: [number, number][] = [
    [0, 0],
    [1, 0],
    [0, 1],
    [1, 1],
  ];

  const isTextLike = overlay.kind === 'text' || overlay.kind === 'caption';

  return (
    <Animated.View
      pointerEvents="box-none"
      style={[
        {
          position: 'absolute',
          width: est.w,
          height: est.h,
        },
        chromeMotion.animatedStyle,
      ]}
    >
      <View {...movePan.panHandlers} style={StyleSheet.absoluteFill} accessibilityLabel="Drag to move overlay or double-tap text to edit" />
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
      {isTextLike && onStartInlineEdit ? (
        <Pressable
          onPress={onStartInlineEdit}
          style={[styles.inlineBtn, { backgroundColor: colors.surface2, borderColor: colors.accent }]}
          accessibilityRole="button"
          accessibilityLabel="Edit text inline"
        >
          <Ionicons name="pencil" size={12} color="#fff" />
        </Pressable>
      ) : null}
      <Pressable onPress={onDelete} style={[styles.deleteBtn, { backgroundColor: colors.accent }]} accessibilityRole="button" accessibilityLabel="Delete overlay">
        <Ionicons name="close" size={13} color="#fff" />
      </Pressable>
    </Animated.View>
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
  onTelemetry?: (snap: TelemetrySnapshot) => void;
  onRegisterSampler?: (fn: ((nx: number, ny: number) => string) | null) => void;
}

function WebLayers({
  project,
  timeline,
  timeMs,
  playing,
  muted,
  splitCompare = false,
  repaintTick = 0,
  onAssetLoaded,
  onTelemetry,
  onRegisterSampler,
}: LayerProps) {
  const hostRef = useRef<ComponentRef<typeof View>>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const onAssetLoadedRef = useRef(onAssetLoaded);
  onAssetLoadedRef.current = onAssetLoaded;
  const onTelemetryRef = useRef(onTelemetry);
  onTelemetryRef.current = onTelemetry;
  const onRegisterSamplerRef = useRef(onRegisterSampler);
  onRegisterSamplerRef.current = onRegisterSampler;
  const telemetryRef = useRef(createFrameTelemetry('canvas2d-web', 24));
  const lastTelemetryEmitRef = useRef(0);
  const assetsRef = useRef<FrameAssets>(new Map());
  const videosRef = useRef<Map<string, HTMLVideoElement>>(new Map());
  const audioRef = useRef<Map<string, HTMLAudioElement>>(new Map());
  const uriRef = useRef<Map<string, string>>(new Map());
  const audioUriRef = useRef<Map<string, string>>(new Map());
  const { width: outW, height: outH } = canvasSize(project);

  // Keep Web interactive preview snappy across 2 GB RAM devices & CPU Canvas2D pixel passes (export still renders full 1080p)
  const previewMaxEdge = project.previewQuality === 'proxy' ? 480 : 840;
  const maxDim = Math.max(outW, outH, 1);
  const scaleFactor = Math.min(1, previewMaxEdge / maxDim);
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
    onRegisterSamplerRef.current?.((nx, ny) => sampleStagePixelHex(canvas, nx, ny));
    return () => {
      onRegisterSamplerRef.current?.(null);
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
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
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

    // Drive timeline audio preview (bounded strictly by [startMs, startMs + durationMs], supporting loop/inMs/fades/keyframes)
    const hasVoiceNow = project.audio.some((t) => t.kind === 'voice' && !t.muted && t.volume > 0.02 && timeMs >= t.startMs && timeMs <= t.startMs + t.durationMs);
    for (const track of project.audio) {
      const el = audioRef.current.get(track.id);
      if (!el) continue;
      const trackEndMs = track.startMs + Math.max(100, track.durationMs);
      const trackActive = playing && !muted && !audioTrackMuted && !track.muted && timeMs >= track.startMs && timeMs < trackEndMs;
      if (!trackActive) {
        if (!el.paused) el.pause();
        continue;
      }

      const srcDurSec = Math.max(0.5, (track.sourceDurationMs || track.durationMs) / 1000);
      const inSec = Math.max(0, Math.min(srcDurSec - 0.1, (track.inMs ?? 0) / 1000));
      const spanSec = Math.max(0.25, srcDurSec - inSec);
      const elapsedSec = Math.max(0, (timeMs - track.startMs) / 1000);
      if (!track.loop && inSec + elapsedSec >= srcDurSec) {
        if (!el.paused) el.pause();
        continue;
      }

      const expectedSec = track.loop ? inSec + (elapsedSec % spanSec) : Math.min(srcDurSec, inSec + elapsedSec);
      const duckFactor = track.ducking && hasVoiceNow && track.kind === 'music' ? 0.32 : 1;
      const envVol = audioVolumeAt({ ...track, loop: false }, timeMs);
      el.volume = Math.min(1, Math.max(0, envVol * duckFactor));
      const rate = Math.max(0.5, Math.min(2, (track.speed ?? 1) * (track.pitch ?? 1)));
      if (Math.abs(el.playbackRate - rate) > 0.01) el.playbackRate = rate;

      if (el.paused) {
        try {
          el.currentTime = expectedSec;
          void el.play();
        } catch {
          /* autoplay blocked */
        }
      } else if (Math.abs(el.currentTime - expectedSec) > 0.65) {
        try {
          el.currentTime = expectedSec;
        } catch {
          /* ignore */
        }
      }
    }

    const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
    drawFrame(ctx, canvas.width, canvas.height, project, timeline, timeMs, assetsRef.current, {
      light: project.previewQuality === 'proxy',
      splitCompare,
    });
    const t1 = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const snap = telemetryRef.current.record(Math.max(0.1, t1 - t0), t1);
    if (snap.totalFrames === 1 || t1 - lastTelemetryEmitRef.current >= 250) {
      lastTelemetryEmitRef.current = t1;
      onTelemetryRef.current?.(snap);
    }
  }, [project, timeline, timeMs, playing, muted, splitCompare, repaintTick]);

  return <View ref={hostRef} style={StyleSheet.absoluteFill} pointerEvents="none" />;
}

/* ── native: Skia GPU shader compositor + video fallback + overlay views ─── */

function NativeLayers({
  project,
  timeline,
  timeMs,
  playing,
  muted,
  splitCompare = false,
  box,
  onTelemetry,
  onSelectOverlay,
  onMeasureOverlay,
}: LayerProps & { box: Box; onSelectOverlay?: (id: string | null) => void; onMeasureOverlay?: (id: string, mBox: Box) => void }) {
  const vidsRef = useRef<Map<string, CrossPlatformVideoHandle>>(new Map());
  const sizesRef = useRef<Record<string, { w: number; h: number }>>({});
  const [, setSizesTick] = useState(0);
  const skiaCap = useMemo(() => getSkiaCapability(), []);
  const skiaTelemetryRef = useRef(createFrameTelemetry('skia-native', 24));
  const lastSkiaEmitRef = useRef(0);
  const onTelemetryRef = useRef(onTelemetry);
  onTelemetryRef.current = onTelemetry;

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
      <CrossPlatformVideo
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
        resizeMode={clip.fitMode === 'contain' ? 'contain' : clip.fitMode === 'fill' ? 'stretch' : 'cover'}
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
      {win && !(skiaCap.available && win.clip.still) ? renderWindow(win, 1) : null}
      {inOverlap && next ? renderWindow(next, Math.min(1, Math.max(0, (timeMs - next.startMs) / Math.max(1, Math.min(trans!.durationMs, next.durationMs * 0.4))))) : null}
      {skiaCap.available && box.w > 0 && box.h > 0 ? (
        <SkiaStage
          project={project}
          timeline={timeline}
          timeMs={timeMs}
          width={box.w}
          height={box.h}
          splitCompare={splitCompare}
          onFrameRendered={(ms) => {
            const snap = skiaTelemetryRef.current.record(ms);
            const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
            if (snap.totalFrames === 1 || now - lastSkiaEmitRef.current >= 250) {
              lastSkiaEmitRef.current = now;
              onTelemetryRef.current?.(snap);
            }
          }}
        />
      ) : null}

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
              onMeasureOverlay?.(o.id, { w: mw, h: mh });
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
    ...StyleSheet.absoluteFill,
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
  inlineBtn: {
    position: 'absolute',
    top: -14,
    left: -14,
    width: 26,
    height: 26,
    borderRadius: 13,
    borderWidth: 1.5,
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
  safeBand: {
    position: 'absolute',
    backgroundColor: 'rgba(225,29,72,0.14)',
    borderColor: 'rgba(251,113,133,0.5)',
  },
  safeBox: {
    position: 'absolute',
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: 'rgba(56,189,248,0.65)',
  },
  safeBadge: {
    position: 'absolute',
    top: 8,
    left: 8,
    backgroundColor: 'rgba(15,23,42,0.75)',
    borderRadius: 4,
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  safeBadgeTxt: { color: '#38BDF8', fontSize: 9, fontWeight: '800' },
  alignGuideV: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    width: 1.5,
    zIndex: 9,
  },
  alignGuideH: {
    position: 'absolute',
    left: 0,
    right: 0,
    height: 1.5,
    zIndex: 9,
  },
  inlineEditorBackdrop: {
    ...StyleSheet.absoluteFill,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 12,
    backgroundColor: 'rgba(8,8,12,0.42)',
    zIndex: 15,
  },
  inlineEditorCard: {
    width: '92%',
    maxWidth: 320,
    backgroundColor: 'rgba(20,20,26,0.95)',
    borderRadius: radius.md,
    borderWidth: 1,
    borderColor: colors.accent,
    padding: 10,
    gap: 8,
  },
  inlineEditorHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  inlineEditorTitle: { color: '#fff', fontSize: 12, fontWeight: '700' },
  inlineDoneBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: colors.accent,
    borderRadius: radius.full,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  inlineDoneTxt: { color: '#fff', fontSize: 11, fontWeight: '700' },
  inlineInput: {
    color: '#fff',
    fontSize: 15,
    fontWeight: '600',
    minHeight: 54,
    maxHeight: 110,
    padding: 8,
    borderRadius: radius.sm,
    backgroundColor: 'rgba(255,255,255,0.08)',
  },
  zoomHud: {
    position: 'absolute',
    bottom: 6,
    right: 8,
    zIndex: 12,
  },
  zoomPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(15,15,20,0.82)',
    borderWidth: 1,
    borderColor: colors.borderStrong,
    borderRadius: radius.full,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  zoomTxt: { color: '#fff', fontSize: 10, fontWeight: '700' },
  zoomMiniBtn: {
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: 'rgba(15,15,20,0.68)',
    alignItems: 'center',
    justifyContent: 'center',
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
  eyedropHud: {
    position: 'absolute',
    top: 10,
    left: 10,
    right: 10,
    alignItems: 'center',
    zIndex: 20,
  },
  eyedropPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(15,15,20,0.88)',
    borderWidth: 1,
    borderColor: colors.accent,
    borderRadius: radius.full,
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  eyedropTxt: { color: '#fff', fontSize: 11, fontWeight: '700' },
});
