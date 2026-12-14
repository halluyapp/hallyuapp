import assert from 'node:assert/strict';
import test from 'node:test';
import {
  CUT_TEMPLATES,
  EFFECTS,
  FILTERS,
  TEXT_PRESETS,
  TRANSITIONS,
} from '../lib/studio/catalogs';
import { buildProjectFromTemplate, buildStarterDemoProject } from '../lib/studio/demoCut';
import { buildFfmpegGraph, XFADE_MAP } from '../lib/studio/export/ffmpegGraph';
import { applyNariProposal, validateNariProposal } from '../lib/studio/nariCut';
import {
  applyClipAttributes,
  detectBeatMarkersMs,
  duplicateClip,
  exportOverlaysToSrt,
  extractClipAttributes,
  insertFreezeFrame,
  parseSubtitlesToOverlays,
  relinkClipUri,
  reorderClip,
  rippleDeleteClip,
  splitAudioTrackAt,
  splitClipAtPlayhead,
  trimClip,
  upsertOverlayKeyframe,
} from '../lib/studio/operations';
import {
  buildTimeline,
  clipDurationMs,
  emptyProject,
  migrateProject,
  sourceTimeAt,
  timelineMsForSourceTime,
  type ClipModel,
} from '../lib/studio/project';
import { auditProjectFeatures, EFFECT_REGISTRY, TRANSITION_REGISTRY } from '../lib/studio/registry';
import { overlayStateAt } from '../lib/studio/render/frame';

function makeClip(id: string, durationMs = 4000): ClipModel {
  return {
    id,
    uri: `file:///${id}.mp4`,
    sourceDurationMs: durationMs,
    inMs: 0,
    outMs: durationMs,
    speed: 1,
    volume: 1,
    muted: false,
    filterId: 'none',
    grade: null,
    effects: [],
    rotate: 0,
    flipH: false,
    flipV: false,
    kenBurns: null,
    transitionOut: null,
  };
}

test('emptyProject defaults watermark and outro to false (v2)', () => {
  const p = emptyProject();
  assert.equal(p.v, 2);
  assert.equal(p.watermark, false);
  assert.equal(p.outro, false);
});

test('migrateProject preserves legacy v1 explicit watermark while upgrading schema to v2', () => {
  const migrated = migrateProject({
    v: 1,
    ratio: '16:9',
    watermark: true,
    outro: false,
    clips: [makeClip('c1', 3000)],
    overlays: [],
    audio: [],
  });
  assert.equal(migrated.v, 2);
  assert.equal(migrated.watermark, true);
  assert.equal(migrated.ratio, '16:9');
  assert.equal(migrated.clips[0]?.fitMode, 'cover');
});

test('speed ramp curve integrates duration and reverses cleanly', () => {
  const clip: ClipModel = {
    ...makeClip('ramp1', 4000),
    speedRamp: {
      presetId: 'montage',
      points: [
        { t: 0, speed: 2 },
        { t: 1, speed: 2 },
      ],
    },
  };
  assert.equal(clipDurationMs(clip), 2000);
  assert.equal(Math.round(sourceTimeAt(clip, 1000)), 2000);
  assert.equal(Math.round(timelineMsForSourceTime(clip, 2000)), 1000);

  clip.reverse = true;
  assert.equal(Math.round(sourceTimeAt(clip, 500)), 3000);
});

test('timeline operations split, trim, reorder, duplicate, freeze-frame, and ripple delete cleanly', () => {
  const base = emptyProject();
  base.clips = [makeClip('c1', 4000), makeClip('c2', 4000)];
  base.overlays = [
    {
      id: 'o1',
      kind: 'text',
      startMs: 5000,
      endMs: 6500,
      x: 0.5,
      y: 0.5,
      scale: 1,
      rotation: 0,
      opacity: 1,
      text: 'Later title',
    },
  ];

  // Split c1 at 2000ms
  const split = splitClipAtPlayhead(base, 2000, 'c1');
  assert.ok(split.rightClipId);
  assert.equal(split.project.clips.length, 3);
  assert.equal(split.project.clips[0]?.outMs, 2000);
  assert.equal(split.project.clips[1]?.inMs, 2000);

  // Trim
  const trimmed = trimClip(split.project, 'c1', 200, 1800);
  assert.equal(trimmed.clips[0]?.inMs, 200);
  assert.equal(trimmed.clips[0]?.outMs, 1800);

  // Reorder & Duplicate
  const reordered = reorderClip(base, 'c2', 0);
  assert.equal(reordered.clips[0]?.id, 'c2');
  const dup = duplicateClip(base, 'c1');
  assert.equal(dup.project.clips.length, 3);

  // Freeze frame
  const frz = insertFreezeFrame(base, 'c1', 'data:image/png;base64,AA==', 1500);
  assert.equal(frz.project.clips.length, 3);
  assert.equal(frz.project.clips[1]?.still, true);
  assert.equal(clipDurationMs(frz.project.clips[1]!), 1500);

  // Ripple delete c1 shifts downstream overlay from 5000ms -> 1000ms
  const rippled = rippleDeleteClip(base, 'c1');
  assert.equal(rippled.clips.length, 1);
  assert.equal(rippled.overlays[0]?.startMs, 1000);
});

