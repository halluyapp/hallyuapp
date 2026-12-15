/**
 * Hallyu Cut preview engine — one renderer for every platform.
 *
 * Owns a canvas, the media elements for clips / PiP overlays / audio tracks, and the
 * playback clock. On web it runs inside the app page; on iOS/Android it runs inside the
 * render-host WebView (see lib/studio/renderHost), so phones show exactly the same
 * filters, effects, transitions and text as the exported file.
 *
 * Clock: while playing, the active clip's <video> is the master. The engine reads its
 * currentTime every frame and maps it back to timeline time, so the playhead never
 * drifts from the picture. Stills / reversed clips fall back to the wall clock.
 */

import { buildTimeline, canvasSize, instantRateAt, sourceTimeAt, timelineMsForSourceTime, type OverlayModel, type StudioProject, type Timeline } from '../project';
import { drawFrame, OUTRO_MS, type FrameAssets } from './frame';

export interface PreviewEngineEvents {
  onTime?: (ms: number, playing: boolean) => void;
  onEnded?: () => void;
  onReady?: () => void;
}

export class PreviewEngine {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D | null;
  private project: StudioProject | null = null;
  private timeline: Timeline = { windows: [], totalMs: 0 };
  private assets: FrameAssets = new Map();
  private videos = new Map<string, HTMLVideoElement>();
  private audios = new Map<string, HTMLAudioElement>();
  private uris = new Map<string, string>();
  private raf = 0;
  private playing = false;
  private muted = false;
  private splitCompare = false;
  private timeMs = 0;
  private wallBase = 0;
  private wallStartMs = 0;
  private dirty = true;
  private lastEmit = 0;
  private events: PreviewEngineEvents;
  private destroyed = false;

