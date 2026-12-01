import React, { useEffect, useRef } from 'react';
import { Animated, Easing, StyleSheet, View } from 'react-native';
import { colors } from '../../constants/theme';
import { useReduceMotion } from '../../lib/hooks';
import { Text } from '../ui/Text';

/** "Thinking" state before the first token: three dots rising in sequence plus a shimmering label. */
export function ThinkingIndicator({ label = 'Thinking' }: { label?: string }) {
  const reduce = useReduceMotion();
  const dots = useRef([0, 1, 2].map(() => new Animated.Value(0))).current;
  const shimmer = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (reduce) return;
    const bounce = Animated.loop(
      Animated.stagger(
        140,
        dots.map((d) =>
          Animated.sequence([
            Animated.timing(d, { toValue: 1, duration: 280, easing: Easing.out(Easing.quad), useNativeDriver: true }),
            Animated.timing(d, { toValue: 0, duration: 280, easing: Easing.in(Easing.quad), useNativeDriver: true }),
            Animated.delay(300),
          ]),
        ),
      ),
    );
    const glow = Animated.loop(
      Animated.sequence([
        Animated.timing(shimmer, { toValue: 1, duration: 800, useNativeDriver: true }),
        Animated.timing(shimmer, { toValue: 0, duration: 800, useNativeDriver: true }),
      ]),
    );
    bounce.start();
    glow.start();
    return () => {
      bounce.stop();
      glow.stop();
    };
  }, [dots, reduce, shimmer]);

  return (
    <View style={styles.row} accessibilityRole="progressbar" accessibilityLabel="Nari is thinking">
      <View style={styles.dots}>
        {dots.map((d, i) => (
          <Animated.View
            key={i}
            style={[
              styles.dot,
              {
                opacity: d.interpolate({ inputRange: [0, 1], outputRange: [0.35, 1] }),
                transform: [{ translateY: d.interpolate({ inputRange: [0, 1], outputRange: [0, -4] }) }],
              },
            ]}
          />
        ))}
      </View>
      <Animated.View style={{ opacity: reduce ? 1 : shimmer.interpolate({ inputRange: [0, 1], outputRange: [0.45, 1] }) }}>
        <Text variant="bodySmall" tone="secondary">
          {label}
        </Text>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 4 },
  dots: { flexDirection: 'row', gap: 4, alignItems: 'center', height: 14 },
  dot: { width: 7, height: 7, borderRadius: 4, backgroundColor: colors.textSecondary },
});
