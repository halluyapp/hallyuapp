import type { ComponentRef } from 'react';
import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { PanResponder, Platform, Pressable, ScrollView, StyleSheet, View, type LayoutChangeEvent, type StyleProp, type ViewStyle } from 'react-native';
import { GestureDetector } from 'react-native-gesture-handler';
import { colors, radius, space } from '../../constants/theme';
import { useSeasonal } from '../../lib/seasonal';
import { EFFECTS } from '../../lib/studio/catalogs';
import {
  collectSnapTargets,
  moveTimedWindow,
  packTimelineLanes,
  trimTimedWindow,
  type SnapKind,
  type SnapTargets,
} from '../../lib/studio/operations';
import { Animated, usePlayheadSharedValue, useTimelinePinchZoom } from '../../lib/studio/reanimatedTimeline';
import { extractLocalPoint } from '../../lib/studio/eventCoords';
import { clampTimelineZoom, timelineBasePxPerMs } from '../../lib/studio/timelineMath';
import { clipThumb, clipThumbPlan } from '../../lib/studio/thumbs';
import { syntheticPeaks, waveformPeaks } from '../../lib/studio/waveform';
import {
  formatDuration,
  type AudioTrackModel,
  type OverlayModel,
  type StudioProject,
  type Timeline as TimelineModel,
  type TimelineEffectModel,
} from '../../lib/studio/project';
import { Text } from '../ui/Text';

interface Props {
  project: StudioProject;
  timeline: TimelineModel;
  timeMs: number;
  selectedClipId?: string | null;
  selectedOverlayId?: string | null;
  selectedEffectId?: string | null;
  selectedAudioId?: string | null;
  onSelectClip: (id: string | null) => void;
  onSelectOverlay?: (id: string | null) => void;
  onSelectEffect?: (id: string | null) => void;
  onSelectAudio?: (id: string | null) => void;
  onSelectTransition?: (clipId: string) => void;
  onOpenEffectsTrack?: () => void;
  onSeek: (ms: number) => void;
  onTrimStart?: () => void;
  onTrimEnd?: () => void;
  onTrim?: (clipId: string, edge: 'in' | 'out', valueMs: number) => void;
  onUpdateTimelineEffect?: (id: string, patch: { startMs: number; endMs: number }) => void;
  onUpdateOverlayWindow?: (id: string, patch: { startMs: number; endMs: number }) => void;
  onUpdateAudioWindow?: (id: string, patch: { startMs: number; durationMs: number; inMs?: number }) => void;
  onReorderClip?: (clipId: string, dir: -1 | 1) => void;
  onMoveClipToIndex?: (clipId: string, toIndex: number) => void;
  onSlipClip?: (clipId: string, deltaSourceMs: number) => void;
  onSlideClip?: (clipId: string, deltaSourceMs: number) => void;
  onReplaceClipMedia?: (clipId: string) => void;
  onReverseClip?: (clipId: string) => void;
  onDuplicateClip?: (clipId: string) => void;
  onRippleDeleteClip?: (clipId: string) => void;
  onExtractClipAudio?: (clipId: string) => void;
  onToggleTrack?: (track: 'video' | 'fx' | 'overlay' | 'audio', mode: 'lock' | 'mute' | 'hide') => void;
  style?: StyleProp<ViewStyle>;
}

const RULER_H = 22;
const LANE_H = 74;
const FX_ROW_H = 24;
const OST_LANE_H = 30;
const OVERLAY_ROW_H = 24;
const HANDLE_W = 12;

const RULER_STEPS = [100, 250, 500, 1000, 2000, 5000, 10_000, 15_000, 30_000, 60_000, 120_000];

const fxNameMap = new Map(EFFECTS.map((e) => [e.id, e.label]));

/**
 * Multi-track Studio Timeline:
 * - Zoom controls (0.5×–4× + Fit) & Track Lock / Mute / Hide controls (Video, FX, Overlays, Audio)
 * - Ruler + Playhead + live magnetic snap vertical guide (0:00 / Cut / Playhead)
 * - Windowed filmstrip clips with trim handles, transition joins & quick clip bar (Reorder, Duplicate, Extract Audio, Delete)
 * - Dedicated CapCut-style Timed FX Track directly below video frames (auto-stacked rows, drag/trim, 0:00 snap)
 * - Interactive Audio waveform lanes (Music with beat markers, Voice, SFX)
 * - Auto-stacked interactive Overlay / Caption / PiP / Shape lanes
 */
