/**
 * Hallyu Cut timeline — CapCut-style.
 *
 * - Fixed white playhead in the centre; the whole timeline slides under it.
 *   One-finger drag scrubs (with fling), two-finger pinch zooms, the ruler adapts.
 * - Main video track with frame thumbnails, transition joins between clips and a
 *   "+" at the end. Long-press a clip to pick it up and drop it somewhere else.
 * - Stacked coloured layers underneath: text, stickers, PiP, effects, music, voice, SFX.
 *   Long-press a layer to slide it in time; select it to get trim handles.
 * - Everything snaps to the playhead, cuts, 0:00 and music beats, with a haptic tick.
 */
import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import React, { memo, useEffect, useMemo, useRef, useState } from 'react';
import { Pressable, StyleSheet, View, type LayoutChangeEvent } from 'react-native';
import { Gesture, GestureDetector, ScrollView } from 'react-native-gesture-handler';
import Animated, {
  cancelAnimation,
  runOnJS,
  useAnimatedReaction,
  useAnimatedStyle,
  useSharedValue,
  withDecay,
} from 'react-native-reanimated';
import { colors } from '../../../constants/theme';
import { EFFECTS } from '../../../lib/studio/catalogs';
import { liftBump, snapTick } from '../../../lib/studio/haptics';
import { collectSnapTargets, packTimelineLanes, snapTimelineMs, type SnapTargets } from '../../../lib/studio/operations';
import { playback, playheadSV, scrubbingSV } from '../../../lib/studio/playback';
import {
  clipDurationMs,
  type AudioTrackModel,
  type OverlayModel,
  type StudioProject,
  type Timeline as TimelineModel,
  type TimelineEffectModel,
} from '../../../lib/studio/project';
import { clipThumb } from '../../../lib/studio/thumbs';
import { syntheticPeaks, waveformPeaks } from '../../../lib/studio/waveform';
import { Text } from '../../ui/Text';

export type CutSelection = { kind: 'clip' | 'overlay' | 'effect' | 'audio'; id: string } | null;

interface Props {
  project: StudioProject;
  timeline: TimelineModel;
  selection: CutSelection;
  onSelect: (sel: CutSelection) => void;
  onEditStart: () => void;
  update: (fn: (draft: StudioProject) => StudioProject) => void;
  onTrimClip: (clipId: string, edge: 'in' | 'out', valueMs: number) => void;
  onReorderClip: (clipId: string, toIndex: number) => void;
  onTransition: (clipId: string) => void;
  onAddMedia: () => void;
  onToggleVideoMute: () => void;
}

const RULER_H = 22;
const MAIN_H = 58;
const LAYER_H = 28;
const ROW_GAP = 5;
const HANDLE_W = 14;
const MIN_PX = 0.006; // px per ms  (6 px / s)
const MAX_PX = 0.8; // 800 px / s
const DEFAULT_PX = 0.06; // 60 px / s
const RULER_STEPS = [100, 200, 500, 1000, 2000, 5000, 10_000, 15_000, 30_000, 60_000, 120_000, 300_000];

export const LAYER_COLORS = {
  text: '#E8A33D',
  caption: '#D9B44A',
  sticker: '#E85D9C',
  image: '#3D8BE8',
  video: '#3D8BE8',
  shape: '#5FB0A6',
  effect: '#8B5CF6',
  music: '#22B573',
  voice: '#2BB3C0',
  sfx: '#F07A3A',
} as const;

const fxName = new Map(EFFECTS.map((e) => [e.id, e.label]));

