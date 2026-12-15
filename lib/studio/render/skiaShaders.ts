/**
 * Hallyu Cut — GPU SkSL Shaders, 4x5 Color Matrix, Selective HSL Uniforms & SVG Mask Geometry.
 *
 * Pure and runtime-agnostic: imported by SkiaStage.native.tsx (GPU Metal/Vulkan via
 * @shopify/react-native-skia), Web Canvas/LUT parity helpers, and Node unit tests.
 */

import { HSL_CHANNELS, type GradeParams, type HslChannel, type HslChannelAdjust } from '../project';
import type { MaskShape } from '../registry';

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

/**
 * Converts `GradeParams` into a 4x5 row-major RGBA ColorMatrix for Skia `<ColorMatrix>`
 * or Canvas2D pixel transforms.
 */
export function gradeToColorMatrix4x5(grade: GradeParams): number[] {
  const expGain = Math.max(0.25, 1 + ((grade.exposure ?? 0) + (grade.whites ?? 0) * 0.25) / 110);
  const brightBias = ((grade.brightness ?? 0) * 0.65 + (grade.shadows ?? 0) * 0.2) / 255;
  const c = Math.max(0.2, 1 + ((grade.contrast ?? 0) + ((grade.highlights ?? 0) - (grade.blacks ?? 0)) * 0.16) / 110);
  const s = Math.max(0, 1 + (grade.saturation ?? 0) / 100);
  const temp = clamp((grade.temperature ?? 0) / 100, -1, 1);
  const tint = clamp((grade.tint ?? 0) / 100, -1, 1);
  const fadeLift = clamp((grade.fade ?? 0) / 320, 0, 0.35);

  // Rec.709 luminance weights
  const lr = 0.2126;
  const lg = 0.7152;
  const lb = 0.0722;

  const sr = (1 - s) * lr;
  const sg = (1 - s) * lg;
  const sb = (1 - s) * lb;

  const rGain = expGain * (1 + temp * 0.14 - tint * 0.04);
  const gGain = expGain * (1 + tint * 0.12);
  const bGain = expGain * (1 - temp * 0.14 - tint * 0.04);

  const scaleR = c * (1 - fadeLift * 0.4) * rGain;
  const scaleG = c * (1 - fadeLift * 0.4) * gGain;
  const scaleB = c * (1 - fadeLift * 0.4) * bGain;

  const cBias = (0.5 * (1 - c) + brightBias) + fadeLift;

  return [
    (sr + s) * scaleR, sg * scaleR, sb * scaleR, 0, cBias,
    sr * scaleG, (sg + s) * scaleG, sb * scaleG, 0, cBias,
    sr * scaleB, sg * scaleB, (sb + s) * scaleB, 0, cBias,
    0, 0, 0, 1, 0,
  ];
}

export interface PackedHslUniforms {
  hslH: number[];
  hslS: number[];
  hslL: number[];
}

/**
 * Packs 8-channel selective HSL controls (Red..Magenta) into fixed 8-element arrays
 * matching `GRADE_HSL_SKSL` uniforms.
 */
export function packHslUniforms(hsl?: Partial<Record<HslChannel, HslChannelAdjust>>): PackedHslUniforms {
  const hslH = new Array<number>(8).fill(0);
  const hslS = new Array<number>(8).fill(0);
  const hslL = new Array<number>(8).fill(0);
  if (!hsl) return { hslH, hslS, hslL };
  HSL_CHANNELS.forEach((ch, idx) => {
    const a = hsl[ch.id];
    if (!a) return;
    hslH[idx] = clamp(a.h / 100, -1, 1);
    hslS[idx] = clamp(a.s / 100, -1, 1);
    hslL[idx] = clamp(a.l / 100, -1, 1);
  });
  return { hslH, hslS, hslL };
}

/** Parse CSS hex string into normalized [r, g, b] in 0..1 for SkSL vec3 uniforms. */
export function hexToNormalizedRgb(hex: string): [number, number, number] {
  const clean = (hex || '#00b140').replace('#', '').trim();
  if (clean.length === 3) {
    return [
      clamp((parseInt(clean[0]! + clean[0]!, 16) || 0) / 255, 0, 1),
      clamp((parseInt(clean[1]! + clean[1]!, 16) || 180) / 255, 0, 1),
      clamp((parseInt(clean[2]! + clean[2]!, 16) || 0) / 255, 0, 1),
    ];
  }
  return [
    clamp((parseInt(clean.slice(0, 2), 16) || 0) / 255, 0, 1),
    clamp((parseInt(clean.slice(2, 4), 16) || 180) / 255, 0, 1),
    clamp((parseInt(clean.slice(4, 6), 16) || 0) / 255, 0, 1),
  ];
}

/**
 * GPU SkSL Shader 1 — Color Grading, 8-Channel Selective HSL, Film Fade & Vignette.
 * Compiles with `Skia.RuntimeEffect.Make(GRADE_HSL_SKSL)` on iOS Metal & Android Vulkan/GL.
 */
