/**
 * Minimal, unobtrusive playback chrome: mute · pause/resume · restart · close,
 * Skip, and a per-scene progress bar (tappable to jump between chapters).
 * Sits above the film frame so it never competes with the demonstration itself.
 */
import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';
import { colors, radius, space } from '../../constants/theme';
import { Text } from '../ui/Text';
import { Wordmark } from '../ui/TopBar';
import { useTourClock, useTourTick } from './tourClock';

interface Props {
  muted: boolean;
  onToggleMute: () => void;
  onClose?: () => void;
}

export function TourControls({ muted, onToggleMute, onClose }: Props) {
  const clock = useTourClock();
  useTourTick(6);
  const { width } = useWindowDimensions();

  const { sceneIndex, playing, ended, getLocalMs, scene, scenes, quality, setQuality } = clock;
  const local = getLocalMs();
  const wide = width >= 420;

  return (
    <View style={styles.root} pointerEvents="box-none">
      {/* Row 1 — identity + actions */}
      <View style={styles.row}>
        <View style={styles.brand} pointerEvents="none">
          <Wordmark size={17} />
          {wide ? (
            <Text variant="caption" tone="tertiary" numberOfLines={1} style={styles.chapter}>
              {`${String(sceneIndex + 1).padStart(2, '0')} · ${scene.label}`}
            </Text>
          ) : null}
        </View>

        <View style={styles.actions}>
          {quality !== 'full' ? (
            <Pressable
              onPress={() => setQuality('full')}
              style={styles.skip}
              accessibilityRole="button"
              accessibilityLabel="Play the full film with every chapter"
            >
              <Ionicons name="film-outline" size={12} color={colors.textSecondary} />
              <Text variant="label" tone="secondary">Full film</Text>
            </Pressable>
          ) : (
            <Pressable
              onPress={() => setQuality('lite')}
              style={styles.skip}
              accessibilityRole="button"
              accessibilityLabel="Play the short film"
            >
              <Ionicons name="flash-outline" size={12} color={colors.textSecondary} />
              <Text variant="label" tone="secondary">Short film</Text>
            </Pressable>
          )}

          <Pressable
            onPress={() => clock.skip()}
            style={styles.skip}
            accessibilityRole="button"
            accessibilityLabel="Skip the introduction to the end"
          >
            <Text variant="label" tone="secondary">Skip</Text>
            <Ionicons name="play-forward" size={12} color={colors.textSecondary} />
          </Pressable>

          <Pressable
            onPress={onToggleMute}
            style={styles.iconBtn}
            accessibilityRole="button"
            accessibilityLabel={muted ? 'Unmute narration' : 'Mute narration'}
            accessibilityState={{ selected: !muted }}
          >
            <Ionicons name={muted ? 'volume-mute' : 'volume-high'} size={16} color={muted ? colors.textTertiary : colors.textPrimary} />
          </Pressable>

          <Pressable
            onPress={() => clock.toggle()}
            style={styles.iconBtn}
            accessibilityRole="button"
            accessibilityLabel={playing ? 'Pause the film' : ended ? 'Replay the film' : 'Play the film'}
          >
            <Ionicons name={playing ? 'pause' : ended ? 'refresh' : 'play'} size={16} color={colors.textPrimary} />
          </Pressable>

          <Pressable
            onPress={() => clock.restart()}
            style={styles.iconBtn}
            accessibilityRole="button"
            accessibilityLabel="Restart from the beginning"
          >
            <Ionicons name="play-skip-back" size={16} color={colors.textPrimary} />
          </Pressable>

          {onClose ? (
            <Pressable onPress={onClose} style={styles.iconBtn} accessibilityRole="button" accessibilityLabel="Close the film">
              <Ionicons name="close" size={18} color={colors.textPrimary} />
            </Pressable>
          ) : null}
        </View>
      </View>

      {/* Row 2 — chapter progress */}
      <View
        style={styles.progressRow}
        accessibilityLabel={`Scene ${sceneIndex + 1} of ${scenes.length}: ${scene.label}`}
      >
        {scenes.map((s, i) => {
          const fill = i < sceneIndex ? 1 : i > sceneIndex ? 0 : Math.min(1, Math.max(0, local / s.durationMs));
          // Display-only: the film never requires a manual scene tap to advance.
          return (
            <View key={s.id} style={styles.track} importantForAccessibility="no">
              <View style={[styles.fill, { width: `${fill * 100}%` }]} />
            </View>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    zIndex: 40,
    paddingHorizontal: space.x4,
    paddingTop: space.x3,
    gap: space.x2,
  },
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: space.x3 },
  brand: { flexDirection: 'row', alignItems: 'center', gap: space.x3, flexShrink: 1, opacity: 0.9 },
  chapter: { flexShrink: 1 },
  actions: { flexDirection: 'row', alignItems: 'center', gap: space.x2 },
  iconBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(22,22,26,0.85)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.1)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  skip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    height: 32,
    paddingHorizontal: 12,
    borderRadius: radius.full,
    backgroundColor: 'rgba(22,22,26,0.85)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.12)',
  },
  progressRow: { flexDirection: 'row', gap: 4 },
  track: {
    flex: 1,
    height: 4,
    borderRadius: 2,
    backgroundColor: 'rgba(255,255,255,0.14)',
    overflow: 'hidden',
  },
  fill: { height: '100%', backgroundColor: colors.accent, borderRadius: 2 },
});
