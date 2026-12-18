/**
 * Web export engine — WebCodecs (`VideoEncoder` + `AudioEncoder` + `mp4-muxer`) primary
 * hardware-accelerated pipeline paired with `OfflineAudioContext` deterministic PCM mixdown.
 *
 * Uses `MediaRecorder` + pre-rendered `OfflineAudioContext` AudioBuffer only as a compatibility
 * fallback when a browser lacks H.264/AAC WebCodecs support, eliminating live HTMLAudioElement
 * network starvation and 17-second audio cutoff bugs.
 */

import { ArrayBufferTarget, Muxer } from 'mp4-muxer';
import {
  AUDIO_BITRATE_BPS,
  BITRATE_BPS,
  buildTimeline,
  canvasSize,
  estimateExportBytes,
  HARD_MAX_BYTES,
  sourceTimeAt,
  type OverlayModel,
  type StudioProject,
} from '../project';
import { drawFrame, OUTRO_MS, type FrameAssets } from '../render/frame';
import { MIX_SAMPLE_RATE, renderProjectAudioOffline } from './audioMixer';
import {
  ExportError,
  hasWebCodecsSupport,
  pickMp4Mime,
  pickWebmMime,
  type ExportEngine,
  type ExportOptions,
  type ExportResult,
} from './engine';

async function prepareAssets(project: StudioProject): Promise<{
  assets: FrameAssets;
  overlayVideos: Map<string, HTMLVideoElement>;
  clipVideos: Map<string, HTMLVideoElement>;
}> {
  const map: FrameAssets = new Map();
  const overlayVideos = new Map<string, HTMLVideoElement>();
  const clipVideos = new Map<string, HTMLVideoElement>();

  const loadImage = (uri: string) =>
    new Promise<HTMLImageElement>((resolve) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => resolve(img);
      img.onerror = () => resolve(img);
      img.src = uri;
      setTimeout(() => resolve(img), 6000);
    });

  const loadVideo = (uri: string, muted: boolean) =>
    new Promise<HTMLVideoElement>((resolve) => {
      const video = document.createElement('video');
      video.crossOrigin = 'anonymous';
      video.preload = 'auto';
      video.playsInline = true;
      video.muted = muted;
      video.src = uri;
      let settled = false;
      const done = () => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        video.removeEventListener('loadeddata', done);
        video.removeEventListener('canplay', done);
        video.removeEventListener('error', done);
        resolve(video);
      };
      const timer = setTimeout(done, 10_000);
      video.addEventListener('loadeddata', done, { once: true });
      video.addEventListener('canplay', done, { once: true });
      video.addEventListener('error', done, { once: true });
      try {
        video.load();
      } catch {
        /* ignore */
      }
    });

  await Promise.all([
    ...project.clips.map(async (clip) => {
      if (clip.still) {
        map.set(clip.id, await loadImage(clip.uri));
      } else {
        const v = await loadVideo(clip.uri, true);
        clipVideos.set(clip.id, v);
        map.set(clip.id, v);
      }
    }),
    ...project.overlays
      .filter((o) => !o.hidden && (o.kind === 'image' || o.kind === 'video') && Boolean(o.uri))
      .map(async (o) => {
        if (o.kind === 'image') map.set(o.id, await loadImage(o.uri!));
        else {
          const v = await loadVideo(o.uri!, true);
          overlayVideos.set(o.id, v);
          map.set(o.id, v);
        }
      }),
  ]);

  return { assets: map, overlayVideos, clipVideos };
}

type VideoWithVfc = HTMLVideoElement & {
  requestVideoFrameCallback?: (cb: () => void) => number;
  cancelVideoFrameCallback?: (id: number) => void;
};

/** Wait until the browser's video decoder has committed the current frame for Canvas2D `drawImage`. */
async function waitDecodedVideoFrame(video: HTMLVideoElement): Promise<void> {
  if (video.readyState < 2) return;
  const vfc = (video as VideoWithVfc).requestVideoFrameCallback;
  if (typeof vfc === 'function') {
    await new Promise<void>((resolve) => {
      let done = false;
      let cbId = 0;
      const finish = () => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        if (cbId && typeof (video as VideoWithVfc).cancelVideoFrameCallback === 'function') {
          try {
            (video as VideoWithVfc).cancelVideoFrameCallback!(cbId);
          } catch {
            /* ignore */
          }
        }
        resolve();
      };
      const timer = setTimeout(finish, 90);
      try {
        cbId = vfc.call(video, finish);
      } catch {
        clearTimeout(timer);
        resolve();
      }
    });
    return;
  }
  await new Promise<void>((resolve) => {
    if (typeof requestAnimationFrame === 'function') {
      requestAnimationFrame(() => resolve());
    } else {
      setTimeout(resolve, 16);
    }
  });
}

