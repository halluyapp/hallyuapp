/**
 * Web stub for SkiaStage — keeps `expo export -p web` free of native Skia / CanvasKit bindings.
 * Native iOS/Android bundles resolve `SkiaStage.native.tsx` automatically.
 */

import type { StudioProject, Timeline } from '../../lib/studio/project';

interface Props {
  project: StudioProject;
  timeline: Timeline;
  timeMs: number;
  width: number;
  height: number;
  splitCompare?: boolean;
  onFrameRendered?: (renderMs: number) => void;
}

export function SkiaStage(_props: Props) {
  return null;
}
