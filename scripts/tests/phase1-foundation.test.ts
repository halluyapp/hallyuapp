import assert from 'node:assert/strict';
import test from 'node:test';

import {
  audioVolumeAt,
  easingProgress,
  overlayStateAt,
  sampleBezierY,
  sampleMotionPath,
} from '../../lib/studio/keyframes';
import {
  replaceClipMedia,
  slideClip,
  slipClip,
  splitClipAtPlayhead,
  toggleClipReverse,
  extractAudioFromClip,
} from '../../lib/studio/operations';
import {
  buildTimeline,
  canvasSize,
  clipDurationMs,
  emptyProject,
  estimateExportBytes,
  migrateProject,
  sourceTimeAt,
  SPEEDS,
  validateProject,
  type AudioTrackModel,
  type ClipModel,
  type OverlayModel,
  type StudioProject,
} from '../../lib/studio/project';
import { getSkiaCapability } from '../../lib/studio/skiaCapability';
import { encodeMonoWavBase64 } from '../../lib/studio/sttCore';
import { createStudioEngine } from '../../lib/studio/studioEngine';
import { getThumbCacheStats, thumbCacheKey } from '../../lib/studio/thumbs';
import { clampPlayheadMs, clampTimelineZoom, snapNormalizedStageCoord, timelinePxPerMs } from '../../lib/studio/timelineMath';
import { decodeWavPcmPeaks } from '../../lib/studio/waveform';

function makeClip(id: string, inMs = 0, outMs = 3000, sourceDurationMs = 8000): ClipModel {
  return {
    id,
    uri: `file:///${id}.mp4`,
    label: id,
    sourceDurationMs,
    inMs,
    outMs,
    speed: 1,
    volume: 1,
    muted: false,
    filterId: 'none',
    grade: null,
    effects: [],
    rotate: 0,
    flipH: false,
    flipV: false,
    fitMode: 'cover',
    kenBurns: null,
    transitionOut: null,
  };
}

test('StudioProject v2 hardening: 2.35:1 cinema ratio, 0.1x-10x speed, 200% audio, custom bitrate, HSL grade', () => {
  assert.ok(SPEEDS.includes(0.1));
  assert.ok(SPEEDS.includes(10));

  const base = emptyProject();
  const slowClip = { ...makeClip('slow', 0, 2000, 4000), speed: 0.1, volume: 1.85 };
  const fastClip = { ...makeClip('fast', 0, 5000, 8000), speed: 10 };
  assert.equal(clipDurationMs(slowClip), 20_000);
  assert.equal(clipDurationMs(fastClip), 500);
  assert.equal(sourceTimeAt(slowClip, 1000), 100);
  assert.equal(sourceTimeAt(fastClip, 250), 2500);

  const proj: StudioProject = migrateProject({
    ...base,
    ratio: '2.35:1',
    quality: '1080p',
    exportSettings: { resolution: '1080p', fps: 60, bitrateBps: 8_000_000, codec: 'hevc' },
    clips: [slowClip, fastClip],
    audio: [
      {
        id: 'aud-1',
        kind: 'voice',
        uri: 'file:///v.wav',
        label: 'Boosted VO',
        startMs: 0,
        sourceDurationMs: 4000,
        durationMs: 4000,
        volume: 1.8,
        fadeInMs: 0,
        fadeOutMs: 0,
        loop: false,
        voiceEffect: 'studio',
        noiseReduction: 45,
        voiceIsolation: 70,
      },
    ],
  });

  assert.equal(proj.ratio, '2.35:1');
  assert.equal(proj.clips[0]?.volume, 1.85);
  assert.equal(proj.audio[0]?.volume, 1.8);
  assert.equal(proj.audio[0]?.voiceEffect, 'studio');
  assert.deepEqual(canvasSize(proj), { width: 1920, height: 818 });

  const proj4k: StudioProject = { ...proj, exportSettings: { resolution: '4k', fps: 60 } };
  assert.equal(canvasSize(proj4k).width, 3840);
  assert.equal(canvasSize(proj4k).width % 2, 0);
  assert.equal(canvasSize(proj4k).height % 2, 0);

  const budget = estimateExportBytes(proj);
  assert.ok(budget.estimatedBytes > 10_000_000);
  assert.equal(validateProject(proj).filter((i) => i.level === 'error').length, 0);
});