/** Seek an HTMLVideoElement accurately and wait for decoded frame readiness. */
async function seekVideoPrecise(video: HTMLVideoElement, targetSec: number, forceFrameWait = false): Promise<void> {
  if (!Number.isFinite(targetSec) || video.readyState < 1) return;
  const dur = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : targetSec + 1;
  const clamped = Math.max(0, Math.min(Math.max(0, dur - 0.02), targetSec));
  if (Math.abs(video.currentTime - clamped) <= 0.015) {
    if (forceFrameWait) await waitDecodedVideoFrame(video);
    return;
  }
  await new Promise<void>((resolve) => {
    let settled = false;
    const finish = () => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      video.removeEventListener('seeked', finish);
      resolve();
    };
    const timer = setTimeout(finish, 320);
    video.addEventListener('seeked', finish, { once: true });
    try {
      video.currentTime = clamped;
    } catch {
      finish();
    }
  });
  await waitDecodedVideoFrame(video);
}

/** Probe actual H.264/HEVC + AAC support for WebCodecs MP4 export. */
async function resolveWebCodecsConfig(
  width: number,
  height: number,
  fps: number,
  videoBitrate: number,
  preferHevc: boolean,
): Promise<{ videoCodec: string; audioCodec: string } | null> {
  if (!hasWebCodecsSupport()) return null;
  const videoCandidates = preferHevc
    ? ['hev1.1.6.L120.90', 'avc1.4d002a', 'avc1.42001f']
    : ['avc1.4d002a', 'avc1.4d001f', 'avc1.42001f'];

  let chosenVideo: string | null = null;
  for (const codec of videoCandidates) {
    try {
      const sup = await VideoEncoder.isConfigSupported({
        codec,
        width,
        height,
        bitrate: videoBitrate,
        framerate: fps,
      });
      if (sup.supported) {
        chosenVideo = codec;
        break;
      }
    } catch {
      /* try next profile */
    }
  }
  if (!chosenVideo) return null;

  const audioCandidates = ['mp4a.40.2'];
  let chosenAudio: string | null = null;
  for (const codec of audioCandidates) {
    try {
      const sup = await AudioEncoder.isConfigSupported({
        codec,
        sampleRate: MIX_SAMPLE_RATE,
        numberOfChannels: 2,
        bitrate: AUDIO_BITRATE_BPS,
      });
      if (sup.supported) {
        chosenAudio = codec;
        break;
      }
    } catch {
      /* ignore */
    }
  }
  if (!chosenAudio) return null;
  return { videoCodec: chosenVideo, audioCodec: chosenAudio };
}

/** Convert stereo AudioBuffer into 1024-frame `f32-planar` AudioData chunks and encode to AAC. */
async function encodeAudioBufferToWebCodecs(
  encoder: AudioEncoder,
  buffer: AudioBuffer,
  signal?: { aborted: boolean },
): Promise<void> {
  const ch0 = buffer.getChannelData(0);
  const ch1 = buffer.numberOfChannels > 1 ? buffer.getChannelData(1) : ch0;
  const totalFrames = buffer.length;
  const chunkFrames = 1024;
  const rate = buffer.sampleRate;

  for (let offset = 0; offset < totalFrames; offset += chunkFrames) {
    if (signal?.aborted) throw new ExportError('Export cancelled.', 'cancelled');
    const frames = Math.min(chunkFrames, totalFrames - offset);
    const planar = new Float32Array(frames * 2);
    planar.set(ch0.subarray(offset, offset + frames), 0);
    planar.set(ch1.subarray(offset, offset + frames), frames);

    const data = new AudioData({
      format: 'f32-planar',
      sampleRate: rate,
      numberOfFrames: frames,
      numberOfChannels: 2,
      timestamp: Math.round((offset / rate) * 1_000_000),
      data: planar,
    });
    encoder.encode(data);
    data.close();

    if (encoder.encodeQueueSize > 16) {
      await new Promise<void>((r) => setTimeout(r, 4));
    }
  }
}

