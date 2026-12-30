import type { ComponentRef } from 'react';
import React, { useEffect, useRef, useState } from 'react';
import { PanResponder, StyleSheet, View } from 'react-native';
import { colors, radius } from '../../constants/theme';
import { extractPanLocalX } from '../../lib/studio/eventCoords';

interface Props {
  value: number;
  min: number;
  max: number;
  step?: number;
  onChange: (v: number) => void;
  accessibilityLabel?: string;
}

/**
 * Minimal track slider for the studio sheets (trim, opacity, tolerance, durations).
 * PanResponder-based with cross-platform Native + Web coordinate extraction.
 */
export function Slider({ value, min, max, step = 1, onChange, accessibilityLabel }: Props) {
  const [width, setWidth] = useState(0);
  const widthRef = useRef(0);
  const hostRef = useRef<ComponentRef<typeof View>>(null);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  const snap = (x: number | null) => {
    if (x === null || !Number.isFinite(x)) return;
    const w = widthRef.current || 1;
    const ratio = Math.max(0, Math.min(1, x / w));
    const raw = min + ratio * (max - min);
    const stepped = Math.round(raw / step) * step;
    onChangeRef.current(Math.max(min, Math.min(max, Number(stepped.toFixed(4)))));
  };

  const snapRef = useRef(snap);
  snapRef.current = snap;

  const pan = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderGrant: (e, g) => snapRef.current(extractPanLocalX(e, g.x0, hostRef.current)),
      onPanResponderMove: (e, g) => snapRef.current(extractPanLocalX(e, g.moveX, hostRef.current)),
    }),
  ).current;

  useEffect(() => {
    widthRef.current = width;
  }, [width]);

  const ratio = max === min ? 0 : Math.max(0, Math.min(1, (value - min) / (max - min)));

  return (
    <View
      ref={hostRef}
      {...pan.panHandlers}
      onLayout={(e) => setWidth(e.nativeEvent.layout.width)}
      style={styles.hit}
      accessibilityRole="adjustable"
      accessibilityLabel={accessibilityLabel}
      accessibilityValue={{ min, max, now: value }}
    >
      <View style={styles.track}>
        <View style={[styles.fill, { width: `${ratio * 100}%` }]} />
        <View style={[styles.knob, { left: Math.max(0, ratio * width - 9) }]} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  hit: { height: 32, justifyContent: 'center' },
  track: {
    height: 4,
    borderRadius: radius.full,
    backgroundColor: colors.surface3,
    justifyContent: 'center',
  },
  fill: {
    position: 'absolute',
    left: 0,
    height: 4,
    borderRadius: radius.full,
    backgroundColor: colors.accent,
  },
  knob: {
    position: 'absolute',
    width: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: '#fff',
    borderWidth: 2,
    borderColor: colors.accent,
    top: -7,
    shadowColor: '#000',
    shadowOpacity: 0.25,
    shadowRadius: 3,
    elevation: 3,
  },
});
