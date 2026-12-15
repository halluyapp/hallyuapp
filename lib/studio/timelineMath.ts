/**
 * Pure deterministic math for timeline zoom, playhead clamping, and stage snapping.
 * Kept dependency-free so Node unit tests can import directly without RN runtime bindings.
 */

export const MIN_TIMELINE_ZOOM = 0.25;
export const MAX_TIMELINE_ZOOM = 8;

export function clampTimelineZoom(zoom: number): number {
  if (!Number.isFinite(zoom)) return 1;
  return Number(Math.max(MIN_TIMELINE_ZOOM, Math.min(MAX_TIMELINE_ZOOM, zoom)).toFixed(2));
}

export function timelineBasePxPerMs(totalMs: number): number {
  const safeTotal = Math.max(1, totalMs);
  return Math.max(0.015, Math.min(0.14, 58_000 / safeTotal));
}

export function timelinePxPerMs(totalMs: number, zoom: number): number {
  return timelineBasePxPerMs(totalMs) * clampTimelineZoom(zoom);
}

export function clampPlayheadMs(ms: number, totalMs: number): number {
  if (!Number.isFinite(ms)) return 0;
  const max = Math.max(0, totalMs);
  return Math.max(0, Math.min(max, Math.round(ms)));
}

export function snapNormalizedStageCoord(
  value: number,
  threshold = 0.018,
): { value: number; snappedTo: 'center' | 'safe-min' | 'safe-max' | null } {
  const clamped = Math.max(0.03, Math.min(0.97, value));
  if (Math.abs(clamped - 0.5) <= threshold) return { value: 0.5, snappedTo: 'center' };
  if (Math.abs(clamped - 0.1) <= threshold) return { value: 0.1, snappedTo: 'safe-min' };
  if (Math.abs(clamped - 0.9) <= threshold) return { value: 0.9, snappedTo: 'safe-max' };
  return { value: Number(clamped.toFixed(4)), snappedTo: null };
}

export interface SafeZoneBox {
  topPct: number;
  bottomPct: number;
  leftPct: number;
  rightPct: number;
  actionRailRightPct: number;
}

export function safeZoneInsets(ratio: '9:16' | '1:1' | '4:5' | '16:9' | '2.35:1'): SafeZoneBox {
  if (ratio === '9:16') {
    return { topPct: 0.11, bottomPct: 0.22, leftPct: 0.06, rightPct: 0.16, actionRailRightPct: 0.14 };
  }
  if (ratio === '4:5' || ratio === '1:1') {
    return { topPct: 0.08, bottomPct: 0.12, leftPct: 0.06, rightPct: 0.06, actionRailRightPct: 0 };
  }
  return { topPct: 0.08, bottomPct: 0.1, leftPct: 0.06, rightPct: 0.06, actionRailRightPct: 0 };
}

export function formatTimecodeWithFrames(ms: number, fps = 30): string {
  const safeMs = Number.isFinite(ms) ? Math.max(0, ms) : 0;
  const safeFps = Math.max(1, Math.min(120, Math.round(fps || 30)));
  const totalSeconds = Math.floor(safeMs / 1000);
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  const remMs = safeMs - totalSeconds * 1000;
  const frames = Math.min(safeFps - 1, Math.floor((remMs / 1000) * safeFps));
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${String(frames).padStart(2, '0')}`;
}