async function runWebCodecsExport(
  project: StudioProject,
  opts: ExportOptions,
  assets: FrameAssets,
  overlayVideos: Map<string, HTMLVideoElement>,
  clipVideos: Map<string, HTMLVideoElement>,
  audioBuffer: AudioBuffer,
  codecPair: { videoCodec: string; audioCodec: string },
): Promise<ExportResult> {
  const timeline = buildTimeline(project);
  const { width, height } = canvasSize(project);
  const fps = project.exportSettings?.fps ?? project.fps ?? 30;
  const totalMs = Math.max(200, timeline.totalMs + (project.outro ? OUTRO_MS : 0));
  const videoBitrate = project.exportSettings?.bitrateBps ?? BITRATE_BPS[project.quality];

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new ExportError('Canvas 2D context is unavailable.', 'env');

  const muxerTarget = new ArrayBufferTarget();
  const muxer = new Muxer({
    target: muxerTarget,
    video: {
      codec: codecPair.videoCodec.startsWith('hev1') ? 'hevc' : 'avc',
      width,
      height,
    },
    audio: {
      codec: 'aac',
      sampleRate: audioBuffer.sampleRate,
      numberOfChannels: 2,
    },
    fastStart: 'in-memory',
  });

  let encodeError: Error | null = null;
  const videoEncoder = new VideoEncoder({
    output: (chunk, meta) => muxer.addVideoChunk(chunk, meta),
    error: (err) => {
      encodeError = err instanceof Error ? err : new Error(String(err));
    },
  });
  const audioEncoder = new AudioEncoder({
    output: (chunk, meta) => muxer.addAudioChunk(chunk, meta),
    error: (err) => {
      encodeError = err instanceof Error ? err : new Error(String(err));
    },
  });

  videoEncoder.configure({
    codec: codecPair.videoCodec,
    width,
    height,
    bitrate: videoBitrate,
    framerate: fps,
  });
  audioEncoder.configure({
    codec: codecPair.audioCodec,
    sampleRate: audioBuffer.sampleRate,
    numberOfChannels: 2,
    bitrate: AUDIO_BITRATE_BPS,
  });

  opts.onStage?.('Encoding audio & MP4 frames (WebCodecs)');
  await encodeAudioBufferToWebCodecs(audioEncoder, audioBuffer, opts.signal);

  const frameCount = Math.max(1, Math.ceil((totalMs / 1000) * fps));
  const frameDurationUs = Math.round(1_000_000 / fps);
  const overlaysMap = new Map<string, OverlayModel>(project.overlays.map((o) => [o.id, o]));

  for (let i = 0; i < frameCount; i++) {
    if (opts.signal?.aborted) {
      try {
        videoEncoder.close();
        audioEncoder.close();
      } catch {
        /* ignore */
      }
      throw new ExportError('Export cancelled.', 'cancelled');
    }
    if (encodeError) throw new ExportError((encodeError as Error).message, 'encode');

    const tMs = Math.min(totalMs, Math.round((i * 1000) / fps));
    const windows = timeline.windows;
    let activeIndex = 0;
    for (let wIdx = 0; wIdx < windows.length; wIdx++) if (tMs >= windows[wIdx]!.startMs) activeIndex = wIdx;
    const win = windows[activeIndex];
    const next = windows[activeIndex + 1];
    const trans = win?.clip.transitionOut;
    const inOverlap = !!next && !!trans && trans.durationMs > 0 && tMs >= next.startMs;

    const seeks: Promise<void>[] = [];
    if (win && clipVideos.has(win.clip.id)) {
      const expectedSec = sourceTimeAt(win.clip, Math.max(0, tMs - win.startMs)) / 1000;
      seeks.push(seekVideoPrecise(clipVideos.get(win.clip.id)!, expectedSec));
    }
    if (inOverlap && next && clipVideos.has(next.clip.id)) {
      const expectedSec = sourceTimeAt(next.clip, Math.max(0, tMs - next.startMs)) / 1000;
      seeks.push(seekVideoPrecise(clipVideos.get(next.clip.id)!, expectedSec));
    }
    for (const [oid, ovVideo] of overlayVideos) {
      const ov = overlaysMap.get(oid);
      if (ov && !ov.hidden && tMs >= ov.startMs && tMs <= ov.endMs) {
        const expectedSec = ((ov.sourceInMs ?? 0) + Math.max(0, tMs - ov.startMs)) / 1000;
        seeks.push(seekVideoPrecise(ovVideo, expectedSec));
      }
    }
    if (seeks.length) await Promise.all(seeks);

    drawFrame(ctx, width, height, project, timeline, tMs, assets);

    const frame = new VideoFrame(canvas, {
      timestamp: i * frameDurationUs,
      duration: frameDurationUs,
    });
    const isKey = i === 0 || i % Math.max(1, Math.round(fps * 2)) === 0;
    videoEncoder.encode(frame, { keyFrame: isKey });
    frame.close();

    if (videoEncoder.encodeQueueSize > 8 || i % 4 === 0) {
      opts.onProgress(Math.min(0.95, ((i + 1) / frameCount) * 0.92));
      await new Promise<void>((r) => setTimeout(r, videoEncoder.encodeQueueSize > 8 ? 8 : 0));
    }
  }

  opts.onStage?.('Finalizing MP4 container');
  await videoEncoder.flush();
  await audioEncoder.flush();
  videoEncoder.close();
  audioEncoder.close();
  if (encodeError) throw new ExportError((encodeError as Error).message, 'encode');
  muxer.finalize();

  const blob = new Blob([muxerTarget.buffer], { type: 'video/mp4' });
  if (blob.size <= 0) throw new ExportError('WebCodecs muxer produced an empty MP4.', 'encode');
  if (blob.size > HARD_MAX_BYTES) throw new ExportError('The export crossed the 100 MB storage ceiling.', 'too-large');
  opts.onProgress(1);

  return {
    uri: URL.createObjectURL(blob),
    mime: 'video/mp4',
    bytes: blob.size,
    durationMs: totalMs,
    width,
    height,
    container: 'mp4',
    encoder: 'webcodecs',
  };
}