export function Timeline({
  project,
  timeline,
  timeMs,
  selectedClipId,
  selectedOverlayId,
  selectedEffectId,
  selectedAudioId,
  onSelectClip,
  onSelectOverlay,
  onSelectEffect,
  onSelectAudio,
  onSelectTransition,
  onOpenEffectsTrack,
  onSeek,
  onTrimStart,
  onTrimEnd,
  onTrim,
  onUpdateTimelineEffect,
  onUpdateOverlayWindow,
  onUpdateAudioWindow,
  onReorderClip,
  onMoveClipToIndex,
  onSlipClip,
  onSlideClip,
  onReplaceClipMedia,
  onReverseClip,
  onDuplicateClip,
  onRippleDeleteClip,
  onExtractClipAudio,
  onToggleTrack,
  style,
}: Props) {
  useSeasonal();
  const [width, setWidth] = useState(0);
  const [zoom, setZoom] = useState(1);
  const [scrollX, setScrollX] = useState(0);
  const [reorderMode, setReorderMode] = useState(false);
  const [snapGuide, setSnapGuide] = useState<{ ms: number; kind: SnapKind } | null>(null);
  const [trimMagnifier, setTrimMagnifier] = useState<{ edge: 'in' | 'out'; ms: number; leftPx: number } | null>(null);

  const total = Math.max(1, timeline.totalMs);
  const basePx = useMemo(() => timelineBasePxPerMs(total), [total]);
  const px = basePx * clampTimelineZoom(zoom);
  const contentW = Math.max(width, Math.ceil(total * px) + 40);

  const commitZoom = useCallback((next: number) => setZoom(clampTimelineZoom(next)), []);
  const { playheadAnimatedStyle } = usePlayheadSharedValue(timeMs, px, space.x3);
  const { pinchGesture } = useTimelinePinchZoom(zoom, commitZoom);
  const rootRef = useRef<ComponentRef<typeof View>>(null);
  const scrollRef = useRef<ComponentRef<typeof ScrollView>>(null);
  const scrollXRef = useRef(0);
  scrollXRef.current = scrollX;

  useEffect(() => {
    if (Platform.OS !== 'web') return;
    const node = rootRef.current as unknown as HTMLElement | null;
    if (!node || typeof node.addEventListener !== 'function') return;
    const onWheel = (e: WheelEvent) => {
      if (e.shiftKey || Math.abs(e.deltaX) > Math.abs(e.deltaY)) {
        const delta = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
        scrollRef.current?.scrollTo({ x: Math.max(0, scrollXRef.current + delta), animated: false });
        return;
      }
      if (Math.abs(e.deltaY) < 1) return;
      e.preventDefault();
      const factor = e.deltaY < 0 ? 1.1 : 0.91;
      setZoom((z) => clampTimelineZoom(Number((z * factor).toFixed(2))));
    };
    node.addEventListener('wheel', onWheel, { passive: false });
    return () => node.removeEventListener('wheel', onWheel);
  }, []);

  const snapTargets = useMemo(() => collectSnapTargets(project), [project]);

  const selected = project.clips.find((c) => c.id === selectedClipId) ?? null;
  const selectedIdx = selected ? project.clips.findIndex((c) => c.id === selected.id) : -1;
  const videoLocked = Boolean(project.tracks?.lockedTracks?.includes('video'));
  const videoMuted = Boolean(project.tracks?.mutedTracks?.includes('video'));
  const fxLocked = Boolean(project.tracks?.lockedTracks?.includes('fx'));
  const fxHidden = Boolean(project.tracks?.hiddenTracks?.includes('fx'));
  const overlayLocked = Boolean(project.tracks?.lockedTracks?.includes('overlay'));
  const overlayHidden = Boolean(project.tracks?.hiddenTracks?.includes('overlay'));
  const audioLocked = Boolean(project.tracks?.lockedTracks?.includes('audio'));
  const audioMuted = Boolean(project.tracks?.mutedTracks?.includes('audio'));

  const timedEffects = useMemo(() => project.timelineEffects ?? [], [project.timelineEffects]);
  const musicTracks = project.audio.filter((a) => a.kind === 'music');
  const voiceAndSfx = project.audio.filter((a) => a.kind !== 'music');
  const overlays = project.overlays;

  const fxLayout = useMemo(() => packTimelineLanes(timedEffects), [timedEffects]);
  const fxLaneH = timedEffects.length > 0 ? Math.max(28, fxLayout.rowCount * FX_ROW_H + 4) : 26;

  const overlayLayout = useMemo(() => packTimelineLanes(overlays), [overlays]);
  const overlayLaneH = Math.max(28, overlayLayout.rowCount * OVERLAY_ROW_H + 4);

  const onLayout = (e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width);
  const seekFrom = (x: number) => {
    if (!Number.isFinite(x)) return;
    onSeek(Math.max(0, Math.min(total, x / px)));
  };

  const selectedWin = selected ? timeline.windows.find((w) => w.clip.id === selected.id) ?? null : null;
  const selectedRef = useRef<{ id: string; inMs: number; outMs: number; sourceDurationMs: number; startMs: number; durationMs: number } | null>(null);
  selectedRef.current = selected && selectedWin && !videoLocked
    ? {
        id: selected.id,
        inMs: selected.inMs,
        outMs: selected.outMs,
        sourceDurationMs: selected.sourceDurationMs,
        startMs: selectedWin.startMs,
        durationMs: selectedWin.durationMs,
      }
    : null;
  const pxRef = useRef(px);
  pxRef.current = px;
  const trimCb = useRef(onTrim);
  trimCb.current = onTrim;
  const trimStartCb = useRef(onTrimStart);
  trimStartCb.current = onTrimStart;
  const trimEndCb = useRef(onTrimEnd);
  trimEndCb.current = onTrimEnd;

  const makeHandlePan = (edge: 'in' | 'out') => {
    let startVal = 0;
    return PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: () => {
        const sel = selectedRef.current;
        if (!sel) return;
        startVal = edge === 'in' ? sel.inMs : sel.outMs;
        setTrimMagnifier({
          edge,
          ms: startVal,
          leftPx: (edge === 'in' ? sel.startMs : sel.startMs + sel.durationMs) * pxRef.current,
        });
        trimStartCb.current?.();
      },
      onPanResponderMove: (_, g) => {
        const sel = selectedRef.current;
        if (!sel) return;
        const raw = startVal + g.dx / pxRef.current;
        const value = Math.round(
          edge === 'in'
            ? Math.max(0, Math.min(sel.outMs - 200, raw))
            : Math.min(sel.sourceDurationMs, Math.max(sel.inMs + 200, raw)),
        );
        setTrimMagnifier({
          edge,
          ms: value,
          leftPx: Math.max(0, (edge === 'in' ? sel.startMs : sel.startMs + sel.durationMs) * pxRef.current),
        });
        trimCb.current?.(sel.id, edge, value);
      },
      onPanResponderRelease: () => {
        setTrimMagnifier(null);
        trimEndCb.current?.();
      },
      onPanResponderTerminate: () => {
        setTrimMagnifier(null);
        trimEndCb.current?.();
      },
    });
  };
  const leftPan = useMemo(() => makeHandlePan('in'), []);
  const rightPan = useMemo(() => makeHandlePan('out'), []);

  const rulerStep = RULER_STEPS.find((s) => s * px >= 52) ?? 120_000;
  let sub = rulerStep / 5;
  while (total / sub > 320) sub *= 2;
  const ticks: number[] = [];
  for (let t = 0; t <= total; t += sub) ticks.push(Math.round(t));

  // Virtualize thumbnails beyond visible viewport +/- 320px buffer for low-RAM devices
  const viewLeft = Math.max(0, scrollX - 320);
  const viewRight = scrollX + Math.max(width, 400) + 320;

  const timelineScroll = (
    <ScrollView
      ref={scrollRef}
      horizontal
      showsHorizontalScrollIndicator={false}
      scrollEventThrottle={32}
      onScroll={(e) => setScrollX(e.nativeEvent.contentOffset.x)}
      contentContainerStyle={{ width: contentW }}
    >
      <View style={{ width: contentW }}>
      {/* Ruler */}
      <Pressable
        onPress={(e) => {
          const pt = extractLocalPoint(e);
          if (pt) seekFrom(pt.x);
        }}
        style={styles.ruler}
        accessibilityLabel="Timeline ruler — tap to seek"
      >
        {ticks.map((t) => {
          const major = Math.round(t % rulerStep) === 0;
          return (
            <View key={t} pointerEvents="none" style={[styles.tick, { left: t * px }, major && styles.tickMajor]}>
              {major ? <Text style={styles.tickLabel}>{formatDuration(t)}</Text> : null}
            </View>
          );
        })}
      </Pressable>

      {/* Filmstrip lane */}
      <View style={styles.lane}>
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={(e) => {
            onSelectClip(null);
            const pt = extractLocalPoint(e);
            if (pt) seekFrom(pt.x);
          }}
          accessibilityRole="button"
          accessibilityLabel="Timeline — tap to move the playhead"
        />
        {timeline.windows.map((w) => {
          const left = w.startMs * px;
          const wWidth = Math.max(44, w.durationMs * px);
          const isSelected = w.clip.id === selectedClipId;
          const visibleInWin = left + wWidth >= viewLeft && left <= viewRight;
          const thumbs = visibleInWin ? clipThumbPlan(w.clip.uri, w.clip.inMs, w.clip.outMs) : [];

          return (
            <React.Fragment key={w.clip.id}>
              <Pressable
                onPress={() => onSelectClip(isSelected ? null : w.clip.id)}
                style={[
                  styles.tile,
                  { left, width: wWidth },
                  isSelected && [styles.tileSelected, { borderColor: colors.accent }],
                  w.clip.missing && styles.tileMissing,
                ]}
                accessibilityRole="button"
                accessibilityLabel={`Clip ${w.index + 1}, ${formatDuration(w.durationMs)}${w.clip.speed !== 1 ? `, ${w.clip.speed}×` : ''}`}
              >
                <View style={styles.strip}>
                  {thumbs.length ? (
                    thumbs.map((at, i) => <Thumb key={`${w.clip.id}-${i}`} uri={w.clip.uri} atMs={at} still={w.clip.still} />)
                  ) : (
                    <View style={styles.thumbFallback} />
                  )}
                </View>

                <View style={styles.clipBadges}>
                  {w.clip.missing ? (
                    <View style={[styles.speedBadge, { backgroundColor: colors.danger }]}>
                      <Text style={styles.badgeText}>Missing</Text>
                    </View>
                  ) : null}
                  {w.clip.speedRamp ? (
                    <View style={styles.speedBadge}>
                      <Text style={styles.badgeText}>Ramp</Text>
                    </View>
                  ) : w.clip.speed !== 1 ? (
                    <View style={styles.speedBadge}>
                      <Text style={styles.badgeText}>{w.clip.speed}×</Text>
                    </View>
                  ) : null}
                  {w.clip.reverse ? (
                    <View style={styles.speedBadge}>
                      <Text style={styles.badgeText}>Rev</Text>
                    </View>
                  ) : null}
                  {w.clip.muted || videoMuted ? (
                    <View style={styles.speedBadge}>
                      <Ionicons name="volume-mute" size={9} color="#fff" />
                    </View>
                  ) : null}
                </View>

                {isSelected && !videoLocked ? (
                  <>
                    <View
                      {...leftPan.panHandlers}
                      style={[styles.handle, styles.handleLeft, { backgroundColor: colors.accent }]}
                      accessibilityRole="adjustable"
                      accessibilityLabel="Trim clip start"
                    >
                      <View style={styles.grip} />
                      <View style={[styles.grip, { marginTop: 3 }]} />
                      <View style={[styles.grip, { marginTop: 3 }]} />
                    </View>
                    <View
                      {...rightPan.panHandlers}
                      style={[styles.handle, styles.handleRight, { backgroundColor: colors.accent }]}
                      accessibilityRole="adjustable"
                      accessibilityLabel="Trim clip end"
                    >
                      <View style={styles.grip} />
                      <View style={[styles.grip, { marginTop: 3 }]} />
                      <View style={[styles.grip, { marginTop: 3 }]} />
                    </View>
                  </>
                ) : null}
              </Pressable>

              {/* Transition diamond between clips */}
              {w.index < timeline.windows.length - 1 ? (
                <Pressable
                  onPress={() => {
                    onSelectClip(w.clip.id);
                    onSelectTransition?.(w.clip.id);
                  }}
                  style={[
                    styles.transDot,
                    { left: left + wWidth - 10 },
                    w.clip.transitionOut && { backgroundColor: colors.accent, borderColor: '#fff' },
                  ]}
                  accessibilityLabel={`Edit transition after clip ${w.index + 1}`}
                >
                  <Ionicons name={w.clip.transitionOut ? 'swap-horizontal' : 'add'} size={10} color="#fff" />
                </Pressable>
              ) : null}
            </React.Fragment>
          );
        })}
      </View>

      {/* CapCut-style Timed FX Track directly under video frames */}
      {!fxHidden ? (
        <View style={[styles.subLane, styles.fxLaneBg, { height: fxLaneH }]}>
          {timedEffects.length === 0 ? (
            <Pressable
              onPress={() => onOpenEffectsTrack?.()}
              style={styles.fxEmptyHint}
              accessibilityRole="button"
              accessibilityLabel="Add timed FX strip to 0:00 intro or playhead"
            >
              <Ionicons name="sparkles-outline" size={12} color="#C4B5FD" />
              <Text style={styles.fxEmptyTxt}>+ FX Track · Tap to add 0:00 Intro or timed FX</Text>
            </Pressable>
          ) : (
            timedEffects.map((fx: TimelineEffectModel) => {
              const row = fxLayout.rowById[fx.id] ?? 0;
              const isSel = fx.id === selectedEffectId;
              const label = fxNameMap.get(fx.effectId) ?? fx.effectId;
              return (
                <DraggableTimelineStrip
                  key={fx.id}
                  id={fx.id}
                  startMs={fx.startMs}
                  endMs={fx.endMs}
                  maxMs={total}
                  minSpanMs={350}
                  px={px}
                  locked={fxLocked}
                  selected={isSel}
                  top={2 + row * FX_ROW_H}
                  height={FX_ROW_H - 3}
                  snapTargets={snapTargets}
                  playheadMs={timeMs}
                  accessibilityLabel={`FX ${label} ${(fx.startMs / 1000).toFixed(1)}s to ${(fx.endMs / 1000).toFixed(1)}s`}
                  stripStyle={[styles.fxChip, fx.hidden && { opacity: 0.4 }]}
                  onSelect={() => {
                    if (fxLocked) return;
                    onSelectEffect?.(fx.id);
                    onSeek(fx.startMs);
                  }}
                  onDragStart={() => onTrimStart?.()}
                  onDragEnd={() => onTrimEnd?.()}
                  onChange={(s, e) => onUpdateTimelineEffect?.(fx.id, { startMs: s, endMs: e })}
                  onSnapFeedback={(ms, kind) => setSnapGuide(kind && ms !== null ? { ms, kind } : null)}
                >
                  <Ionicons name="sparkles" size={11} color="#F5F3FF" />
                  <Text numberOfLines={1} style={styles.fxTxt}>{label}</Text>
                  {fx.startMs === 0 ? (
                    <View style={styles.zeroBadge}>
                      <Text style={styles.zeroBadgeTxt}>0:00</Text>
                    </View>
                  ) : null}
                </DraggableTimelineStrip>
              );
            })
          )}
        </View>
      ) : null}

      {/* OST music lanes */}
      {musicTracks.map((m) => (
        <AudioLane
          key={m.id}
          track={m}
          px={px}
          total={total}
          tone="ost"
          muted={audioMuted || Boolean(m.muted)}
          locked={audioLocked}
          selected={m.id === selectedAudioId}
          snapTargets={snapTargets}
          playheadMs={timeMs}
          onSelect={() => {
            onSelectAudio?.(m.id);
            onSeek(m.startMs);
          }}
          onDragStart={() => onTrimStart?.()}
          onDragEnd={() => onTrimEnd?.()}
          onUpdateWindow={(patch) => onUpdateAudioWindow?.(m.id, patch)}
          onSnapFeedback={(ms, kind) => setSnapGuide(kind && ms !== null ? { ms, kind } : null)}
        />
      ))}

      {/* Voice & SFX lanes */}
      {voiceAndSfx.map((v) => (
        <AudioLane
          key={v.id}
          track={v}
          px={px}
          total={total}
          tone={v.kind === 'sfx' ? 'sfx' : 'voice'}
          muted={audioMuted || Boolean(v.muted)}
          locked={audioLocked}
          selected={v.id === selectedAudioId}
          snapTargets={snapTargets}
          playheadMs={timeMs}
          onSelect={() => {
            onSelectAudio?.(v.id);
            onSeek(v.startMs);
          }}
          onDragStart={() => onTrimStart?.()}
          onDragEnd={() => onTrimEnd?.()}
          onUpdateWindow={(patch) => onUpdateAudioWindow?.(v.id, patch)}
          onSnapFeedback={(ms, kind) => setSnapGuide(kind && ms !== null ? { ms, kind } : null)}
        />
      ))}

      {/* Auto-stacked interactive overlay / caption / shape / PiP lanes */}
      {overlays.length && !overlayHidden ? (
        <View style={[styles.subLane, { height: overlayLaneH }]}>
          {overlays.map((o) => {
            const row = overlayLayout.rowById[o.id] ?? 0;
            const isSel = o.id === selectedOverlayId;
            return (
              <DraggableTimelineStrip
                key={o.id}
                id={o.id}
                startMs={o.startMs}
                endMs={o.endMs}
                maxMs={total}
                minSpanMs={350}
                px={px}
                locked={overlayLocked}
                selected={isSel}
                top={2 + row * OVERLAY_ROW_H}
                height={OVERLAY_ROW_H - 3}
                snapTargets={snapTargets}
                playheadMs={timeMs}
                accessibilityLabel={`Select ${o.kind} overlay ${o.text ?? o.emoji ?? ''}`}
                stripStyle={[styles.overlayChip, { backgroundColor: overlayBg(o) }, o.hidden && { opacity: 0.45 }]}
                onSelect={() => {
                  if (overlayLocked) return;
                  onSelectOverlay?.(o.id);
                  onSeek(o.startMs);
                }}
                onDragStart={() => onTrimStart?.()}
                onDragEnd={() => onTrimEnd?.()}
                onChange={(s, e) => onUpdateOverlayWindow?.(o.id, { startMs: s, endMs: e })}
                onSnapFeedback={(ms, kind) => setSnapGuide(kind && ms !== null ? { ms, kind } : null)}
              >
                <Ionicons name={overlayIcon(o)} size={11} color="#1A1208" />
                <Text numberOfLines={1} style={styles.overlayTxt}>
                  {o.text || o.emoji || o.kind}
                </Text>
              </DraggableTimelineStrip>
            );
          })}
        </View>
      ) : null}

      {/* Magnetic Snap Guide Line */}
      {snapGuide && snapGuide.kind ? (
        <View
          pointerEvents="none"
          style={[styles.snapLine, { left: Math.max(0, snapGuide.ms * px) + space.x3 }]}
        >
          <View style={styles.snapBadge}>
            <Text style={styles.snapBadgeTxt}>
              {snapGuide.kind === 'zero' ? '0:00 ⚡' : 'SNAP'}
            </Text>
          </View>
        </View>
      ) : null}

      {/* Trim Magnifier floating badge */}
      {trimMagnifier ? (
        <View pointerEvents="none" style={[styles.trimMag, { left: Math.max(12, Math.min(Math.max(120, width - 110), trimMagnifier.leftPx - scrollX)) }]}>
          <Text style={styles.trimMagTxt}>
            {trimMagnifier.edge === 'in' ? 'IN' : 'OUT'} {formatDuration(trimMagnifier.ms)}.{String(Math.floor((trimMagnifier.ms % 1000) / 100))}
          </Text>
        </View>
      ) : null}

      {/* Playhead (Reanimated SharedValue transform) */}
      <Animated.View
        pointerEvents="none"
        style={[
          styles.playhead,
          { left: 0, backgroundColor: colors.accent, shadowColor: colors.accent },
          playheadAnimatedStyle,
        ]}
      />
      </View>
    </ScrollView>
  );

  return (
    <View ref={rootRef} style={[styles.root, style]} onLayout={onLayout}>
      {/* Track controls & Zoom + Reorder bar */}
      <View style={styles.bar}>
        <View style={styles.barGroup}>
          {onToggleTrack ? (
            <>
              <Pressable
                onPress={() => onToggleTrack('video', 'lock')}
                style={[styles.miniBtn, videoLocked && { borderColor: colors.accent, backgroundColor: colors.accentSoft }]}
                accessibilityLabel={videoLocked ? 'Unlock video track' : 'Lock video track'}
              >
                <Ionicons name={videoLocked ? 'lock-closed' : 'lock-open-outline'} size={12} color={videoLocked ? colors.accent : colors.textSecondary} />
                <Text variant="caption" style={styles.miniTxt}>V</Text>
              </Pressable>
              <Pressable
                onPress={() => onToggleTrack('video', 'mute')}
                style={[styles.miniBtn, videoMuted && { borderColor: colors.accent, backgroundColor: colors.accentSoft }]}
                accessibilityLabel={videoMuted ? 'Unmute clip audio' : 'Mute clip audio'}
              >
                <Ionicons name={videoMuted ? 'volume-mute' : 'volume-medium-outline'} size={12} color={videoMuted ? colors.accent : colors.textSecondary} />
              </Pressable>
              <Pressable
                onPress={() => onToggleTrack('fx', 'hide')}
                style={[styles.miniBtn, fxHidden && { borderColor: colors.accent, backgroundColor: colors.accentSoft }]}
                accessibilityLabel={fxHidden ? 'Show FX track' : 'Hide FX track'}
              >
                <Ionicons name={fxHidden ? 'eye-off' : 'sparkles-outline'} size={12} color={fxHidden ? colors.accent : colors.textSecondary} />
                <Text variant="caption" style={styles.miniTxt}>FX</Text>
              </Pressable>
              <Pressable
                onPress={() => onToggleTrack('overlay', 'hide')}
                style={[styles.miniBtn, overlayHidden && { borderColor: colors.accent, backgroundColor: colors.accentSoft }]}
                accessibilityLabel={overlayHidden ? 'Show overlays' : 'Hide overlays'}
              >
                <Ionicons name={overlayHidden ? 'eye-off' : 'layers-outline'} size={12} color={overlayHidden ? colors.accent : colors.textSecondary} />
              </Pressable>
              <Pressable
                onPress={() => onToggleTrack('audio', 'mute')}
                style={[styles.miniBtn, audioMuted && { borderColor: colors.accent, backgroundColor: colors.accentSoft }]}
                accessibilityLabel={audioMuted ? 'Unmute music track' : 'Mute music track'}
              >
                <Ionicons name={audioMuted ? 'musical-notes' : 'musical-notes-outline'} size={12} color={audioMuted ? colors.accent : colors.textSecondary} />
              </Pressable>
            </>
          ) : null}
        </View>

        <View style={styles.barGroup}>
          {project.clips.length > 1 ? (
            <Pressable
              onPress={() => setReorderMode((r) => !r)}
              style={[styles.miniBtn, reorderMode && { borderColor: colors.accent, backgroundColor: colors.accentSoft }]}
              accessibilityLabel={reorderMode ? 'Exit clip reorder mode' : 'Reorder clips'}
            >
              <Ionicons name="reorder-three-outline" size={13} color={reorderMode ? colors.accent : colors.textSecondary} />
              <Text variant="caption" style={[styles.miniTxt, reorderMode && { color: colors.accent }]}>
                {reorderMode ? 'Done' : 'Order'}
              </Text>
            </Pressable>
          ) : null}
          <Pressable
            onPress={() => setZoom((z) => clampTimelineZoom(Number((z - 0.5).toFixed(1))))}
            style={styles.miniBtn}
            accessibilityLabel="Zoom out timeline"
          >
            <Ionicons name="remove" size={12} color={colors.textSecondary} />
          </Pressable>
          <Pressable onPress={() => setZoom(1)} style={styles.miniBtn} accessibilityLabel="Reset timeline zoom">
            <Text variant="caption" style={styles.miniTxt}>{zoom === 1 ? 'Fit' : `${zoom}×`}</Text>
          </Pressable>
          <Pressable
            onPress={() => setZoom((z) => clampTimelineZoom(Number((z + 0.5).toFixed(1))))}
            style={styles.miniBtn}
            accessibilityLabel="Zoom in timeline"
          >
            <Ionicons name="add" size={12} color={colors.textSecondary} />
          </Pressable>
        </View>
      </View>

      {/* Selected clip quick NLE action bar */}
      {selected ? (
        <View style={styles.clipActions}>
          <Text variant="caption" tone="secondary" style={{ fontWeight: '700' }}>
            Clip {selectedIdx + 1} · {formatDuration(selected.outMs - selected.inMs)}
          </Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.barGroup}>
            {onSlipClip && !selected.still ? (
              <>
                <Pressable
                  disabled={videoLocked}
                  onPress={() => onSlipClip(selected.id, -300)}
                  style={[styles.miniBtn, videoLocked && { opacity: 0.35 }]}
                  accessibilityLabel="Slip clip source earlier"
                >
                  <Ionicons name="git-commit-outline" size={12} color={colors.textPrimary} />
                  <Text variant="caption" style={styles.miniTxt}>Slip -0.3s</Text>
                </Pressable>
                <Pressable
                  disabled={videoLocked}
                  onPress={() => onSlipClip(selected.id, 300)}
                  style={[styles.miniBtn, videoLocked && { opacity: 0.35 }]}
                  accessibilityLabel="Slip clip source later"
                >
                  <Text variant="caption" style={styles.miniTxt}>Slip +0.3s</Text>
                </Pressable>
              </>
            ) : null}
            {onSlideClip && selectedIdx > 0 && selectedIdx < project.clips.length - 1 ? (
              <Pressable
                disabled={videoLocked}
                onPress={() => onSlideClip(selected.id, 300)}
                style={[styles.miniBtn, videoLocked && { opacity: 0.35 }]}
                accessibilityLabel="Slide clip later between neighbors"
              >
                <Ionicons name="swap-horizontal-outline" size={12} color={colors.textPrimary} />
                <Text variant="caption" style={styles.miniTxt}>Slide</Text>
              </Pressable>
            ) : null}
            {onReverseClip && !selected.still ? (
              <Pressable
                disabled={videoLocked}
                onPress={() => onReverseClip(selected.id)}
                style={[styles.miniBtn, selected.reverse && { borderColor: colors.accent, backgroundColor: colors.accentSoft }, videoLocked && { opacity: 0.35 }]}
                accessibilityLabel="Reverse clip"
              >
                <Ionicons name="play-back-outline" size={12} color={selected.reverse ? colors.accent : colors.textPrimary} />
                <Text variant="caption" style={[styles.miniTxt, selected.reverse && { color: colors.accent }]}>Rev</Text>
              </Pressable>
            ) : null}
            {onReplaceClipMedia ? (
              <Pressable
                disabled={videoLocked}
                onPress={() => onReplaceClipMedia(selected.id)}
                style={[styles.miniBtn, videoLocked && { opacity: 0.35 }]}
                accessibilityLabel="Replace clip media"
              >
                <Ionicons name="images-outline" size={12} color={colors.textPrimary} />
                <Text variant="caption" style={styles.miniTxt}>Replace</Text>
              </Pressable>
            ) : null}
            {onExtractClipAudio && !selected.still ? (
              <Pressable
                disabled={videoLocked}
                onPress={() => onExtractClipAudio(selected.id)}
                style={[styles.miniBtn, videoLocked && { opacity: 0.35 }]}
                accessibilityLabel="Extract audio from clip"
              >
                <Ionicons name="musical-note-outline" size={12} color={colors.textPrimary} />
                <Text variant="caption" style={styles.miniTxt}>Extract Audio</Text>
              </Pressable>
            ) : null}
            {onReorderClip ? (
              <>
                <Pressable
                  disabled={selectedIdx <= 0 || videoLocked}
                  onPress={() => onReorderClip(selected.id, -1)}
                  style={[styles.miniBtn, (selectedIdx <= 0 || videoLocked) && { opacity: 0.35 }]}
                  accessibilityLabel="Move clip left"
                >
                  <Ionicons name="arrow-back" size={12} color={colors.textPrimary} />
                </Pressable>
                <Pressable
                  disabled={selectedIdx >= project.clips.length - 1 || videoLocked}
                  onPress={() => onReorderClip(selected.id, 1)}
                  style={[styles.miniBtn, (selectedIdx >= project.clips.length - 1 || videoLocked) && { opacity: 0.35 }]}
                  accessibilityLabel="Move clip right"
                >
                  <Ionicons name="arrow-forward" size={12} color={colors.textPrimary} />
                </Pressable>
              </>
            ) : null}
            {onDuplicateClip ? (
              <Pressable
                disabled={videoLocked}
                onPress={() => onDuplicateClip(selected.id)}
                style={[styles.miniBtn, videoLocked && { opacity: 0.35 }]}
                accessibilityLabel="Duplicate clip"
              >
                <Ionicons name="copy-outline" size={12} color={colors.textPrimary} />
              </Pressable>
            ) : null}
            {onRippleDeleteClip ? (
              <Pressable
                disabled={videoLocked}
                onPress={() => onRippleDeleteClip(selected.id)}
                style={[styles.miniBtn, videoLocked && { opacity: 0.35 }]}
                accessibilityLabel="Ripple delete clip"
              >
                <Ionicons name="trash-outline" size={12} color={colors.danger} />
              </Pressable>
            ) : null}
          </ScrollView>
        </View>
      ) : null}

      {reorderMode ? (
        <ReorderDeck
          clips={project.clips}
          selectedClipId={selectedClipId}
          locked={videoLocked}
          onSelectClip={onSelectClip}
          onMoveClip={(clipId, toIndex) => {
            if (onMoveClipToIndex) onMoveClipToIndex(clipId, toIndex);
            else if (onReorderClip) {
              const curIdx = project.clips.findIndex((c) => c.id === clipId);
              if (curIdx >= 0 && toIndex !== curIdx) onReorderClip(clipId, toIndex > curIdx ? 1 : -1);
            }
          }}
        />
      ) : Platform.OS === 'web' ? (
        timelineScroll
      ) : (
        <GestureDetector gesture={pinchGesture}>{timelineScroll}</GestureDetector>
      )}
    </View>
  );
}