test('copy/paste clip attributes and overlay keyframe easing interpolate accurately', () => {
  const base = emptyProject();
  base.clips = [
    { ...makeClip('a', 3000), filterId: 'seoul-nights', effects: ['bokeh'], speed: 1.5 },
    makeClip('b', 3000),
  ];
  const attrs = extractClipAttributes(base.clips[0]!);
  const pasted = applyClipAttributes(base, 'b', attrs);
  assert.equal(pasted.clips[1]?.filterId, 'seoul-nights');
  assert.deepEqual(pasted.clips[1]?.effects, ['bokeh']);
  assert.equal(pasted.clips[1]?.speed, 1.5);

  base.overlays = [
    {
      id: 'ov1',
      kind: 'text',
      startMs: 0,
      endMs: 2000,
      x: 0.2,
      y: 0.2,
      scale: 1,
      rotation: 0,
      opacity: 1,
      text: 'Move',
    },
  ];
  let withKf = upsertOverlayKeyframe(base, 'ov1', 0, 'linear');
  withKf.overlays[0]!.x = 0.8;
  withKf = upsertOverlayKeyframe(withKf, 'ov1', 2000, 'linear');
  const mid = overlayStateAt(withKf.overlays[0]!, 1000);
  assert.ok(mid);
  assert.ok(Math.abs(mid.x - 0.5) < 0.02);

  // Snap easing holds value until keyframe timestamp
  withKf.overlays[0]!.keyframes![1]!.ease = 'snap';
  const beforeSnap = overlayStateAt(withKf.overlays[0]!, 1500);
  assert.ok(beforeSnap && Math.abs(beforeSnap.x - 0.2) < 0.01);
});

test('SRT/VTT import/export round-trip and audio beat detection', () => {
  const srt = `1
00:00:01,000 --> 00:00:03,000
Mina: Did you see the rain?

2
00:00:04,500 --> 00:00:06,000
Wait for me.`;
  const parsed = parseSubtitlesToOverlays(srt);
  assert.equal(parsed.length, 2);
  assert.equal(parsed[0]?.speaker, 'Mina');
  assert.equal(parsed[0]?.text, 'Did you see the rain?');
  assert.equal(parsed[0]?.startMs, 1000);
  assert.ok((parsed[0]?.words?.length ?? 0) >= 4);

  const exportedVtt = exportOverlaysToSrt(parsed, 'vtt');
  assert.ok(exportedVtt.startsWith('WEBVTT'));
  const reparsed = parseSubtitlesToOverlays(exportedVtt);
  assert.equal(reparsed.length, 2);

  // Beat markers & audio track split
  const peaks = [0.1, 0.9, 0.2, 0.1, 0.88, 0.15, 0.1, 0.92, 0.2];
  const beats = detectBeatMarkersMs(peaks, 4500, 500);
  assert.ok(beats.length >= 2);

  const proj = emptyProject();
  proj.audio = [
    {
      id: 'a1',
      kind: 'music',
      uri: 'https://example.com/song.mp3',
      label: 'OST',
      startMs: 0,
      sourceDurationMs: 10000,
      durationMs: 6000,
      volume: 0.8,
      fadeInMs: 0,
      fadeOutMs: 0,
      loop: false,
    },
  ];
  const splitAud = splitAudioTrackAt(proj, 'a1', 2500);
  assert.equal(splitAud.audio.length, 2);
  assert.equal(splitAud.audio[1]?.startMs, 2500);
});

test('missing media relink clears missing flag cleanly', () => {
  const proj = emptyProject();
  proj.clips = [{ ...makeClip('m1', 3000), missing: true }];
  const relinked = relinkClipUri(proj, 'm1', 'file:///restored.mp4', 5000);
  assert.equal(relinked.clips[0]?.missing, false);
  assert.equal(relinked.clips[0]?.uri, 'file:///restored.mp4');
  assert.equal(relinked.clips[0]?.sourceDurationMs, 5000);
});

test('registry integrity: 46 unique transitions, 80+ effects, 25 filters, 14 presets, 20 templates', () => {
  assert.equal(TRANSITION_REGISTRY.length, 46);
  assert.equal(new Set(TRANSITION_REGISTRY.map((t) => t.id)).size, 46);
  assert.equal(TRANSITIONS.length, 46);

  assert.ok(EFFECT_REGISTRY.length >= 80);
  assert.equal(new Set(EFFECT_REGISTRY.map((e) => e.id)).size, EFFECT_REGISTRY.length);
  assert.equal(EFFECTS.length, EFFECT_REGISTRY.length);

  assert.equal(FILTERS.length, 25);
  assert.equal(TEXT_PRESETS.length, 14);
  assert.equal(CUT_TEMPLATES.length, 20);

  // Every transition in registry must have an explicit entry in ffmpeg XFADE_MAP
  for (const t of TRANSITION_REGISTRY) {
    assert.ok(Object.prototype.hasOwnProperty.call(XFADE_MAP, t.id), `Missing XFADE_MAP key for ${t.id}`);
  }
});