const clockLabel = (ms: number) => {
  const t = Math.max(0, Math.round(ms / 1000));
  return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`;
};

type LayerItem =
  | { kind: 'overlay'; id: string; startMs: number; endMs: number; color: string; label: string; icon: keyof typeof Ionicons.glyphMap; model: OverlayModel }
  | { kind: 'effect'; id: string; startMs: number; endMs: number; color: string; label: string; icon: keyof typeof Ionicons.glyphMap; model: TimelineEffectModel }
  | { kind: 'audio'; id: string; startMs: number; endMs: number; color: string; label: string; icon: keyof typeof Ionicons.glyphMap; model: AudioTrackModel };

interface Row {
  key: string;
  items: LayerItem[];
}

function overlayIcon(o: OverlayModel): keyof typeof Ionicons.glyphMap {
  if (o.kind === 'sticker') return 'happy-outline';
  if (o.kind === 'image') return 'image-outline';
  if (o.kind === 'video') return 'videocam-outline';
  if (o.kind === 'caption') return 'chatbubble-ellipses-outline';
  if (o.kind === 'shape') return 'shapes-outline';
  return 'text';
}

export function CutTimeline(props: Props) {
  const { project, timeline, selection } = props;
  const [width, setWidth] = useState(0);
  const [px, setPx] = useState(DEFAULT_PX);
  const pxSV = useSharedValue(DEFAULT_PX);
  const widthSV = useSharedValue(0);
  const total = Math.max(1, timeline.totalMs);
  const totalSV = useSharedValue(total);
  useEffect(() => {
    totalSV.value = total;
  }, [total, totalSV]);

  const onLayout = (e: LayoutChangeEvent) => {
    const w = e.nativeEvent.layout.width;
    setWidth(w);
    widthSV.value = w;
  };

  // Fit long cuts on first layout so the whole edit is visible-ish.
  const fitted = useRef(false);
  useEffect(() => {
    if (fitted.current || width <= 0) return;
    fitted.current = true;
    const fit = Math.max(MIN_PX, Math.min(DEFAULT_PX, (width * 1.4) / total));
    setPx(fit);
    pxSV.value = fit;
  }, [width, total, pxSV]);

  const snapTargets = useMemo<SnapTargets>(() => {
    const base = collectSnapTargets(project);
    const beats = project.audio.flatMap((a) => (a.beatMarkersMs ?? []).map((b) => Math.round(a.startMs + b - (a.inMs ?? 0)))).filter((b) => b > 0);
    return { ...base, points: Array.from(new Set([...base.points, ...beats])).sort((a, b) => a - b) };
  }, [project]);

  /* ── rows ── */
  const rows = useMemo<Row[]>(() => {
    const out: Row[] = [];
    const hiddenOverlay = project.tracks?.hiddenTracks?.includes('overlay');
    const ovItems: LayerItem[] = project.overlays.map((o) => ({
      kind: 'overlay',
      id: o.id,
      startMs: o.startMs,
      endMs: o.endMs,
      color: LAYER_COLORS[o.kind as keyof typeof LAYER_COLORS] ?? LAYER_COLORS.text,
      label: o.kind === 'sticker' ? `${o.emoji ?? ''} ${o.text ?? 'Sticker'}`.trim() : o.text || (o.kind === 'image' ? 'Photo' : o.kind === 'video' ? 'Overlay video' : o.kind),
      icon: overlayIcon(o),
      model: o,
    }));
    const pack = (items: LayerItem[], prefix: string) => {
      const { rowById, rowCount } = packTimelineLanes(items);
      for (let r = 0; r < rowCount; r++) out.push({ key: `${prefix}${r}`, items: items.filter((i) => rowById[i.id] === r) });
    };
    if (!hiddenOverlay) {
      pack(ovItems.filter((i) => i.kind === 'overlay' && (i.model.kind === 'text' || i.model.kind === 'caption')), 't');
      pack(ovItems.filter((i) => i.kind === 'overlay' && (i.model.kind === 'sticker' || i.model.kind === 'shape')), 's');
      pack(ovItems.filter((i) => i.kind === 'overlay' && (i.model.kind === 'image' || i.model.kind === 'video')), 'p');
    }
    pack(
      (project.timelineEffects ?? []).map((fx) => ({
        kind: 'effect' as const,
        id: fx.id,
        startMs: fx.startMs,
        endMs: fx.endMs,
        color: LAYER_COLORS.effect,
        label: fxName.get(fx.effectId) ?? fx.effectId,
        icon: 'sparkles' as const,
        model: fx,
      })),
      'e',
    );
    for (const kind of ['music', 'voice', 'sfx'] as const) {
      pack(
        project.audio
          .filter((a) => a.kind === kind)
          .map((a) => ({
            kind: 'audio' as const,
            id: a.id,
            startMs: a.startMs,
            endMs: a.startMs + a.durationMs,
            color: LAYER_COLORS[kind],
            label: a.label || kind,
            icon: (kind === 'music' ? 'musical-notes' : kind === 'voice' ? 'mic' : 'flash') as keyof typeof Ionicons.glyphMap,
            model: a,
          })),
        kind,
      );
    }
    return out;
  }, [project]);

  /* ── scrub / fling / pinch ── */
  const startMs = useSharedValue(0);
  const basePx = useSharedValue(DEFAULT_PX);
  const lastSeekAt = useSharedValue(0);
  const flingToken = useSharedValue(0);

  const pauseJS = () => playback.pause();
  const seekJS = (ms: number) => playback.seek(ms);
  const commitPx = (v: number) => setPx(v);
  const endScrubJS = (ms: number) => {
    scrubbingSV.value = false;
    playback.seek(ms);
  };

  // While scrubbing/flinging, push throttled seeks so the preview follows the finger.
  useAnimatedReaction(
    () => playheadSV.value,
    (ms) => {
      if (!scrubbingSV.value) return;
      const now = Date.now();
      if (now - lastSeekAt.value > 45) {
        lastSeekAt.value = now;
        runOnJS(seekJS)(ms);
      }
    },
  );

  const gestures = useMemo(() => {
    const scrub = Gesture.Pan()
      .activeOffsetX([-6, 6])
      .failOffsetY([-14, 14])
      .maxPointers(1)
      .onBegin(() => {
        cancelAnimation(playheadSV);
      })
      .onStart(() => {
        flingToken.value += 1;
        scrubbingSV.value = true;
        startMs.value = playheadSV.value;
        runOnJS(pauseJS)();
      })
      .onUpdate((e) => {
        const ms = Math.max(0, Math.min(totalSV.value, startMs.value - e.translationX / pxSV.value));
        playheadSV.value = ms;
      })
      .onEnd((e) => {
        const token = flingToken.value;
        playheadSV.value = withDecay({ velocity: -e.velocityX / pxSV.value, deceleration: 0.996, clamp: [0, totalSV.value] }, () => {
          if (token === flingToken.value) runOnJS(endScrubJS)(playheadSV.value);
        });
      });

    const pinch = Gesture.Pinch()
      .onStart(() => {
        basePx.value = pxSV.value;
      })
      .onUpdate((e) => {
        pxSV.value = Math.max(MIN_PX, Math.min(MAX_PX, basePx.value * e.scale));
        const now = Date.now();
        if (now - lastSeekAt.value > 90) {
          lastSeekAt.value = now;
          runOnJS(commitPx)(pxSV.value);
        }
      })
      .onEnd(() => {
        runOnJS(commitPx)(pxSV.value);
      });

    const tapEmpty = Gesture.Tap()
      .maxDuration(250)
      .onEnd((_e, ok) => {
        if (ok) runOnJS(props.onSelect)(null);
      });

    return Gesture.Race(Gesture.Simultaneous(scrub, pinch), tapEmpty);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Content slides under the fixed centre playhead. Layout uses `px` (React); during a
  // pinch pxSV runs ahead, so we scale horizontally until React catches up.
  const pxJS = useSharedValue(DEFAULT_PX);
  useEffect(() => {
    pxJS.value = px;
  }, [px, pxJS]);
  const contentW = Math.ceil(total * px) + 120;
  const contentWSV = useSharedValue(contentW);
  useEffect(() => {
    contentWSV.value = contentW;
  }, [contentW, contentWSV]);

  const slide = useAnimatedStyle(() => {
    const s = pxSV.value / pxJS.value;
    return {
      transform: [{ translateX: widthSV.value / 2 - playheadSV.value * pxSV.value + ((s - 1) * contentWSV.value) / 2 }, { scaleX: s }],
    };
  });

  const ctx: ItemCtx = {
    px,
    playheadMs: () => playback.ms,
    snapTargets,
    totalMs: total,
    update: props.update,
    onEditStart: props.onEditStart,
    onSelect: props.onSelect,
  };

  const videoMuted = Boolean(project.tracks?.mutedTracks?.includes('video'));
  const contentH = RULER_H + MAIN_H + ROW_GAP * 2 + rows.length * (LAYER_H + ROW_GAP) + 24;

  return (
    <View style={styles.wrap} onLayout={onLayout}>
      <GestureDetector gesture={gestures}>
        <View style={styles.flex}>
          <ScrollView style={styles.flex} contentContainerStyle={{ height: Math.max(contentH, 10) }} showsVerticalScrollIndicator={false} bounces={false}>
            <Animated.View style={[{ width: contentW, height: contentH }, slide]}>
              <Ruler px={px} totalMs={total} />
              <View style={{ position: 'absolute', top: RULER_H + ROW_GAP, left: 0, height: MAIN_H, width: contentW }}>
                <MainTrack
                  project={project}
                  timeline={timeline}
                  px={px}
                  selectedClipId={selection?.kind === 'clip' ? selection.id : null}
                  onSelect={props.onSelect}
                  onTrimStart={props.onEditStart}
                  onTrim={props.onTrimClip}
                  onReorder={props.onReorderClip}
                  onTransition={props.onTransition}
                  onAddMedia={props.onAddMedia}
                  snapTargets={snapTargets}
                />
              </View>
              {rows.map((row, i) => (
                <View key={row.key} style={{ position: 'absolute', top: RULER_H + MAIN_H + ROW_GAP * 2 + i * (LAYER_H + ROW_GAP), left: 0, height: LAYER_H, width: contentW }}>
                  {row.items.map((it) => (
                    <LayerBar key={it.id} item={it} ctx={ctx} selected={selection?.id === it.id} />
                  ))}
                </View>
              ))}
            </Animated.View>
          </ScrollView>
        </View>
      </GestureDetector>

      {/* Mute original sound — pinned left of the main track like CapCut. */}
      <Pressable
        onPress={props.onToggleVideoMute}
        style={[styles.muteBtn, { top: RULER_H + ROW_GAP + (MAIN_H - 40) / 2 }]}
        accessibilityRole="button"
        accessibilityLabel={videoMuted ? 'Turn clip sound on' : 'Mute clip sound'}
      >
        <Ionicons name={videoMuted ? 'volume-mute' : 'volume-high'} size={16} color="#fff" />
        <Text style={styles.muteLabel}>{videoMuted ? 'Off' : 'Sound'}</Text>
      </Pressable>

      {/* Fixed centre playhead. */}
      <View pointerEvents="none" style={[styles.playhead, { left: width / 2 - 1 }]}>
        <View style={styles.playheadKnob} />
      </View>
    </View>
  );
}

/* ── ruler ── */

const Ruler = memo(function Ruler({ px, totalMs }: { px: number; totalMs: number }) {
  const step = RULER_STEPS.find((s) => s * px >= 64) ?? RULER_STEPS[RULER_STEPS.length - 1]!;
  const ticks: number[] = [];
  for (let t = 0; t <= totalMs + step; t += step) ticks.push(t);
  return (
    <View style={{ height: RULER_H }} pointerEvents="none">
      {ticks.map((t) => (
        <View key={t} style={[styles.tick, { left: t * px }]}>
          <Text style={styles.tickLabel}>{step < 1000 ? `${(t / 1000).toFixed(1)}s` : clockLabel(t)}</Text>
          <View style={[styles.dot, { left: (step * px) / 2 }]} />
        </View>
      ))}
    </View>
  );
});

/* ── main video track ── */

function MainTrack({
  project,
  timeline,
  px,
  selectedClipId,
  onSelect,
  onTrimStart,
  onTrim,
  onReorder,
  onTransition,
  onAddMedia,
  snapTargets,
}: {
  project: StudioProject;
  timeline: TimelineModel;
  px: number;
  selectedClipId: string | null;
  onSelect: (s: CutSelection) => void;
  onTrimStart: () => void;
  onTrim: (clipId: string, edge: 'in' | 'out', valueMs: number) => void;
  onReorder: (clipId: string, toIndex: number) => void;
  onTransition: (clipId: string) => void;
  onAddMedia: () => void;
  snapTargets: SnapTargets;
}) {
  const [drag, setDragState] = useState<{ id: string; x: number; target: number } | null>(null);
  const dragRef = useRef<{ id: string; x: number; target: number } | null>(null);
  const setDrag = (d: { id: string; x: number; target: number } | null) => {
    dragRef.current = d;
    setDragState(d);
  };
  const endX = timeline.totalMs * px;

  const targetIndexFor = (contentX: number) => {
    const ws = timeline.windows;
    for (let i = 0; i < ws.length; i++) {
      const mid = (ws[i]!.startMs + ws[i]!.durationMs / 2) * px;
      if (contentX < mid) return i;
    }
    return ws.length - 1;
  };

  return (
    <View style={StyleSheet.absoluteFill}>
      {timeline.windows.map((w, i) => (
        <ClipBlock
          key={w.clip.id}
          index={i}
          window={w}
          px={px}
          selected={selectedClipId === w.clip.id}
          dimmed={Boolean(drag && drag.id === w.clip.id)}
          onSelect={() => onSelect(selectedClipId === w.clip.id ? null : { kind: 'clip', id: w.clip.id })}
          onTrimStart={onTrimStart}
          onTrim={onTrim}
          snapTargets={snapTargets}
          onDragStart={() => {
            liftBump();
            onSelect({ kind: 'clip', id: w.clip.id });
            setDrag({ id: w.clip.id, x: w.startMs * px, target: i });
          }}
          onDragMove={(dx) => {
            const x = w.startMs * px + dx;
            const centre = x + (clipDurationMs(w.clip) * px) / 2;
            const target = targetIndexFor(centre);
            if (dragRef.current && target !== dragRef.current.target) snapTick();
            setDrag({ id: w.clip.id, x, target });
          }}
          onDragEnd={() => {
            const d = dragRef.current;
            setDrag(null);
            if (d && d.target !== i) onReorder(w.clip.id, d.target);
          }}
        />
      ))}

      {/* Transition joins */}
      {timeline.windows.slice(1).map((w, i) => {
        const prev = timeline.windows[i]!;
        const joinMs = w.startMs + (w.transitionIn?.durationMs ?? 0) / 2;
        const has = Boolean(prev.clip.transitionOut && prev.clip.transitionOut.id !== 'cut');
        return (
          <Pressable
            key={`j-${w.clip.id}`}
            onPress={() => onTransition(prev.clip.id)}
            hitSlop={8}
            style={[styles.join, { left: joinMs * px - 11, backgroundColor: has ? colors.accent : '#fff' }]}
            accessibilityRole="button"
            accessibilityLabel={has ? 'Edit transition' : 'Add transition'}
          >
            <Ionicons name={has ? 'swap-horizontal' : 'remove-outline'} size={12} color={has ? '#fff' : '#111'} style={has ? undefined : { transform: [{ rotate: '90deg' }] }} />
          </Pressable>
        );
      })}

      {/* Drop marker + lifted ghost while reordering */}
      {drag ? (
        <>
          <View
            pointerEvents="none"
            style={[
              styles.dropMarker,
              {
                left:
                  (drag.target >= timeline.windows.length - 1 && drag.target !== timeline.windows.findIndex((x) => x.clip.id === drag.id)
                    ? timeline.windows[timeline.windows.length - 1]!.startMs + timeline.windows[timeline.windows.length - 1]!.durationMs
                    : timeline.windows[drag.target]!.startMs) *
                    px -
                  2,
              },
            ]}
          />
          <View pointerEvents="none" style={[styles.ghost, { left: drag.x, width: Math.max(44, (clipDurationMs(project.clips.find((c) => c.id === drag.id) ?? project.clips[0]!) * px)) }]} />
        </>
      ) : null}

      <Pressable onPress={onAddMedia} style={[styles.addBtn, { left: endX + 12 }]} accessibilityRole="button" accessibilityLabel="Add clips">
        <Ionicons name="add" size={24} color="#111" />
      </Pressable>
    </View>
  );
}

function ClipBlock({
  index,
  window: w,
  px,
  selected,
  dimmed,
  onSelect,
  onTrimStart,
  onTrim,
  onDragStart,
  onDragMove,
  onDragEnd,
  snapTargets,
}: {
  index: number;
  window: TimelineModel['windows'][number];
  px: number;
  selected: boolean;
  dimmed: boolean;
  onSelect: () => void;
  onTrimStart: () => void;
  onTrim: (clipId: string, edge: 'in' | 'out', valueMs: number) => void;
  onDragStart: () => void;
  onDragMove: (dx: number) => void;
  onDragEnd: () => void;
  snapTargets: SnapTargets;
}) {
  const clip = w.clip;
  const dur = clipDurationMs(clip);
  const left = w.startMs * px;
  const blockW = Math.max(6, dur * px);
  const tiles = Math.max(1, Math.min(10, Math.ceil(blockW / (MAIN_H * 0.8))));
  const thumbs = useClipThumbs(clip.uri, clip.inMs, clip.outMs, Boolean(clip.still), tiles);

  const live = useRef({ onDragStart, onDragMove, onDragEnd, onSelect });
  live.current = { onDragStart, onDragMove, onDragEnd, onSelect };
  const lifting = useRef(false);

  const gesture = useMemo(() => {
    const lift = Gesture.Pan()
      .runOnJS(true)
      .activateAfterLongPress(320)
      .onStart(() => {
        lifting.current = true;
        live.current.onDragStart();
      })
      .onUpdate((e) => live.current.onDragMove(e.translationX))
      .onFinalize(() => {
        if (!lifting.current) return;
        lifting.current = false;
        live.current.onDragEnd();
      });
    const tap = Gesture.Tap()
      .runOnJS(true)
      .maxDuration(260)
      .onEnd((_e, ok) => {
        if (ok) live.current.onSelect();
      });
    return Gesture.Exclusive(lift, tap);
  }, []);

  return (
    <View style={{ position: 'absolute', left, top: 0, width: blockW, height: MAIN_H, opacity: dimmed ? 0.35 : 1 }}>
      <GestureDetector gesture={gesture}>
        <View style={[styles.clip, selected && styles.clipSelected]} accessibilityRole="button" accessibilityLabel={`Clip ${index + 1}, ${(dur / 1000).toFixed(1)} seconds`}>
          <View style={styles.tiles}>
            {Array.from({ length: tiles }).map((_, t) =>
              thumbs[t] ? (
                <Image key={t} source={{ uri: thumbs[t]! }} style={styles.tile} contentFit="cover" />
              ) : (
                <View key={t} style={[styles.tile, { backgroundColor: '#222' }]} />
              ),
            )}
          </View>
          <View style={styles.clipChips} pointerEvents="none">
            <Text style={styles.chip}>{(dur / 1000).toFixed(1)}s</Text>
            {clip.speed !== 1 || clip.speedRamp ? <Text style={styles.chip}>{clip.speedRamp ? 'Curve' : `${clip.speed}x`}</Text> : null}
            {clip.reverse ? <Ionicons name="play-back" size={10} color="#fff" /> : null}
            {clip.muted ? <Ionicons name="volume-mute" size={10} color="#fff" /> : null}
          </View>
          {clip.keyframes?.length ? (
            <View style={StyleSheet.absoluteFill} pointerEvents="none">
              {clip.keyframes.map((k, i) => (
                <View key={i} style={[styles.kfDiamond, { left: Math.max(0, Math.min(blockW - 9, k.atMs * px - 4.5)) }]} />
              ))}
            </View>
          ) : null}
        </View>
      </GestureDetector>
      {selected ? (
        <>
          <TrimHandle
            side="left"
            onStart={onTrimStart}
            onMove={(dx) => {
              const start = useTrimStart.get(clip.id + 'in') ?? clip.inMs;
              let v = start + (dx / px) * clip.speed;
              // Snap the clip's left edge (in timeline space) to the playhead.
              const edgeMs = w.startMs + (dx / px);
              const snapped = snapTimelineMs(edgeMs, snapTargets, playback.ms, 10 / px);
              if (snapped.snappedTo === 'playhead') v = start + (snapped.ms - w.startMs) * clip.speed;
              onTrim(clip.id, 'in', v);
            }}
            onBegin={() => useTrimStart.set(clip.id + 'in', clip.inMs)}
          />
          <TrimHandle
            side="right"
            onStart={onTrimStart}
            onMove={(dx) => {
              const start = useTrimStart.get(clip.id + 'out') ?? clip.outMs;
              let v = start + (dx / px) * clip.speed;
              const edgeMs = w.startMs + dur + dx / px;
              const snapped = snapTimelineMs(edgeMs, snapTargets, playback.ms, 10 / px);
              if (snapped.snappedTo) {
                const nv = start + (snapped.ms - (w.startMs + dur)) * clip.speed;
                if (Math.abs(nv - v) > 1) snapTick();
                v = nv;
              }
              onTrim(clip.id, 'out', v);
            }}
            onBegin={() => useTrimStart.set(clip.id + 'out', clip.outMs)}
          />
        </>
      ) : null}
    </View>
  );
}

// Start values captured at trim begin (React props change during the drag).
const useTrimStart = new Map<string, number>();

function TrimHandle({ side, onStart, onBegin, onMove }: { side: 'left' | 'right'; onStart: () => void; onBegin: () => void; onMove: (dx: number) => void }) {
  const live = useRef({ onStart, onBegin, onMove });
  live.current = { onStart, onBegin, onMove };
  const g = useMemo(
    () =>
      Gesture.Pan()
        .runOnJS(true)
        .minDistance(0)
        .hitSlop({ horizontal: 10, vertical: 6 })
        .onStart(() => {
          live.current.onBegin();
          live.current.onStart();
        })
        .onUpdate((e) => live.current.onMove(e.translationX)),
    [],
  );
  return (
    <GestureDetector gesture={g}>
      <View style={[styles.handle, side === 'left' ? styles.handleL : styles.handleR]} accessibilityRole="adjustable" accessibilityLabel={side === 'left' ? 'Trim start' : 'Trim end'}>
        <Ionicons name={side === 'left' ? 'chevron-back' : 'chevron-forward'} size={12} color="#111" />
      </View>
    </GestureDetector>
  );
}

function useClipThumbs(uri: string, inMs: number, outMs: number, still: boolean, n: number): (string | null)[] {
  const [thumbs, setThumbs] = useState<(string | null)[]>([]);
  useEffect(() => {
    let alive = true;
    const span = Math.max(1, outMs - inMs);
    const times = Array.from({ length: n }, (_, i) => Math.round(inMs + (span * (i + 0.5)) / n));
    // Fetch progressively so the first frames show quickly.
    times.forEach((t, i) => {
      void clipThumb(uri, t, still).then((u) => {
        if (!alive) return;
        setThumbs((prev) => {
          const next = prev.length === n ? [...prev] : Array.from({ length: n }, (_, k) => prev[k] ?? null);
          next[i] = u;
          return next;
        });
      });
    });
    return () => {
      alive = false;
    };
  }, [uri, inMs, outMs, still, n]);
  return thumbs;
}

/* ── layer bars (overlays / effects / audio) ── */

interface ItemCtx {
  px: number;
  playheadMs: () => number;
  snapTargets: SnapTargets;
  totalMs: number;
  update: (fn: (draft: StudioProject) => StudioProject) => void;
  onEditStart: () => void;
  onSelect: (s: CutSelection) => void;
}

function applyWindow(draft: StudioProject, item: LayerItem, startMs: number, endMs: number, edge: 'move' | 'start' | 'end') {
  if (item.kind === 'overlay') {
    const o = draft.overlays.find((x) => x.id === item.id);
    if (o) {
      o.startMs = startMs;
      o.endMs = endMs;
    }
  } else if (item.kind === 'effect') {
    const fx = (draft.timelineEffects ?? []).find((x) => x.id === item.id);
    if (fx) {
      fx.startMs = startMs;
      fx.endMs = endMs;
    }
  } else {
    const a = draft.audio.find((x) => x.id === item.id);
    if (a) {
      const orig = item.model;
      if (edge === 'start') {
        // Trimming the head moves the in-point inside the song.
        const delta = startMs - orig.startMs;
        a.inMs = Math.max(0, Math.min(orig.sourceDurationMs - 200, (orig.inMs ?? 0) + delta));
      }
      a.startMs = startMs;
      a.durationMs = Math.max(200, endMs - startMs);
      if (!a.loop) a.durationMs = Math.min(a.durationMs, Math.max(200, a.sourceDurationMs - (a.inMs ?? 0)));
    }
  }
  return draft;
}

const LayerBar = memo(function LayerBar({ item, ctx, selected }: { item: LayerItem; ctx: ItemCtx; selected: boolean }) {
  const left = item.startMs * ctx.px;
  const w = Math.max(10, (item.endMs - item.startMs) * ctx.px);
  const live = useRef({ item, ctx });
  live.current = { item, ctx };
  const origin = useRef({ startMs: 0, endMs: 0, snapped: false });
  const [lifted, setLifted] = useState(false);

  const snap = (ms: number) => {
    const { ctx: c } = live.current;
    return snapTimelineMs(ms, c.snapTargets, c.playheadMs(), 10 / c.px);
  };

  const move = (dx: number, edge: 'move' | 'start' | 'end') => {
    const { item: it, ctx: c } = live.current;
    const span = origin.current.endMs - origin.current.startMs;
    let s = origin.current.startMs;
    let e = origin.current.endMs;
    const d = dx / c.px;
    let snappedTo: string | null = null;
    if (edge === 'move') {
      s = Math.max(0, s + d);
      const a = snap(s);
      const b = snap(s + span);
      if (a.snappedTo) {
        s = a.ms;
        snappedTo = a.snappedTo;
      } else if (b.snappedTo) {
        s = b.ms - span;
        snappedTo = b.snappedTo;
      }
      e = s + span;
    } else if (edge === 'start') {
      const r = snap(Math.max(0, Math.min(e - 200, s + d)));
      s = Math.max(0, Math.min(e - 200, r.ms));
      snappedTo = r.snappedTo;
    } else {
      const r = snap(Math.max(s + 200, e + d));
      e = Math.max(s + 200, r.ms);
      snappedTo = r.snappedTo;
    }
    if (snappedTo && !origin.current.snapped) snapTick();
    origin.current.snapped = Boolean(snappedTo);
    c.update((draft) => applyWindow(draft, it, Math.round(s), Math.round(e), edge));
  };

  const begin = () => {
    const { item: it, ctx: c } = live.current;
    origin.current = { startMs: it.startMs, endMs: it.endMs, snapped: false };
    c.onEditStart();
  };

  const gesture = useMemo(() => {
    const lift = Gesture.Pan()
      .runOnJS(true)
      .activateAfterLongPress(300)
      .onStart(() => {
        liftBump();
        setLifted(true);
        begin();
        live.current.ctx.onSelect({ kind: live.current.item.kind, id: live.current.item.id });
      })
      .onUpdate((e) => move(e.translationX, 'move'))
      .onFinalize(() => setLifted(false));
    const tap = Gesture.Tap()
      .runOnJS(true)
      .maxDuration(260)
      .onEnd((_e, ok) => {
        if (!ok) return;
        const { item: it, ctx: c } = live.current;
        c.onSelect({ kind: it.kind, id: it.id });
      });
    return Gesture.Exclusive(lift, tap);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const edgeGesture = (edge: 'start' | 'end') =>
    Gesture.Pan()
      .runOnJS(true)
      .minDistance(0)
      .hitSlop({ horizontal: 10, vertical: 6 })
      .onStart(begin)
      .onUpdate((e) => move(e.translationX, edge));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const startG = useMemo(() => edgeGesture('start'), []);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const endG = useMemo(() => edgeGesture('end'), []);

  const peaks = useAudioPeaks(item.kind === 'audio' ? item.model.uri : null, item.id);

  return (
    <View style={{ position: 'absolute', left, width: w, top: 0, height: LAYER_H, transform: lifted ? [{ translateY: -3 }, { scale: 1.02 }] : undefined }}>
      <GestureDetector gesture={gesture}>
        <View
          style={[styles.layer, { backgroundColor: item.color + (selected ? 'FF' : 'CC') }, selected && styles.layerSelected, lifted && styles.layerLifted]}
          accessibilityRole="button"
          accessibilityLabel={`${item.label}, ${((item.endMs - item.startMs) / 1000).toFixed(1)} seconds`}
        >
          {peaks ? (
            <View style={styles.wave} pointerEvents="none">
              {peaks.map((p, i) => (
                <View key={i} style={[styles.waveBar, { height: Math.max(2, p * (LAYER_H - 8)) }]} />
              ))}
            </View>
          ) : null}
          {item.kind === 'overlay' && item.model.keyframes?.length ? (
            <View style={StyleSheet.absoluteFill} pointerEvents="none">
              {item.model.keyframes.map((k, i) => (
                <View key={i} style={[styles.kfDiamond, { left: Math.max(0, Math.min(w - 9, (k.atMs - item.startMs) * ctx.px - 4.5)) }]} />
              ))}
            </View>
          ) : null}
          {item.kind === 'audio' && item.model.beatMarkersMs?.length ? (
            <View style={StyleSheet.absoluteFill} pointerEvents="none">
              {item.model.beatMarkersMs.map((b) => {
                const x = (b - (item.model.inMs ?? 0)) * ctx.px;
                return x >= 0 && x <= w ? <View key={b} style={[styles.beat, { left: x }]} /> : null;
              })}
            </View>
          ) : null}
          <Ionicons name={item.icon} size={11} color="#fff" style={styles.layerIcon} />
          <Text numberOfLines={1} style={styles.layerLabel}>
            {item.label}
          </Text>
        </View>
      </GestureDetector>
      {selected ? (
        <>
          <GestureDetector gesture={startG}>
            <View style={[styles.lHandle, styles.handleL]} accessibilityRole="adjustable" accessibilityLabel="Trim start" />
          </GestureDetector>
          <GestureDetector gesture={endG}>
            <View style={[styles.lHandle, styles.handleR]} accessibilityRole="adjustable" accessibilityLabel="Trim end" />
          </GestureDetector>
        </>
      ) : null}
    </View>
  );
});

function useAudioPeaks(uri: string | null, seed: string): number[] | null {
  const [peaks, setPeaks] = useState<number[] | null>(uri ? syntheticPeaks(seed, 48) : null);
  useEffect(() => {
    if (!uri) return;
    let alive = true;
    void waveformPeaks(uri, 48)
      .then((p) => alive && p.length && setPeaks(p))
      .catch(() => undefined);
    return () => {
      alive = false;
    };
  }, [uri]);
  return peaks;
}

const styles = StyleSheet.create({
  kfDiamond: { position: 'absolute', bottom: 3, width: 9, height: 9, backgroundColor: '#fff', borderWidth: 1, borderColor: '#000', transform: [{ rotate: '45deg' }] },
  wrap: { flex: 1, backgroundColor: '#0B0B0D', overflow: 'hidden' },
  flex: { flex: 1 },
  tick: { position: 'absolute', top: 0, height: RULER_H, justifyContent: 'center' },
  tickLabel: { color: 'rgba(255,255,255,0.55)', fontSize: 9, fontVariant: ['tabular-nums'], marginLeft: -12 },
  dot: { position: 'absolute', top: RULER_H / 2 - 1, width: 2, height: 2, borderRadius: 1, backgroundColor: 'rgba(255,255,255,0.35)' },
  clip: { flex: 1, borderRadius: 6, overflow: 'hidden', backgroundColor: '#1A1A1D', borderWidth: 1.5, borderColor: 'transparent' },
  clipSelected: { borderColor: '#fff', borderWidth: 2 },
  tiles: { ...StyleSheet.absoluteFillObject, flexDirection: 'row' },
  tile: { flex: 1, height: '100%' },
  clipChips: { position: 'absolute', left: 4, top: 3, flexDirection: 'row', alignItems: 'center', gap: 4 },
  chip: { color: '#fff', fontSize: 9, fontWeight: '700', backgroundColor: 'rgba(0,0,0,0.55)', paddingHorizontal: 4, paddingVertical: 1, borderRadius: 3, overflow: 'hidden' },
  handle: { position: 'absolute', top: 0, bottom: 0, width: HANDLE_W, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center', zIndex: 5 },
  handleL: { left: -HANDLE_W + 2, borderTopLeftRadius: 6, borderBottomLeftRadius: 6 },
  handleR: { right: -HANDLE_W + 2, borderTopRightRadius: 6, borderBottomRightRadius: 6 },
  join: { position: 'absolute', top: MAIN_H / 2 - 11, width: 22, height: 22, borderRadius: 5, alignItems: 'center', justifyContent: 'center', zIndex: 6, elevation: 3 },
  dropMarker: { position: 'absolute', top: -4, bottom: -4, width: 4, borderRadius: 2, backgroundColor: colors.accent, zIndex: 8 },
  ghost: { position: 'absolute', top: -6, height: MAIN_H + 12, borderRadius: 8, borderWidth: 2, borderColor: '#fff', backgroundColor: 'rgba(255,255,255,0.18)', zIndex: 9 },
  addBtn: { position: 'absolute', top: (MAIN_H - 40) / 2, width: 40, height: 40, borderRadius: 8, backgroundColor: '#fff', alignItems: 'center', justifyContent: 'center' },
  layer: { flex: 1, borderRadius: 5, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 6, gap: 4, overflow: 'hidden', borderWidth: 1.5, borderColor: 'transparent' },
  layerSelected: { borderColor: '#fff' },
  layerLifted: { shadowColor: '#000', shadowOpacity: 0.5, shadowRadius: 6, elevation: 6 },
  layerIcon: { opacity: 0.95 },
  layerLabel: { color: '#fff', fontSize: 10.5, fontWeight: '700', flexShrink: 1 },
  lHandle: { position: 'absolute', top: 0, bottom: 0, width: 10, backgroundColor: '#fff', zIndex: 5 },
  wave: { ...StyleSheet.absoluteFillObject, flexDirection: 'row', alignItems: 'center', gap: 1, paddingHorizontal: 2, opacity: 0.35 },
  waveBar: { flex: 1, backgroundColor: '#fff', borderRadius: 1 },
  beat: { position: 'absolute', bottom: 2, width: 3, height: 3, borderRadius: 1.5, backgroundColor: '#fff' },
  muteBtn: { position: 'absolute', left: 6, width: 44, height: 40, borderRadius: 8, backgroundColor: 'rgba(30,30,34,0.92)', alignItems: 'center', justifyContent: 'center', zIndex: 10 },
  muteLabel: { color: '#fff', fontSize: 8.5, fontWeight: '700', marginTop: 1 },
  playhead: { position: 'absolute', top: 0, bottom: 0, width: 2, backgroundColor: '#fff', zIndex: 20 },
  playheadKnob: { position: 'absolute', top: 0, left: -4, width: 10, height: 10, borderRadius: 5, backgroundColor: '#fff' },
});