/* ── Draggable & Trimmable Strip Component ───────────────────────────────── */

function DraggableTimelineStrip({
  id,
  startMs,
  endMs,
  maxMs,
  minSpanMs,
  px,
  locked,
  selected,
  top,
  height,
  snapTargets,
  playheadMs,
  accessibilityLabel,
  stripStyle,
  onSelect,
  onDragStart,
  onDragEnd,
  onChange,
  onSnapFeedback,
  children,
}: {
  id: string;
  startMs: number;
  endMs: number;
  maxMs: number;
  minSpanMs: number;
  px: number;
  locked: boolean;
  selected: boolean;
  top: number;
  height: number;
  snapTargets: SnapTargets;
  playheadMs: number;
  accessibilityLabel: string;
  stripStyle: StyleProp<ViewStyle>;
  onSelect: () => void;
  onDragStart: () => void;
  onDragEnd?: () => void;
  onChange: (nextStartMs: number, nextEndMs: number) => void;
  onSnapFeedback: (ms: number | null, kind: SnapKind) => void;
  children: React.ReactNode;
}) {
  const latestRef = useRef({
    id,
    startMs,
    endMs,
    maxMs,
    minSpanMs,
    px,
    locked,
    snapTargets,
    playheadMs,
    onSelect,
    onDragStart,
    onDragEnd,
    onChange,
    onSnapFeedback,
  });
  latestRef.current = {
    id,
    startMs,
    endMs,
    maxMs,
    minSpanMs,
    px,
    locked,
    snapTargets,
    playheadMs,
    onSelect,
    onDragStart,
    onDragEnd,
    onChange,
    onSnapFeedback,
  };

  const movedRef = useRef(false);

  const bodyPan = useMemo(() => {
    let originStart = 0;
    let originEnd = 0;
    return PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: (_, g) => !latestRef.current.locked && Math.abs(g.dx) > 3,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: () => {
        movedRef.current = false;
        originStart = latestRef.current.startMs;
        originEnd = latestRef.current.endMs;
      },
      onPanResponderMove: (_, g) => {
        const cur = latestRef.current;
        if (cur.locked) return;
        if (!movedRef.current && Math.abs(g.dx) > 4) {
          movedRef.current = true;
          cur.onDragStart();
        }
        if (!movedRef.current) return;
        const deltaMs = g.dx / cur.px;
        const moved = moveTimedWindow(originStart, originEnd, deltaMs, cur.maxMs, {
          targets: cur.snapTargets,
          playheadMs: cur.playheadMs,
          thresholdMs: Math.max(90, Math.round(14 / Math.max(0.015, cur.px))),
        });
        cur.onChange(moved.startMs, moved.endMs);
        cur.onSnapFeedback(
          moved.snappedTo === 'zero' ? 0 : moved.snappedTo ? moved.startMs : null,
          moved.snappedTo,
        );
      },
      onPanResponderRelease: () => {
        const cur = latestRef.current;
        cur.onSnapFeedback(null, null);
        if (!movedRef.current) {
          cur.onSelect();
        } else {
          cur.onDragEnd?.();
        }
      },
      onPanResponderTerminate: () => {
        const cur = latestRef.current;
        cur.onSnapFeedback(null, null);
        if (movedRef.current) cur.onDragEnd?.();
      },
    });
  }, []);

  const makeEdgePan = (edge: 'start' | 'end') => {
    let originStart = 0;
    let originEnd = 0;
    return PanResponder.create({
      onStartShouldSetPanResponder: () => !latestRef.current.locked,
      onMoveShouldSetPanResponder: () => !latestRef.current.locked,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: () => {
        const cur = latestRef.current;
        if (cur.locked) return;
        originStart = cur.startMs;
        originEnd = cur.endMs;
        cur.onDragStart();
      },
      onPanResponderMove: (_, g) => {
        const cur = latestRef.current;
        if (cur.locked) return;
        const deltaMs = g.dx / cur.px;
        const trimmed = trimTimedWindow(originStart, originEnd, edge, deltaMs, cur.minSpanMs, cur.maxMs, {
          targets: cur.snapTargets,
          playheadMs: cur.playheadMs,
          thresholdMs: Math.max(90, Math.round(14 / Math.max(0.015, cur.px))),
        });
        cur.onChange(trimmed.startMs, trimmed.endMs);
        cur.onSnapFeedback(
          trimmed.snappedTo ? (edge === 'start' ? trimmed.startMs : trimmed.endMs) : null,
          trimmed.snappedTo,
        );
      },
      onPanResponderRelease: () => {
        const cur = latestRef.current;
        cur.onSnapFeedback(null, null);
        cur.onDragEnd?.();
      },
      onPanResponderTerminate: () => {
        const cur = latestRef.current;
        cur.onSnapFeedback(null, null);
        cur.onDragEnd?.();
      },
    });
  };

  const leftEdgePan = useMemo(() => makeEdgePan('start'), []);
  const rightEdgePan = useMemo(() => makeEdgePan('end'), []);

  const left = Math.max(0, startMs * px);
  const stripWidth = Math.max(28, (endMs - startMs) * px);

  return (
    <View
      {...bodyPan.panHandlers}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      style={[
        styles.stripBase,
        stripStyle,
        { left, width: stripWidth, top, height },
        selected && styles.stripSelected,
      ]}
    >
      {!locked ? (
        <View
          {...leftEdgePan.panHandlers}
          accessibilityLabel={`Trim start of ${accessibilityLabel}`}
          style={[styles.edgeGrab, styles.edgeGrabLeft, selected && styles.edgeGrabSelected]}
        />
      ) : null}
      <View style={styles.stripInner}>{children}</View>
      {!locked ? (
        <View
          {...rightEdgePan.panHandlers}
          accessibilityLabel={`Trim end of ${accessibilityLabel}`}
          style={[styles.edgeGrab, styles.edgeGrabRight, selected && styles.edgeGrabSelected]}
        />
      ) : null}
    </View>
  );
}