test('keyframes.ts handles cubic bezier curves, filterIntensity/blur, motion paths, and audioVolumeAt', () => {
  assert.equal(sampleBezierY(0, [0.42, 0, 0.58, 1]), 0);
  assert.equal(sampleBezierY(1, [0.42, 0, 0.58, 1]), 1);
  const mid = sampleBezierY(0.5, [0.42, 0, 0.58, 1]);
  assert.ok(Math.abs(mid - 0.5) < 0.03);
  assert.equal(easingProgress('snap', 0.99), 0);
  assert.equal(easingProgress('snap', 1), 1);

  const ov: OverlayModel = {
    id: 'o1',
    kind: 'text',
    startMs: 0,
    endMs: 2000,
    x: 0.2,
    y: 0.2,
    scale: 1,
    rotation: 0,
    opacity: 1,
    text: 'Seoul',
    keyframes: [
      {
        atMs: 1000,
        ease: 'bezier',
        cubic: [0.22, 1, 0.36, 1],
        x: 0.8,
        y: 0.6,
        scale: 1.5,
        blur: 6,
        filterIntensity: 0.4,
      },
    ],
  };

  const midState = overlayStateAt(ov, 500)!;
  assert.ok(midState.x > 0.2 && midState.x < 0.8);
  assert.ok(midState.blurPx > 0 && midState.blurPx < 6);
  assert.ok(midState.filterIntensity > 0.4 && midState.filterIntensity < 1);

  const path = sampleMotionPath(ov, 10);
  assert.equal(path.length, 11);
  assert.ok(Math.abs(path[0]!.x - 0.2) < 0.01);
  assert.ok(Math.abs(path[path.length - 1]!.x - 0.8) < 0.01);

  const track: AudioTrackModel = {
    id: 'a1',
    kind: 'music',
    uri: 'file:///ost.wav',
    label: 'OST',
    startMs: 1000,
    sourceDurationMs: 10_000,
    durationMs: 4000,
    volume: 1,
    fadeInMs: 500,
    fadeOutMs: 500,
    loop: false,
    volumeKeyframes: [
      { atMs: 1500, volume: 1.6, ease: 'linear' },
      { atMs: 3500, volume: 0.4, ease: 'linear' },
    ],
  };
  assert.equal(audioVolumeAt(track, 500), 0);
  assert.ok(Math.abs(audioVolumeAt(track, 1250) - 0.8) < 0.05);
  assert.ok(Math.abs(audioVolumeAt(track, 2500) - 1.0) < 0.05);
  assert.equal(audioVolumeAt(track, 5000), 0);
});

test('operations.ts slipClip, slideClip, replaceClipMedia, toggleClipReverse, and boosted extractAudioFromClip', () => {
  const base = emptyProject();
  const c1 = makeClip('c1', 1000, 3000, 8000);
  const c2 = makeClip('c2', 2000, 4000, 8000);
  const c3 = makeClip('c3', 2000, 5000, 8000);
  c1.volume = 1.75;
  c1.filterId = 'seoul-warm';
  c1.effects = ['grain'];
  const proj: StudioProject = { ...base, clips: [c1, c2, c3] };

  // Slip preserves exact clip duration while shifting source window & recording offset
  const slipped = slipClip(proj, 'c1', 1500);
  assert.equal(slipped.clips[0]?.inMs, 2500);
  assert.equal(slipped.clips[0]?.outMs, 4500);
  assert.equal(slipped.clips[0]?.slipOffsetMs, 1500);

  // Slide adjusts neighbor windows while preserving total project timeline length
  const beforeTotal = buildTimeline(proj).totalMs;
  const slid = slideClip(proj, 'c2', 600);
  assert.equal(slid.shiftedMs, 600);
  assert.equal(slid.project.clips[0]?.outMs, 3600);
  assert.equal(slid.project.clips[2]?.inMs, 2600);
  assert.equal(buildTimeline(slid.project).totalMs, beforeTotal);

  // Replace media keeps filter & effects cleanly while fitting source bounds
  const replaced = replaceClipMedia(proj, 'c1', 'file:///replacement.mp4', 1500, { label: 'Reshoot' });
  assert.equal(replaced.clips[0]?.uri, 'file:///replacement.mp4');
  assert.equal(replaced.clips[0]?.sourceDurationMs, 1500);
  assert.equal(replaced.clips[0]?.inMs, 0);
  assert.equal(replaced.clips[0]?.outMs, 1500);
  assert.equal(replaced.clips[0]?.filterId, 'seoul-warm');
  assert.deepEqual(replaced.clips[0]?.effects, ['grain']);

  const reversed = toggleClipReverse(proj, 'c1');
  assert.equal(reversed.clips[0]?.reverse, true);

  const extracted = extractAudioFromClip(proj, 'c1');
  assert.equal(extracted.project.audio[0]?.volume, 1.75);
});

