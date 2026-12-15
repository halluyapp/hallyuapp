/**
 * Reanimated 3 SharedValue + Gesture Handler hooks for 60fps timeline scrub, pinch-zoom,
 * and stage overlay manipulation.
 */

import { useEffect, useMemo } from 'react';
import { Gesture } from 'react-native-gesture-handler';
import Animated, { runOnJS, useAnimatedStyle, useSharedValue } from 'react-native-reanimated';
import { clampTimelineZoom } from './timelineMath';

export { Animated };

/**
 * Drive playhead position via a Reanimated SharedValue transform (`translateX`)
 * instead of mutating `left` layout styles on every animation frame.
 */
export function usePlayheadSharedValue(timeMs: number, pxPerMs: number, leftInsetPx: number) {
  const playheadXSV = useSharedValue(timeMs * pxPerMs + leftInsetPx);

  useEffect(() => {
    playheadXSV.value = Math.max(0, timeMs * pxPerMs + leftInsetPx);
  }, [timeMs, pxPerMs, leftInsetPx, playheadXSV]);

  const playheadAnimatedStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: playheadXSV.value }],
  }));

  return { playheadXSV, playheadAnimatedStyle };
}

/** Pinch gesture on timeline track updating zoom cleanly on completion. */
export function useTimelinePinchZoom(
  currentZoom: number,
  onZoomCommit: (nextZoom: number) => void,
) {
  const baseZoomSV = useSharedValue(currentZoom);
  const pinchPreviewSV = useSharedValue(1);

  useEffect(() => {
    baseZoomSV.value = currentZoom;
  }, [currentZoom, baseZoomSV]);

  const pinchGesture = useMemo(
    () =>
      Gesture.Pinch()
        .onBegin(() => {
          baseZoomSV.value = currentZoom;
          pinchPreviewSV.value = 1;
        })
        .onUpdate((e) => {
          const clamped = Math.max(0.4, Math.min(2.5, e.scale));
          pinchPreviewSV.value = clamped;
        })
        .onEnd((e) => {
          const next = clampTimelineZoom(baseZoomSV.value * e.scale);
          pinchPreviewSV.value = 1;
          runOnJS(onZoomCommit)(next);
        }),
    [baseZoomSV, currentZoom, onZoomCommit, pinchPreviewSV],
  );

  return { pinchGesture, pinchPreviewSV };
}

/** SharedValue transform state for continuous strip/overlay gesture preview. */
export function useStageChromeMotion(baseLeft: number, baseTop: number, baseRotDeg: number) {
  const dragXSV = useSharedValue(0);
  const dragYSV = useSharedValue(0);
  const scaleMultSV = useSharedValue(1);
  const rotDeltaSV = useSharedValue(0);

  const reset = () => {
    dragXSV.value = 0;
    dragYSV.value = 0;
    scaleMultSV.value = 1;
    rotDeltaSV.value = 0;
  };

  const animatedStyle = useAnimatedStyle(() => ({
    left: baseLeft + dragXSV.value,
    top: baseTop + dragYSV.value,
    transform: [
      { scale: scaleMultSV.value },
      { rotate: `${baseRotDeg + rotDeltaSV.value}deg` },
    ],
  }));

  return { dragXSV, dragYSV, scaleMultSV, rotDeltaSV, reset, animatedStyle };
}