function overlayIcon(o: OverlayModel): keyof typeof Ionicons.glyphMap {
  if (o.kind === 'caption') return 'chatbubble-ellipses-outline';
  if (o.kind === 'sticker') return 'happy-outline';
  if (o.kind === 'image') return 'image-outline';
  if (o.kind === 'video') return 'videocam-outline';
  if (o.kind === 'shape') return 'shapes-outline';
  return 'text';
}

function overlayBg(o: OverlayModel): string {
  if (o.kind === 'caption') return '#6EE7B7';
  if (o.kind === 'image' || o.kind === 'video') return '#93C5FD';
  if (o.kind === 'shape') return '#F9A8D4';
  return '#C89B52';
}

function Thumb({ uri, atMs, still }: { uri: string; atMs: number; still?: boolean }) {
  const [src, setSrc] = useState<string | null>(still ? uri : null);
  useEffect(() => {
    if (still) {
      setSrc(uri);
      return;
    }
    let alive = true;
    clipThumb(uri, atMs, still).then((v) => {
      if (alive) setSrc(v);
    });
    return () => {
      alive = false;
    };
  }, [uri, atMs, still]);
  if (!src) return <View style={styles.thumbFallback} />;
  return <Image source={{ uri: src }} style={styles.thumb} contentFit="cover" />;
}

