import React, { useEffect, useMemo, useRef } from 'react';
import { Animated, Easing, StyleSheet, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { useReduceMotion } from '../../lib/hooks';

const BULB_COLORS = ['#EF4444', '#FACC15', '#22C55E', '#60A5FA', '#F472B6'];

/**
 * A string of twinkling fairy lights: a sagging wire with coloured bulbs that fade in and out
 * on staggered loops. Reduced motion → the bulbs stay lit, no twinkle.
 */
export function FairyLights({ width, bulbs = 12, height = 18 }: { width: number; bulbs?: number; height?: number }) {
  const reduce = useReduceMotion();
  const positions = useMemo(() => {
    const out: { x: number; y: number; color: string }[] = [];
    for (let i = 0; i < bulbs; i += 1) {
      const t = (i + 0.5) / bulbs;
      // follow a gentle double sag so the wire reads as hung, not ruled
      const sag = Math.abs(Math.sin(t * Math.PI * 2)) * (height * 0.45);
      out.push({ x: t * width, y: 3 + sag, color: BULB_COLORS[i % BULB_COLORS.length] });
    }
    return out;
  }, [bulbs, height, width]);

  const wire = useMemo(() => {
    const half = width / 2;
    const dip = height * 0.45 + 3;
    return `M0 3 Q ${half / 2} ${dip * 2 - 3} ${half} 3 Q ${half + half / 2} ${dip * 2 - 3} ${width} 3`;
  }, [height, width]);

  if (width <= 0) return null;
  return (
    <View pointerEvents="none" style={{ width, height: height + 8 }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Svg width={width} height={height + 8} style={StyleSheet.absoluteFill}>
        <Path d={wire} stroke="rgba(255,255,255,0.22)" strokeWidth={1} fill="none" />
      </Svg>
      {positions.map((p, i) => (
        <Bulb key={i} x={p.x} y={p.y} color={p.color} index={i} still={reduce} />
      ))}
    </View>
  );
}

function Bulb({ x, y, color, index, still }: { x: number; y: number; color: string; index: number; still: boolean }) {
  const glow = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    if (still) {
      glow.setValue(1);
      return;
    }
    const period = 900 + (index % 4) * 260;
    const loop = Animated.loop(
      Animated.sequence([
        Animated.delay((index * 170) % 700),
        Animated.timing(glow, { toValue: 0.25, duration: period, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
        Animated.timing(glow, { toValue: 1, duration: period, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [glow, index, still]);

  return (
    <View style={{ position: 'absolute', left: x - 4, top: y }}>
      <Animated.View style={{ position: 'absolute', left: -4, top: -3, width: 16, height: 16, borderRadius: 8, backgroundColor: color, opacity: Animated.multiply(glow, 0.28) }} />
      <Animated.View style={{ width: 8, height: 10, borderRadius: 5, backgroundColor: color, opacity: glow }} />
    </View>
  );
}
