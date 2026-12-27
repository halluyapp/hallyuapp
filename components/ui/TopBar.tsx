import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import React, { useEffect, useRef } from 'react';
import { Animated, Easing, Pressable, StyleProp, StyleSheet, View, ViewStyle } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, radius, sizes, space } from '../../constants/theme';
import { IconButton } from './IconButton';
import { Text } from './Text';
import { SantaHat } from '../seasonal/SantaHat';
import { useSeasonal } from '../../lib/seasonal';
import { useReduceMotion } from '../../lib/hooks';
import { curves, springs } from '../../lib/motion';

interface TopBarProps {
  title?: string;
  subtitle?: string;
  /** 'stack' shows a back chevron; 'modal' shows a close; 'root' nothing */
  mode?: 'stack' | 'modal' | 'root';
  onBack?: () => void;
  right?: React.ReactNode;
  left?: React.ReactNode;
  transparent?: boolean; // over media (hero)
  center?: React.ReactNode; // custom center (e.g. wordmark)
  style?: StyleProp<ViewStyle>;
  large?: boolean; // titleLarge
  safeTop?: boolean;
  /** collapsing-hero support: the bar background fades in and the title rises in as the hero scrolls away */
  backgroundOpacity?: Animated.Value | Animated.AnimatedInterpolation<number>;
  titleOpacity?: Animated.Value | Animated.AnimatedInterpolation<number>;
  titleRise?: Animated.Value | Animated.AnimatedInterpolation<number>;
}

export function TopBar({ title, subtitle, mode = 'stack', onBack, right, left, transparent, center, style, large, safeTop = true, backgroundOpacity, titleOpacity, titleRise }: TopBarProps) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const back = () => {
    if (onBack) return onBack();
    if (router.canGoBack()) router.back();
    else router.replace('/(tabs)');
  };
  return (
    <View style={[styles.wrap, { paddingTop: safeTop ? insets.top : 0 }, transparent ? styles.transparent : null, style]}>
      {backgroundOpacity ? <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: colors.canvas, opacity: backgroundOpacity }]} /> : null}
      <View style={styles.bar}>
        {left || mode !== 'root' ? (
          <View style={styles.side}>
            {left ?? (mode === 'stack' ? <IconButton icon="chevron-back" label="Back" onPress={back} tone={transparent ? 'onMedia' : 'default'} filled={transparent} /> : mode === 'modal' ? <IconButton icon="close" label="Close" onPress={back} tone={transparent ? 'onMedia' : 'default'} filled={transparent} /> : null)}
          </View>
        ) : null}
        <View style={[styles.center, mode === 'root' && !left ? styles.centerRoot : null]} pointerEvents="box-none">
          {center ??
            (title ? (
              <Animated.View style={[{ alignItems: mode === 'root' && !left ? 'flex-start' : 'center', flex: 1 }, titleOpacity ? { opacity: titleOpacity } : null, titleRise ? { transform: [{ translateY: titleRise }] } : null]}>
                <Text variant={large ? 'headline' : 'title'} numberOfLines={1} style={transparent ? { color: colors.onMedia } : null}>
                  {title}
                </Text>
                {subtitle ? (
                  <Text variant="caption" tone="secondary" numberOfLines={1}>
                    {subtitle}
                  </Text>
                ) : null}
              </Animated.View>
            ) : null)}
        </View>
        {right ? <View style={[styles.side, { justifyContent: 'flex-end' }]}>{right}</View> : mode !== 'root' ? <View style={styles.side} /> : null}
      </View>
    </View>
  );
}

/**
 * The wordmark for Home's top bar: "Hallyu" + the Signal.
 *
 * On first mount the letters rise in one after another, then the Signal dot drops onto the baseline
 * with a spring and broadcasts a ring. After that the dot pings quietly every few seconds — the app
 * is "on air". The entrance plays once per session; reduced motion renders it still.
 */