function AudioLane({
  track,
  px,
  total,
  tone,
  muted,
  locked,
  selected,
  snapTargets,
  playheadMs,
  onSelect,
  onDragStart,
  onDragEnd,
  onUpdateWindow,
  onSnapFeedback,
}: {
  track: AudioTrackModel;
  px: number;
  total: number;
  tone: 'ost' | 'voice' | 'sfx';
  muted: boolean;
  locked: boolean;
  selected: boolean;
  snapTargets: SnapTargets;
  playheadMs: number;
  onSelect: () => void;
  onDragStart: () => void;
  onDragEnd?: () => void;
  onUpdateWindow: (patch: { startMs: number; durationMs: number; inMs?: number }) => void;
  onSnapFeedback: (ms: number | null, kind: SnapKind) => void;
}) {
  const [peaks, setPeaks] = useState<number[] | null>(null);
  useEffect(() => {
    let alive = true;
    waveformPeaks(track.uri, 140).then((p) => {
      if (alive) setPeaks(p);
    });
    return () => {
      alive = false;
    };
  }, [track.uri]);
  const bars = peaks ?? syntheticPeaks(track.uri, 140);
  const endMs = Math.min(Math.max(total, track.startMs + track.durationMs), track.startMs + track.durationMs);
  const widthPx = Math.max(56, (endMs - track.startMs) * px);
  const stripStyle = tone === 'ost' ? styles.ostStrip : tone === 'sfx' ? styles.sfxStrip : styles.voiceStrip;
  const pillStyle = tone === 'ost' ? styles.ostPill : tone === 'sfx' ? styles.sfxPill : styles.voicePill;
  const icon = tone === 'ost' ? 'musical-notes' : tone === 'sfx' ? 'flash' : 'mic';
  const tag = tone === 'ost' ? 'OST' : tone === 'sfx' ? 'SFX' : 'VO';

  return (
    <View style={[styles.subLane, { height: OST_LANE_H }]}>
      <DraggableTimelineStrip
        id={track.id}
        startMs={track.startMs}
        endMs={track.startMs + track.durationMs}
        maxMs={Math.max(total, track.startMs + track.durationMs)}
        minSpanMs={400}
        px={px}
        locked={locked}
        selected={selected}
        top={0}
        height={OST_LANE_H}
        snapTargets={snapTargets}
        playheadMs={playheadMs}
        accessibilityLabel={`${tag} ${track.label || 'audio'} ${(track.startMs / 1000).toFixed(1)}s`}
        stripStyle={[styles.audioStrip, stripStyle, muted && { opacity: 0.4 }]}
        onSelect={onSelect}
        onDragStart={onDragStart}
        onDragEnd={onDragEnd}
        onChange={(nextStart, nextEnd) => {
          const origStart = track.startMs;
          const origEnd = track.startMs + track.durationMs;
          // If only start edge moved while end stayed fixed, advance source inMs cleanly
          const trimmedStart = nextStart !== origStart && nextEnd === origEnd;
          const deltaIn = trimmedStart ? Math.max(0, nextStart - origStart) : 0;
          onUpdateWindow({
            startMs: nextStart,
            durationMs: Math.max(400, nextEnd - nextStart),
            ...(trimmedStart ? { inMs: Math.max(0, (track.inMs ?? 0) + deltaIn) } : {}),
          });
        }}
        onSnapFeedback={onSnapFeedback}
      >
        <View style={[styles.audioPill, pillStyle]}>
          <Ionicons name={icon} size={11} color="#fff" />
          <Text style={styles.audioPillText}>{tag}</Text>
        </View>
        <View style={styles.waveRow}>
          {bars.map((v, i) => (
            <View
              key={i}
              style={[
                styles.waveBar,
                {
                  height: Math.max(3, v * (OST_LANE_H - 12)),
                  backgroundColor: 'rgba(255,255,255,0.85)',
                },
              ]}
            />
          ))}
        </View>
        {track.beatMarkersMs?.map((b, idx) => {
          const bx = b * px;
          if (bx < 0 || bx > widthPx) return null;
          return <View key={`${b}-${idx}`} style={[styles.beatDot, { left: bx }]} />;
        })}
      </DraggableTimelineStrip>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    backgroundColor: colors.surface1,
    borderTopWidth: 1,
    borderColor: colors.borderSubtle,
    paddingVertical: space.x1,
  },
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: space.x3,
    paddingBottom: 4,
  },
  barGroup: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  miniBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: radius.xs,
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    backgroundColor: colors.surface2,
  },
  miniTxt: { fontSize: 10, fontWeight: '700' },
  clipActions: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: space.x3,
    paddingBottom: 4,
  },
  ruler: { height: RULER_H, position: 'relative', marginHorizontal: space.x3 },
  tick: { position: 'absolute', bottom: 0, width: 1, height: 6, backgroundColor: colors.textTertiary },
  tickMajor: { height: 12, backgroundColor: colors.textSecondary },
  tickLabel: { position: 'absolute', top: -13, left: 4, color: colors.textTertiary, fontSize: 10, fontVariant: ['tabular-nums'] },
  lane: {
    height: LANE_H,
    marginHorizontal: space.x3,
    backgroundColor: colors.surface2,
    borderRadius: radius.sm,
    overflow: 'visible',
  },
  tile: {
    position: 'absolute',
    top: 4,
    bottom: 4,
    borderRadius: radius.xs,
    overflow: 'visible',
    borderWidth: 2,
    borderColor: 'transparent',
    backgroundColor: colors.surface3,
  },
  tileSelected: {
    borderColor: colors.accent,
    zIndex: 5,
  },
  tileMissing: {
    borderColor: colors.danger,
  },
  strip: { flex: 1, flexDirection: 'row', borderRadius: radius.xs, overflow: 'hidden' },
  thumb: { flex: 1, height: '100%' },
  thumbFallback: { flex: 1, backgroundColor: colors.surface3 },
  clipBadges: { position: 'absolute', top: 3, left: 3, flexDirection: 'row', gap: 3 },
  speedBadge: {
    backgroundColor: 'rgba(10,10,12,0.78)',
    borderRadius: radius.xs,
    paddingHorizontal: 4,
    paddingVertical: 1,
  },
  badgeText: { color: '#fff', fontSize: 9, fontWeight: '700' },
  transDot: {
    position: 'absolute',
    top: LANE_H / 2 - 10,
    width: 20,
    height: 20,
    borderRadius: 4,
    transform: [{ rotate: '45deg' }],
    backgroundColor: 'rgba(25,25,30,0.9)',
    borderWidth: 1,
    borderColor: colors.borderSubtle,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 8,
  },
  handle: {
    position: 'absolute',
    top: -2,
    bottom: -2,
    width: HANDLE_W,
    backgroundColor: colors.accent,
    borderRadius: 4,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 6,
  },
  handleLeft: { left: -HANDLE_W + 2 },
  handleRight: { right: -HANDLE_W + 2 },
  grip: { width: 6, height: 1.5, borderRadius: 1, backgroundColor: 'rgba(255,255,255,0.9)' },
  subLane: { position: 'relative', marginHorizontal: space.x3, marginTop: 4 },
  fxLaneBg: {
    backgroundColor: 'rgba(124, 58, 237, 0.08)',
    borderRadius: radius.xs,
    borderWidth: 1,
    borderColor: 'rgba(139, 92, 246, 0.22)',
  },
  fxEmptyHint: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 8,
  },
  fxEmptyTxt: { color: '#C4B5FD', fontSize: 10, fontWeight: '600' },
  fxChip: {
    backgroundColor: 'rgba(124, 58, 237, 0.92)',
    borderRadius: radius.xs,
  },
  fxTxt: { color: '#F5F3FF', fontSize: 10, fontWeight: '700', flexShrink: 1 },
  zeroBadge: {
    backgroundColor: '#FDE047',
    borderRadius: 3,
    paddingHorizontal: 3,
    paddingVertical: 0.5,
  },
  zeroBadgeTxt: { color: '#18181B', fontSize: 8, fontWeight: '800' },
  stripBase: {
    position: 'absolute',
    borderRadius: radius.xs,
    flexDirection: 'row',
    alignItems: 'center',
    overflow: 'hidden',
  },
  stripSelected: {
    borderWidth: 2,
    borderColor: '#FFFFFF',
    zIndex: 7,
  },
  stripInner: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 5,
    overflow: 'hidden',
  },
  edgeGrab: {
    width: 8,
    height: '100%',
    backgroundColor: 'rgba(255,255,255,0.22)',
  },
  edgeGrabLeft: { borderRightWidth: 1, borderRightColor: 'rgba(255,255,255,0.35)' },
  edgeGrabRight: { borderLeftWidth: 1, borderLeftColor: 'rgba(255,255,255,0.35)' },
  edgeGrabSelected: { backgroundColor: 'rgba(255,255,255,0.65)' },
  audioStrip: {
    borderRadius: radius.full,
  },
  ostStrip: { backgroundColor: 'rgba(225,29,72,0.85)' },
  voiceStrip: { backgroundColor: 'rgba(80,110,160,0.85)' },
  sfxStrip: { backgroundColor: 'rgba(139,92,246,0.85)' },
  ostPill: { backgroundColor: '#B01038' },
  voicePill: { backgroundColor: '#3A5A8C' },
  sfxPill: { backgroundColor: '#6D28D9' },
  audioPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    borderRadius: radius.full,
    paddingHorizontal: 7,
    paddingVertical: 2,
  },
  audioPillText: { color: '#fff', fontSize: 9, fontWeight: '800' },
  waveRow: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 1.5, paddingRight: 8, overflow: 'hidden' },
  waveBar: { width: 2, borderRadius: 1 },
  beatDot: {
    position: 'absolute',
    bottom: 2,
    width: 4,
    height: 4,
    borderRadius: 2,
    backgroundColor: '#FDE047',
  },
  overlayChip: {
    borderRadius: radius.xs,
  },
  overlayTxt: { color: '#1A1208', fontSize: 10, fontWeight: '700', flexShrink: 1 },
  snapLine: {
    position: 'absolute',
    top: 2,
    bottom: 2,
    width: 2,
    backgroundColor: '#FDE047',
    zIndex: 12,
  },
  snapBadge: {
    position: 'absolute',
    top: 0,
    left: 4,
    backgroundColor: '#FDE047',
    borderRadius: 3,
    paddingHorizontal: 4,
    paddingVertical: 1,
  },
  snapBadgeTxt: {
    color: '#18181B',
    fontSize: 9,
    fontWeight: '800',
  },
  playhead: {
    position: 'absolute',
    top: 2,
    bottom: 2,
    width: 2,
    backgroundColor: colors.accent,
    borderRadius: 1,
    shadowOpacity: 0.9,
    shadowRadius: 4,
    elevation: 6,
    zIndex: 11,
  },
  trimMag: {
    position: 'absolute',
    top: 2,
    backgroundColor: '#18181B',
    borderWidth: 1.5,
    borderColor: colors.accent,
    borderRadius: radius.xs,
    paddingHorizontal: 7,
    paddingVertical: 2,
    zIndex: 15,
  },
  trimMagTxt: {
    color: '#fff',
    fontSize: 10,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },
  reorderDeck: {
    paddingHorizontal: space.x3,
    paddingVertical: space.x2,
    gap: 8,
    alignItems: 'center',
  },
  reorderCard: {
    width: 82,
    borderRadius: radius.sm,
    backgroundColor: colors.surface2,
    borderWidth: 1.5,
    borderColor: colors.borderSubtle,
    padding: 5,
    gap: 4,
    alignItems: 'center',
  },
  reorderThumbWrap: {
    width: 70,
    height: 46,
    borderRadius: radius.xs,
    overflow: 'hidden',
    backgroundColor: colors.surface3,
  },
  reorderIdxBadge: {
    position: 'absolute',
    top: 3,
    left: 3,
    backgroundColor: 'rgba(10,10,14,0.8)',
    borderRadius: 4,
    paddingHorizontal: 5,
    paddingVertical: 1,
  },
  reorderIdxTxt: { color: '#fff', fontSize: 10, fontWeight: '800' },
  reorderControls: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    width: '100%',
  },
  reorderArrow: {
    width: 22,
    height: 20,
    borderRadius: 4,
    backgroundColor: colors.surface3,
    alignItems: 'center',
    justifyContent: 'center',
  },
});

