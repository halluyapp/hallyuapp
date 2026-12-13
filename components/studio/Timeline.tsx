import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { PanResponder, Pressable, ScrollView, StyleSheet, View, type LayoutChangeEvent, type StyleProp, type ViewStyle } from 'react-native';
import { colors, radius, space } from '../../constants/theme';
import { clipThumb, clipThumbPlan } from '../../lib/studio/thumbs';
import { syntheticPeaks, waveformPeaks } from '../../lib/studio/waveform';
import { formatDuration, type StudioProject, type Timeline as TimelineModel } from '../../lib/studio/project';
import { Text } from '../ui/Text';

interface Props {
  project: StudioProject;
  timeline: TimelineModel;
  timeMs: number;
  selectedClipId?: string | null;
  onSelectClip: (id: string | null) => void;
  onSeek: (ms: number) => void;
  /** Called once when a trim drag begins (snapshot for undo). */
  onTrimStart?: () => void;
  /** Live trim: absolute new in/out ms for the clip. */
  onTrim?: (clipId: string, edge: 'in' | 'out', valueMs: number) => void;
  style?: StyleProp<ViewStyle>;
}

const RULER_H = 24;
const LANE_H = 74;
const OST_LANE_H = 30;
const VOICE_LANE_H = 26;
const OVERLAY_LANE_H = 24;
const HANDLE_W = 12;

const RULER_STEPS = [100, 250, 500, 1000, 2000, 5000, 10_000, 15_000, 30_000, 60_000, 120_000];

/**
 * The design's timeline: tick ruler, real filmstrip clips with red trim handles on
 * the selection, a waveform OST strip, an amber overlay lane, and a playhead that
 * crosses every lane. Tap to seek, tap a clip to select, drag its handles to trim.
 */
