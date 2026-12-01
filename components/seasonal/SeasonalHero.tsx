import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import React, { useEffect, useRef, useState } from 'react';
import { Animated, Easing, LayoutChangeEvent, StyleSheet, View } from 'react-native';
import { colors, radius, space } from '../../constants/theme';
import { useReduceMotion } from '../../lib/hooks';
import { seasonalCountdown, useSeasonal } from '../../lib/seasonal';
import { Text } from '../ui/Text';
import { FairyLights } from './FairyLights';

/**
 * Home's festive hero card. Replaces the old one-line seasonal ribbon while the Christmas /
 * New Year theme is live: fairy lights along the top edge, swinging ornaments, the admin-set
 * title and subtitle, and a live countdown pill (days to Christmas, then days to the New Year).
 */
export function SeasonalHero() {
  const { themeKey, banner, previewing } = useSeasonal();
  const [width, setWidth] = useState(0);
  const [now, setNow] = useState(() => new Date());

  // The countdown only needs to tick over at midnight; checking each minute is plenty.
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 60_000);
    return () => clearInterval(t);
  }, []);

  if (!themeKey || !banner) return null;
  const newYear = themeKey === 'newyear';
  const cd = seasonalCountdown(now);
  const pill =
    cd.phase === 'before-christmas'
      ? cd.days === 1
        ? '1 day to Christmas'
        : `${cd.days} days to Christmas`
      : cd.phase === 'christmas'
        ? 'Merry Christmas!'
        : cd.phase === 'before-newyear'
          ? cd.days === 1
            ? `1 day to ${cd.year}`
            : `${cd.days} days to ${cd.year}`
          : `Happy ${cd.year}!`;

  const gradient: [string, string, string] = newYear
    ? ['rgba(234,179,8,0.28)', 'rgba(120,53,15,0.22)', 'rgba(0,0,0,0)']
    : ['rgba(21,128,61,0.34)', 'rgba(127,29,29,0.28)', 'rgba(0,0,0,0)'];

  return (
    <View
      style={styles.wrap}
      onLayout={(e: LayoutChangeEvent) => setWidth(Math.round(e.nativeEvent.layout.width))}
      accessible
      accessibilityRole="summary"
      accessibilityLabel={`${banner.title}. ${banner.sub}. ${pill}`}
    >
      <LinearGradient colors={gradient} start={{ x: 0, y: 0 }} end={{ x: 1, y: 1 }} style={StyleSheet.absoluteFill} />
      <View style={styles.lights}>
        <FairyLights width={Math.max(0, width - 16)} bulbs={Math.max(8, Math.round(width / 30))} />
      </View>
      <View style={styles.ornaments} pointerEvents="none">
        <Ornament color={newYear ? '#FACC15' : '#EF4444'} length={26} delay={0} />
        <Ornament color={newYear ? '#F5F5F7' : '#FACC15'} length={40} delay={300} />
        <Ornament color={newYear ? '#EAB308' : '#22C55E'} length={18} delay={650} />
      </View>
      <View style={styles.body}>
        <View style={styles.iconOrb}>
          <Ionicons name={newYear ? 'sparkles' : 'gift'} size={22} color={colors.accentText} />
        </View>
        <View style={{ flex: 1, gap: 2 }}>
          <Text variant="title" numberOfLines={2}>
            {banner.title}
          </Text>
          {banner.sub ? (
            <Text variant="caption" tone="secondary" numberOfLines={2}>
              {banner.sub}
            </Text>
          ) : null}
          <View style={styles.pillRow}>
            <View style={styles.pill}>
              <Ionicons name={newYear ? 'time-outline' : 'snow-outline'} size={12} color={colors.accentText} />
              <Text variant="label" style={{ color: colors.accentText }}>
                {pill}
              </Text>
            </View>
            {previewing ? (
              <View style={[styles.pill, { backgroundColor: 'rgba(255,255,255,0.06)' }]}>
                <Text variant="label" tone="secondary">
                  Admin preview
                </Text>
              </View>
            ) : null}
          </View>
        </View>
      </View>
    </View>
  );
}

/** A bauble hanging from a thread, swinging gently. */
function Ornament({ color, length, delay }: { color: string; length: number; delay: number }) {
  const reduce = useReduceMotion();
  const swing = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (reduce) return;
    const loop = Animated.loop(
      Animated.sequence([
        Animated.delay(delay),
        Animated.timing(swing, { toValue: 1, duration: 1600, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
        Animated.timing(swing, { toValue: -1, duration: 1600, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
        Animated.timing(swing, { toValue: 0, duration: 800, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [delay, reduce, swing]);
  const rotate = swing.interpolate({ inputRange: [-1, 1], outputRange: ['-9deg', '9deg'] });
  // rotate around the top of the thread: shift down, rotate, shift back up
  const half = (length + 14) / 2;
  return (
    <Animated.View style={{ alignItems: 'center', transform: [{ translateY: -half }, { rotate }, { translateY: half }] }}>
      <View style={{ width: 1, height: length, backgroundColor: 'rgba(255,255,255,0.25)' }} />
      <View style={{ width: 4, height: 3, backgroundColor: '#D4D4D8', borderRadius: 1 }} />
      <View style={{ width: 14, height: 14, borderRadius: 7, backgroundColor: color }}>
        <View style={{ position: 'absolute', left: 3, top: 3, width: 4, height: 4, borderRadius: 2, backgroundColor: 'rgba(255,255,255,0.55)' }} />
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    marginHorizontal: space.x4,
    marginTop: space.x2,
    marginBottom: space.x1,
    borderRadius: radius.lg,
    overflow: 'hidden',
    backgroundColor: colors.surface1,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
    minHeight: 120,
  },
  lights: { paddingHorizontal: 8, paddingTop: 2 },
  ornaments: { position: 'absolute', right: 18, top: 0, flexDirection: 'row', gap: 12, alignItems: 'flex-start' },
  body: { flexDirection: 'row', gap: space.x3, paddingHorizontal: space.x4, paddingBottom: space.x4, paddingTop: space.x2, paddingRight: 96 },
  iconOrb: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.accentSoft,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
  },
  pillRow: { flexDirection: 'row', gap: space.x2, marginTop: space.x2, flexWrap: 'wrap' },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: radius.full,
    backgroundColor: colors.accentSoft,
  },
});