export const GRADE_HSL_SKSL = `
uniform shader image;
uniform float2 resolution;
uniform float exposure;
uniform float contrast;
uniform float saturation;
uniform float temperature;
uniform float tint;
uniform float fade;
uniform float vignette;
uniform float hslH[8];
uniform float hslS[8];
uniform float hslL[8];

float3 rgb2hsl(float3 c) {
  float cmax = max(c.r, max(c.g, c.b));
  float cmin = min(c.r, min(c.g, c.b));
  float d = cmax - cmin;
  float l = (cmax + cmin) * 0.5;
  float h = 0.0;
  float s = 0.0;
  if (d > 0.0001) {
    s = d / (1.0 - abs(2.0 * l - 1.0) + 0.0001);
    if (cmax == c.r) h = mod((c.g - c.b) / d, 6.0);
    else if (cmax == c.g) h = (c.b - c.r) / d + 2.0;
    else h = (c.r - c.g) / d + 4.0;
    h = mod(h * 60.0 + 360.0, 360.0);
  }
  return float3(h, s, l);
}

float hue2rgb(float p, float q, float t) {
  if (t < 0.0) t += 1.0;
  if (t > 1.0) t -= 1.0;
  if (t < 1.0 / 6.0) return p + (q - p) * 6.0 * t;
  if (t < 0.5) return q;
  if (t < 2.0 / 3.0) return p + (q - p) * (2.0 / 3.0 - t) * 6.0;
  return p;
}

float3 hsl2rgb(float3 hsl) {
  float h = hsl.x / 360.0;
  float s = hsl.y;
  float l = hsl.z;
  if (s <= 0.0001) return float3(l);
  float q = l < 0.5 ? l * (1.0 + s) : l + s - l * s;
  float p = 2.0 * l - q;
  return float3(hue2rgb(p, q, h + 1.0 / 3.0), hue2rgb(p, q, h), hue2rgb(p, q, h - 1.0 / 3.0));
}

half4 main(float2 xy) {
  half4 tex = image.eval(xy);
  float3 rgb = clamp(float3(tex.rgb), 0.0, 1.0);

  // Exposure, temperature, tint, contrast, saturation
  rgb *= (1.0 + exposure * 0.85);
  rgb.r *= (1.0 + temperature * 0.16);
  rgb.b *= (1.0 - temperature * 0.16);
  rgb.g *= (1.0 + tint * 0.14);
  rgb = (rgb - 0.5) * (1.0 + contrast) + 0.5;
  float lum = dot(rgb, float3(0.2126, 0.7152, 0.0722));
  rgb = mix(float3(lum), rgb, max(0.0, 1.0 + saturation));
  rgb = clamp(rgb, 0.0, 1.0);

  // 8-channel selective HSL (0, 30, 58, 120, 180, 225, 275, 320 deg)
  float3 hsl = rgb2hsl(rgb);
  float centers[8];
  centers[0] = 0.0; centers[1] = 30.0; centers[2] = 58.0; centers[3] = 120.0;
  centers[4] = 180.0; centers[5] = 225.0; centers[6] = 275.0; centers[7] = 320.0;
  float dh = 0.0; float ds = 0.0; float dl = 0.0;
  for (int i = 0; i < 8; i++) {
    float dist = abs(hsl.x - centers[i]);
    if (dist > 180.0) dist = 360.0 - dist;
    float w = max(0.0, 1.0 - dist / 46.0);
    dh += hslH[i] * 32.0 * w;
    ds += hslS[i] * w;
    dl += hslL[i] * 0.35 * w;
  }
  if (hsl.y > 0.002 && (abs(dh) + abs(ds) + abs(dl) > 0.0001)) {
    hsl.x = mod(hsl.x + dh + 360.0, 360.0);
    hsl.y = clamp(hsl.y * (1.0 + ds), 0.0, 1.0);
    hsl.z = clamp(hsl.z + dl, 0.0, 1.0);
    rgb = hsl2rgb(hsl);
  }

  // Lifted fade & radial vignette
  rgb = rgb * (1.0 - fade * 0.25) + float3(fade * 0.16);
  if (vignette > 0.001) {
    float2 uv = xy / max(resolution, float2(1.0));
    float d = length(uv - float2(0.5)) * 1.414;
    float vig = smoothstep(0.42, 1.08, d) * vignette * 0.78;
    rgb *= clamp(1.0 - vig, 0.0, 1.0);
  }

  return half4(half3(clamp(rgb, 0.0, 1.0)), tex.a);
}
`;

/**
 * GPU SkSL Shader 2 — Chroma Key with Tolerance, Edge Feathering & Spill Suppression.
 */
export const CHROMA_KEY_SKSL = `
uniform shader image;
uniform float3 keyColor;
uniform float tolerance;
uniform float edgeSoftness;
uniform float spill;

half4 main(float2 xy) {
  half4 tex = image.eval(xy);
  float3 rgb = float3(tex.rgb);
  float d = distance(rgb, keyColor);
  float thresh = max(0.04, tolerance);
  float feather = max(0.02, edgeSoftness * 0.35);
  float alpha = smoothstep(thresh - feather * 0.4, thresh + feather, d);

  if (spill > 0.001) {
    float keyStrength = 1.0 - smoothstep(thresh, thresh + feather * 2.2, d);
    float luma = dot(rgb, float3(0.2126, 0.7152, 0.0722));
    rgb = mix(rgb, float3(luma), clamp(keyStrength * spill, 0.0, 1.0));
  }

  return half4(half3(clamp(rgb, 0.0, 1.0)) * alpha, half(alpha) * tex.a);
}
`;

