import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { PanResponder, Pressable, ScrollView, StyleSheet, View, type LayoutChangeEvent, type StyleProp, type ViewStyle } from 'react-native';
import { colors, radius, space } from '../../constants/theme';
import { useSeasonal } from '../../lib/seasonal';
import { clipThumb, clipThumbPlan } from '../../lib/studio/thumbs';
import { syntheticPeaks, waveformPeaks } from '../../lib/studio/waveform';
import { formatDuration, type AudioTrackModel, type OverlayModel, type StudioProject, type Timeline as TimelineModel } from '../../lib/studio/project';
import { Text } from '../ui/Text';

interface Props {
  project: StudioProject;
  timeline: TimelineModel;
  timeMs: number;
  selectedClipId?: string | null;
  selectedOverlayId?: string | null;
  onSelectClip: (id: string | null) => void;
  onSelectOverlay?: (id: string | null) => void;
  onSelectTransition?: (clipId: string) => void;
  onSeek: (ms: number) => void;
  onTrimStart?: () => void;
  onTrim?: (clipId: string, edge: 'in' | 'out', valueMs: number) => void;
  onReorderClip?: (clipId: string, dir: -1 | 1) => void;
  onDuplicateClip?: (clipId: string) => void;
  onRippleDeleteClip?: (clipId: string) => void;
  onToggleTrack?: (track: 'video' | 'overlay' | 'audio', mode: 'lock' | 'mute' | 'hide') => void;
  style?: StyleProp<ViewStyle>;
}

const RULER_H = 22;
const LANE_H = 74;
const OST_LANE_H = 30;
const OVERLAY_LANE_H = 26;
const HANDLE_W = 12;

const RULER_STEPS = [100, 250, 500, 1000, 2000, 5000, 10_000, 15_000, 30_000, 60_000, 120_000];

/**
 * Multi-track Studio Timeline:
 * - Zoom controls (0.5×–4× + Fit)
 * - Track Lock / Mute / Hide controls
 * - Ruler + Playhead
 * - Windowed filmstrip clips with trim handles, reverse/ramp/missing indicators, transition joins & quick clip bar
 * - Audio waveform lanes (Music with beat markers, Voice, SFX)
 * - Interactive Overlay / Caption / PiP / Shape lane
 */