test('StudioEngine manages atomic commits, 50-step undo/redo, and single-undo gesture transactions', () => {
  const engine = createStudioEngine({ syncSession: false });
  const initial = engine.createProject({
    clips: [makeClip('c1', 0, 4000, 8000), makeClip('c2', 0, 4000, 8000)],
  });
  assert.equal(initial.clips.length, 2);

  // Continuous drag transaction collapses multiple mutations into ONE undo entry
  assert.equal(engine.beginTransaction('Drag overlay'), true);
  engine.addOverlay({
    kind: 'text',
    startMs: 0,
    endMs: 2000,
    x: 0.5,
    y: 0.5,
    scale: 1,
    rotation: 0,
    opacity: 1,
    text: 'Title',
  });
  const ovId = engine.getProject()!.overlays[0]!.id;
  engine.mutate((d) => ({
    ...d,
    overlays: d.overlays.map((o) => (o.id === ovId ? { ...o, x: 0.72 } : o)),
  }));
  engine.commitTransaction();

  assert.equal(engine.getState().undoCount, 1);
  assert.equal(engine.getProject()!.overlays[0]?.x, 0.72);

  engine.undo();
  assert.equal(engine.getProject()!.overlays.length, 0);
  assert.equal(engine.getState().canRedo, true);

  engine.redo();
  assert.equal(engine.getProject()!.overlays.length, 1);

  // Split & ratio edits
  const splitRes = engine.splitClip(2000, 'c1');
  assert.equal(splitRes.ok, true);
  assert.equal(engine.getProject()!.clips.length, 3);
  engine.setRatio('2.35:1');
  assert.equal(engine.getProject()!.ratio, '2.35:1');

  // Cancelled transaction rolls back all temporary mutations
  engine.beginTransaction('Cancelled move');
  engine.mutate((d) => ({ ...d, name: 'ShouldRevert' }));
  assert.equal(engine.getProject()!.name, 'ShouldRevert');
  engine.cancelTransaction();
  assert.equal(engine.getProject()!.name, 'Untitled Cut');
});

test('decodeWavPcmPeaks, thumbCacheKey, timelineMath, and Skia probe work cleanly', () => {
  // Generate asymmetric 16-bit WAV bytes so real peaks reflect envelope dynamics
  const samples = new Float32Array(1600);
  for (let i = 0; i < samples.length; i++) {
    const env = i < 800 ? 0.12 : 0.92;
    samples[i] = Math.sin((i / 40) * Math.PI * 2) * env;
  }
  const wavB64 = encodeMonoWavBase64(samples, 16000);
  const bytes = new Uint8Array(Buffer.from(wavB64, 'base64'));
  const peaks = decodeWavPcmPeaks(bytes, 16);
  assert.ok(peaks);
  assert.equal(peaks.length, 16);
  assert.ok(peaks[14]! > peaks[2]! * 3, `Expected louder tail peak (${peaks[14]}) than quiet intro (${peaks[2]})`);

  assert.equal(thumbCacheKey('file:///a.mp4', 1240, 192), 'file:///a.mp4::192::2');
  const stats = getThumbCacheStats();
  assert.equal(stats.maxMemoryEntries, 180);

  assert.equal(clampTimelineZoom(99), 8);
  assert.equal(clampTimelineZoom(0.05), 0.25);
  assert.ok(timelinePxPerMs(10_000, 2) > timelinePxPerMs(10_000, 1));
  assert.deepEqual(snapNormalizedStageCoord(0.509), { value: 0.5, snappedTo: 'center' });

  assert.equal(clampPlayheadMs(Number.NaN, 10_000), 0);
  const baseProj = { ...emptyProject(), clips: [makeClip('c1', 0, 3000, 8000)] };
  const nanSplit = splitClipAtPlayhead(baseProj, Number.NaN, 'c1');
  assert.equal(nanSplit.rightClipId, null);
  assert.equal(nanSplit.project.clips.length, 1);

  const skia = getSkiaCapability();
  assert.equal(typeof skia.available, 'boolean');
  assert.ok(skia.backend === 'canvas2d-web' || skia.backend === 'skia-native' || skia.backend === 'none');
});
