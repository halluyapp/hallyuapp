/**
 * Web export engine — real-time canvas capture.
 *
 * The composition plays once at normal speed while `drawFrame` (the same function the
 * preview uses) paints every frame onto an offscreen canvas; `canvas.captureStream` plus
 * a Web Audio mixdown feed a MediaRecorder that writes the MP4. Length is only bounded
 * by the 100 MB ceiling — there is no timer anywhere that would cut a long edit short.
 */

import { buildTimeline, canvasSize, clipDurationMs, estimateExportBytes, HARD_MAX_BYTES, sourceTimeAt, type StudioProject } from '../project';
import { drawFrame, OUTRO_MS, type FrameAssets } from '../render/frame';
import { ExportError, pickMp4Mime, type ExportEngine, type ExportOptions, type ExportResult } from './engine';

interface ClipChannel {
  video: HTMLVideoElement;
  gain: GainNode;
}

interface TrackChannel {
  el: HTMLAudioElement;
  gain: GainNode;
  started: boolean;
}

async function prepareAssets(project: StudioProject): Promise<FrameAssets> {
  const map: FrameAssets = new Map();
  await Promise.all(
    project.clips.map(async (clip) => {
      if (clip.still) {
        const img = new Image();
        img.src = clip.uri;
        await new Promise<void>((resolve) => {
          if (img.complete) resolve();
          else {
            img.onload = () => resolve();
            img.onerror = () => resolve();
            setTimeout(resolve, 6000);
          }
        });
        map.set(clip.id, img);
        return;
      }
      const video = document.createElement('video');
      video.src = clip.uri;
      video.preload = 'auto';
      video.playsInline = true;
      video.muted = false;
      video.crossOrigin = 'anonymous';
      await new Promise<void>((resolve) => {
        video.onloadeddata = () => resolve();
        video.onerror = () => resolve();
        setTimeout(resolve, 9000);
      });
      map.set(clip.id, video);
    }),
  );
  return map;
}

