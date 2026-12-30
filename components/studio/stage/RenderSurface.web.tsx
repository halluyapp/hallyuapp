import type { ComponentRef } from 'react';
/**
 * Web render surface: a DOM canvas driven by the shared PreviewEngine.
 */
import React, { useEffect, useRef } from 'react';
import { StyleSheet, View } from 'react-native';
import { playback, type StageController } from '../../../lib/studio/playback';
import type { StudioProject } from '../../../lib/studio/project';
import { PreviewEngine } from '../../../lib/studio/render/previewEngine';

export function RenderSurface({ project }: { project: StudioProject; role?: 'preview' | 'export' }) {
  const hostRef = useRef<ComponentRef<typeof View>>(null);
  const engineRef = useRef<PreviewEngine | null>(null);

  useEffect(() => {
    const host = hostRef.current as unknown as HTMLElement | null;
    if (!host || typeof document === 'undefined') return;
    const canvas = document.createElement('canvas');
    canvas.style.cssText = 'width:100%;height:100%;display:block';
    host.appendChild(canvas);
    const engine: PreviewEngine = new PreviewEngine(canvas, {
      onTime: (ms, isPlaying) => playback.report(ms, isPlaying),
      onEnded: () => playback.report(engine.currentMs, false),
    });
    engineRef.current = engine;
    const ctrl: StageController = {
      play: () => engine.play(),
      pause: () => engine.pause(),
      seek: (ms) => engine.seek(ms),
      setMuted: (m) => engine.setMuted(m),
      setSplitCompare: (on) => engine.setSplitCompare(on),
    };
    engine.setProject(project);
    playback.setDuration(engine.durationMs);
    playback.attach(ctrl);
    return () => {
      playback.detach(ctrl);
      engine.destroy();
      canvas.remove();
      engineRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    const engine = engineRef.current;
    if (!engine) return;
    engine.setProject(project);
    playback.setDuration(engine.durationMs);
  }, [project]);

  return <View ref={hostRef} style={StyleSheet.absoluteFill} pointerEvents="none" />;
}