let wordmarkPlayed = false;
export function Wordmark({ size = 24 }: { size?: number }) {
  const { themeKey } = useSeasonal();
  const reduce = useReduceMotion();
  const letters = 'Hallyu'.split('');
  const skip = reduce || wordmarkPlayed;
  const rise = useRef(letters.map(() => new Animated.Value(skip ? 1 : 0))).current;
  const dot = useRef(new Animated.Value(skip ? 1 : 0)).current;
  const ring = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (reduce) return;
    const ping = Animated.sequence([
      Animated.timing(ring, { toValue: 1, duration: 1200, easing: curves.enter, useNativeDriver: true }),
      Animated.timing(ring, { toValue: 0, duration: 0, useNativeDriver: true }),
    ]);
    const entrance = wordmarkPlayed
      ? Animated.delay(0)
      : Animated.sequence([
          Animated.stagger(55, rise.map((v) => Animated.spring(v, { toValue: 1, ...springs.gentle }))),
          Animated.spring(dot, { toValue: 1, ...springs.bouncy }),
        ]);
    wordmarkPlayed = true;
    const seq = Animated.sequence([entrance, Animated.loop(Animated.sequence([ping, Animated.delay(5200)]))]);
    seq.start();
    return () => seq.stop();
  }, [reduce, rise, dot, ring]);

  const d = size * 0.28;
  return (
    <View style={styles.wordmark} accessibilityRole="header" accessibilityLabel="Hallyu">
      {themeKey === 'christmas' ? (
        <SantaHat size={size * 0.95} style={{ position: 'absolute', left: -size * 0.32, top: -size * 0.52, zIndex: 2, transform: [{ rotate: '-18deg' }] }} />
      ) : null}
      <View style={{ flexDirection: 'row' }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        {letters.map((ch, i) => (
          <Animated.Text
            key={i}
            style={{
              fontFamily: 'Pretendard-ExtraBold',
              fontSize: size,
              lineHeight: size + 6,
              letterSpacing: -size * 0.035,
              color: colors.textPrimary,
              opacity: rise[i],
              transform: [{ translateY: rise[i]!.interpolate({ inputRange: [0, 1], outputRange: [size * 0.45, 0] }) }],
            }}
          >
            {ch}
          </Animated.Text>
        ))}
      </View>
      <View style={{ width: d, height: d, marginLeft: 2, marginTop: size * 0.42 }}>
        <Animated.View
          pointerEvents="none"
          style={{
            position: 'absolute',
            width: d,
            height: d,
            borderRadius: d,
            borderWidth: 1.5,
            borderColor: colors.accentGlow,
            opacity: ring.interpolate({ inputRange: [0, 0.1, 1], outputRange: [0, 0.8, 0] }),
            transform: [{ scale: ring.interpolate({ inputRange: [0, 1], outputRange: [1, 3.2] }) }],
          }}
        />
        <Animated.View
          style={{
            width: d,
            height: d,
            borderRadius: d,
            backgroundColor: colors.accent,
            shadowColor: colors.accentGlow,
            shadowOpacity: 0.85,
            shadowRadius: 6,
            shadowOffset: { width: 0, height: 0 },
            opacity: dot.interpolate({ inputRange: [0, 0.2, 1], outputRange: [0, 1, 1] }),
            transform: [{ translateY: dot.interpolate({ inputRange: [0, 1], outputRange: [-size * 0.9, 0] }) }, { scale: dot }],
          }}
        />
      </View>
      {/* 한류 — "Hallyu" in Hangul, the Korean wave the app is named for. System font carries the glyphs. */}
      <Animated.Text
        accessibilityElementsHidden
        importantForAccessibility="no"
        style={{
          fontSize: size * 0.46,
          lineHeight: size * 0.6,
          fontWeight: '700',
          color: colors.textTertiary,
          marginLeft: size * 0.3,
          marginTop: size * 0.5,
          letterSpacing: 0.5,
          opacity: dot,
        }}
      >
        한류
      </Animated.Text>
    </View>
  );
}

/**
 * Live indicator (spec 3.2): pulsing crimson dot + how many shows air today. Sits on Home's
 * top bar; tapping opens the schedule.
 */
export function LiveIndicator({ count, onPress }: { count: number; onPress?: () => void }) {
  const pulse = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (!count) return;
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, { toValue: 1, duration: 800, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
        Animated.timing(pulse, { toValue: 0, duration: 800, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [count, pulse]);
  if (!count) return null;
  return (
    <Pressable
      onPress={onPress}
      hitSlop={6}
      accessibilityRole="button"
      accessibilityLabel={`${count} shows airing today. Open the schedule.`}
      style={styles.livePill}
    >
      <View style={styles.liveHost}>
        <Animated.View style={[styles.liveHalo, { opacity: pulse, transform: [{ scale: pulse.interpolate({ inputRange: [0, 1], outputRange: [0.4, 1.6] }) }] }]} />
        <View style={styles.liveDot} />
      </View>
      <Text variant="label" tone="accent" numeric>
        {count}
      </Text>
    </Pressable>
  );
}

export function SignalDot({ size = 8, pulse, style }: { size?: number; pulse?: boolean; style?: StyleProp<ViewStyle> }) {
  return <View style={[{ width: size, height: size, borderRadius: size / 2, backgroundColor: colors.live }, pulse ? { shadowColor: colors.live, shadowOpacity: 0.8, shadowRadius: 6 } : null, style]} />;
}

export function HeaderIcon({ name, color = colors.textSecondary }: { name: keyof typeof Ionicons.glyphMap; color?: string }) {
  return <Ionicons name={name} size={18} color={color} />;
}

const styles = StyleSheet.create({
  wrap: { backgroundColor: colors.canvas },
  transparent: { backgroundColor: 'transparent', position: 'absolute', left: 0, right: 0, top: 0, zIndex: 10 },
  bar: { height: sizes.topBar, flexDirection: 'row', alignItems: 'center', paddingHorizontal: space.x1 },
  side: { minWidth: sizes.touch, flexDirection: 'row', alignItems: 'center' },
  center: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', paddingHorizontal: space.x2 },
  centerRoot: { paddingLeft: space.margin - space.x1, paddingRight: space.x2 },
  wordmark: { flexDirection: 'row', alignItems: 'flex-start' },
  livePill: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 32, paddingLeft: 10, paddingRight: 12, borderRadius: radius.full, backgroundColor: colors.glass, borderWidth: 1, borderColor: colors.glassBorder },
  liveHost: { width: 16, height: 16, alignItems: 'center', justifyContent: 'center' },
  liveHalo: { position: 'absolute', width: 16, height: 16, borderRadius: 8, backgroundColor: colors.accentGlow },
  liveDot: { width: 7, height: 7, borderRadius: 4, backgroundColor: colors.accentGlow },
});