async function runMediaRecorderFallback(
  project: StudioProject,
  opts: ExportOptions,
  assets: FrameAssets,
  overlayVideos: Map<string, HTMLVideoElement>,
  clipVideos: Map<string, HTMLVideoElement>,
  audioBuffer: AudioBuffer,
  mime: string,
  container: 'mp4' | 'webm',
): Promise<ExportResult> {
  const timeline = buildTimeline(project);
  const { width, height } = canvasSize(project);
  const fps = project.exportSettings?.fps ?? project.fps ?? 30;
  const totalMs = Math.max(200, timeline.totalMs + (project.outro ? OUTRO_MS : 0));
  const videoBitrate = project.exportSettings?.bitrateBps ?? BITRATE_BPS[project.quality];

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new ExportError('Canvas 2D context is unavailable in this browser.', 'env');

  // Pre-seek initial clip & overlay videos to frame 0 so the opening frame is never blank.
  const initSeeks: Promise<void>[] = [];
  for (const [id, v] of clipVideos) {
    const w = timeline.windows.find((x) => x.clip.id === id);
    if (w) {
      initSeeks.push(seekVideoPrecise(v, sourceTimeAt(w.clip, 0) / 1000, true));
    }
  }
  const initOverlays = new Map<string, OverlayModel>(project.overlays.map((o) => [o.id, o]));
  for (const [oid, v] of overlayVideos) {
    const ov = initOverlays.get(oid);
    if (ov && !ov.hidden) {
      initSeeks.push(seekVideoPrecise(v, (ov.sourceInMs ?? 0) / 1000, true));
    }
  }
  if (initSeeks.length) await Promise.all(initSeeks);

  drawFrame(ctx, width, height, project, timeline, 0, assets);

  const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  const liveCtx = new AudioCtx({ sampleRate: audioBuffer.sampleRate });
  await liveCtx.resume().catch(() => undefined);
  const dest = liveCtx.createMediaStreamDestination();
  const bufSrc = liveCtx.createBufferSource();
  bufSrc.buffer = audioBuffer;
  bufSrc.connect(dest);

  const stream = canvas.captureStream(fps);
  const audioTrack = dest.stream.getAudioTracks()[0];
  if (audioTrack) stream.addTrack(audioTrack);

  opts.onStage?.(`Recording ${container.toUpperCase()} cut (MediaRecorder fallback)`);
  const recorder = new MediaRecorder(stream, {
    mimeType: mime,
    videoBitsPerSecond: videoBitrate,
    audioBitsPerSecond: AUDIO_BITRATE_BPS,
  });
  const chunks: BlobPart[] = [];
  recorder.ondataavailable = (e) => {
    if (e.data.size) chunks.push(e.data);
  };

  const finished = new Promise<Blob>((resolve, reject) => {
    recorder.onstop = () => {
      if (opts.signal?.aborted) reject(new ExportError('Export cancelled.', 'cancelled'));
      else if (!chunks.length) reject(new ExportError('The recorder produced no video data.', 'encode'));
      else resolve(new Blob(chunks, { type: mime.split(';')[0] }));
    };
    recorder.onerror = () => reject(new ExportError('MediaRecorder encoding failed.', 'encode'));
  });

  const startedAt = performance.now();
  let raf = 0;
  let playingId: string | null = null;
  let lastProgress = 0;
  let cancelled = false;
  const overlaysMap = new Map<string, OverlayModel>(project.overlays.map((o) => [o.id, o]));

  const stopAll = () => {
    cancelAnimationFrame(raf);
    for (const video of clipVideos.values()) video.pause();
    for (const v of overlayVideos.values()) v.pause();
    try {
      bufSrc.stop();
    } catch {
      /* ignore */
    }
    try {
      void liveCtx.close();
    } catch {
      /* ignore */
    }
  };

  const frameLoop = () => {
    const t = performance.now() - startedAt;
    if (opts.signal?.aborted) {
      cancelled = true;
      try {
        recorder.stop();
      } catch {
        /* ignore */
      }
      stopAll();
      return;
    }

    const windows = timeline.windows;
    let activeIndex = 0;
    for (let i = 0; i < windows.length; i++) if (t >= windows[i]!.startMs) activeIndex = i;
    const win = windows[activeIndex]!;
    const next = windows[activeIndex + 1];
    const trans = win.clip.transitionOut;
    const inOverlap = !!next && !!trans && trans.durationMs > 0 && t >= next.startMs;

    const wanted = new Set<string>([win.clip.id]);
    if (inOverlap && next) wanted.add(next.clip.id);

    for (const [id, video] of clipVideos) {
      const clip = project.clips.find((c) => c.id === id)!;
      if (wanted.has(id)) {
        const w = windows.find((x) => x.clip.id === id)!;
        const expected = sourceTimeAt(clip, Math.max(0, t - w.startMs)) / 1000;
        if (clip.reverse) {
          if (!video.paused) video.pause();
          if (Math.abs(video.currentTime - expected) > 0.05) {
            try {
              video.currentTime = expected;
            } catch {
              /* ignore */
            }
          }
        } else if (playingId !== id || video.paused) {
          try {
            if (Math.abs(video.currentTime - expected) > 0.3) video.currentTime = expected;
            video.playbackRate = Math.max(0.25, Math.min(4, clip.speed));
            void video.play();
          } catch {
            /* ignore */
          }
          playingId = id;
        } else if (Math.abs(video.currentTime - expected) > 0.4) {
          try {
            video.currentTime = expected;
          } catch {
            /* ignore */
          }
        }
      } else if (!video.paused) {
        video.pause();
      }
    }

    for (const [oid, v] of overlayVideos) {
      const ov = overlaysMap.get(oid);
      const on = ov && !ov.hidden && t >= ov.startMs && t <= ov.endMs;
      if (on) {
        const expected = ((ov.sourceInMs ?? 0) + (t - ov.startMs)) / 1000;
        if (v.paused) {
          try {
            if (Math.abs(v.currentTime - expected) > 0.3) v.currentTime = expected;
            void v.play();
          } catch {
            /* ignore */
          }
        }
      } else if (!v.paused) {
        v.pause();
      }
    }

    drawFrame(ctx, width, height, project, timeline, Math.min(t, totalMs), assets);

    if (t - lastProgress > 200) {
      lastProgress = t;
      opts.onProgress(Math.min(0.99, t / Math.max(1, totalMs)));
    }

    if (t >= totalMs) {
      for (const video of clipVideos.values()) video.pause();
      for (const v of overlayVideos.values()) v.pause();
      setTimeout(() => {
        try {
          if (recorder.state !== 'inactive') recorder.stop();
        } catch {
          /* ignore */
        }
      }, 120);
      return;
    }
    raf = requestAnimationFrame(frameLoop);
  };

  recorder.start(250);
  bufSrc.start(0);
  raf = requestAnimationFrame(frameLoop);

  try {
    const blob = await finished;
    if (cancelled) throw new ExportError('Export cancelled.', 'cancelled');
    if (blob.size <= 0) throw new ExportError('The export produced an empty file.', 'encode');
    if (blob.size > HARD_MAX_BYTES) throw new ExportError('The export crossed the 100 MB storage ceiling.', 'too-large');
    opts.onProgress(1);
    return {
      uri: URL.createObjectURL(blob),
      mime: blob.type || mime,
      bytes: blob.size,
      durationMs: totalMs,
      width,
      height,
      container,
      encoder: 'mediarecorder',
    };
  } finally {
    stopAll();
    stream.getTracks().forEach((tr) => tr.stop());
  }
}