export function Timeline({
  project,
  timeline,
  timeMs,
  selectedClipId,
  selectedOverlayId,
  onSelectClip,
  onSelectOverlay,
  onSelectTransition,
  onSeek,
  onTrimStart,
  onTrim,
  onReorderClip,
  onDuplicateClip,
  onRippleDeleteClip,
  onToggleTrack,
  style,
}: Props) {
  useSeasonal();
  const [width, setWidth] = useState(0);
  const [zoom, setZoom] = useState(1);
  const [scrollX, setScrollX] = useState(0);

  const total = Math.max(1, timeline.totalMs);
  const basePx = useMemo(() => Math.max(0.015, Math.min(0.14, 58_000 / total)), [total]);
  const px = basePx * zoom;
  const contentW = Math.max(width, Math.ceil(total * px) + 40);

  const selected = project.clips.find((c) => c.id === selectedClipId) ?? null;
  const selectedIdx = selected ? project.clips.findIndex((c) => c.id === selected.id) : -1;
  const videoLocked = Boolean(project.tracks?.lockedTracks?.includes('video'));
  const videoMuted = Boolean(project.tracks?.mutedTracks?.includes('video'));
  const overlayLocked = Boolean(project.tracks?.lockedTracks?.includes('overlay'));
  const overlayHidden = Boolean(project.tracks?.hiddenTracks?.includes('overlay'));
  const audioMuted = Boolean(project.tracks?.mutedTracks?.includes('audio'));

  const musicTracks = project.audio.filter((a) => a.kind === 'music');
  const voiceAndSfx = project.audio.filter((a) => a.kind !== 'music');
  const overlays = project.overlays;

  const onLayout = (e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width);
  const seekFrom = (x: number) => onSeek(Math.max(0, Math.min(total, x / px)));

  const selectedRef = useRef<{ id: string; inMs: number; outMs: number; sourceDurationMs: number } | null>(null);
  selectedRef.current = selected && !videoLocked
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
  while (total / sub > 320) sub *= 2;
  const ticks: number[] = [];
  for (let t = 0; t <= total; t += sub) ticks.push(Math.round(t));

  // Virtualize thumbnails beyond visible viewport +/- 320px buffer for low-RAM devices
  const viewLeft = Math.max(0, scrollX - 320);
  const viewRight = scrollX + Math.max(width, 400) + 320;

  return (
    <View style={[styles.root, style]} onLayout={onLayout}>
      {/* Track controls & Zoom bar */}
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
          <Pressable
            onPress={() => setZoom((z) => Math.max(0.5, Number((z - 0.5).toFixed(1))))}
            style={styles.miniBtn}
            accessibilityLabel="Zoom out timeline"
          >
            <Ionicons name="remove" size={12} color={colors.textSecondary} />
          </Pressable>
          <Pressable onPress={() => setZoom(1)} style={styles.miniBtn} accessibilityLabel="Reset timeline zoom">
            <Text variant="caption" style={styles.miniTxt}>{zoom === 1 ? 'Fit' : `${zoom}×`}</Text>
          </Pressable>
          <Pressable
            onPress={() => setZoom((z) => Math.min(4, Number((z + 0.5).toFixed(1))))}
            style={styles.miniBtn}
            accessibilityLabel="Zoom in timeline"
          >
            <Ionicons name="add" size={12} color={colors.textSecondary} />
          </Pressable>
        </View>
      </View>

      {/* Selected clip quick action bar */}
      {selected ? (
        <View style={styles.clipActions}>
          <Text variant="caption" tone="secondary" style={{ fontWeight: '700' }}>
            Clip {selectedIdx + 1} · {formatDuration(selected.outMs - selected.inMs)}
          </Text>
          <View style={styles.barGroup}>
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
          </View>
        </View>
      ) : null}

      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        scrollEventThrottle={32}
        onScroll={(e) => setScrollX(e.nativeEvent.contentOffset.x)}
        contentContainerStyle={{ width: contentW }}
      >
        <View style={{ width: contentW }}>
          {/* Ruler */}
          <Pressable
            onPress={(e) => seekFrom(e.nativeEvent.locationX)}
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
                seekFrom(e.nativeEvent.locationX);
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

          {/* OST music lanes */}
          {musicTracks.map((m) => (
            <AudioLane key={m.id} track={m} px={px} total={total} tone="ost" muted={audioMuted || Boolean(m.muted)} />
          ))}

          {/* Voice & SFX lanes */}
          {voiceAndSfx.map((v) => (
            <AudioLane key={v.id} track={v} px={px} total={total} tone={v.kind === 'sfx' ? 'sfx' : 'voice'} muted={audioMuted || Boolean(v.muted)} />
          ))}

          {/* Interactive overlay / caption / shape / PiP lane */}
          {overlays.length && !overlayHidden ? (
            <View style={[styles.subLane, { height: OVERLAY_LANE_H }]}>
              {overlays.map((o) => {
                const isSel = o.id === selectedOverlayId;
                return (
                  <Pressable
                    key={o.id}
                    onPress={() => {
                      if (overlayLocked) return;
                      onSelectOverlay?.(o.id);
                      onSeek(o.startMs);
                    }}
                    style={[
                      styles.overlayChip,
                      {
                        left: o.startMs * px,
                        width: Math.max(26, (o.endMs - o.startMs) * px),
                        backgroundColor: overlayBg(o),
                      },
                      isSel && { borderWidth: 2, borderColor: colors.accent },
                      o.hidden && { opacity: 0.45 },
                    ]}
                    accessibilityRole="button"
                    accessibilityLabel={`Select ${o.kind} overlay ${o.text ?? o.emoji ?? ''}`}
                  >
                    <Ionicons name={overlayIcon(o)} size={11} color="#1A1208" />
                    <Text numberOfLines={1} style={styles.overlayTxt}>
                      {o.text || o.emoji || o.kind}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          ) : null}

          {/* Playhead */}
          <View pointerEvents="none" style={[styles.playhead, { left: timeMs * px, backgroundColor: colors.accent, shadowColor: colors.accent }]} />
        </View>
      </ScrollView>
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
}: {
  track: AudioTrackModel;
  px: number;
  total: number;
  tone: 'ost' | 'voice' | 'sfx';
  muted: boolean;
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
  const width = Math.max(56, Math.min(track.durationMs, total - track.startMs) * px);
  const stripStyle = tone === 'ost' ? styles.ostStrip : tone === 'sfx' ? styles.sfxStrip : styles.voiceStrip;
  const pillStyle = tone === 'ost' ? styles.ostPill : tone === 'sfx' ? styles.sfxPill : styles.voicePill;
  const icon = tone === 'ost' ? 'musical-notes' : tone === 'sfx' ? 'flash' : 'mic';
  const tag = tone === 'ost' ? 'OST' : tone === 'sfx' ? 'SFX' : 'VO';

  return (
    <View style={[styles.subLane, { height: OST_LANE_H }]} pointerEvents="none">
      <View style={[styles.audioStrip, stripStyle, { left, width }, muted && { opacity: 0.4 }]}>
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
        {/* Beat markers */}
        {track.beatMarkersMs?.map((b, idx) => {
          const bx = b * px;
          if (bx < 0 || bx > width) return null;
          return <View key={`${b}-${idx}`} style={[styles.beatDot, { left: bx }]} />;
        })}
      </View>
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
    position: 'absolute',
    top: 0,
    bottom: 0,
    borderRadius: radius.xs,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 5,
    gap: 4,
    overflow: 'hidden',
  },
  overlayTxt: { color: '#1A1208', fontSize: 10, fontWeight: '700', flexShrink: 1 },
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
  },
});
