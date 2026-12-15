import assert from 'node:assert/strict';
import test from 'node:test';

import { adjustRgbSelectiveHsl, effectiveGrade, hasSelectiveHsl, MASK_REGISTRY, SPEED_CURVE_PRESETS } from '../../lib/studio/catalogs';
import { HSL_CHANNELS, migrateProject, NEUTRAL_GRADE, type GradeParams } from '../../lib/studio/project';
import { computeChromaKeyRgba, parseHexRgb } from '../../lib/studio/render/frame';
import { createFrameTelemetry } from '../../lib/studio/render/perfBenchmark';
import {
  buildMaskSvgPath,
  CHROMA_KEY_SKSL,
  EFFECT_OVERLAY_SKSL,
  GRADE_HSL_SKSL,
  gradeToColorMatrix4x5,
  hexToNormalizedRgb,
  packHslUniforms,
} from '../../lib/studio/render/skiaShaders';

test('effectiveGrade scales preset strength cleanly by filterIntensity in [0..1]', () => {
  const full = effectiveGrade('noir', null, 1);
  const half = effectiveGrade('noir', null, 0.5);
  const zero = effectiveGrade('noir', null, 0);

  assert.equal(full.saturation, -100);
  assert.equal(half.saturation, -50);
  assert.equal(zero.saturation, 0);
  assert.equal(zero.contrast, 0);
  assert.equal(half.vignette, Math.round(full.vignette * 0.5));
});

test('selective 8-channel HSL shifts targeted hues while preserving neutral grays and opposite channels', () => {
  const grade: GradeParams = {
    ...NEUTRAL_GRADE,
    hsl: { red: { h: 40, s: 50, l: 10 } },
  };
  assert.equal(hasSelectiveHsl(NEUTRAL_GRADE), false);
  assert.equal(hasSelectiveHsl(grade), true);

  // Neutral gray remains unchanged
  const [gr, gg, gb] = adjustRgbSelectiveHsl(128, 128, 128, grade.hsl!);
  assert.equal(gr, 128);
  assert.equal(gg, 128);
  assert.equal(gb, 128);

  // Pure green (~120 deg) is far outside Red (0 deg) +/- 46 deg window -> unchanged
  const [g2r, g2g, g2b] = adjustRgbSelectiveHsl(20, 210, 20, grade.hsl!);
  assert.deepEqual([g2r, g2g, g2b], [20, 210, 20]);

  // Strong red pixel gets shifted toward orange/yellow and brighter
  const [rr, rg, rb] = adjustRgbSelectiveHsl(220, 30, 30, grade.hsl!);
  assert.ok(rg > 30 || rr !== 220 || rb !== 30, 'red channel should shift under Red HSL adjustment');
});

test('SkSL shader sources, matrix conversion, HSL packing, and hex parsing match Skia uniforms', () => {
  const mat = gradeToColorMatrix4x5({ ...NEUTRAL_GRADE, contrast: 25, saturation: -50, fade: 20 });
  assert.equal(mat.length, 20);
  assert.ok(mat.every((v) => Number.isFinite(v)));

  const packed = packHslUniforms({
    red: { h: 50, s: -25, l: 10 },
    blue: { h: -100, s: 100, l: 0 },
  });
  assert.equal(packed.hslH.length, 8);
  assert.equal(packed.hslS.length, 8);
  assert.equal(packed.hslL.length, 8);
  assert.equal(packed.hslH[0], 0.5);
  assert.equal(packed.hslS[0], -0.25);
  assert.equal(packed.hslH[5], -1);
  assert.equal(packed.hslS[5], 1);
  assert.equal(HSL_CHANNELS.length, 8);

  const [kr, kg, kb] = hexToNormalizedRgb('#00FF80');
  assert.equal(kr, 0);
  assert.equal(kg, 1);
  assert.ok(Math.abs(kb - 128 / 255) < 0.002);

  assert.match(GRADE_HSL_SKSL, /uniform float hslH\[8\]/);
  assert.match(CHROMA_KEY_SKSL, /uniform float3 keyColor/);
  assert.match(CHROMA_KEY_SKSL, /uniform float spill/);
  assert.match(EFFECT_OVERLAY_SKSL, /uniform float glitchAmount/);
});

