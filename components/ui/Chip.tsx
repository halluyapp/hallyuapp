import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import { StyleProp, StyleSheet, View, ViewStyle } from 'react-native';
import { colors, radius, space } from '../../constants/theme';
import { Tap } from './Tap';
import { Text } from './Text';

interface ChipProps {
  label: string;
  selected?: boolean;
  onPress?: () => void;
  icon?: keyof typeof Ionicons.glyphMap;
  size?: 'sm' | 'md';
  tone?: 'default' | 'accent' | 'warm' | 'live';
  style?: StyleProp<ViewStyle>;
  accessibilityLabel?: string;
}

/** Filter / selection chip. Selected = solid crimson fill + white label (spec 3.3); never a gradient. */
export function Chip({ label, selected, onPress, icon, size = 'md', tone = 'default', style, accessibilityLabel }: ChipProps) {
  const h = size === 'sm' ? 28 : 36;
  // Selected reads as solid white with black ink (the calmest "on" state on true black);
  // the brand accent stays reserved for explicit accent chips and primary actions.
  const isAccent = tone === 'accent' && !selected;
  const bg = selected ? colors.textPrimary : isAccent ? colors.accent : tone === 'warm' ? colors.warmSoft : tone === 'live' ? colors.glass : colors.surface1;
  const fg = selected ? '#000000' : isAccent ? colors.onAccent : tone === 'warm' ? colors.warm : colors.textPrimary;
  const border = selected || isAccent ? 'transparent' : tone === 'warm' ? 'rgba(242,184,75,0.22)' : colors.borderSubtle;
  const body = (
    <View style={[styles.chip, { height: h, paddingHorizontal: size === 'sm' ? 11 : 15, backgroundColor: bg, borderColor: border }, style]}>
      {tone === 'live' ? <View style={styles.dot} /> : null}
      {icon ? <Ionicons name={icon} size={size === 'sm' ? 12 : 14} color={fg} style={{ marginRight: 6 }} /> : null}
      <Text variant={size === 'sm' ? 'caption' : 'label'} style={{ color: fg }} numberOfLines={1}>
        {label}
      </Text>
    </View>
  );
  if (!onPress) return body;
  return (
    <Tap onPress={onPress} accessibilityRole="button" accessibilityState={{ selected: !!selected }} accessibilityLabel={accessibilityLabel ?? label} hitSlop={{ top: size === 'sm' ? 10 : 6, bottom: size === 'sm' ? 10 : 6, left: 2, right: 2 }}>
      {body}
    </Tap>
  );
}

export function ChipRow({ children, style }: { children: React.ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[styles.row, style]}>{children}</View>;
}

const styles = StyleSheet.create({
  chip: { flexDirection: 'row', alignItems: 'center', borderRadius: radius.full, borderWidth: StyleSheet.hairlineWidth, borderColor: 'transparent' },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: space.x2 },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: colors.live, marginRight: 8 },
});
