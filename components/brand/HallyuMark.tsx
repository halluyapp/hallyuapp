import React, { useEffect, useRef } from 'react';
import { Animated, Easing, StyleProp, StyleSheet, View, ViewStyle } from 'react-native';
import { colors } from '../../constants/theme';
import { useReduceMotion } from '../../lib/hooks';
import { curves, springs } from '../../lib/motion';

/**
 * The Hallyu mark — the "H" and its Signal dot — drawn with views instead of a bitmap so it can move.
 *
 * Geometry is taken from `assets/branding/splash-mark.png` (1024 canvas) so the animated mark lands
 * pixel-for-pixel on top of the native splash: the hand-off from the OS splash to this screen is
 * invisible, and then the Signal comes alive.
 *
 * Variants:
 *  - `intro`  (splash): a crimson light sweeps across the H, the dot drops in with a spring and
 *    broadcasts two rings, then keeps breathing while the app connects.
 *  - `idle`   (static places): no entrance, a slow breathing ping only.
 * Reduced motion always renders the still mark.
 */
const CANVAS = 1024;
const H = { left: 348, top: 383, width: 242, height: 285, post: 57, barTop: 500, barHeight: 51 };
const DOT = { cx: 647, cy: 398, r: 43 };

interface Props {
  /** Size of the square the mark is laid out in — the same box the splash PNG used. */
  box?: number;
  variant?: 'intro' | 'idle';
  /** keep pinging after the entrance (splash waits for the network) */
  loop?: boolean;
  style?: StyleProp<ViewStyle>;
}

export function HallyuMark({ box = 160, variant = 'intro', loop = true, style }: Props) {
  const reduce = useReduceMotion();
  const k = box / CANVAS;
  const dotIn = useRef(new Animated.Value(variant === 'intro' ? 0 : 1)).current;
  const sweep = useRef(new Animated.Value(0)).current;
  const ring1 = useRef(new Animated.Value(0)).current;
  const ring2 = useRef(new Animated.Value(0)).current;
  const breathe = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (reduce) {
      dotIn.setValue(1);
      return;
    }
    const ping = (v: Animated.Value, delay: number) =>
      Animated.sequence([
        Animated.delay(delay),
        Animated.timing(v, { toValue: 1, duration: 1400, easing: curves.enter, useNativeDriver: true }),
        Animated.timing(v, { toValue: 0, duration: 0, useNativeDriver: true }),
      ]);
    const pings = () => Animated.parallel([ping(ring1, 0), ping(ring2, 380)]);
    const breath = Animated.loop(
      Animated.sequence([
        Animated.timing(breathe, { toValue: 1, duration: 1300, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
        Animated.timing(breathe, { toValue: 0, duration: 1300, easing: Easing.inOut(Easing.sin), useNativeDriver: true }),
      ]),
    );
    const entrance =
      variant === 'intro'
        ? Animated.sequence([
            Animated.parallel([
              Animated.timing(sweep, { toValue: 1, duration: 900, easing: curves.standard, useNativeDriver: true }),
              Animated.sequence([Animated.delay(220), Animated.spring(dotIn, { toValue: 1, ...springs.bouncy })]),
            ]),
            pings(),
          ])
        : pings();
    const seq = loop
      ? Animated.sequence([entrance, Animated.parallel([breath, Animated.loop(Animated.sequence([Animated.delay(2600), pings()]))])])
      : entrance;
    seq.start();
    return () => seq.stop();
  }, [reduce, variant, loop, dotIn, sweep, ring1, ring2, breathe]);

  const r = DOT.r * k;
  const dotStyle = {
    position: 'absolute' as const,
    left: (DOT.cx - DOT.r) * k,
    top: (DOT.cy - DOT.r) * k,
    width: r * 2,
    height: r * 2,
    borderRadius: r,
  };
  const ringStyle = (v: Animated.Value) => ({
    ...dotStyle,
    borderWidth: Math.max(1, r * 0.18),
    borderColor: colors.accentGlow,
    opacity: v.interpolate({ inputRange: [0, 0.15, 1], outputRange: [0, 0.65, 0] }),
    transform: [{ scale: v.interpolate({ inputRange: [0, 1], outputRange: [1, 3.4] }) }],
  });
  const hw = H.width * k;

  return (
    <View style={[{ width: box, height: box }, style]} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <View style={{ position: 'absolute', left: H.left * k, top: H.top * k, width: hw, height: H.height * k, overflow: 'hidden' }}>
        <View style={[styles.ink, { left: 0, top: 0, width: H.post * k, height: H.height * k }]} />
        <View style={[styles.ink, { right: 0, top: 0, width: H.post * k, height: H.height * k }]} />
        <View style={[styles.ink, { left: 0, right: 0, top: (H.barTop - H.top) * k, height: H.barHeight * k }]} />
        {/* The Signal's light passing across the H — a quick foil moment on launch. */}
        {!reduce && variant === 'intro' ? (
          <Animated.View
            style={{
              position: 'absolute',
              top: -hw,
              bottom: -hw,
              width: hw * 0.35,
              backgroundColor: 'rgba(255,31,78,0.28)',
              transform: [{ translateX: sweep.interpolate({ inputRange: [0, 1], outputRange: [-hw * 0.6, hw * 1.3] }) }, { rotate: '18deg' }],
              opacity: sweep.interpolate({ inputRange: [0, 0.1, 0.9, 1], outputRange: [0, 1, 1, 0] }),
            }}
          />
        ) : null}
      </View>
      <Animated.View style={ringStyle(ring1)} />
      <Animated.View style={ringStyle(ring2)} />
      <Animated.View
        style={[
          dotStyle,
          {
            backgroundColor: colors.accent,
            shadowColor: colors.accentGlow,
            shadowOpacity: 0.9,
            shadowRadius: r * 1.2,
            shadowOffset: { width: 0, height: 0 },
            opacity: dotIn.interpolate({ inputRange: [0, 0.2, 1], outputRange: [0, 1, 1] }),
            transform: [
              { translateY: dotIn.interpolate({ inputRange: [0, 1], outputRange: [-r * 3, 0] }) },
              { scale: Animated.multiply(dotIn, breathe.interpolate({ inputRange: [0, 1], outputRange: [1, 1.08] })) },
            ],
          },
        ]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  ink: { position: 'absolute', backgroundColor: '#F9F9F9' },
});