export const webEngine: ExportEngine = {
  id: 'web',

  supports(project) {
    const notes: string[] = [];
    const budget = estimateExportBytes(project);
    if (typeof document === 'undefined' || typeof MediaRecorder === 'undefined') {
      return { ok: false, notes: ['This browser has no media recorder.'] };
    }
    if (!pickMp4Mime()) {
      notes.push('This browser cannot record MP4 — use Chrome, Edge or Safari to export.');
      return { ok: false, notes };
    }
    if (project.audio.some((a) => a.kind === 'voice' && a.uri.startsWith('file:'))) {
      notes.push('Some voiceover files may re-encode during export.');
    }
    if (!budget.ok) notes.push('This cut is over the 100 MB storage ceiling — shorten it or drop quality.');
    else if (budget.nearLimit) notes.push('This cut is close to the 100 MB ceiling.');
    notes.push(`Estimated size: ${(budget.estimatedBytes / (1024 * 1024)).toFixed(1)} MB of 100 MB.`);
    return { ok: budget.ok, notes };
  },

  async export(project: StudioProject, opts: ExportOptions): Promise<ExportResult> {
    const mime = pickMp4Mime();
    if (!mime) throw new ExportError('This browser cannot record MP4. Try Chrome, Edge or Safari.', 'unsupported');
    if (project.clips.length === 0) throw new ExportError('Add at least one clip before exporting.', 'env');

    const budget = estimateExportBytes(project);
    if (!budget.ok) throw new ExportError('This cut would exceed the 100 MB storage ceiling.', 'too-large');

    opts.onStage?.('Preparing clips');
    const assets = await prepareAssets(project);
    const timeline = buildTimeline(project);
    const { width, height } = canvasSize(project);
    const totalMs = timeline.totalMs + (project.outro ? OUTRO_MS : 0);

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new ExportError('Canvas is unavailable in this browser.', 'env');
    drawFrame(ctx, width, height, project, timeline, 0, assets);

    // ── Audio graph ────────────────────────────────────────────────────────
    opts.onStage?.('Mixing audio');
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const audioCtx = new AudioCtx();
    await audioCtx.resume().catch(() => undefined);
    const master = audioCtx.createGain();
    const dest = audioCtx.createMediaStreamDestination();
    master.connect(dest);

    const clipChannels = new Map<string, ClipChannel>();
    for (const clip of project.clips) {
      if (clip.still) continue;
      const video = assets.get(clip.id) as HTMLVideoElement | undefined;
      if (!video) continue;
      try {
        const src = audioCtx.createMediaElementSource(video);
        const gain = audioCtx.createGain();
        gain.gain.value = clip.muted ? 0 : clip.volume;
        src.connect(gain);
        gain.connect(master);
        clipChannels.set(clip.id, { video, gain });
      } catch {
        /* element already claimed — skip */
      }
    }

    const trackChannels: TrackChannel[] = [];
    for (const track of project.audio) {
      try {
        const el = new Audio(track.uri);
        el.loop = track.loop;
        el.preload = 'auto';
        const src = audioCtx.createMediaElementSource(el);
        const gain = audioCtx.createGain();
        gain.gain.value = track.volume;
        src.connect(gain);
        gain.connect(master);
        trackChannels.push({ el, gain, started: false });
      } catch {
        /* unreadable track — skip rather than fail the export */
      }
    }

    const stream = canvas.captureStream(project.fps);
    const audioTrack = dest.stream.getAudioTracks()[0];
    if (audioTrack) stream.addTrack(audioTrack);

    opts.onStage?.('Recording your cut');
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
        else if (!chunks.length) reject(new ExportError('The recorder produced no data.', 'encode'));
        else resolve(new Blob(chunks, { type: mime.split(';')[0] }));
      };
      recorder.onerror = () => reject(new ExportError('Recording failed.', 'encode'));
    });

    // ── Real-time playback loop ────────────────────────────────────────────
    const startedAt = performance.now();
    let raf = 0;
    let playingId: string | null = null;
    let lastProgress = 0;
    let cancelled = false;

    const stopAll = () => {
      cancelAnimationFrame(raf);
      for (const { video } of clipChannels.values()) {
        video.pause();
      }
      for (const t of trackChannels) t.el.pause();
      try {
        audioCtx.close();
      } catch {
        /* already closed */
      }
    };

    const frameLoop = () => {
      const t = performance.now() - startedAt;
      if (opts.signal?.aborted) {
        cancelled = true;
        try {
          recorder.stop();
        } catch {
          /* already stopped */
        }
        stopAll();
        return;
      }

      // Drive clips: play only what's on screen, seek-correct drift.
      const windows = timeline.windows;
      let activeIndex = 0;
      for (let i = 0; i < windows.length; i++) if (t >= windows[i]!.startMs) activeIndex = i;
      const win = windows[activeIndex]!;
      const next = windows[activeIndex + 1];
      const trans = win.clip.transitionOut;
      const inOverlap = !!next && !!trans && trans.durationMs > 0 && t >= next.startMs;

      const wanted = new Set<string>();
      wanted.add(win.clip.id);
      if (inOverlap && next) wanted.add(next.clip.id);

      for (const [id, ch] of clipChannels) {
        const clip = project.clips.find((c) => c.id === id)!;
        if (wanted.has(id)) {
          const w = windows.find((x) => x.clip.id === id)!;
          const elapsed = t - w.startMs;
          const expected = sourceTimeAt(clip, Math.max(0, elapsed)) / 1000;
          if (playingId !== id || ch.video.paused) {
            try {
              if (Math.abs(ch.video.currentTime - expected) > 0.3) ch.video.currentTime = expected;
              ch.video.playbackRate = clip.speed;
              void ch.video.play();
            } catch {
              /* autoplay hiccup */
            }
            playingId = id;
          } else if (Math.abs(ch.video.currentTime - expected) > 0.4) {
            try {
              ch.video.currentTime = expected;
            } catch {
              /* ignore */
            }
          }
          ch.gain.gain.value = clip.muted ? 0 : clip.volume;
        } else if (!ch.video.paused) {
          ch.video.pause();
        }
      }

      // Timeline audio tracks.
      for (const [i, tc] of trackChannels.entries()) {
        const track = project.audio[i]!;
        const due = t >= track.startMs && t < track.startMs + track.durationMs + (track.loop ? 1e9 : 0);
        if (due && !tc.started) {
          tc.started = true;
          try {
            tc.el.currentTime = 0;
            void tc.el.play();
          } catch {
            /* ignore */
          }
        }
        if (tc.started) {
          const local = t - track.startMs;
          let g = track.volume;
          if (track.fadeInMs > 0 && local < track.fadeInMs) g *= local / track.fadeInMs;
          const left = track.durationMs - local;
          if (track.fadeOutMs > 0 && left < track.fadeOutMs) g *= Math.max(0, left / track.fadeOutMs);
          tc.gain.gain.value = g;
          if (!track.loop && local > track.durationMs + 200 && !tc.el.paused) tc.el.pause();
          if (!track.loop && local > track.durationMs + 200) tc.started = tc.started && track.loop;
        }
      }

      drawFrame(ctx!, width, height, project, timeline, t, assets);

      if (t - lastProgress > 200) {
        lastProgress = t;
        opts.onProgress(Math.min(0.99, t / Math.max(1, totalMs)));
      }

      if (t >= totalMs) {
        for (const { video } of clipChannels.values()) video.pause();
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
      if (blob.size > HARD_MAX_BYTES) throw new ExportError('The export crossed the 100 MB storage ceiling.', 'too-large');
      opts.onProgress(1);
      return {
        uri: URL.createObjectURL(blob),
        mime: blob.type || 'video/mp4',
        bytes: blob.size,
        durationMs: totalMs,
        width,
        height,
      };
    } finally {
      stopAll();
      stream.getTracks().forEach((tr) => tr.stop());
    }
  },
};

void clipDurationMs;