export function Timeline({ project, timeline, timeMs, selectedClipId, onSelectClip, onSeek, onTrimStart, onTrim, style }: Props) {
  const [width, setWidth] = useState(0);
  const total = Math.max(1, timeline.totalMs);
  const px = useMemo(() => Math.min(0.12, 60_000 / total), [total]);
  const contentW = Math.max(width, Math.ceil(total * px) + 32);

  const selected = project.clips.find((c) => c.id === selectedClipId) ?? null;
  const music = project.audio.find((a) => a.kind === 'music');
  const voices = project.audio.filter((a) => a.kind === 'voice');
  const overlays = project.overlays;

  const onLayout = (e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width);
  const seekFrom = (x: number) => onSeek(Math.max(0, Math.min(total, x / px)));

  // ── trim handles (drag) ────────────────────────────────────────────────
  // Two stable responders (left/right) read the selected clip through refs so a
  // project re-render mid-drag never tears the gesture down. Undo snapshots once
  // at gesture start; live values are start + dx so updates don't double-count.
  const selectedRef = useRef<{ id: string; inMs: number; outMs: number; sourceDurationMs: number } | null>(null);
  selectedRef.current = selected
    ? { id: selected.id, inMs: selected.inMs, outMs: selected.outMs, sourceDurationMs: selected.sourceDurationMs }
    : null;
  const pxRef = useRef(px);
  pxRef.current = px;
  const trimCb = useRef(onTrim);
  trimCb.current = onTrim;
  const trimStartCb = useRef(onTrimStart);
  trimStartCb.current = onTrimStart;

  const makeHandlePan = (edge: 'in' | 'out') => {
    let startVal = 0;
    return PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderGrant: () => {
        const sel = selectedRef.current;
        if (!sel) return;
        startVal = edge === 'in' ? sel.inMs : sel.outMs;
        trimStartCb.current?.();
      },
      onPanResponderMove: (_, g) => {
        const sel = selectedRef.current;
        if (!sel) return;
        const raw = startVal + g.dx / pxRef.current;
        const value =
          edge === 'in'
            ? Math.max(0, Math.min(sel.outMs - 200, raw))
            : Math.min(sel.sourceDurationMs, Math.max(sel.inMs + 200, raw));
        trimCb.current?.(sel.id, edge, Math.round(value));
      },
    });
  };
  const leftPan = useMemo(() => makeHandlePan('in'), []);
  const rightPan = useMemo(() => makeHandlePan('out'), []);

  const rulerStep = RULER_STEPS.find((s) => s * px >= 52) ?? 120_000;
  let sub = rulerStep / 5;
  while (total / sub > 360) sub *= 2;
  const ticks: number[] = [];
  for (let t = 0; t <= total; t += sub) ticks.push(Math.round(t));

  return (
    <View style={[styles.root, style]} onLayout={onLayout}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ width: contentW }}>
        <View style={{ width: contentW }}>
          {/* Ruler */}
          <View style={styles.ruler}>
            {ticks.map((t, i) => {
              const major = Math.round(t % rulerStep) === 0;
              return (
                <View key={t} pointerEvents="none" style={[styles.tick, { left: t * px }, major && styles.tickMajor]}>
                  {major ? (
                    <Text style={styles.tickLabel}>{formatDuration(t)}</Text>
                  ) : null}
                </View>
              );
            })}
          </View>

          {/* Filmstrip lane */}
          <Pressable
            style={styles.lane}
            onPress={(e) => {
              onSelectClip(null);
              seekFrom(e.nativeEvent.locationX);
            }}
            accessibilityRole="button"
            accessibilityLabel="Timeline — tap to move the playhead"
          >
            {timeline.windows.map((w) => {
              const left = w.startMs * px;
              const wWidth = Math.max(44, w.durationMs * px);
              const thumbs = clipThumbPlan(w.clip.uri, w.clip.inMs, w.clip.outMs);
              return (
                <Pressable
                  key={w.clip.id}
                  onPress={() => onSelectClip(selected ? null : w.clip.id)}
                  style={[styles.tile, { left, width: wWidth }, selected && styles.tileSelected]}
                  accessibilityRole="button"
                  accessibilityLabel={`Clip ${w.index + 1}, ${formatDuration(w.durationMs)}${w.clip.speed !== 1 ? `, ${w.clip.speed}×` : ''}`}
                >
                  <View style={styles.strip}>
                    {thumbs.map((at, i) => (
                      <Thumb key={`${w.clip.id}-${i}`} uri={w.clip.uri} atMs={at} />
                    ))}
                  </View>
                  {w.clip.speed !== 1 ? (
                    <View style={styles.speedBadge}>
                      <Text style={styles.badgeText}>{w.clip.speed}×</Text>
                    </View>
                  ) : null}
                  {selected ? (
                    <>
                      <View
                        {...leftPan.panHandlers}
                        style={[styles.handle, styles.handleLeft]}
                        accessibilityRole="adjustable"
                        accessibilityLabel="Trim clip start"
                      >
                        <View style={styles.grip} />
                        <View style={[styles.grip, { marginTop: 3 }]} />
                        <View style={[styles.grip, { marginTop: 3 }]} />
                      </View>
                      <View
                        {...rightPan.panHandlers}
                        style={[styles.handle, styles.handleRight]}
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
              );
            })}
          </Pressable>

          {/* OST waveform lane */}
          {music ? <AudioLane track={music} px={px} total={total} tone="ost" /> : null}

          {/* Voice lanes */}
          {voices.map((v) => (
            <AudioLane key={v.id} track={v} px={px} total={total} tone="voice" />
          ))}

          {/* Overlay lane */}
          {overlays.length ? (
            <View style={styles.subLane} pointerEvents="none">
              {overlays.map((o) => (
                <View
                  key={o.id}
                  style={[
                    styles.overlayChip,
                    { left: o.startMs * px, width: Math.max(18, (o.endMs - o.startMs) * px) },
                  ]}
                >
                  <Ionicons name={o.kind === 'text' ? 'text' : 'happy-outline'} size={11} color="#1A1208" />
                </View>
              ))}
            </View>
          ) : null}

          {/* Playhead */}
          <View pointerEvents="none" style={[styles.playhead, { left: timeMs * px }]} />
        </View>
      </ScrollView>
    </View>
  );
}

