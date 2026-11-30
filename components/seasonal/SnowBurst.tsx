import React, { useEffect, useRef } from 'react';
import { Animated, Easing, StyleSheet, View } from 'react-native';

const PARTICLES = 7;

/**
 * A one-shot burst of snowflakes from the centre of its parent. Re-fires whenever `seq` changes
 * (pass a counter). The parent must be `position: relative` sized around the glyph.
 */
export function SnowBurst({ seq, color = '#FFFFFF', radius = 26 }: { seq: number; color?: string; radius?: number }) {
  const progress = useRef(new Animated.Value(0)).current;
  const angles = useRef(Array.from({ length: PARTICLES }, (_, i) => (i / PARTICLES) * Math.PI * 2 + Math.random() * 0.4)).current;

  useEffect(() => {
    if (seq <= 0) return;
    progress.setValue(0);
    const anim = Animated.timing(progress, { toValue: 1, duration: 720, easing: Easing.out(Easing.cubic), useNativeDriver: true });
    anim.start();
    return () => anim.stop();
  }, [progress, seq]);

  if (seq <= 0) return null;
  return (
    <View pointerEvents="none" style={styles.host} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {angles.map((a, i) => {
        const dx = Math.cos(a) * radius;
        const dy = Math.sin(a) * radius;
        return (
          <Animated.Text
            key={i}
            style={[
              styles.flake,
              {
                color,
                opacity: progress.interpolate({ inputRange: [0, 0.15, 1], outputRange: [0, 1, 0] }),
                transform: [
                  { translateX: progress.interpolate({ inputRange: [0, 1], outputRange: [0, dx] }) },
                  { translateY: progress.interpolate({ inputRange: [0, 1], outputRange: [0, dy] }) },
                  { rotate: progress.interpolate({ inputRange: [0, 1], outputRange: ['0deg', `${i % 2 ? 120 : -120}deg`] }) },
                  { scale: progress.interpolate({ inputRange: [0, 0.3, 1], outputRange: [0.4, 1.1, 0.7] }) },
                ],
              },
            ]}
          >
            ❄
          </Animated.Text>
        );
      })}
    </View>
  );
}


const styles = StyleSheet.create({
  host: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center' },
  flake: { position: 'absolute', fontSize: 11, lineHeight: 13 },
});
