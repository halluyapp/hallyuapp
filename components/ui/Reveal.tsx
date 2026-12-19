import React, { useEffect, useRef } from 'react';
import { Animated, StyleProp, ViewStyle } from 'react-native';
import { useReduceMotion } from '../../lib/hooks';
import { curves } from '../../lib/motion';

/**
 * Feed arrival: a card fades up 14px with the "enter" curve the first time its id is seen.
 * Ids are remembered for the session, so a recycled or re-rendered card never animates twice and
 * scrolling back up is perfectly still. `index` staggers the first screenful (capped at 5).
 */
const seen = new Set<string>();

export function Reveal({ id, index = 0, children, style }: { id: string; index?: number; children: React.ReactNode; style?: StyleProp<ViewStyle> }) {
  const reduce = useReduceMotion();
  const first = useRef(!seen.has(id) && !reduce).current;
  const v = useRef(new Animated.Value(first ? 0 : 1)).current;
  useEffect(() => {
    seen.add(id);
    if (!first) return;
    const a = Animated.timing(v, { toValue: 1, duration: 520, delay: Math.min(index, 5) * 60, easing: curves.enter, useNativeDriver: true });
    a.start();
    return () => a.stop();
  }, [id, index, first, v]);
  if (!first) return <>{children}</>;
  return (
    <Animated.View style={[style, { opacity: v, transform: [{ translateY: v.interpolate({ inputRange: [0, 1], outputRange: [14, 0] }) }] }]}>
      {children}
    </Animated.View>
  );
}
