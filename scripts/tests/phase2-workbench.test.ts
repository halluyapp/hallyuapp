import assert from 'node:assert/strict';
import test from 'node:test';

import { extractLocalPoint, extractPanLocalX } from '../../lib/studio/eventCoords';
import { emptyProject, type ClipModel } from '../../lib/studio/project';
import { createStudioEngine } from '../../lib/studio/studioEngine';
import {
  clampPlayheadMs,
  formatTimecodeWithFrames,
  safeZoneInsets,
  snapNormalizedStageCoord,
} from '../../lib/studio/timelineMath';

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

test('StudioEngine.mutateCoalesced collapses rapid parameter changes into 1 undo step and flushes cleanly', () => {
  const engine = createStudioEngine({ syncSession: false });
  engine.createProject({
    clips: [makeClip('c1', 0, 4000, 8000)],
  });

  // Rapid slider sweeps under the same label collapse into 1 undo step on flush
  engine.mutateCoalesced('Adjust', (d) => ({ ...d, clips: d.clips.map((c) => ({ ...c, volume: 1.2 })) }), 1000);
  engine.mutateCoalesced('Adjust', (d) => ({ ...d, clips: d.clips.map((c) => ({ ...c, volume: 1.5 })) }), 1000);
  engine.mutateCoalesced('Adjust', (d) => ({ ...d, clips: d.clips.map((c) => ({ ...c, volume: 1.8 })) }), 1000);
  assert.equal(engine.getProject()!.clips[0]?.volume, 1.8);

  // Explicit flush commits the pre-burst baseline as 1 atomic snapshot
  engine.flushCoalesced();
  assert.equal(engine.getState().undoCount, 1);

  // Changing label mid-stream automatically flushes the previous label group
  engine.mutateCoalesced('Grade', (d) => ({ ...d, name: 'Warm Sunset' }), 1000);
  engine.mutateCoalesced('Speed', (d) => ({ ...d, clips: d.clips.map((c) => ({ ...c, speed: 1.5 })) }), 1000);
  engine.flushCoalesced();
  assert.equal(engine.getState().undoCount, 3);
  assert.equal(engine.getProject()!.clips[0]?.speed, 1.5);

  engine.undo();
  assert.equal(engine.getProject()!.clips[0]?.speed, 1);
  assert.equal(engine.getProject()!.name, 'Warm Sunset');

  engine.undo();
  assert.equal(engine.getProject()!.name, 'Untitled Cut');
  assert.equal(engine.getProject()!.clips[0]?.volume, 1.8);

  engine.undo();
  assert.equal(engine.getProject()!.clips[0]?.volume, 1);
});

test('NLE reorder, slip, slide, duplicate, and reverse preserve atomic undo/redo integrity', () => {
  const engine = createStudioEngine({ syncSession: false });
  engine.createProject({
    clips: [makeClip('c1', 1000, 3000, 8000), makeClip('c2', 2000, 4000, 8000), makeClip('c3', 2000, 5000, 8000)],
  });

  // Reorder clip 0 -> index 2
  const r1 = engine.reorderClip('c1', 2);
  assert.equal(r1.ok, true);
  assert.deepEqual(
    engine.getProject()!.clips.map((c) => c.id),
    ['c2', 'c3', 'c1'],
  );

  // Undo restores original clip order cleanly
  engine.undo();
  assert.deepEqual(
    engine.getProject()!.clips.map((c) => c.id),
    ['c1', 'c2', 'c3'],
  );

  // Slip, slide, reverse, and duplicate
  engine.slipClip('c1', 500);
  assert.equal(engine.getProject()!.clips[0]?.inMs, 1500);
  assert.equal(engine.getProject()!.clips[0]?.outMs, 3500);

  const slid = engine.slideClip('c2', 400);
  assert.equal(slid.ok, true);
  assert.equal(slid.data?.shiftedMs, 400);

  engine.toggleReverse('c2');
  assert.equal(engine.getProject()!.clips[1]?.reverse, true);

  const dup = engine.duplicateClip('c3');
  assert.equal(dup.ok, true);
  assert.equal(engine.getProject()!.clips.length, 4);

  // Redo / undo consistency across chain
  engine.undo();
  assert.equal(engine.getProject()!.clips.length, 3);
  engine.redo();
  assert.equal(engine.getProject()!.clips.length, 4);
});

test('timelineMath safeZoneInsets, formatTimecodeWithFrames, snapNormalizedStageCoord, and eventCoords', () => {
  const portraitSafe = safeZoneInsets('9:16');
  assert.ok(portraitSafe.bottomPct >= 0.2, '9:16 must protect lower caption/CTA zone');
  assert.ok(portraitSafe.actionRailRightPct > 0.1, '9:16 must include right social rail margin');

  const wideSafe = safeZoneInsets('16:9');
  assert.equal(wideSafe.actionRailRightPct, 0);
  assert.ok(wideSafe.topPct < portraitSafe.topPct);

  assert.equal(formatTimecodeWithFrames(0, 30), '00:00.00');
  assert.equal(formatTimecodeWithFrames(1500, 30), '00:01.15');
  assert.equal(formatTimecodeWithFrames(61_500, 24), '01:01.12');
  assert.equal(formatTimecodeWithFrames(Number.NaN, 30), '00:00.00');

  assert.deepEqual(snapNormalizedStageCoord(0.51), { value: 0.5, snappedTo: 'center' });
  assert.deepEqual(snapNormalizedStageCoord(0.11), { value: 0.1, snappedTo: 'safe-min' });
  assert.deepEqual(snapNormalizedStageCoord(0.89), { value: 0.9, snappedTo: 'safe-max' });
  assert.deepEqual(snapNormalizedStageCoord(0.35), { value: 0.35, snappedTo: null });

  assert.equal(clampPlayheadMs(-200, 5000), 0);
  assert.equal(clampPlayheadMs(99999, 5000), 5000);

  // Web DOM pointer fallback when RN Web leaves locationX/Y undefined
  const pt = extractLocalPoint({
    nativeEvent: { clientX: 250, clientY: 180 },
    currentTarget: { getBoundingClientRect: () => ({ left: 100, top: 80 }) },
  } as never);
  assert.deepEqual(pt, { x: 150, y: 100 });

  const panX = extractPanLocalX(
    { nativeEvent: { clientX: 220 } } as never,
    220,
    { getBoundingClientRect: () => ({ left: 100 }) },
  );
  assert.equal(panX, 120);
  assert.ok(emptyProject().clips.length === 0);
});
