/**
 * Hallyu Cut — Real-time Render Performance Telemetry.
 *
 * Tracks genuine measured frame durations & inter-frame pacing intervals without
 * fabricated numbers so Web and Native Skia previews expose honest live metrics.
 */

export interface TelemetrySnapshot {
  avgFrameMs: number;
  p95FrameMs: number;
  fps: number;
  slowFrames: number;
  totalFrames: number;
  backend: 'skia-native' | 'canvas2d-web';
}

export function createFrameTelemetry(
  backend: 'skia-native' | 'canvas2d-web',
  windowSize = 24,
) {
  const cap = Math.max(4, Math.min(120, Math.round(windowSize)));
  const renderDurations: number[] = [];
  const tickTimestamps: number[] = [];
  let totalFrames = 0;
  let slowFrames = 0;

  const snapshot = (): TelemetrySnapshot => {
    const n = renderDurations.length;
    if (n === 0) {
      return { avgFrameMs: 0, p95FrameMs: 0, fps: 0, slowFrames: 0, totalFrames: 0, backend };
    }
    const sum = renderDurations.reduce((a, b) => a + b, 0);
    const avgFrameMs = Number((sum / n).toFixed(1));
    const sorted = [...renderDurations].sort((a, b) => a - b);
    const p95Idx = Math.min(n - 1, Math.floor(n * 0.95));
    const p95FrameMs = Number((sorted[p95Idx] ?? avgFrameMs).toFixed(1));

    let fps = 0;
    if (tickTimestamps.length >= 3) {
      const spanMs = tickTimestamps[tickTimestamps.length - 1]! - tickTimestamps[0]!;
      const meanInterval = spanMs / (tickTimestamps.length - 1);
      if (spanMs > 30 && meanInterval > 1 && meanInterval <= 200) {
        fps = Math.round(1000 / meanInterval);
      }
    }

    return {
      avgFrameMs,
      p95FrameMs,
      fps,
      slowFrames,
      totalFrames,
      backend,
    };
  };

  const record = (renderMs: number, timestampMs?: number): TelemetrySnapshot => {
    const cleanMs = Math.max(0.1, Number.isFinite(renderMs) ? renderMs : 0.1);
    const ts = typeof timestampMs === 'number' && Number.isFinite(timestampMs)
      ? timestampMs
      : (typeof performance !== 'undefined' ? performance.now() : Date.now());

    totalFrames += 1;
    if (cleanMs > 33.3) slowFrames += 1;

    renderDurations.push(cleanMs);
    if (renderDurations.length > cap) renderDurations.shift();

    tickTimestamps.push(ts);
    if (tickTimestamps.length > cap) tickTimestamps.shift();

    return snapshot();
  };

  const reset = () => {
    renderDurations.length = 0;
    tickTimestamps.length = 0;
    totalFrames = 0;
    slowFrames = 0;
  };

  return { record, snapshot, reset };
}
