import { Ionicons } from '@expo/vector-icons';
import AsyncStorage from '@react-native-async-storage/async-storage';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Easing, Modal, Pressable, StyleSheet, useWindowDimensions, View } from 'react-native';
import { colors, radius, space } from '../../constants/theme';
import { haptic, useReduceMotion } from '../../lib/hooks';
import { useSeasonal } from '../../lib/seasonal';
import { Text } from '../ui/Text';

/**
 * Once-a-year celebratory moments, shown over the app the first time it opens on the day:
 *   • Dec 24–26 (Christmas theme live): a gift box the member taps open → snow + sparkles.
 *   • Jan 1 (New Year theme live): a fireworks burst with a "Happy New Year" card.
 * Each moment is remembered on the device so it never repeats in the same year.
 */

type MomentKind = 'gift' | 'fireworks';

function momentFor(themeKey: string | null, now: Date): MomentKind | null {
  const m = now.getMonth();
  const d = now.getDate();
  if (themeKey === 'christmas' && m === 11 && d >= 24 && d <= 26) return 'gift';
  if (themeKey === 'newyear' && m === 0 && d === 1) return 'fireworks';
  return null;
}

export function SeasonalMoment() {
  const { themeKey } = useSeasonal();
  const [kind, setKind] = useState<MomentKind | null>(null);

  useEffect(() => {
    const now = new Date();
    const next = momentFor(themeKey, now);
    if (!next) return;
    const key = `hallyu.seasonal.moment.${next}.${now.getFullYear()}`;
    let cancelled = false;
    AsyncStorage.getItem(key)
      .then((seen) => {
        if (cancelled || seen) return;
        // Let the first screen paint before the moment appears.
        setTimeout(() => {
          if (!cancelled) setKind(next);
        }, 1200);
        AsyncStorage.setItem(key, '1').catch(() => {});
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [themeKey]);

  if (!kind) return null;
  return (
    <Modal visible transparent animationType="fade" onRequestClose={() => setKind(null)} statusBarTranslucent>
      <View style={styles.scrim}>
        {kind === 'gift' ? <GiftMoment onDone={() => setKind(null)} /> : <FireworksMoment onDone={() => setKind(null)} />}
      </View>
    </Modal>
  );
}

function GiftMoment({ onDone }: { onDone: () => void }) {
  const reduce = useReduceMotion();
  const [opened, setOpened] = useState(false);
  const bob = useRef(new Animated.Value(0)).current;
  const open = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (reduce || opened) return;
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(bob, { toValue: 1, duration: 520, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
        Animated.timing(bob, { toValue: 0, duration: 520, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [bob, opened, reduce]);

  const onOpen = () => {
    haptic.medium();
    setOpened(true);
    Animated.timing(open, { toValue: 1, duration: reduce ? 1 : 900, easing: Easing.out(Easing.cubic), useNativeDriver: true }).start();
  };

  return (
    <View style={styles.card}>
      <View style={styles.stage}>
        {opened ? <Burst progress={open} colors={['#FFFFFF', '#FACC15', '#EF4444', '#22C55E']} glyph="❄" /> : null}
        <Animated.View
          style={{
            transform: [
              { translateY: bob.interpolate({ inputRange: [0, 1], outputRange: [0, -8] }) },
              { rotate: bob.interpolate({ inputRange: [0, 1], outputRange: ['-4deg', '4deg'] }) },
              { scale: open.interpolate({ inputRange: [0, 0.4, 1], outputRange: [1, 1.25, 0.9] }) },
            ],
            opacity: open.interpolate({ inputRange: [0, 0.6, 1], outputRange: [1, 0.2, 0.2] }),
          }}
        >
          <Ionicons name="gift" size={84} color="#EF4444" />
        </Animated.View>
      </View>
      <Text variant="headline" align="center">
        {opened ? 'Merry Christmas! 🎄' : 'A little something for you'}
      </Text>
      <Text variant="body" tone="secondary" align="center">
        {opened
          ? 'Thank you for being part of Hallyu this year. Enjoy the dramas, the music and each other.'
          : 'Tap the gift to open it.'}
      </Text>
      {opened ? (
        <Pressable onPress={onDone} style={styles.cta} accessibilityRole="button" accessibilityLabel="Close">
          <Text variant="button" style={{ color: colors.onAccent }}>
            Thank you
          </Text>
        </Pressable>
      ) : (
        <Pressable onPress={onOpen} style={styles.cta} accessibilityRole="button" accessibilityLabel="Open the gift">
          <Text variant="button" style={{ color: colors.onAccent }}>
            Open
          </Text>
        </Pressable>
      )}
    </View>
  );
}

function FireworksMoment({ onDone }: { onDone: () => void }) {
  const reduce = useReduceMotion();
  const { width } = useWindowDimensions();
  const shells = useRef([0, 1, 2].map(() => new Animated.Value(0))).current;
  const year = new Date().getFullYear();

  useEffect(() => {
    haptic.success();
    if (reduce) {
      shells.forEach((s) => s.setValue(0.5));
      return;
    }
    const loop = Animated.loop(
      Animated.stagger(
        450,
        shells.map((s) =>
          Animated.sequence([
            Animated.timing(s, { toValue: 1, duration: 1300, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
            Animated.timing(s, { toValue: 0, duration: 0, useNativeDriver: true }),
          ]),
        ),
      ),
    );
    loop.start();
    return () => loop.stop();
  }, [reduce, shells]);

  const spots = [
    { left: width * 0.18, top: 40, palette: ['#FACC15', '#FDE047', '#FFFFFF'] },
    { left: width * 0.5, top: 10, palette: ['#F472B6', '#FFFFFF', '#FACC15'] },
    { left: width * 0.78, top: 50, palette: ['#60A5FA', '#FFFFFF', '#FDE047'] },
  ];

  return (
    <View style={{ width: '100%', alignItems: 'center' }}>
      <View style={{ position: 'absolute', top: -180, left: 0, right: 0, height: 220 }} pointerEvents="none">
        {spots.map((s, i) => (
          <View key={i} style={{ position: 'absolute', left: s.left - 60, top: s.top, width: 120, height: 120 }}>
            <Burst progress={shells[i]!} colors={s.palette} radius={58} />
          </View>
        ))}
      </View>
      <View style={styles.card}>
        <Ionicons name="sparkles" size={44} color="#FACC15" />
        <Text variant="headline" align="center">
          Happy New Year {year}!
        </Text>
        <Text variant="body" tone="secondary" align="center">
          New dramas, new comebacks, new memories. Here's to a brilliant year on Hallyu.
        </Text>
        <Pressable onPress={onDone} style={styles.cta} accessibilityRole="button" accessibilityLabel="Close">
          <Text variant="button" style={{ color: colors.onAccent }}>
            Let's go
          </Text>
        </Pressable>
      </View>
    </View>
  );
}

/** Radial particle burst driven by an external 0→1 progress value. */
function Burst({
  progress,
  colors: palette,
  radius: r = 90,
  glyph,
}: {
  progress: Animated.Value;
  colors: string[];
  radius?: number;
  glyph?: string;
}) {
  const particles = useMemo(
    () =>
      Array.from({ length: 16 }, (_, i) => {
        const a = (i / 16) * Math.PI * 2;
        const dist = r * (0.7 + Math.random() * 0.3);
        return { dx: Math.cos(a) * dist, dy: Math.sin(a) * dist, color: palette[i % palette.length]! };
      }),
    [palette, r],
  );
  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, { alignItems: 'center', justifyContent: 'center' }]}>
      {particles.map((p, i) => {
        const style = {
          position: 'absolute' as const,
          opacity: progress.interpolate({ inputRange: [0, 0.1, 0.7, 1], outputRange: [0, 1, 0.9, 0] }),
          transform: [
            { translateX: progress.interpolate({ inputRange: [0, 1], outputRange: [0, p.dx] }) },
            // a touch of gravity on the way out
            { translateY: progress.interpolate({ inputRange: [0, 0.7, 1], outputRange: [0, p.dy, p.dy + 14] }) },
          ],
        };
        return glyph ? (
          <Animated.Text key={i} style={[style, { color: p.color, fontSize: 16 }]}>
            {glyph}
          </Animated.Text>
        ) : (
          <Animated.View key={i} style={[style, { width: 5, height: 5, borderRadius: 3, backgroundColor: p.color }]} />
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  scrim: { flex: 1, backgroundColor: 'rgba(0,0,0,0.78)', alignItems: 'center', justifyContent: 'center', padding: space.x6 },
  card: {
    width: '100%',
    maxWidth: 380,
    alignItems: 'center',
    gap: space.x3,
    padding: space.x6,
    borderRadius: radius.xl,
    backgroundColor: colors.surface1,
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.08)',
  },
  stage: { width: 200, height: 150, alignItems: 'center', justifyContent: 'center' },
  cta: {
    marginTop: space.x2,
    alignSelf: 'stretch',
    alignItems: 'center',
    paddingVertical: 13,
    borderRadius: radius.full,
    backgroundColor: colors.accent,
  },
});
