import type { GestureResponderEvent } from 'react-native';

export interface LocalPoint {
  x: number;
  y: number;
}

/**
 * Extracts coordinates relative to `e.currentTarget` reliably across native RN
 * (`locationX`/`locationY`) and React Native Web (`clientX - rect.left` or `offsetX`).
 * Returns `null` when an event has no pointer coordinates (e.g. keyboard Enter).
 */
export function extractLocalPoint(e: GestureResponderEvent | { nativeEvent?: unknown; currentTarget?: unknown }): LocalPoint | null {
  const ne = (e?.nativeEvent ?? {}) as {
    locationX?: number;
    locationY?: number;
    clientX?: number;
    clientY?: number;
    pageX?: number;
    pageY?: number;
    offsetX?: number;
    offsetY?: number;
  };

  if (typeof ne.locationX === 'number' && Number.isFinite(ne.locationX) && typeof ne.locationY === 'number' && Number.isFinite(ne.locationY)) {
    return { x: ne.locationX, y: ne.locationY };
  }

  const target = e?.currentTarget as { getBoundingClientRect?: () => DOMRect } | null | undefined;
  if (target && typeof target.getBoundingClientRect === 'function') {
    const rect = target.getBoundingClientRect();
    const cx = typeof ne.clientX === 'number' && Number.isFinite(ne.clientX) ? ne.clientX : null;
    const cy = typeof ne.clientY === 'number' && Number.isFinite(ne.clientY) ? ne.clientY : null;
    if (cx !== null && cy !== null) {
      return { x: cx - rect.left, y: cy - rect.top };
    }
  }

  if (typeof ne.offsetX === 'number' && Number.isFinite(ne.offsetX) && typeof ne.offsetY === 'number' && Number.isFinite(ne.offsetY)) {
    return { x: ne.offsetX, y: ne.offsetY };
  }

  return null;
}

/**
 * Extracts container-local X coordinate during PanResponder move/grant across
 * both native touch (`locationX`) and RN Web (`moveX` / `clientX` against DOM rect).
 */
export function extractPanLocalX(
  e: GestureResponderEvent,
  moveX: number,
  hostView: unknown,
): number | null {
  const ne = (e?.nativeEvent ?? {}) as {
    locationX?: number;
    clientX?: number;
    pageX?: number;
    offsetX?: number;
  };
  if (typeof ne.locationX === 'number' && Number.isFinite(ne.locationX)) {
    return ne.locationX;
  }
  const el = hostView as { getBoundingClientRect?: () => DOMRect } | null | undefined;
  if (el && typeof el.getBoundingClientRect === 'function') {
    const rect = el.getBoundingClientRect();
    const px =
      Number.isFinite(moveX) && moveX !== 0
        ? moveX
        : typeof ne.clientX === 'number' && Number.isFinite(ne.clientX)
          ? ne.clientX
          : typeof ne.pageX === 'number' && Number.isFinite(ne.pageX)
            ? ne.pageX
            : null;
    if (px !== null) return px - rect.left;
  }
  if (typeof ne.offsetX === 'number' && Number.isFinite(ne.offsetX)) {
    return ne.offsetX;
  }
  return null;
}