function Thumb({ uri, atMs }: { uri: string; atMs: number }) {
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    let alive = true;
    clipThumb(uri, atMs).then((v) => {
      if (alive) setSrc(v);
    });
    return () => {
      alive = false;
    };
  }, [uri, atMs]);
  if (!src) return <View style={styles.thumbFallback} />;
  return <Image source={{ uri: src }} style={styles.thumb} contentFit="cover" />;
}

function AudioLane({
  track,
  px,
  total,
  tone,
}: {
  track: { id: string; label: string; startMs: number; durationMs: number; uri: string; kind: string };
  px: number;
  total: number;
  tone: 'ost' | 'voice';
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
  const left = track.startMs * px;
  const width = Math.max(60, Math.min(track.durationMs, total - track.startMs) * px);
  const isOst = tone === 'ost';

  return (
    <View style={[styles.subLane, { height: OST_LANE_H }]} pointerEvents="none">
      <View style={[styles.audioStrip, isOst ? styles.ostStrip : styles.voiceStrip, { left, width }]}>
        <View style={[styles.audioPill, isOst ? styles.ostPill : styles.voicePill]}>
          <Ionicons name={isOst ? 'musical-notes' : 'mic'} size={11} color="#fff" />
          <Text style={styles.audioPillText}>{isOst ? 'OST' : 'VO'}</Text>
        </View>
        <View style={styles.waveRow}>
          {bars.map((v, i) => (
            <View
              key={i}
              style={[
                styles.waveBar,
                {
                  height: Math.max(3, v * (OST_LANE_H - 12)),
                  backgroundColor: isOst ? 'rgba(255,255,255,0.92)' : 'rgba(255,255,255,0.75)',
                },
              ]}
            />
          ))}
        </View>
      </View>
    </View>
  );
}
 
const styles = StyleSheet.create({
  root: {
    backgroundColor: colors.surface1,
    borderTopWidth: 1,
    borderColor: colors.borderSubtle,
    paddingVertical: space.x2,
  },
  ruler: { height: RULER_H, position: 'relative', marginHorizontal: space.x3 },
  tick: { position: 'absolute', bottom: 0, width: 1, height: 6, backgroundColor: colors.textTertiary },
  tickMajor: { height: 12, backgroundColor: colors.textSecondary },
  tickLabel: { position: 'absolute', top: -14, left: 4, color: colors.textTertiary, fontSize: 10, fontVariant: ['tabular-nums'] },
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
  strip: { flex: 1, flexDirection: 'row', borderRadius: radius.xs, overflow: 'hidden' },
  thumb: { flex: 1, height: '100%' },
  thumbFallback: { flex: 1, backgroundColor: colors.surface3 },
  speedBadge: {
    position: 'absolute',
    top: 3,
    left: 3,
    backgroundColor: 'rgba(10,10,12,0.72)',
    borderRadius: radius.xs,
    paddingHorizontal: 4,
    paddingVertical: 1,
  },
  badgeText: { color: '#fff', fontSize: 9, fontWeight: '700' },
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
  subLane: { position: 'relative', marginHorizontal: space.x3, marginTop: 5 },
  audioStrip: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    borderRadius: radius.full,
    flexDirection: 'row',
    alignItems: 'center',
    overflow: 'hidden',
    paddingLeft: 4,
    gap: 6,
  },
  ostStrip: { backgroundColor: 'rgba(225,29,72,0.85)' },
  voiceStrip: { backgroundColor: 'rgba(80,110,160,0.85)' },
  ostPill: { backgroundColor: '#B01038' },
  voicePill: { backgroundColor: '#3A5A8C' },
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
  overlayChip: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    borderRadius: radius.xs,
    backgroundColor: '#C89B52',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  playhead: {
    position: 'absolute',
    top: 2,
    bottom: 2,
    width: 2,
    backgroundColor: colors.accent,
    borderRadius: 1,
    shadowColor: colors.accent,
    shadowOpacity: 0.9,
    shadowRadius: 4,
    elevation: 6,
  },
});