export const webEngine: ExportEngine = {
  id: 'web',

  supports(project, opts) {
    const notes: string[] = [];
    const budget = estimateExportBytes(project);
    const hasWC = hasWebCodecsSupport();
    const mp4 = pickMp4Mime();
    const webm = pickWebmMime();
    const canLocalDownload = Boolean(hasWC || mp4 || webm);

    if (typeof document === 'undefined' || (!hasWC && typeof MediaRecorder === 'undefined')) {
      return { ok: false, canLocalDownload: false, notes: ['This browser supports neither WebCodecs nor MediaRecorder.'] };
    }

    if (hasWC) {
      notes.push('WebCodecs MP4 + OfflineAudioContext mixdown enabled.');
    } else if (mp4) {
      notes.push('MediaRecorder MP4 + OfflineAudioContext mixdown ready.');
    } else if (opts?.allowWebmFallback && webm) {
      notes.push('Recording as WebM with OfflineAudioContext mixdown for local download.');
    } else {
      notes.push(
        webm
          ? 'This browser cannot encode MP4 for community upload; you can still Export & Save to Device as WebM.'
          : 'This browser cannot encode MP4 or WebM video — try Chrome, Edge or Safari.',
      );
      return { ok: false, canLocalDownload, notes };
    }

    if (!budget.ok) notes.push('This cut exceeds the 100 MB storage ceiling — trim clips or drop to 720p.');
    else if (budget.nearLimit) notes.push('This cut is close to the 100 MB ceiling.');
    notes.push(`Estimated size: ${(budget.estimatedBytes / (1024 * 1024)).toFixed(1)} MB of 100 MB.`);
    return {
      ok: budget.ok,
      canLocalDownload,
      preferredEncoder: hasWC ? 'webcodecs' : 'mediarecorder',
      notes,
    };
  },

  async export(project: StudioProject, opts: ExportOptions): Promise<ExportResult> {
    if (project.clips.length === 0) throw new ExportError('Add at least one clip before exporting.', 'env');
    if (project.clips.some((c) => c.missing)) throw new ExportError('Relink missing clip media before exporting.', 'env');

    const budget = estimateExportBytes(project);
    if (!budget.ok) throw new ExportError('This cut would exceed the 100 MB storage ceiling.', 'too-large');

    opts.onStage?.('Preparing clips & overlays');
    const { assets, overlayVideos, clipVideos } = await prepareAssets(project);
    const timeline = buildTimeline(project);
    const { width, height } = canvasSize(project);
    const fps = project.exportSettings?.fps ?? project.fps ?? 30;
    const totalMs = Math.max(200, timeline.totalMs + (project.outro ? OUTRO_MS : 0));
    const videoBitrate = project.exportSettings?.bitrateBps ?? BITRATE_BPS[project.quality];

    opts.onStage?.('Mixing full-length audio (OfflineAudioContext)');
    const audioBuffer = await renderProjectAudioOffline(project, timeline, totalMs);
    if (opts.signal?.aborted) throw new ExportError('Export cancelled.', 'cancelled');

    const wcConfig = await resolveWebCodecsConfig(
      width,
      height,
      fps,
      videoBitrate,
      project.exportSettings?.codec === 'hevc',
    );
    if (wcConfig) {
      try {
        return await runWebCodecsExport(project, opts, assets, overlayVideos, clipVideos, audioBuffer, wcConfig);
      } catch (err) {
        if (err instanceof ExportError && (err.code === 'cancelled' || err.code === 'too-large')) {
          throw err;
        }
        // Fallback to MediaRecorder if hardware WebCodecs fails cleanly at runtime
      }
    }

    const mp4Mime = pickMp4Mime();
    const webmMime = opts.allowWebmFallback ? pickWebmMime() : null;
    const mime = mp4Mime ?? webmMime;
    const container: 'mp4' | 'webm' = mp4Mime ? 'mp4' : 'webm';
    if (!mime) {
      throw new ExportError('This browser cannot encode MP4. Try Chrome, Edge or Safari, or enable local WebM download.', 'unsupported');
    }

    return runMediaRecorderFallback(project, opts, assets, overlayVideos, clipVideos, audioBuffer, mime, container);
  },
};
