import React, { useEffect, useRef, useState } from 'react';
import { Animated, Easing, StyleSheet, View } from 'react-native';
import { space } from '../../constants/theme';
import { useReduceMotion } from '../../lib/hooks';
import { NariOrb } from '../nari/NariOrb';
import { Text } from '../ui/Text';

const PHASES: { after: number; label: string }[] = [
  { after: 0, label: 'Reading your message' },
  { after: 2500, label: 'Thinking' },
  { after: 7000, label: 'Working on your reply' },
  { after: 18000, label: 'Still working on it' },
];

/**
 * Nari's "agent at work" state: a breathing orb, a shimmering status line that moves through the
 * phases of a turn, and an honest note when it takes long. `label` overrides the phase text.
 */
export function OperatorWorking({ since, label, children }: { since: number; label?: string; children?: React.ReactNode }) {
  const reduce = useReduceMotion();
  const [now, setNow] = useState(Date.now());
  const shimmer = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    if (reduce) return;
    const loop = Animated.loop(
      Animated.timing(shimmer, { toValue: 1, duration: 1400, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
    );
    loop.start();
    return () => loop.stop();
  }, [reduce, shimmer]);

  const elapsed = now - since;
  const phase = [...PHASES].reverse().find((p) => elapsed >= p.after) ?? PHASES[0];
  const text = label ?? phase.label;

  return (
    <View style={styles.wrap} accessibilityLiveRegion="polite" accessibilityLabel={`Nari: ${text}`}>
      <View style={styles.row}>
        <NariOrb size={22} alive />
        <Animated.View
          style={{ opacity: reduce ? 1 : shimmer.interpolate({ inputRange: [0, 0.5, 1], outputRange: [0.45, 1, 0.45] }) }}
        >
          <Text variant="bodySmall" tone="secondary">
            {text}
            {'…'}
          </Text>
        </Animated.View>
      </View>
      {elapsed > 30000 && !label ? (
        <Text variant="caption" tone="tertiary" style={{ marginLeft: 22 + space.x2 }}>
          You can leave this screen. Nari's reply will be waiting here.
        </Text>
      ) : null}
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { gap: space.x2, paddingVertical: space.x1 },
  row: { flexDirection: 'row', alignItems: 'center', gap: space.x2 },
});
