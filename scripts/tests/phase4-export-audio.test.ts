import test from 'node:test';
import assert from 'node:assert';
import { normalizeAudiusTracks, buildAudiusStreamUrl } from '../../lib/api/ost';
import { decodeWavPcmPeaks, syntheticPeaks } from '../../lib/studio/waveform';
import { detectBeatMarkersMs } from '../../lib/studio/operations';
import { buildFfmpegGraph } from '../../lib/studio/export/ffmpegGraph';
import { computeSegmentSlices, collectVoiceDuckIntervals, buildAudioRenderPlan } from '../../lib/studio/export/audioMixer';

test('Audius track normalization & canonical stream URLs', () => {
  const raw = [
    {
      id: 'trk_123',
      title: 'Seoul Rain (Lo-Fi Remix)',
      duration: 215,
      is_streamable: true,
      genre: 'Lo-Fi',
      user: { name: 'K-Artist' },
      artwork: { '480x480': 'https://audius.co/art.jpg' },
    },
    {
      id: 'trk_bad',
      title: 'Unstreamable',
      is_streamable: false,
    },
  ];
  const normalized = normalizeAudiusTracks(raw);
  assert.strictEqual(normalized.length, 1);
  assert.strictEqual(normalized[0]?.id, 'audius:trk_123');
  assert.strictEqual(normalized[0]?.durationSec, 215);
  assert.strictEqual(normalized[0]?.isFullLength, true);
  assert.strictEqual(normalized[0]?.previewUrl, buildAudiusStreamUrl('trk_123'));
});

test('WAV PCM peak extraction & beat marker detection', () => {
  const sampleRate = 8000;
  const durationSec = 2;
  const numSamples = sampleRate * durationSec;
  const buffer = new ArrayBuffer(44 + numSamples * 2);
  const view = new DataView(buffer);
  const writeStr = (off: number, s: string) => {
    for (let i = 0; i < s.length; i++) view.setUint8(off + i, s.charCodeAt(i));
  };
  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + numSamples * 2, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, numSamples * 2, true);

  for (let i = 0; i < numSamples; i++) {
    const t = i / sampleRate;
    const s = Math.sin(2 * Math.PI * 4 * t) * 0.8;
    view.setInt16(44 + i * 2, Math.round(s * 32767), true);
  }

  const peaks = decodeWavPcmPeaks(new Uint8Array(buffer), 32);
  assert.ok(Array.isArray(peaks));
  assert.strictEqual(peaks?.length, 32);

  const beats = detectBeatMarkersMs(peaks ?? syntheticPeaks('test', 32), 2000);
  assert.ok(Array.isArray(beats));
});

test('Deterministic audio segment slicing & render plan (3m track, loop, ducking)', () => {
  const track = {
    id: 'a1',
    kind: 'music' as const,
    uri: 'https://audius.co/stream/1',
    label: 'Long OST',
    startMs: 0,
    sourceDurationMs: 180_000,
    durationMs: 15_000, // 15s timeline window
    inMs: 5000,
    loop: true,
    volume: 0.9,
    fadeInMs: 500,
    fadeOutMs: 1000,
    ducking: true,
    speed: 1,
    pitch: 1,
    reverse: false,
    voiceEffect: 'none' as const,
    noiseReduction: 0,
    voiceIsolation: 0,
  };
  const slices = computeSegmentSlices(track.startMs, track.durationMs, track.inMs, track.sourceDurationMs, track.loop, 1);
  assert.ok(slices.length >= 1);
  assert.strictEqual(slices[0]?.sourceOffsetMs, 5000);

  const voiceTracks = [
    {
      id: 'v1',
      kind: 'voice' as const,
      uri: 'blob:voice',
      label: 'Voiceover',
      startMs: 3000,
      durationMs: 4000,
      sourceDurationMs: 4000,
      volume: 1,
      fadeInMs: 0,
      fadeOutMs: 0,
      loop: false,
      speed: 1,
      pitch: 1,
      reverse: false,
      voiceEffect: 'none' as const,
      noiseReduction: 0,
      voiceIsolation: 0,
      ducking: false,
    },
  ];
  const duckIntervals = collectVoiceDuckIntervals({ audio: voiceTracks, tracks: {} } as any);
  assert.strictEqual(duckIntervals.length, 1);
  assert.strictEqual(duckIntervals[0]?.startMs, 3000);

  const plan = buildAudioRenderPlan(
    {
      clips: [],
      audio: [track, ...voiceTracks],
      tracks: { mutedTracks: [], lockedTracks: [], hiddenTracks: [] },
    } as any,
    undefined,
    15_000,
  );
  assert.ok(plan);
  assert.strictEqual(plan.sampleRate, 48000);
});

test('FFmpeg graph construction for multi-track audio & voice ducking', () => {
  const audioTracks = [
    {
      id: 'm1',
      kind: 'music' as const,
      uri: 'https://audius.co/stream/2',
      label: 'OST',
      startMs: 0,
      sourceDurationMs: 200_000,
      durationMs: 12_000,
      loop: true,
      volume: 0.8,
      fadeInMs: 200,
      fadeOutMs: 400,
      inMs: 0,
      speed: 1,
      pitch: 1,
      reverse: false,
      voiceEffect: 'none' as const,
      noiseReduction: 0,
      voiceIsolation: 0,
      ducking: false,
    },
  ];
  const graph = buildFfmpegGraph(
    {
      v: 2,
      clips: [{ id: 'c1', uri: 'vid.mp4', inMs: 0, outMs: 12_000, sourceDurationMs: 15_000, speed: 1, volume: 1, muted: false, filterId: 'none', grade: null, effects: [], rotate: 0, flipH: false, flipV: false, kenBurns: null, transitionOut: null }],
      audio: audioTracks,
      ratio: '9:16',
      quality: '1080p',
      fps: 30,
      watermark: false,
      outro: false,
      overlays: [],
      timelineEffects: [],
      createdAt: Date.now(),
      updatedAt: Date.now(),
    },
    {
      clipPaths: { c1: '/tmp/vid.mp4' },
      audioPaths: { m1: '/tmp/ost.mp3' },
      outPath: '/tmp/out.mp4',
      fontPath: '/tmp/font.ttf',
    },
  );
  assert.ok(graph);
  assert.ok(Array.isArray(graph.args));
  assert.ok(graph.args.length > 0);
});