test('MASK_REGISTRY and SPEED_CURVE_PRESETS expose expanded CapCut sets and buildMaskSvgPath renders valid paths', () => {
  const shapeIds = MASK_REGISTRY.map((m) => m.id).filter((id) => id !== 'none');
  for (const needed of ['linear', 'circle', 'rect', 'heart', 'star', 'mirror', 'radial', 'split'] as const) {
    assert.ok(shapeIds.includes(needed), `Missing mask shape ${needed}`);
    const svg = buildMaskSvgPath(needed, 720, 1280, 400, 400);
    assert.ok(svg.startsWith('M '), `Expected SVG path for ${needed}`);
    assert.ok(svg.endsWith('Z'), `Expected closed SVG path for ${needed}`);
  }
  assert.ok(SPEED_CURVE_PRESETS.length >= 6);
  for (const p of SPEED_CURVE_PRESETS) {
    assert.ok(p.points.length >= 2);
  }
});

test('computeChromaKeyRgba keys exact color, softens edges, and suppresses color spill', () => {
  const [kr, kg, kb] = parseHexRgb('#00FF00');
  // Pure green key pixel becomes fully transparent
  const exact = computeChromaKeyRgba(0, 255, 0, 255, kr, kg, kb, 0.25, 40, 50);
  assert.equal(exact[3], 0);

  // Far non-green pixel (warm magenta) remains opaque and untouched
  const fg = computeChromaKeyRgba(230, 40, 180, 255, kr, kg, kb, 0.25, 40, 50);
  assert.equal(fg[3], 255);
  assert.deepEqual(fg.slice(0, 3), [230, 40, 180]);

  // Borderline green spill pixel gets desaturated toward luminance with spill=100 vs spill=0
  const noSpill = computeChromaKeyRgba(40, 200, 50, 255, kr, kg, kb, 0.22, 60, 0);
  const withSpill = computeChromaKeyRgba(40, 200, 50, 255, kr, kg, kb, 0.22, 60, 100);
  assert.ok(noSpill[3] > 0 && noSpill[3] < 255, 'Expected feathered edge alpha');
  assert.ok(withSpill[1] < noSpill[1], 'Spill suppression should pull green down toward luminance');
});

test('migrateProject preserves clamped filterIntensity and chroma edgeSoftness/spill fields', () => {
  const migrated = migrateProject({
    clips: [
      {
        id: 'c1',
        uri: 'file:///demo.mp4',
        sourceDurationMs: 4000,
        inMs: 0,
        outMs: 4000,
        speed: 1,
        volume: 1,
        muted: false,
        filterId: 'hallyu-rose',
        filterIntensity: 0.65,
        grade: null,
        effects: [],
        rotate: 0,
        flipH: false,
        flipV: false,
        kenBurns: null,
        transitionOut: null,
        chromaKey: { on: true, color: '#00b140', tolerance: 0.3, edgeSoftness: 55, spill: 70 },
      },
    ],
  });
  assert.equal(migrated.clips[0]?.filterIntensity, 0.65);
  assert.equal(migrated.clips[0]?.chromaKey?.edgeSoftness, 55);
  assert.equal(migrated.clips[0]?.chromaKey?.spill, 70);
});

test('createFrameTelemetry computes honest average, p95, slowFrames, and measured fps', () => {
  const tel = createFrameTelemetry('canvas2d-web', 5);
  assert.equal(tel.snapshot().totalFrames, 0);

  tel.record(8, 1000);
  tel.record(10, 1033);
  tel.record(12, 1066);
  const snap = tel.record(42, 1100); // >33.3ms slow frame
  assert.equal(snap.totalFrames, 4);
  assert.equal(snap.slowFrames, 1);
  assert.equal(snap.p95FrameMs, 42);
  assert.ok(snap.avgFrameMs > 15 && snap.avgFrameMs < 20);
  assert.equal(snap.fps, 30);
});
