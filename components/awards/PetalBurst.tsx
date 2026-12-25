import React, { useEffect, useMemo, useRef } from 'react';
import { Animated, Easing, StyleSheet, View } from 'react-native';

const PETAL_COLORS = ['#D9B25F', '#F3D58C', '#E11D48', '#FBCFE8', '#FFF5D6', '#FB7185'];
const PETAL_COUNT = 22;

export interface PetalBurstProps {
  /** Incrementing key or boolean trigger — each change fires a fresh flower-up burst. */
  trigger: number | boolean;
  height?: number;
}

/**
 * Celebratory floating flower-petal & gold-confetti burst ("flower up") using native-driver
 * transforms only. Non-interactive (`pointerEvents="none"`).
 */
export function PetalBurst({ trigger, height = 520 }: PetalBurstProps) {
  const petals = useMemo(
    () =>
      Array.from({ length: PETAL_COUNT }, (_, i) => {
        const seed = ((i * 73 + 19) % 97) / 97;
        return {
          id: i,
          leftPct: 4 + seed * 90,
          size: 7 + (i % 4) * 3,
          color: PETAL_COLORS[i % PETAL_COLORS.length]!,
          driftX: (i % 2 === 0 ? 1 : -1) * (16 + (i % 5) * 14),
          delay: (i % 7) * 85,
          duration: 1800 + (i % 5) * 360,
          rotateEnd: (i % 2 === 0 ? 1 : -1) * (180 + (i % 4) * 90),
          shape: i % 3 === 0 ? 'circle' : 'petal',
        };
      }),
    [],
  );

  const anims = useRef(petals.map(() => new Animated.Value(0))).current;

  useEffect(() => {
    if (!trigger) return;
    anims.forEach((a) => a.setValue(0));
    const running = Animated.parallel(
      anims.map((a, idx) =>
        Animated.timing(a, {
          toValue: 1,
          duration: petals[idx]!.duration,
          delay: petals[idx]!.delay,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
      ),
    );
    running.start();
    return () => running.stop();
  }, [trigger, anims, petals]);

  if (!trigger) return null;

  return (
    <View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.layer]}>
      {petals.map((p, idx) => {
        const anim = anims[idx]!;
        const translateY = anim.interpolate({
          inputRange: [0, 0.25, 1],
          outputRange: [height * 0.65, height * 0.14, -40],
        });
        const translateX = anim.interpolate({
          inputRange: [0, 0.5, 1],
          outputRange: [0, p.driftX * 0.7, p.driftX],
        });
        const opacity = anim.interpolate({
          inputRange: [0, 0.15, 0.75, 1],
          outputRange: [0, 1, 0.9, 0],
        });
        const scale = anim.interpolate({
          inputRange: [0, 0.2, 0.8, 1],
          outputRange: [0.4, 1.15, 0.95, 0.6],
        });
        const rotate = anim.interpolate({
          inputRange: [0, 1],
          outputRange: ['0deg', `${p.rotateEnd}deg`],
        });
        return (
          <Animated.View
            key={p.id}
            style={[
              styles.petal,
              {
                left: `${p.leftPct}%`,
                width: p.shape === 'circle' ? p.size : p.size * 1.45,
                height: p.shape === 'circle' ? p.size : p.size * 0.75,
                borderRadius: p.size,
                backgroundColor: p.color,
                opacity,
                transform: [{ translateY }, { translateX }, { scale }, { rotate }],
              },
            ]}
          />
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  layer: { overflow: 'hidden' },
  petal: { position: 'absolute', bottom: 0 },
});
