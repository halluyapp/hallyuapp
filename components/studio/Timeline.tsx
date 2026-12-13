import { Ionicons } from '@expo/vector-icons';
import React, { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View, type LayoutChangeEvent, type StyleProp, type ViewStyle } from 'react-native';
import { colors, radius, space } from '../../constants/theme';
import { Text } from '../ui/Text';
import { formatDuration, type StudioProject, type Timeline as TimelineModel } from '../../lib/studio/project';

interface Props {
  project: StudioProject;
  timeline: TimelineModel;
  timeMs: number;
  selectedClipId?: string | null;
  onSelectClip: (id: string | null) => void;
  onSeek: (ms: number) => void;
  style?: StyleProp<ViewStyle>;
}

const LANE_H = 52;
const SUB_LANE_H = 22;

/**
 * The timeline: main clip lane with the playhead, plus overlay and audio lanes.
 * Tap a clip to select it (the inspector edits the selection); tap anywhere on the
 * lane to move the playhead. Scale auto-adapts so even a very long cut stays scrollable.
 */
export function Timeline({ project, timeline, timeMs, selectedClipId, onSelectClip, onSeek, style }: Props) {
  const [width, setWidth] = useState(0);
  const total = Math.max(1, timeline.totalMs);
  const px = Math.min(0.12, 60_000 / total);
  const contentW = Math.max(width, Math.ceil(total * px) + 48);

  const onLayout = (e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width);

  const seekFromEvent = (locationX: number) => {
    onSeek(Math.max(0, Math.min(total, locationX / px)));
  };

  return (
    <View style={[styles.root, style]} onLayout={onLayout}>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ width: contentW }}>
        <View style={{ width: contentW }}>
          {/* Main lane */}
          <Pressable
            style={styles.mainLane}
            onPress={(e) => seekFromEvent(e.nativeEvent.locationX)}
            accessibilityRole="button"
            accessibilityLabel="Timeline — tap to move the playhead"
          >
            {timeline.windows.map((w) => {
              const left = w.startMs * px;
              const wWidth = Math.max(34, w.durationMs * px);
              const selected = w.clip.id === selectedClipId;
              return (
                <Pressable
                  key={w.clip.id}
                  onPress={() => onSelectClip(selected ? null : w.clip.id)}
                  style={[
                    styles.clipTile,
                    { left, width: wWidth },
                    selected && styles.clipTileSelected,
                    w.clip.still && styles.clipTileStill,
                  ]}
                  accessibilityRole="button"
                  accessibilityLabel={`Clip ${w.index + 1}, ${formatDuration(w.durationMs)}${w.clip.speed !== 1 ? `, ${w.clip.speed}× speed` : ''}`}
                >
                  <Text numberOfLines={1} style={styles.clipLabel}>
                    {w.index + 1}
                    {w.clip.speed !== 1 ? ` · ${w.clip.speed}×` : ''}
                  </Text>
                  {w.clip.filterId !== 'none' ? <View style={styles.filterDot} /> : null}
                  {w.clip.effects.length ? <Ionicons name="sparkles" size={10} color={colors.warm} style={styles.effectGlyph} /> : null}
                </Pressable>
              );
            })}
            {/* transition markers between clips */}
            {timeline.windows.map((w) => {
              if (!w.clip.transitionOut || w.clip.transitionOut.durationMs <= 0) return null;
              const next = timeline.windows[w.index + 1];
              if (!next) return null;
              const mid = (next.startMs + Math.min(w.durationMs, next.durationMs) / 2) * px;
              return (
                <View key={`t-${w.clip.id}`} pointerEvents="none" style={[styles.transMark, { left: mid }]}>
                  <Ionicons name="swap-horizontal" size={11} color={colors.accent} />
                </View>
              );
            })}
          </Pressable>

          {/* Overlay lane */}
          <View style={styles.subLane}>
            {project.overlays.map((o) => (
              <View
                key={o.id}
                style={[
                  styles.overlayChip,
                  {
                    left: o.startMs * px,
                    width: Math.max(20, (o.endMs - o.startMs) * px),
                  },
                ]}
                accessibilityLabel={`${o.kind} overlay`}
              >
                <Ionicons name={o.kind === 'text' ? 'text' : 'happy-outline'} size={10} color={colors.onAccent} />
              </View>
            ))}
          </View>

          {/* Audio lane */}
          <View style={styles.subLane}>
            {project.audio.map((a) => (
              <View
                key={a.id}
                style={[
                  styles.audioChip,
                  { left: a.startMs * px, width: Math.max(20, a.durationMs * px) },
                ]}
                accessibilityLabel={`${a.kind} track: ${a.label}`}
              >
                <Ionicons name={a.kind === 'voice' ? 'mic-outline' : 'musical-notes-outline'} size={10} color={colors.onAccent} />
              </View>
            ))}
          </View>

          {/* Playhead */}
          <View pointerEvents="none" style={[styles.playhead, { left: space.x3 + timeMs * px }]} />
        </View>
      </ScrollView>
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
  mainLane: {
    height: LANE_H,
    marginHorizontal: space.x3,
    backgroundColor: colors.surface2,
    borderRadius: radius.sm,
    overflow: 'visible',
  },
  clipTile: {
    position: 'absolute',
    top: 4,
    bottom: 4,
    borderRadius: radius.xs,
    backgroundColor: colors.surface3,
    borderWidth: 1.5,
    borderColor: colors.borderSubtle,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  clipTileSelected: {
    borderColor: colors.accent,
    backgroundColor: 'rgba(225,29,72,0.14)',
  },
  clipTileStill: {
    borderStyle: 'dashed',
  },
  clipLabel: {
    color: colors.textPrimary,
    fontSize: 11,
    fontWeight: '700',
  },
  filterDot: {
    position: 'absolute',
    top: 4,
    right: 4,
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: colors.accent,
  },
  effectGlyph: { position: 'absolute', bottom: 3, right: 3 },
  transMark: {
    position: 'absolute',
    top: LANE_H / 2 - 9,
    width: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: colors.canvas,
    borderWidth: 1,
    borderColor: colors.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  subLane: {
    height: SUB_LANE_H,
    marginHorizontal: space.x3,
    marginTop: 4,
    position: 'relative',
  },
  overlayChip: {
    position: 'absolute',
    top: 2,
    bottom: 2,
    borderRadius: radius.xs,
    backgroundColor: colors.accentSoft,
    borderWidth: 1,
    borderColor: 'rgba(225,29,72,0.5)',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  audioChip: {
    position: 'absolute',
    top: 2,
    bottom: 2,
    borderRadius: radius.xs,
    backgroundColor: 'rgba(52,199,238,0.16)',
    borderWidth: 1,
    borderColor: 'rgba(52,199,238,0.5)',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  playhead: {
    position: 'absolute',
    top: -4,
    bottom: -4,
    width: 2,
    backgroundColor: colors.accent,
    borderRadius: 1,
    shadowColor: colors.accent,
    shadowOpacity: 0.8,
    shadowRadius: 4,
    elevation: 4,
  },
});
