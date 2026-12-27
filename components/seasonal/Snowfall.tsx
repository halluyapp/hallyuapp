import { deviceTier } from '../../lib/deviceTier';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Animated, AppState, Easing, Platform, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useReduceMotion } from '../../lib/hooks';
import { useSeasonal } from '../../lib/seasonal';

/**
 * Gentle falling snow for the Christmas season.
 *
 * - Renders nothing unless the Christmas theme is live, the member kept "Snow" on, and the system
 *   "reduce motion" setting is off.
 * - Every flake is one native-driver loop (transform + opacity only), so the JS thread stays free.
 * - Loops stop while the app is in the background and restart when it comes back.
 * - `pointerEvents="none"`: snow never steals a tap.
 */

interface Flake {
  x: number;
  size: number;
  opacity: number;
  duration: number;
  delay: number;
  sway: number;
  glyph: boolean;
}

function makeFlakes(count: number, width: number): Flake[] {
  const flakes: Flake[] = [];
  for (let i = 0; i < count; i += 1) {
    const glyph = i % 6 === 0;
    flakes.push({
      x: Math.random() * width,
      size: glyph ? 9 + Math.random() * 6 : 2 + Math.random() * 3.5,
      opacity: 0.35 + Math.random() * 0.5,
      duration: 8000 + Math.random() * 9000,
      delay: Math.random() * 9000,
      sway: 8 + Math.random() * 22,
      glyph,
    });
  }
  return flakes;
}

export function Snowfall({ count, intensity = 'normal' }: { count?: number; intensity?: 'light' | 'normal' }) {
  const { themeKey, snowEnabled } = useSeasonal();
  const reduce = useReduceMotion();
  // Low-end phones skip the effect entirely: dozens of animated views over a scrolling feed cost
  // frames there, and smooth scrolling matters more than decoration.
  const on = themeKey === 'christmas' && snowEnabled && !reduce && deviceTier() !== 'low';
  if (!on) return null;
  return <SnowLayer count={count ?? (intensity === 'light' ? 10 : 18)} />;
}

function SnowLayer({ count }: { count: number }) {
  const { width, height } = useWindowDimensions();
  // Wide screens get a few more flakes so the density reads the same as on a phone.
  const total = Math.min(60, Math.round(count * Math.max(1, width / 420)));
  const flakes = useMemo(() => makeFlakes(total, width), [total, width]);
  const [active, setActive] = useState(AppState.currentState === 'active' || Platform.OS === 'web');

  useEffect(() => {
    const sub = AppState.addEventListener('change', (s) => setActive(s === 'active'));
    return () => sub.remove();
  }, []);

  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {flakes.map((f, i) => (
        <FlakeView key={i} flake={f} height={height} active={active} />
      ))}
    </View>
  );
}

function FlakeView({ flake, height, active }: { flake: Flake; height: number; active: boolean }) {
  const progress = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (!active) return;
    progress.setValue(0);
    const anim = Animated.sequence([
      Animated.delay(flake.delay),
      Animated.loop(
        Animated.timing(progress, { toValue: 1, duration: flake.duration, easing: Easing.linear, useNativeDriver: true }),
      ),
    ]);
    anim.start();
    return () => anim.stop();
  }, [active, flake.delay, flake.duration, progress]);

  const translateY = progress.interpolate({ inputRange: [0, 1], outputRange: [-24, height + 24] });
  const translateX = progress.interpolate({
    inputRange: [0, 0.25, 0.5, 0.75, 1],
    outputRange: [0, flake.sway, 0, -flake.sway, 0],
  });
  const opacity = progress.interpolate({
    inputRange: [0, 0.05, 0.85, 1],
    outputRange: [0, flake.opacity, flake.opacity, 0],
  });

  return (
    <Animated.View style={[styles.flake, { left: flake.x, opacity, transform: [{ translateY }, { translateX }] }]}>
      {flake.glyph ? (
        <Text style={{ fontSize: flake.size, color: '#FFFFFF', lineHeight: flake.size + 2 }}>❄</Text>
      ) : (
        <View style={{ width: flake.size, height: flake.size, borderRadius: flake.size, backgroundColor: '#FFFFFF' }} />
      )}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  flake: { position: 'absolute', top: 0 },
});
