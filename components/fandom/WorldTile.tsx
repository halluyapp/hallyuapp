import { LinearGradient } from 'expo-linear-gradient';
import React from 'react';
import { StyleSheet, View } from 'react-native';
import { colors, radius, space } from '../../constants/theme';
import { Fandom } from '../../lib/fandoms';
import { Tap } from '../ui/Tap';
import { Text } from '../ui/Text';

/**
 * A world tile: understated OLED surface with a subtle tinted wash, flag, name, and catalog count.
 * Recognising your worlds at a glance without harsh neon borders.
 */
export function WorldTile({ world, count, onPress }: { world: Fandom; count: number; onPress: () => void }) {
  return (
    <Tap
      onPress={onPress}
      scaleTo={0.96}
      style={styles.tile}
      accessibilityRole="button"
      accessibilityLabel={`${world.label}, ${count} title${count === 1 ? '' : 's'} on this device`}
    >
      <LinearGradient
        colors={[`${world.tint}26`, `${world.tint}08`, 'transparent']}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={StyleSheet.absoluteFill}
      />
      <View style={styles.topRow}>
        <Text variant="title" accessibilityElementsHidden>
          {world.flag}
        </Text>
        <View style={[styles.accentRule, { backgroundColor: world.tint }]} />
      </View>
      <View style={{ gap: 2 }}>
        <Text variant="label" numberOfLines={1} style={{ color: colors.textPrimary }}>
          {world.label}
        </Text>
        <Text variant="caption" tone="tertiary" numeric numberOfLines={1}>
          {count ? `${count} title${count === 1 ? '' : 's'}` : 'Explore'}
        </Text>
      </View>
    </Tap>
  );
}

const styles = StyleSheet.create({
  tile: {
    width: 140,
    height: 94,
    borderRadius: radius.lg,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255,255,255,0.09)',
    backgroundColor: colors.surface1,
    padding: space.x3,
    justifyContent: 'space-between',
    overflow: 'hidden',
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  accentRule: {
    width: 16,
    height: 2,
    borderRadius: 1,
    opacity: 0.75,
  },
});
