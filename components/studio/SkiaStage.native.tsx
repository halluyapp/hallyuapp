/**
 * Hallyu Cut — Native iOS / Android GPU Skia Compositor (Metal / Vulkan / OpenGL).
 *
 * Executes live GPU shaders (8-channel selective HSL, color grading matrix,
 * blur, vignette, procedural atmospheric/glitch SkSL overlays, feathered masks,
 * and Skia blend modes) over hardware-decoded video/image layers.
 */

import React, { useEffect, useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import {
  Blur,
  Canvas,
  ColorMatrix,
  Fill,
  Group,
  Image as SkiaImage,
  Mask,
  Paint,
  Path,
  Rect,
  RoundedRect,
  RuntimeShader,
  Shader,
  Skia,
  useImage,
} from '@shopify/react-native-skia';
import { effectiveGrade } from '../../lib/studio/catalogs';
import type { BlendMode as StudioBlendMode, MaskShape } from '../../lib/studio/registry';
import type { ClipModel, StudioProject, Timeline } from '../../lib/studio/project';
import {
  buildMaskSvgPath,
  CHROMA_KEY_SKSL,
  EFFECT_OVERLAY_SKSL,
  GRADE_HSL_SKSL,
  gradeToColorMatrix4x5,
  hexToNormalizedRgb,
  packHslUniforms,
} from '../../lib/studio/render/skiaShaders';

interface Props {
  project: StudioProject;
  timeline: Timeline;
  timeMs: number;
  width: number;
  height: number;
  splitCompare?: boolean;
  onFrameRendered?: (renderMs: number) => void;
}

const gradeEffect = (() => {
  try {
    return Skia.RuntimeEffect.Make(GRADE_HSL_SKSL);
  } catch {
    return null;
  }
})();

const chromaEffect = (() => {
  try {
    return Skia.RuntimeEffect.Make(CHROMA_KEY_SKSL);
  } catch {
    return null;
  }
})();

const fxOverlayEffect = (() => {
  try {
    return Skia.RuntimeEffect.Make(EFFECT_OVERLAY_SKSL);
  } catch {
    return null;
  }
})();

function toSkiaBlend(mode?: StudioBlendMode): 'screen' | 'multiply' | 'overlay' | 'lighten' | 'darken' | 'srcOver' {
  switch (mode) {
    case 'screen':
      return 'screen';
    case 'multiply':
      return 'multiply';
    case 'overlay':
      return 'overlay';
    case 'lighten':
      return 'lighten';
    case 'darken':
      return 'darken';
    default:
      return 'srcOver';
  }
}

function SkiaClipMaskLayer({
  clip,
  width,
  height,
  children,
}: {
  clip: ClipModel;
  width: number;
  height: number;
  children: React.ReactNode;
}) {
  const m = clip.mask;
  const skPath = useMemo(() => {
    if (!m || m.shape === 'none') return null;
    const svg = buildMaskSvgPath(m.shape as MaskShape, width, height, Math.max(16, m.w * width), Math.max(16, m.h * height));
    const parsed = Skia.Path.MakeFromSVGString(svg);
    if (!parsed) return null;
    const mat = Skia.Matrix();
    mat.translate(m.x * width, m.y * height);
    if (m.rotation) mat.rotate((m.rotation * Math.PI) / 180);
    return Skia.PathBuilder.Make().addPath(parsed, mat).detach();
  }, [m, width, height]);

  if (!m || m.shape === 'none' || !skPath) return <>{children}</>;

  const featherSigma = ((m.feather ?? 0) / 100) * Math.min(width, height) * 0.08;
  const maskTree = (
    <Group>
      {m.invert ? (
        <Group>
          <Rect x={0} y={0} width={width} height={height} color="#FFFFFF" />
          <Path path={skPath} color="#000000" blendMode="dstOut" />
        </Group>
      ) : (
        <Path path={skPath} color="#FFFFFF" />
      )}
      {featherSigma > 0.4 ? <Blur blur={featherSigma} /> : null}
    </Group>
  );

  return (
    <Mask mode="luminance" mask={maskTree}>
      {children}
    </Mask>
  );
}

export function SkiaStage({ project, timeline, timeMs, width, height, splitCompare = false, onFrameRendered }: Props) {
  const startStamp = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const windows = timeline.windows;
  let activeIndex = 0;
  for (let i = 0; i < windows.length; i++) if (timeMs >= windows[i]!.startMs) activeIndex = i;
  const win = windows[activeIndex];
  const clip = win?.clip ?? null;

  const stillImage = useImage(clip?.still ? clip.uri : undefined);

  const grade = useMemo(
    () => (clip ? effectiveGrade(clip.filterId, clip.grade, clip.filterIntensity ?? 1) : null),
    [clip],
  );
  const colorMatrix = useMemo(() => (grade ? gradeToColorMatrix4x5(grade) : null), [grade]);
  const hslPacked = useMemo(() => packHslUniforms(grade?.hsl), [grade?.hsl]);

  const gradeUniforms = useMemo(() => {
    const g = grade;
    return {
      resolution: [width, height],
      exposure: (g?.exposure ?? 0) / 100,
      contrast: (g?.contrast ?? 0) / 100,
      saturation: (g?.saturation ?? 0) / 100,
      temperature: (g?.temperature ?? 0) / 100,
      tint: (g?.tint ?? 0) / 100,
      fade: (g?.fade ?? 0) / 100,
      vignette: (g?.vignette ?? 0) / 100,
      hslH: hslPacked.hslH,
      hslS: hslPacked.hslS,
      hslL: hslPacked.hslL,
    };
  }, [grade, height, hslPacked, width]);

  const chromaUniforms = useMemo(() => {
    const key = clip?.chromaKey;
    return {
      keyColor: hexToNormalizedRgb(key?.color ?? '#00b140'),
      tolerance: Math.max(0.05, key?.tolerance ?? 0.25),
      edgeSoftness: (key?.edgeSoftness ?? 35) / 100,
      spill: (key?.spill ?? 40) / 100,
    };
  }, [clip?.chromaKey]);

  const fxTrackHidden = Boolean(project.tracks?.hiddenTracks?.includes('fx'));
  const activeTimedFx = useMemo(
    () =>
      fxTrackHidden
        ? []
        : (project.timelineEffects ?? []).filter((fx) => !fx.hidden && timeMs >= fx.startMs && timeMs <= fx.endMs),
    [fxTrackHidden, project.timelineEffects, timeMs],
  );

  const combinedFx = useMemo(() => {
    const ids = new Set<string>(clip?.effects ?? []);
    for (const tfx of activeTimedFx) ids.add(tfx.effectId);
    return Array.from(ids);
  }, [clip?.effects, activeTimedFx]);

  const fxUniforms = useMemo(() => {
    const has = (name: string) => combinedFx.some((id) => id.includes(name));
    const grain = (grade?.grain ?? 0) / 100 + (has('grain') || has('noise') ? 0.5 : 0);
    const scanline = has('scanline') || has('vhs') || has('crt') ? 0.75 : 0;
    const glow = has('bloom') || has('glow') || has('halation') || has('flare') ? 0.85 : 0;
    const glitch = has('glitch') || has('rgb') || has('tearing') || has('signal') ? 0.85 : 0;
    return {
      resolution: [width, height],
      timeSec: timeMs / 1000,
      grainAmount: Math.min(1, grain),
      scanlineAmount: scanline,
      glowAmount: glow,
      glitchAmount: glitch,
    };
  }, [combinedFx, grade?.grain, height, timeMs, width]);

  useEffect(() => {
    const end = typeof performance !== 'undefined' ? performance.now() : Date.now();
    onFrameRendered?.(Math.max(0.2, end - startStamp));
  });

  if (!clip || width <= 0 || height <= 0) return null;

  const useChromaShader = Boolean(clip.chromaKey?.on && chromaEffect);

  const paintLayer = (
    <Group blendMode={toSkiaBlend(clip.blendMode)}>
      {stillImage ? (
        <Group>
          <SkiaImage
            image={stillImage}
            x={0}
            y={0}
            width={width}
            height={height}
            fit={clip.fitMode === 'contain' ? 'contain' : clip.fitMode === 'fill' ? 'fill' : 'cover'}
          >
            {!splitCompare && gradeEffect ? (
              <RuntimeShader source={gradeEffect} uniforms={gradeUniforms}>
                {useChromaShader && chromaEffect ? (
                  <RuntimeShader source={chromaEffect} uniforms={chromaUniforms} />
                ) : null}
              </RuntimeShader>
            ) : (
              <>
                {useChromaShader && chromaEffect ? (
                  <RuntimeShader source={chromaEffect} uniforms={chromaUniforms} />
                ) : null}
                {colorMatrix && !splitCompare ? <ColorMatrix matrix={colorMatrix} /> : null}
              </>
            )}
          </SkiaImage>
        </Group>
      ) : null}

      {/* Shader Overlay Pass: SkSL procedural grain / scanlines / halation / glitch */}
      {fxOverlayEffect &&
      (fxUniforms.grainAmount > 0 || fxUniforms.scanlineAmount > 0 || fxUniforms.glowAmount > 0 || fxUniforms.glitchAmount > 0) ? (
        <Fill>
          <Shader source={fxOverlayEffect} uniforms={fxUniforms} />
        </Fill>
      ) : null}

      {/* Vignette layer */}
      {grade && grade.vignette > 0 && !splitCompare ? (
        <RoundedRect x={0} y={0} width={width} height={height} r={0}>
          <Paint
            style="stroke"
            strokeWidth={Math.min(width, height) * 0.28}
            color={`rgba(0,0,0,${Math.min(0.85, (grade.vignette / 100) * 0.72).toFixed(2)})`}
          >
            <Blur blur={Math.min(width, height) * 0.14} />
          </Paint>
        </RoundedRect>
      ) : null}
    </Group>
  );

  return (
    <View pointerEvents="none" style={StyleSheet.absoluteFill}>
      <Canvas style={StyleSheet.absoluteFill}>
        <SkiaClipMaskLayer clip={clip} width={width} height={height}>
          {paintLayer}
        </SkiaClipMaskLayer>
      </Canvas>
    </View>
  );
}