function ReorderDeck({
  clips,
  selectedClipId,
  locked,
  onSelectClip,
  onMoveClip,
}: {
  clips: StudioProject['clips'];
  selectedClipId?: string | null;
  locked: boolean;
  onSelectClip: (id: string | null) => void;
  onMoveClip: (clipId: string, toIndex: number) => void;
}) {
  const dragRef = useRef<{ clipId: string; startIdx: number } | null>(null);
  const moveRef = useRef(onMoveClip);
  moveRef.current = onMoveClip;

  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.reorderDeck} accessibilityLabel="Clip reorder deck">
      {clips.map((c, idx) => {
        const isSel = c.id === selectedClipId;
        const cardPan = PanResponder.create({
          onMoveShouldSetPanResponder: (_, g) => !locked && Math.abs(g.dx) > 10,
          onPanResponderGrant: () => {
            dragRef.current = { clipId: c.id, startIdx: idx };
            onSelectClip(c.id);
          },
          onPanResponderRelease: (_, g) => {
            const d = dragRef.current;
            dragRef.current = null;
            if (!d || locked) return;
            const slotShift = Math.round(g.dx / 86);
            if (slotShift !== 0) {
              const target = Math.max(0, Math.min(clips.length - 1, d.startIdx + slotShift));
              if (target !== d.startIdx) moveRef.current(d.clipId, target);
            }
          },
        });

        return (
          <View
            key={c.id}
            {...cardPan.panHandlers}
            style={[styles.reorderCard, isSel && { borderColor: colors.accent, backgroundColor: colors.accentSoft }]}
          >
            <Pressable onPress={() => onSelectClip(c.id)} style={styles.reorderThumbWrap} accessibilityLabel={`Reorder clip ${idx + 1}`}>
              <Thumb uri={c.uri} atMs={Math.round((c.inMs + c.outMs) / 2)} still={c.still} />
              <View style={styles.reorderIdxBadge}>
                <Text style={styles.reorderIdxTxt}>{idx + 1}</Text>
              </View>
            </Pressable>
            <View style={styles.reorderControls}>
              <Pressable
                disabled={idx <= 0 || locked}
                onPress={() => onMoveClip(c.id, idx - 1)}
                style={[styles.reorderArrow, (idx <= 0 || locked) && { opacity: 0.35 }]}
                accessibilityLabel={`Move clip ${idx + 1} left`}
              >
                <Ionicons name="chevron-back" size={12} color={colors.textPrimary} />
              </Pressable>
              <Text variant="caption" style={{ fontSize: 10 }}>{formatDuration(c.outMs - c.inMs)}</Text>
              <Pressable
                disabled={idx >= clips.length - 1 || locked}
                onPress={() => onMoveClip(c.id, idx + 1)}
                style={[styles.reorderArrow, (idx >= clips.length - 1 || locked) && { opacity: 0.35 }]}
                accessibilityLabel={`Move clip ${idx + 1} right`}
              >
                <Ionicons name="chevron-forward" size={12} color={colors.textPrimary} />
              </Pressable>
            </View>
          </View>
        );
      })}
    </ScrollView>
  );
}

