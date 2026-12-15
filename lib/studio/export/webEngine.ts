/**
 * Web export engine — real-time canvas + WebAudio composition recorder.
 *
 * Uses the exact same `drawFrame` renderer as the live stage so preview and exported
 * files match (including PiP/split-screen video & image overlays, speed-ramp curves,
 * reverse playback, auto-ducking audio, chroma key, masks, and seasonal/custom grades).
 */

import {
  buildTimeline,
  canvasSize,
  estimateExportBytes,
  HARD_MAX_BYTES,
  instantRateAt,
  sourceTimeAt,
  type OverlayModel,
  type StudioProject,
} from '../project';
import { drawFrame, OUTRO_MS, type FrameAssets } from '../render/frame';
import {
  ExportError,
  pickMp4Mime,
  pickWebmMime,
  type ExportEngine,
  type ExportOptions,
  type ExportResult,
} from './engine';

interface ClipChannel {
  video: HTMLVideoElement;
  gain: GainNode;
}

interface TrackChannel {
  el: HTMLAudioElement;
  gain: GainNode;
  started: boolean;
}

async function prepareAssets(project: StudioProject): Promise<{ assets: FrameAssets; overlayVideos: Map<string, HTMLVideoElement> }> {
  const map: FrameAssets = new Map();
  const overlayVideos = new Map<string, HTMLVideoElement>();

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
      video.src = uri;
      video.preload = 'auto';
      video.playsInline = true;
      video.muted = muted;
      video.crossOrigin = 'anonymous';
      video.onloadeddata = () => resolve(video);
      video.onerror = () => resolve(video);
      setTimeout(() => resolve(video), 9000);
    });

  await Promise.all([
    ...project.clips.map(async (clip) => {
      if (clip.still) map.set(clip.id, await loadImage(clip.uri));
      else map.set(clip.id, await loadVideo(clip.uri, false));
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

  return { assets: map, overlayVideos };
}

export const webEngine: ExportEngine = {
  id: 'web',

  supports(project, opts) {
    const notes: string[] = [];
    const budget = estimateExportBytes(project);
    if (typeof document === 'undefined' || typeof MediaRecorder === 'undefined') {
      return { ok: false, canLocalDownload: false, notes: ['This browser has no MediaRecorder support.'] };
    }
    const mp4 = pickMp4Mime();
    const webm = pickWebmMime();
    const canLocalDownload = Boolean(mp4 || webm);

    if (!mp4) {
      if (opts?.allowWebmFallback && webm) {
        notes.push('Recording as WebM for local download — Hallyu community uploads require Chrome/Edge/Safari MP4.');
      } else {
        notes.push(
          webm
            ? 'This browser cannot record MP4 for community upload; you can still Export Locally as WebM.'
            : 'This browser cannot record MP4 or WebM video — try Chrome, Edge or Safari.',
        );
        return { ok: false, canLocalDownload, notes };
      }
    }

    if (project.audio.some((a) => a.kind === 'voice' && a.uri.startsWith('file:'))) {
      notes.push('Some voiceover files may re-encode during export.');
    }
    if (!budget.ok) notes.push('This cut exceeds the 100 MB storage ceiling — trim clips or switch to 720p.');
    else if (budget.nearLimit) notes.push('This cut is close to the 100 MB ceiling.');
    notes.push(`Estimated size: ${(budget.estimatedBytes / (1024 * 1024)).toFixed(1)} MB of 100 MB.`);
    return { ok: budget.ok && (Boolean(mp4) || (Boolean(opts?.allowWebmFallback) && Boolean(webm))), canLocalDownload, notes };
  },

  async export(project: StudioProject, opts: ExportOptions): Promise<ExportResult> {
    const mp4Mime = pickMp4Mime();
    const webmMime = opts.allowWebmFallback ? pickWebmMime() : null;
    const mime = mp4Mime ?? webmMime;
    const container: 'mp4' | 'webm' = mp4Mime ? 'mp4' : 'webm';

    if (!mime) {
      throw new ExportError('This browser cannot record MP4. Try Chrome, Edge or Safari, or enable local WebM fallback.', 'unsupported');
    }
    if (project.clips.length === 0) throw new ExportError('Add at least one clip before exporting.', 'env');
    if (project.clips.some((c) => c.missing)) throw new ExportError('Relink missing clip media before exporting.', 'env');

    const budget = estimateExportBytes(project);
    if (!budget.ok) throw new ExportError('This cut would exceed the 100 MB storage ceiling.', 'too-large');

    opts.onStage?.('Preparing clips & overlays');
    const { assets, overlayVideos } = await prepareAssets(project);
    const timeline = buildTimeline(project);
    const { width, height } = canvasSize(project);
    const totalMs = timeline.totalMs + (project.outro ? OUTRO_MS : 0);

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new ExportError('Canvas 2D context is unavailable in this browser.', 'env');
    drawFrame(ctx, width, height, project, timeline, 0, assets);

    opts.onStage?.('Mixing audio tracks');
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const audioCtx = new AudioCtx();
    await audioCtx.resume().catch(() => undefined);
    const master = audioCtx.createGain();
    const dest = audioCtx.createMediaStreamDestination();
    master.connect(dest);

    const videoTrackMuted = Boolean(project.tracks?.mutedTracks?.includes('video'));
    const audioTrackMuted = Boolean(project.tracks?.mutedTracks?.includes('audio'));

    const clipChannels = new Map<string, ClipChannel>();
    for (const clip of project.clips) {
      if (clip.still) continue;
      const video = assets.get(clip.id) as HTMLVideoElement | undefined;
      if (!video) continue;
      try {
        const src = audioCtx.createMediaElementSource(video);
        const gain = audioCtx.createGain();
        gain.gain.value = clip.muted || videoTrackMuted || clip.reverse ? 0 : clip.volume;
        src.connect(gain);
        gain.connect(master);
        clipChannels.set(clip.id, { video, gain });
      } catch {
        /* ignore */
      }
    }

    const trackChannels: TrackChannel[] = [];
    for (const track of project.audio) {
      try {
        const el = new Audio(track.uri);
        el.crossOrigin = 'anonymous';
        el.loop = track.loop;
        el.preload = 'auto';
        const src = audioCtx.createMediaElementSource(el);
        const gain = audioCtx.createGain();
        gain.gain.value = track.muted || audioTrackMuted ? 0 : track.volume;
        src.connect(gain);
        gain.connect(master);
        trackChannels.push({ el, gain, started: false });
      } catch {
        /* ignore unreadable audio track */
      }
    }

    const stream = canvas.captureStream(project.fps);
    const audioTrack = dest.stream.getAudioTracks()[0];
    if (audioTrack) stream.addTrack(audioTrack);

    opts.onStage?.(`Recording ${container.toUpperCase()} cut`);
    const recorder = new MediaRecorder(stream, {
      mimeType: mime,
      videoBitsPerSecond: project.quality === '720p' ? 2_500_000 : 4_500_000,
      audioBitsPerSecond: 128_000,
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

    const stopAll = () => {
      cancelAnimationFrame(raf);
      for (const { video } of clipChannels.values()) video.pause();
      for (const v of overlayVideos.values()) v.pause();
      for (const t of trackChannels) t.el.pause();
      try {
        void audioCtx.close();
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

      for (const [id, ch] of clipChannels) {
        const clip = project.clips.find((c) => c.id === id)!;
        if (wanted.has(id)) {
          const w = windows.find((x) => x.clip.id === id)!;
          const elapsed = t - w.startMs;
          const expected = sourceTimeAt(clip, Math.max(0, elapsed)) / 1000;
          if (clip.reverse) {
            if (!ch.video.paused) ch.video.pause();
            if (Math.abs(ch.video.currentTime - expected) > 0.05) {
              try {
                ch.video.currentTime = expected;
              } catch {
                /* ignore */
              }
            }
          } else if (playingId !== id || ch.video.paused) {
            try {
              if (Math.abs(ch.video.currentTime - expected) > 0.3) ch.video.currentTime = expected;
              ch.video.playbackRate = Math.max(0.0625, Math.min(16, instantRateAt(clip, Math.max(0, elapsed))));
              void ch.video.play();
            } catch {
              /* ignore */
            }
            playingId = id;
          } else if (clip.speedRamp && Math.abs(ch.video.playbackRate - instantRateAt(clip, Math.max(0, elapsed))) > 0.02) {
            ch.video.playbackRate = Math.max(0.0625, Math.min(16, instantRateAt(clip, Math.max(0, elapsed))));
            if (Math.abs(ch.video.currentTime - expected) > 0.15) {
              try {
                ch.video.currentTime = expected;
              } catch {
                /* ignore */
              }
            }
          } else if (Math.abs(ch.video.currentTime - expected) > 0.4) {
            try {
              ch.video.currentTime = expected;
            } catch {
              /* ignore */
            }
          }
          ch.gain.gain.value = clip.muted || videoTrackMuted || clip.reverse ? 0 : clip.volume;
        } else if (!ch.video.paused) {
          ch.video.pause();
        }
      }

      // Drive active video PiP overlays
      const overlaysMap = new Map<string, OverlayModel>(project.overlays.map((o) => [o.id, o]));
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

      const voiceActiveNow = project.audio.some(
        (tr) => tr.kind === 'voice' && !tr.muted && t >= tr.startMs && t <= tr.startMs + tr.durationMs,
      );

      for (const [i, tc] of trackChannels.entries()) {
        const track = project.audio[i]!;
        const due = !track.muted && !audioTrackMuted && t >= track.startMs && t < track.startMs + track.durationMs + (track.loop ? 1e9 : 0);
        if (due && !tc.started) {
          tc.started = true;
          try {
            tc.el.playbackRate = Math.max(0.75, Math.min(1.5, track.pitch ?? 1));
            tc.el.currentTime = (track.inMs ?? 0) / 1000;
            void tc.el.play();
          } catch {
            /* ignore */
          }
        }
        if (tc.started) {
          const local = t - track.startMs;
          let g = track.muted || audioTrackMuted ? 0 : track.volume;
          if (track.ducking && voiceActiveNow && track.kind === 'music') g *= 0.32;
          if (track.fadeInMs > 0 && local < track.fadeInMs) g *= local / track.fadeInMs;
          const left = track.durationMs - local;
          if (track.fadeOutMs > 0 && left < track.fadeOutMs) g *= Math.max(0, left / track.fadeOutMs);
          tc.gain.gain.value = g;
          if (!track.loop && local > track.durationMs + 200 && !tc.el.paused) tc.el.pause();
        }
      }

      drawFrame(ctx!, width, height, project, timeline, t, assets);

      if (t - lastProgress > 200) {
        lastProgress = t;
        opts.onProgress(Math.min(0.99, t / Math.max(1, totalMs)));
      }

      if (t >= totalMs) {
        for (const { video } of clipChannels.values()) video.pause();
        for (const v of overlayVideos.values()) v.pause();
        for (const tc of trackChannels) tc.el.pause();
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
      };
    } finally {
      stopAll();
      stream.getTracks().forEach((tr) => tr.stop());
    }
  },
};