test('ffmpegGraph and compatibility audit report procedural and PiP operations honestly', () => {
  const proj = emptyProject();
  proj.clips = [
    { ...makeClip('c1', 3000), effects: ['neon-edge'], transitionOut: { id: 'heart-iris', durationMs: 400 }, crop: { x: 0.1, y: 0.1, w: 0.8, h: 0.8 } },
    makeClip('c2', 3000),
  ];
  const graph = buildFfmpegGraph(proj, {
    clipPaths: { c1: '/tmp/c1.mp4', c2: '/tmp/c2.mp4' },
    audioPaths: {},
    fontPath: '/tmp/font.ttf',
    outPath: '/tmp/out.mp4',
  });
  assert.ok(graph.unsupported.includes('neon-edge'));
  assert.ok(graph.unsupported.includes('transition:heart-iris'));
  assert.ok(graph.unsupported.includes('clip-crop'));

  const compat = auditProjectFeatures(proj);
  // Phones render through the same engine as web now — no native-only downgrades.
  assert.deepEqual(compat.previewOnlyIds, []);
  assert.deepEqual(compat.nativeWarnings, compat.webWarnings);
});

test('validateNariProposal rejects hallucinated clipIds, out-of-range trims, and unknown effects while preserving partial apply', () => {
  const proj = emptyProject();
  proj.clips = [makeClip('real_clip_1', 3000), makeClip('real_clip_2', 3000)];

  const rawProposal = {
    title: 'Dramatic Cut',
    creativeDirection: 'Tight cuts on look',
    ratio: '9:16',
    clips: [
      {
        clipId: 'real_clip_1',
        inMs: 200,
        outMs: 2200,
        filterId: 'hallyu-rose',
        effects: ['bokeh', 'nonexistent_fx_123'],
        transitionOut: { id: 'crossfade', durationMs: 400 },
        reason: 'Matches warm scene',
        confidence: 'high',
      },
      {
        clipId: 'real_clip_2',
        inMs: 0,
        outMs: 99999, // invalid out-of-range!
        filterId: 'fake_filter',
        reason: 'Over bounds',
      },
      {
        clipId: 'hallucinated_clip_99',
        filterId: 'noir',
      },
    ],
    overlays: [
      { kind: 'text', text: 'Wait for me', preset: 'drama-sub', startMs: 100, endMs: 1900, reason: 'Hook' },
    ],
  };

  const validated = validateNariProposal(rawProposal, proj, {
    analysisMode: 'metadata_only',
    frames: [],
    unavailableReason: 'Frame inspection disabled',
  });

  assert.equal(validated.analysisMode, 'metadata_only');
  assert.equal(validated.clipDecisions.length, 2); // hallucinated clip dropped
  assert.equal(validated.clipDecisions[0]?.inMs, 200);
  assert.equal(validated.clipDecisions[0]?.outMs, 2200);
  assert.deepEqual(validated.clipDecisions[0]?.effects, ['bokeh']);
  assert.equal(validated.clipDecisions[1]?.inMs, undefined); // invalid range rejected
  assert.equal(validated.clipDecisions[1]?.filterId, undefined);
  assert.ok(validated.unsupportedOps.some((u) => u.includes('hallucinated_clip_99')));
  assert.ok(validated.unsupportedOps.some((u) => u.includes('nonexistent_fx_123')));

  // Partial approval: approve clip 1 only, reject overlay 0
  const applied = applyNariProposal(
    proj,
    validated,
    { clips: new Set(['real_clip_1']), overlays: new Set(), applyRatio: true },
    'review',
    'Warm cut',
  );
  assert.equal(applied.clips[0]?.filterId, 'hallyu-rose');
  assert.equal(applied.overlays.length, 0);
  assert.equal(applied.nariHistory?.length, 1);
  assert.equal(applied.nariHistory?.[0]?.analysisMode, 'metadata_only');
});

test('starter demo cut and all 20 templates build valid multi-clip timelines', () => {
  const starter = buildStarterDemoProject();
  assert.equal(starter.clips.length, 3);
  assert.equal(starter.watermark, false);
  const tl = buildTimeline(starter);
  assert.ok(tl.totalMs > 5000);

  for (const tpl of CUT_TEMPLATES) {
    const p = buildProjectFromTemplate(tpl);
    assert.equal(p.clips.length, 3);
    assert.equal(p.templateId, tpl.id);
    assert.equal(p.name, tpl.label);
    assert.ok(buildTimeline(p).totalMs > 0);
  }
});
