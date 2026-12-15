/**
 * CapCut-style custom speed curve: drag beat points up (faster) / down (slower),
 * slide them left/right, tap the line to add a point, long-press a point to remove it.
 * Vertical axis is logarithmic: 0.1× at the bottom, 1× in the middle, 10× at the top.
 */
import React, { useRef, useState } from 'react';
import { StyleSheet, View, type LayoutChangeEvent } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Svg, { Line, Path, Text as SvgText } from 'react-native-svg';
import { colors } from '../../../constants/theme';
import { snapTick } from '../../../lib/studio/haptics';
import { MAX_SPEED, MIN_SPEED } from '../../../lib/studio/project';
import type { SpeedPoint } from '../../../lib/studio/registry';
import { Text } from '../../ui/Text';

const H = 150;
const PAD = 14;
const DOT = 22;

const toY = (speed: number) => {
  const v = Math.log10(Math.max(MIN_SPEED, Math.min(MAX_SPEED, speed))); // -1..1
  return PAD + ((1 - v) / 2) * (H - PAD * 2);
};
const fromY = (y: number) => {
  const v = 1 - ((y - PAD) / (H - PAD * 2)) * 2;
  const s = Math.pow(10, Math.max(-1, Math.min(1, v)));
  // gentle magnet to 1× so it's easy to get back to normal speed
  return Math.abs(s - 1) < 0.08 ? 1 : Math.round(s * 100) / 100;
};

export function SpeedCurveEditor({
  points,
  playheadT,
  onChange,
  onCommitStart,
}: {
  points: SpeedPoint[];
  playheadT?: number;
  onChange: (pts: SpeedPoint[]) => void;
  onCommitStart?: () => void;
}) {
  const [w, setW] = useState(0);
  const live = useRef({ points, onChange, onCommitStart, w });
  live.current = { points, onChange, onCommitStart, w };
  const origin = useRef<SpeedPoint | null>(null);
  const [active, setActive] = useState<number | null>(null);

  const innerW = Math.max(1, w - PAD * 2);
  const toX = (t: number) => PAD + t * innerW;

  const d = points.length
    ? points.map((p, i) => `${i ? 'L' : 'M'}${toX(p.t).toFixed(1)},${toY(p.speed).toFixed(1)}`).join(' ')
    : '';

  const addAt = (x: number, y: number) => {
    const { points: pts, onChange: ch, onCommitStart: cs, w: ww } = live.current;
    const t = Math.max(0.02, Math.min(0.98, (x - PAD) / Math.max(1, ww - PAD * 2)));
    cs?.();
    const next = [...pts, { t, speed: fromY(y) }].sort((a, b) => a.t - b.t);
    ch(next);
    snapTick();
  };

  const tapLine = Gesture.Tap()
    .runOnJS(true)
    .onEnd((e, ok) => {
      if (ok) addAt(e.x, e.y);
    });

  return (
    <View>
      <View style={styles.box} onLayout={(e: LayoutChangeEvent) => setW(e.nativeEvent.layout.width)}>
        <GestureDetector gesture={tapLine}>
          <View style={StyleSheet.absoluteFill}>
            {w > 0 ? (
              <Svg width={w} height={H}>
                {[10, 1, 0.1].map((s) => (
                  <React.Fragment key={s}>
                    <Line x1={PAD} x2={w - PAD} y1={toY(s)} y2={toY(s)} stroke="rgba(255,255,255,0.12)" strokeDasharray={s === 1 ? undefined : '4 4'} />
                    <SvgText x={4} y={toY(s) - 3} fill="rgba(255,255,255,0.45)" fontSize={9}>{`${s}×`}</SvgText>
                  </React.Fragment>
                ))}
                {typeof playheadT === 'number' ? <Line x1={toX(playheadT)} x2={toX(playheadT)} y1={0} y2={H} stroke="#fff" strokeWidth={1.5} /> : null}
                <Path d={d} stroke={colors.accent} strokeWidth={3} fill="none" />
              </Svg>
            ) : null}
          </View>
        </GestureDetector>
        {w > 0
          ? points.map((p, i) => (
              <CurvePoint
                key={`${i}-${points.length}`}
                x={toX(p.t)}
                y={toY(p.speed)}
                active={active === i}
                onStart={() => {
                  origin.current = { ...live.current.points[i]! };
                  live.current.onCommitStart?.();
                  setActive(i);
                }}
                onMove={(dx, dy) => {
                  const { points: pts, onChange: ch, w: ww } = live.current;
                  const o = origin.current;
                  if (!o) return;
                  const iw = Math.max(1, ww - PAD * 2);
                  const isEnd = i === 0 || i === pts.length - 1;
                  const lo = isEnd ? o.t : (pts[i - 1]?.t ?? 0) + 0.03;
                  const hi = isEnd ? o.t : (pts[i + 1]?.t ?? 1) - 0.03;
                  const t = Math.max(lo, Math.min(hi, o.t + dx / iw));
                  const speed = fromY(toY(o.speed) + dy);
                  const prev = pts[i]!;
                  if (speed === 1 && prev.speed !== 1) snapTick();
                  const next = pts.map((q, k) => (k === i ? { t, speed } : q));
                  ch(next);
                }}
                onEnd={() => setActive(null)}
                onRemove={() => {
                  const { points: pts, onChange: ch, onCommitStart: cs } = live.current;
                  if (i === 0 || i === pts.length - 1 || pts.length <= 2) return;
                  cs?.();
                  ch(pts.filter((_, k) => k !== i));
                  snapTick();
                }}
              />
            ))
          : null}
      </View>
      <Text variant="caption" tone="tertiary" style={styles.hint}>
        {active !== null && points[active] ? `${points[active]!.speed}×` : 'Drag points · tap the line to add a beat · hold a point to remove it'}
      </Text>
    </View>
  );
}

function CurvePoint({
  x,
  y,
  active,
  onStart,
  onMove,
  onEnd,
  onRemove,
}: {
  x: number;
  y: number;
  active: boolean;
  onStart: () => void;
  onMove: (dx: number, dy: number) => void;
  onEnd: () => void;
  onRemove: () => void;
}) {
  const live = useRef({ onStart, onMove, onEnd, onRemove });
  live.current = { onStart, onMove, onEnd, onRemove };
  const g = React.useMemo(() => {
    const pan = Gesture.Pan()
      .runOnJS(true)
      .minDistance(2)
      .onStart(() => live.current.onStart())
      .onUpdate((e) => live.current.onMove(e.translationX, e.translationY))
      .onFinalize(() => live.current.onEnd());
    const hold = Gesture.LongPress()
      .runOnJS(true)
      .minDuration(550)
      .onStart(() => live.current.onRemove());
    return Gesture.Exclusive(pan, hold);
  }, []);
  return (
    <GestureDetector gesture={g}>
      <View
        style={[styles.dot, { left: x - DOT / 2, top: y - DOT / 2 }, active && styles.dotActive]}
        hitSlop={10}
        accessibilityRole="adjustable"
        accessibilityLabel="Speed point"
      />
    </GestureDetector>
  );
}

const styles = StyleSheet.create({
  box: { height: H, borderRadius: 12, backgroundColor: 'rgba(255,255,255,0.04)', overflow: 'hidden' },
  dot: { position: 'absolute', width: DOT, height: DOT, borderRadius: DOT / 2, backgroundColor: '#fff', borderWidth: 3, borderColor: colors.accent },
  dotActive: { transform: [{ scale: 1.25 }] },
  hint: { textAlign: 'center', marginTop: 6 },
});