/**
 * GPU SkSL Shader 3 — Procedural Atmosphere / Film Scanline / Glow / Vignette Overlay.
 */
export const EFFECT_OVERLAY_SKSL = `
uniform float2 resolution;
uniform float timeSec;
uniform float grainAmount;
uniform float scanlineAmount;
uniform float glowAmount;
uniform float glitchAmount;

float hash(float2 p) {
  return fract(sin(dot(p, float2(127.1, 311.7))) * 43758.5453123);
}

half4 main(float2 xy) {
  float2 uv = xy / max(resolution, float2(1.0));
  float3 col = float3(0.0);
  float a = 0.0;

  if (scanlineAmount > 0.001) {
    float line = 0.5 + 0.5 * sin(xy.y * 1.4 + timeSec * 12.0);
    a = max(a, line * scanlineAmount * 0.24);
  }
  if (grainAmount > 0.001) {
    float n = hash(floor(xy * 0.5) + float2(fract(timeSec * 24.0) * 53.0));
    col += float3(n);
    a = max(a, grainAmount * 0.16);
  }
  if (glowAmount > 0.001) {
    float radial = max(0.0, 1.0 - length(uv - float2(0.5)) * 1.4);
    col += float3(1.0, 0.85, 0.92) * radial;
    a = max(a, radial * glowAmount * 0.32);
  }
  if (glitchAmount > 0.001) {
    float band = step(0.88, hash(float2(floor(uv.y * 22.0), floor(timeSec * 16.0))));
    col += float3(0.95, 0.15, 0.55) * band;
    a = max(a, band * glitchAmount * 0.42);
  }

  return half4(half3(clamp(col, 0.0, 1.0)), half(clamp(a, 0.0, 0.85)));
}
`;

/**
 * Generates deterministic SVG Path strings for every mask shape (`rect`, `circle`,
 * `heart`, `star`, `mirror`, `linear`, `radial`, `split`) inside a centered local box.
 */
export function buildMaskSvgPath(
  shape: MaskShape,
  W: number,
  H: number,
  mw: number,
  mh: number,
): string {
  const hw = Math.max(8, mw / 2);
  const hh = Math.max(8, mh / 2);

  switch (shape) {
    case 'circle':
    case 'radial': {
      // Two SVG arcs form a clean ellipse centered at (0,0)
      return `M ${-hw} 0 A ${hw} ${hh} 0 1 0 ${hw} 0 A ${hw} ${hh} 0 1 0 ${-hw} 0 Z`;
    }
    case 'heart': {
      const s = Math.min(hw, hh);
      return [
        `M 0 ${(s * 0.78).toFixed(2)}`,
        `C ${(-s * 1.15).toFixed(2)} ${(s * 0.1).toFixed(2)}, ${(-s * 0.95).toFixed(2)} ${(-s * 0.92).toFixed(2)}, 0 ${(-s * 0.34).toFixed(2)}`,
        `C ${(s * 0.95).toFixed(2)} ${(-s * 0.92).toFixed(2)}, ${(s * 1.15).toFixed(2)} ${(s * 0.1).toFixed(2)}, 0 ${(s * 0.78).toFixed(2)}`,
        'Z',
      ].join(' ');
    }
    case 'star': {
      const outerR = Math.min(hw, hh);
      const innerR = outerR * 0.44;
      const pts: string[] = [];
      for (let i = 0; i < 10; i++) {
        const angle = -Math.PI / 2 + (i * Math.PI) / 5;
        const r = i % 2 === 0 ? outerR : innerR;
        pts.push(`${i === 0 ? 'M' : 'L'} ${(Math.cos(angle) * r).toFixed(2)} ${(Math.sin(angle) * r).toFixed(2)}`);
      }
      return `${pts.join(' ')} Z`;
    }
    case 'mirror': {
      // Twin vertical mirrored bars separated by a center gap
      const barW = Math.max(8, hw * 0.72);
      const gap = Math.max(6, hw * 0.22);
      return [
        `M ${-(gap + barW)} ${-hh} H ${-gap} V ${hh} H ${-(gap + barW)} Z`,
        `M ${gap} ${-hh} H ${gap + barW} V ${hh} H ${gap} Z`,
      ].join(' ');
    }
    case 'split': {
      return `M ${-W / 2} ${-H / 2} H 0 V ${H / 2} H ${-W / 2} Z`;
    }
    case 'linear': {
      return `M ${-W} ${-hh} H ${W} V ${hh} H ${-W} Z`;
    }
    case 'rect':
    default: {
      return `M ${-hw} ${-hh} H ${hw} V ${hh} H ${-hw} Z`;
    }
  }
}