  constructor(canvas: HTMLCanvasElement, events: PreviewEngineEvents = {}) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.events = events;
    this.loop = this.loop.bind(this);
    this.raf = requestAnimationFrame(this.loop);
  }

  get durationMs(): number {
    if (!this.project) return 0;
    return this.timeline.totalMs + (this.project.outro ? OUTRO_MS : 0);
  }

  get currentMs(): number {
    return this.timeMs;
  }

  get isPlaying(): boolean {
    return this.playing;
  }

  setEvents(events: PreviewEngineEvents) {
    this.events = events;
  }

  setProject(project: StudioProject) {
    this.project = project;
    this.timeline = buildTimeline(project);
    const { width, height } = canvasSize(project);
    const scale = project.previewQuality === 'proxy' ? 0.5 : 0.75;
    const w = Math.max(240, Math.round(width * scale));
    const h = Math.max(240, Math.round(height * scale));
    if (this.canvas.width !== w || this.canvas.height !== h) {
      this.canvas.width = w;
      this.canvas.height = h;
    }
    this.syncMedia();
    if (this.timeMs > this.durationMs) this.timeMs = this.durationMs;
    this.dirty = true;
  }

  setMuted(muted: boolean) {
    this.muted = muted;
    this.dirty = true;
  }

  setSplitCompare(on: boolean) {
    this.splitCompare = on;
    this.dirty = true;
  }

  seek(ms: number) {
    this.timeMs = Math.max(0, Math.min(this.durationMs, ms));
    this.wallBase = performance.now();
    this.wallStartMs = this.timeMs;
    this.dirty = true;
    this.emit(true);
  }

  play() {
    if (!this.project || this.playing) return;
    if (this.timeMs >= this.durationMs - 5) this.timeMs = 0;
    this.playing = true;
    this.wallBase = performance.now();
    this.wallStartMs = this.timeMs;
    this.dirty = true;
    this.emit(true);
  }

  pause() {
    if (!this.playing) return;
    this.playing = false;
    for (const v of this.videos.values()) v.pause();
    for (const a of this.audios.values()) a.pause();
    this.dirty = true;
    this.emit(true);
  }

  destroy() {
    this.destroyed = true;
    cancelAnimationFrame(this.raf);
    for (const v of this.videos.values()) {
      v.pause();
      v.removeAttribute('src');
      v.load();
    }
    for (const a of this.audios.values()) a.pause();
    this.videos.clear();
    this.audios.clear();
    this.assets.clear();
    this.uris.clear();
  }

  /* ── media ─────────────────────────────────────────────────────────── */

  private syncMedia() {
    const project = this.project;
    if (!project) return;
    const seen = new Set<string>();
    const markDirty = () => {
      this.dirty = true;
    };

    const ensureVideo = (id: string, uri: string, muted: boolean) => {
      seen.add(id);
      if (this.assets.has(id) && this.uris.get(id) === uri) return;
      this.videos.get(id)?.pause();
      const v = document.createElement('video');
      v.preload = 'auto';
      v.playsInline = true;
      v.setAttribute('playsinline', '');
      v.setAttribute('webkit-playsinline', '');
      v.crossOrigin = 'anonymous';
      v.muted = muted;
      v.onloadeddata = markDirty;
      v.onseeked = markDirty;
      v.src = uri;
      this.uris.set(id, uri);
      this.videos.set(id, v);
      this.assets.set(id, v);
    };
    const ensureImage = (id: string, uri: string) => {
      seen.add(id);
      if (this.assets.has(id) && this.uris.get(id) === uri) return;
      const img = document.createElement('img');
      img.crossOrigin = 'anonymous';
      img.onload = markDirty;
      img.src = uri;
      this.uris.set(id, uri);
      this.videos.delete(id);
      this.assets.set(id, img);
    };

    for (const clip of project.clips) {
      if (clip.still) ensureImage(clip.id, clip.uri);
      else ensureVideo(clip.id, clip.uri, false);
    }
    for (const o of project.overlays) {
      if (!o.uri) continue;
      if (o.kind === 'image') ensureImage(o.id, o.uri);
      else if (o.kind === 'video') ensureVideo(o.id, o.uri, true);
    }
    for (const id of Array.from(this.assets.keys())) {
      if (seen.has(id)) continue;
      this.videos.get(id)?.pause();
      this.videos.delete(id);
      this.assets.delete(id);
      this.uris.delete(id);
    }

    const seenAudio = new Set<string>();
    for (const track of project.audio) {
      seenAudio.add(track.id);
      const key = `a:${track.id}`;
      if (this.audios.has(track.id) && this.uris.get(key) === track.uri) {
        this.audios.get(track.id)!.loop = track.loop;
        continue;
      }
      this.audios.get(track.id)?.pause();
      const el = new Audio();
      el.preload = 'auto';
      el.crossOrigin = 'anonymous';
      el.loop = track.loop;
      el.src = track.uri;
      this.uris.set(key, track.uri);
      this.audios.set(track.id, el);
    }
    for (const id of Array.from(this.audios.keys())) {
      if (seenAudio.has(id)) continue;
      this.audios.get(id)?.pause();
      this.audios.delete(id);
      this.uris.delete(`a:${id}`);
    }
  }

  /* ── clock + frame loop ────────────────────────────────────────────── */

  private emit(force = false) {
    const now = performance.now();
    if (!force && now - this.lastEmit < 32) return;
    this.lastEmit = now;
    this.events.onTime?.(this.timeMs, this.playing);
  }

  private activeWindow(t: number) {
    const windows = this.timeline.windows;
    let idx = 0;
    for (let i = 0; i < windows.length; i++) if (t >= windows[i]!.startMs) idx = i;
    return { win: windows[idx], next: windows[idx + 1] };
  }

  private advanceClock() {
    const wall = this.wallStartMs + (performance.now() - this.wallBase);
    let t = wall;
    const { win } = this.activeWindow(this.timeMs);
    if (win && !win.clip.still && !win.clip.reverse) {
      const v = this.videos.get(win.clip.id);
      if (v && !v.paused && v.readyState >= 2) {
        const fromVideo = win.startMs + timelineMsForSourceTime(win.clip, v.currentTime * 1000);
        // Only trust the video while it is inside this clip's window and close to the wall clock.
        if (fromVideo >= win.startMs && fromVideo <= win.startMs + win.durationMs && Math.abs(fromVideo - wall) < 400) {
          t = fromVideo;
          this.wallBase = performance.now();
          this.wallStartMs = t;
        }
      }
    }
    const end = this.durationMs;
    if (t >= end) {
      this.timeMs = end;
      this.playing = false;
      for (const v of this.videos.values()) v.pause();
      for (const a of this.audios.values()) a.pause();
      this.emit(true);
      this.events.onEnded?.();
      return;
    }
    this.timeMs = t;
  }

  private syncPlayback() {
    const project = this.project!;
    const t = this.timeMs;
    const playing = this.playing;
    const videoTrackMuted = Boolean(project.tracks?.mutedTracks?.includes('video'));
    const audioTrackMuted = Boolean(project.tracks?.mutedTracks?.includes('audio'));
    const { win, next } = this.activeWindow(t);
    const trans = win?.clip.transitionOut;
    const inOverlap = !!next && !!trans && trans.durationMs > 0 && t >= next.startMs;
    const wanted = new Set<string>(win ? [win.clip.id] : []);
    if (inOverlap && next) wanted.add(next.clip.id);

    const activeVideoOverlays = new Map<string, OverlayModel>();
    for (const o of project.overlays) {
      if (o.kind === 'video' && !o.hidden && t >= o.startMs && t <= o.endMs) {
        activeVideoOverlays.set(o.id, o);
        wanted.add(o.id);
      }
    }

    for (const [id, v] of this.videos) {
      const ov = activeVideoOverlays.get(id);
      const w = ov ? null : this.timeline.windows.find((x) => x.clip.id === id);
      if (!wanted.has(id) || (!w && !ov)) {
        if (!v.paused) v.pause();
        continue;
      }
      const expected = ov ? ((ov.sourceInMs ?? 0) + Math.max(0, t - ov.startMs)) / 1000 : sourceTimeAt(w!.clip, Math.max(0, t - w!.startMs)) / 1000;
      const clipMuted = ov ? true : this.muted || videoTrackMuted || w!.clip.muted || Boolean(w!.clip.reverse);
      v.muted = clipMuted;
      v.volume = clipMuted ? 0 : Math.min(1, Math.max(0, w?.clip.volume ?? 1));
      const reverse = Boolean(w?.clip.reverse);
      if (playing && !reverse) {
        const rate = w ? Math.max(0.0625, Math.min(16, instantRateAt(w.clip, Math.max(0, t - w.startMs)))) : 1;
        if (Math.abs(v.playbackRate - rate) > 0.01) v.playbackRate = rate;
        if (v.paused) {
          if (Math.abs(v.currentTime - expected) > 0.25) this.safeSeek(v, expected);
          void v.play().catch(() => undefined);
        } else if (Math.abs(v.currentTime - expected) > (w?.clip.speedRamp ? 0.18 : 0.5)) {
          this.safeSeek(v, expected);
        }
      } else {
        if (!v.paused) v.pause();
        if (Math.abs(v.currentTime - expected) > (playing ? 0.04 : 0.1)) this.safeSeek(v, expected);
      }
    }

    const hasVoiceNow = project.audio.some((tr) => tr.kind === 'voice' && !tr.muted && t >= tr.startMs && t <= tr.startMs + tr.durationMs);
    for (const track of project.audio) {
      const el = this.audios.get(track.id);
      if (!el) continue;
      const active = playing && !this.muted && !audioTrackMuted && !track.muted && t >= track.startMs && (track.loop || t < track.startMs + track.durationMs);
      if (!active) {
        if (!el.paused) el.pause();
        continue;
      }
      const local = Math.max(0, t - track.startMs);
      let g = track.volume;
      if (track.ducking && hasVoiceNow && track.kind === 'music') g *= 0.32;
      if (track.fadeInMs > 0 && local < track.fadeInMs) g *= local / track.fadeInMs;
      const left = track.durationMs - local;
      if (!track.loop && track.fadeOutMs > 0 && left < track.fadeOutMs) g *= Math.max(0, left / track.fadeOutMs);
      el.volume = Math.min(1, Math.max(0, g));
      const rate = Math.max(0.75, Math.min(1.5, track.pitch ?? 1));
      if (Math.abs(el.playbackRate - rate) > 0.01) el.playbackRate = rate;
      const srcDur = Math.max(0.5, track.sourceDurationMs / 1000);
      const expected = ((track.inMs ?? 0) / 1000 + (local / 1000) * rate) % srcDur;
      if (el.paused) {
        try {
          el.currentTime = expected;
        } catch {
          /* not ready */
        }
        void el.play().catch(() => undefined);
      } else if (Math.abs(el.currentTime - expected) > 0.35) {
        try {
          el.currentTime = expected;
        } catch {
          /* ignore */
        }
      }
    }
  }

  private safeSeek(v: HTMLVideoElement, sec: number) {
    try {
      if (!Number.isFinite(sec)) return;
      v.currentTime = Math.max(0, sec);
    } catch {
      /* not seekable yet */
    }
  }

  private loop() {
    if (this.destroyed) return;
    this.raf = requestAnimationFrame(this.loop);
    if (!this.project || !this.ctx) return;
    if (this.playing) this.advanceClock();
    if (this.playing || this.dirty) {
      this.syncPlayback();
      drawFrame(this.ctx, this.canvas.width, this.canvas.height, this.project, this.timeline, this.timeMs, this.assets, {
        light: this.project.previewQuality === 'proxy',
        splitCompare: this.splitCompare,
      });
      // While paused, keep repainting a few frames so a just-seeked video frame lands.
      this.dirty = false;
      for (const v of this.videos.values()) if (v.seeking) this.dirty = true;
    }
    if (this.playing) this.emit();
  }
}
