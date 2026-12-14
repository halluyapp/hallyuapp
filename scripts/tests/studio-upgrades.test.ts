import assert from 'node:assert/strict';
import test from 'node:test';

import { validateNariProposal, applyNariProposal } from '../../lib/studio/nariProposal';
import {
  autoCutClipToBeats,
  collectSnapTargets,
  extractAudioFromClip,
  moveTimedWindow,
  packTimelineLanes,
  rippleDeleteClip,
  snapTimelineMs,
  trimTimedWindow,
} from '../../lib/studio/operations';
import {
  buildTimeline,
  emptyProject,
  migrateProject,
  validateProject,
  type ClipModel,
  type StudioProject,
} from '../../lib/studio/project';
import { auditProjectFeatures } from '../../lib/studio/registry';
import { encodeMonoWavBase64, parseTranscriptToCaptions } from '../../lib/studio/sttCore';

function makeTwoClipProject(): StudioProject {
  const base = emptyProject();
  const c1: ClipModel = {
    id: 'clip-1',
    uri: 'file:///clip-1.mp4',
    label: 'Scene 1',
    sourceDurationMs: 5000,
    inMs: 0,
    outMs: 3000,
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
  const c2: ClipModel = {
    ...c1,
    id: 'clip-2',
    uri: 'file:///clip-2.mp4',
    label: 'Scene 2',
    outMs: 4000,
  };
  return {
    ...base,
    clips: [c1, c2],
  };
}

test('migrateProject and validateProject preserve and clamp timelineEffects', () => {
  const proj = makeTwoClipProject();
  proj.timelineEffects = [
    { id: 'fx-intro', effectId: 'light-leak', startMs: 0, endMs: 1800, params: { intensity: 0.9, speed: 1 } },
    { id: 'fx-drop', effectId: 'vhs-tracking', startMs: 2800, endMs: 2850 }, // too short, clamped to min 200ms
  ];
  const migrated = migrateProject({ ...proj, version: 1 });
  assert.equal(migrated.timelineEffects?.length, 2);
  assert.equal(migrated.timelineEffects?.[0]?.startMs, 0);
  assert.equal(migrated.timelineEffects?.[1]?.endMs, 3000);

  const issues = validateProject(migrated);
  assert.equal(issues.filter((i) => i.level === 'error').length, 0);
  const audit = auditProjectFeatures(migrated);
  assert.equal(audit.webWarnings.length, 0);
  const badAudit = auditProjectFeatures({ clips: [], timelineEffects: [{ effectId: 'fake-fx-id' }] });
  assert.ok(badAudit.webWarnings.some((w) => w.includes('fake-fx-id')));
});

test('collectSnapTargets and snapTimelineMs prioritize 0:00 zero point, playhead, and cut boundaries', () => {
  const proj = makeTwoClipProject();
  const targets = collectSnapTargets(proj);
  assert.equal(targets.zeroMs, 0);
  assert.ok(targets.points.includes(0));
  assert.ok(targets.points.includes(3000));
  assert.ok(targets.points.includes(7000));

  // Within threshold of 0:00 snaps to exact zero even if playhead is at 80ms
  const snapZero = snapTimelineMs(95, targets, 80, 140);
  assert.equal(snapZero.ms, 0);
  assert.equal(snapZero.snappedTo, 'zero');

  // Within threshold of clip boundary snaps to cut
  const snapCut = snapTimelineMs(3075, targets, 1500, 140);
  assert.equal(snapCut.ms, 3000);
  assert.equal(snapCut.snappedTo, 'cut');

  // Within threshold of playhead snaps to playhead
  const snapPh = snapTimelineMs(1480, targets, 1500, 140);
  assert.equal(snapPh.ms, 1500);
  assert.equal(snapPh.snappedTo, 'playhead');
});

test('moveTimedWindow and trimTimedWindow preserve spans and clamp bounds cleanly', () => {
  const proj = makeTwoClipProject();
  const targets = collectSnapTargets(proj);

  // Move 1500ms..3300ms back toward 0:00 -> snaps to 0..1800ms
  const movedBack = moveTimedWindow(1500, 3300, -1420, 7000, { targets, playheadMs: 4000, thresholdMs: 140 });
  assert.equal(movedBack.startMs, 0);
  assert.equal(movedBack.endMs, 1800);
  assert.equal(movedBack.snappedTo, 'zero');

  // Cannot move past timeline ceiling
  const movedRight = moveTimedWindow(5000, 6800, 5000, 7000);
  assert.equal(movedRight.startMs, 5200);
  assert.equal(movedRight.endMs, 7000);

  // Trim enforces minimum span (400ms) and zero clamp
  const trimmedStart = trimTimedWindow(1000, 2000, 'start', 1500, 400, 7000);
  assert.equal(trimmedStart.startMs, 1600);
  assert.equal(trimmedStart.endMs, 2000);

  const trimmedZero = trimTimedWindow(100, 2000, 'start', -300, 400, 7000, { targets, thresholdMs: 140 });
  assert.equal(trimmedZero.startMs, 0);
  assert.equal(trimmedZero.snappedTo, 'zero');
});

test('packTimelineLanes stacks overlapping windows into non-overlapping rows', () => {
  const packed = packTimelineLanes([
    { id: 'a', startMs: 0, endMs: 2000 },
    { id: 'b', startMs: 500, endMs: 2500 },
    { id: 'c', startMs: 2100, endMs: 4000 },
  ]);
  assert.equal(packed.rowCount, 2);
  assert.equal(packed.rowById.a, 0);
  assert.equal(packed.rowById.b, 1);
  assert.equal(packed.rowById.c, 0); // reuses row 0 safely after 'a' ended at 2000
});

test('rippleDeleteClip shifts downstream timelineEffects along with audio and overlays', () => {
  const proj = makeTwoClipProject();
  proj.timelineEffects = [
    { id: 'fx-early', effectId: 'light-leak', startMs: 0, endMs: 1200 },
    { id: 'fx-late', effectId: 'rain', startMs: 3500, endMs: 6500 },
  ];
  const updated = rippleDeleteClip(proj, 'clip-1');
  assert.equal(updated.clips.length, 1);
  assert.equal(updated.timelineEffects?.[0]?.startMs, 0);
  assert.equal(updated.timelineEffects?.[1]?.startMs, 500);
  assert.equal(updated.timelineEffects?.[1]?.endMs, 3500);
});

test('extractAudioFromClip and autoCutClipToBeats produce valid timeline edits', () => {
  const proj = makeTwoClipProject();
  const extracted = extractAudioFromClip(proj, 'clip-1');
  assert.ok(extracted.audioTrackId);
  assert.equal(extracted.project.clips[0]?.muted, true);
  assert.equal(extracted.project.audio.length, 1);
  assert.equal(extracted.project.audio[0]?.kind, 'voice');
  assert.equal(extracted.project.audio[0]?.startMs, 0);
  assert.equal(extracted.project.audio[0]?.durationMs, 3000);

  const cut = autoCutClipToBeats(proj, 'clip-1', [700, 1400, 2100, 4500]);
  assert.equal(cut.splitCount, 3);
  assert.equal(cut.project.clips.length, 5); // 4 segments from clip-1 + clip-2
  assert.equal(buildTimeline(cut.project).totalMs, 7000);
});

test('validateNariProposal and applyNariProposal handle timelineEffects and partial approvals', () => {
  const proj = makeTwoClipProject();
  const proposal = validateNariProposal(
    {
      title: 'Intro Glow Cut',
      ratio: '9:16',
      clips: [{ clipId: 'clip-1', filterId: 'hallyu-rose', reason: 'Romantic rose' }],
      timelineEffects: [
        { effectId: 'light-leak', startMs: 0, endMs: 1800, intensity: 1.0, reason: '0:00 intro flash' },
        { effectId: 'not-a-real-effect', startMs: 1000, endMs: 2000 },
      ],
      overlays: [{ kind: 'text', text: 'First Snow', startMs: 200, endMs: 2200 }],
    },
    proj,
  );

  assert.equal(proposal.timelineEffects.length, 1);
  assert.equal(proposal.timelineEffects[0]?.effectId, 'light-leak');
  assert.equal(proposal.timelineEffects[0]?.startMs, 0);
  assert.ok(proposal.unsupportedOps.some((m) => m.includes('not-a-real-effect')));

  const applied = applyNariProposal(
    proj,
    proposal,
    {
      clips: new Set(['clip-1']),
      timelineEffects: new Set([0]),
      overlays: new Set([0]),
      applyRatio: true,
    },
    'review',
    'add intro glow at 0:00',
  );

  assert.equal(applied.timelineEffects?.length, 1);
  assert.equal(applied.timelineEffects?.[0]?.startMs, 0);
  assert.equal(applied.timelineEffects?.[0]?.effectId, 'light-leak');
  assert.equal(applied.clips[0]?.filterId, 'hallyu-rose');
  assert.equal(applied.overlays.length, 1);
});

test('encodeMonoWavBase64 produces valid RIFF WAVE PCM and parseTranscriptToCaptions creates karaoke words', () => {
  const samples = new Float32Array(160);
  for (let i = 0; i < samples.length; i++) samples[i] = Math.sin((i / 160) * Math.PI * 2) * 0.5;
  const b64 = encodeMonoWavBase64(samples, 16000);
  const bytes = Buffer.from(b64, 'base64');
  assert.equal(bytes.toString('ascii', 0, 4), 'RIFF');
  assert.equal(bytes.toString('ascii', 8, 12), 'WAVE');
  assert.equal(bytes.length, 44 + 160 * 2);

  const jsonResp = '```json\n[{"startMs":100,"endMs":1600,"speaker":"Ji-ho","text":"Wait for me outside"}]\n```';
  const overlays = parseTranscriptToCaptions(jsonResp, 1000, 6000, true);
  assert.equal(overlays.length, 1);
  assert.equal(overlays[0]?.kind, 'caption');
  assert.equal(overlays[0]?.speaker, 'Ji-ho');
  assert.equal(overlays[0]?.startMs, 1100);
  assert.equal(overlays[0]?.endMs, 2600);
  assert.equal(overlays[0]?.words?.length, 4);

  const proseOverlays = parseTranscriptToCaptions('Hello everyone. Welcome back to Seoul tonight!', 0, 5000, true);
  assert.equal(proseOverlays.length, 2);
  assert.ok(proseOverlays[0]!.words!.length > 0);
});
