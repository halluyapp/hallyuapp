/**
 * Hallyu Cut — Pure, deterministic project & timeline editing operations.
 *
 * Every clip cut, ripple delete, reorder, duplicate, freeze-frame, keyframe edit,
 * SRT/VTT subtitle round-trip, copy/paste attributes, audio split, beat-peak detector,
 * and missing-media relink lives here so the UI stays thin and unit tests can cover
 * every timeline invariant directly.
 */

import {
  buildTimeline,
  clipDurationMs,
  sourceTimeAt,
  uid,
  type AudioTrackModel,
  type ClipModel,
  type GradeParams,
  type KeyframeEase,
  type OverlayKeyframe,
  type OverlayModel,
  type StudioProject,
} from './project';

export interface SplitResult {
  project: StudioProject;
  rightClipId: string | null;
}

/** Split the clip active at `playheadMs` into two independent editable clips. */
export function splitClipAtPlayhead(project: StudioProject, playheadMs: number, preferredClipId?: string | null): SplitResult {
  const tl = buildTimeline(project);
  const win =
    (preferredClipId ? tl.windows.find((w) => w.clip.id === preferredClipId) : null) ??
    tl.windows.find((w) => playheadMs >= w.startMs && playheadMs < w.startMs + w.durationMs);
  if (!win) return { project, rightClipId: null };

  const elapsed = playheadMs - win.startMs;
  if (elapsed < 220 || win.durationMs - elapsed < 220) {
    return { project, rightClipId: null };
  }
  const splitSource = Math.round(sourceTimeAt(win.clip, elapsed));
  if (splitSource - win.clip.inMs < 200 || win.clip.outMs - splitSource < 200) {
    return { project, rightClipId: null };
  }

  const left: ClipModel = {
    ...win.clip,
    outMs: splitSource,
    transitionOut: null,
  };
  const rightId = uid('c');
  const right: ClipModel = {
    ...win.clip,
    id: rightId,
    inMs: splitSource,
  };
  const clips = project.clips.flatMap((c) => (c.id === win.clip.id ? [left, right] : [c]));
  return { project: { ...project, clips }, rightClipId: rightId };
}

/** Trim clip `inMs` or `outMs` safely enforcing a minimum 250ms source window. */
export function trimClip(project: StudioProject, clipId: string, inMs: number, outMs: number): StudioProject {
  return {
    ...project,
    clips: project.clips.map((c) => {
      if (c.id !== clipId) return c;
      const clampedIn = Math.max(0, Math.min(inMs, c.sourceDurationMs - 250));
      const clampedOut = Math.min(c.sourceDurationMs, Math.max(clampedIn + 250, outMs));
      return { ...c, inMs: Math.round(clampedIn), outMs: Math.round(clampedOut) };
    }),
  };
}

/** Reorder a clip left/right or directly to `toIndex`. */
export function reorderClip(project: StudioProject, clipId: string, toIndex: number): StudioProject {
  const from = project.clips.findIndex((c) => c.id === clipId);
  if (from < 0) return project;
  const clampedTo = Math.max(0, Math.min(project.clips.length - 1, toIndex));
  if (from === clampedTo) return project;
  const clips = [...project.clips];
  const [moved] = clips.splice(from, 1);
  if (!moved) return project;
  clips.splice(clampedTo, 0, moved);
  return { ...project, clips };
}

/** Duplicate a clip right after itself and return the new clip ID. */
export function duplicateClip(project: StudioProject, clipId: string): { project: StudioProject; newClipId: string | null } {
  const idx = project.clips.findIndex((c) => c.id === clipId);
  if (idx < 0) return { project, newClipId: null };
  const orig = project.clips[idx]!;
  const newId = uid('c');
  const copy: ClipModel = { ...orig, id: newId, effects: [...orig.effects] };
  const clips = [...project.clips];
  clips.splice(idx + 1, 0, copy);
  return { project: { ...project, clips }, newClipId: newId };
}

/**
 * Ripple delete a clip: removes it and shifts overlays & audio starting after that clip's
 * end earlier by its removed span so downstream sync stays intact.
 */
export function rippleDeleteClip(project: StudioProject, clipId: string): StudioProject {
  const tl = buildTimeline(project);
  const win = tl.windows.find((w) => w.clip.id === clipId);
  if (!win) return project;

  const removedClips = project.clips.filter((c) => c.id !== clipId);
  const nextTl = buildTimeline({ ...project, clips: removedClips });
  const delta = Math.max(0, tl.totalMs - nextTl.totalMs);
  const cutEnd = win.startMs + win.durationMs;

  const overlays = project.overlays
    .map((o) => {
      if (o.endMs <= win.startMs) return o;
      if (o.startMs >= cutEnd) {
        return { ...o, startMs: Math.max(0, o.startMs - delta), endMs: Math.max(200, o.endMs - delta) };
      }
      return o;
    })
    .filter((o) => o.endMs > o.startMs);

  const audio = project.audio.map((t) =>
    t.startMs >= cutEnd ? { ...t, startMs: Math.max(0, t.startMs - delta) } : t,
  );

  return { ...project, clips: removedClips, overlays, audio };
}

/** Insert a still freeze-frame segment right after the current clip position (best-effort frame hold). */
export function insertFreezeFrame(
  project: StudioProject,
  clipId: string,
  freezeUri: string,
  holdMs = 1500,
): { project: StudioProject; newClipId: string | null } {
  const idx = project.clips.findIndex((c) => c.id === clipId);
  if (idx < 0) return { project, newClipId: null };
  const src = project.clips[idx]!;
  const newId = uid('frz');
  const freezeClip: ClipModel = {
    id: newId,
    uri: freezeUri || src.uri,
    still: true,
    label: 'Freeze hold',
    sourceDurationMs: Math.max(holdMs, 10_000),
    inMs: 0,
    outMs: holdMs,
    speed: 1,
    volume: 0,
    muted: true,
    filterId: src.filterId,
    grade: src.grade ? { ...src.grade } : null,
    effects: [...src.effects],
    rotate: src.rotate,
    flipH: src.flipH,
    flipV: src.flipV,
    fitMode: src.fitMode ?? 'cover',
    kenBurns: null,
    transitionOut: null,
  };
  const clips = [...project.clips];
  clips.splice(idx + 1, 0, freezeClip);
  return { project: { ...project, clips }, newClipId: newId };
}

/* ── Copy / Paste look attributes ────────────────────────────────────────── */

export interface CopiedClipAttributes {
  filterId: string;
  grade: GradeParams | null;
  effects: string[];
  effectParams?: Record<string, Record<string, number>>;
  speed: number;
  fitMode?: ClipModel['fitMode'];
}

export function extractClipAttributes(clip: ClipModel): CopiedClipAttributes {
  return {
    filterId: clip.filterId,
    grade: clip.grade ? { ...clip.grade } : null,
    effects: [...clip.effects],
    effectParams: clip.effectParams ? JSON.parse(JSON.stringify(clip.effectParams)) : undefined,
    speed: clip.speed,
    fitMode: clip.fitMode,
  };
}

export function applyClipAttributes(project: StudioProject, targetClipId: string, attrs: CopiedClipAttributes): StudioProject {
  return {
    ...project,
    clips: project.clips.map((c) =>
      c.id === targetClipId
        ? {
            ...c,
            filterId: attrs.filterId,
            grade: attrs.grade ? { ...attrs.grade } : null,
            effects: [...attrs.effects],
            effectParams: attrs.effectParams ? JSON.parse(JSON.stringify(attrs.effectParams)) : undefined,
            speed: attrs.speed,
            fitMode: attrs.fitMode ?? c.fitMode,
          }
        : c,
    ),
  };
}

/** Apply current clip transition to all cuts between clips. */
export function applyTransitionToAll(
  project: StudioProject,
  transition: { id: string; durationMs: number; intensity?: number } | null,
): StudioProject {
  const lastIdx = project.clips.length - 1;
  return {
    ...project,
    clips: project.clips.map((c, i) => (i < lastIdx ? { ...c, transitionOut: transition ? { ...transition } : null } : c)),
  };
}

/* ── Overlays & Keyframes ────────────────────────────────────────────────── */

export function duplicateOverlay(project: StudioProject, overlayId: string): { project: StudioProject; newOverlayId: string | null } {
  const orig = project.overlays.find((o) => o.id === overlayId);
  if (!orig) return { project, newOverlayId: null };
  const newId = uid('o');
  const copy: OverlayModel = {
    ...orig,
    id: newId,
    x: Math.min(0.92, orig.x + 0.04),
    y: Math.min(0.92, orig.y + 0.04),
    keyframes: orig.keyframes?.map((k) => ({ ...k })),
  };
  return { project: { ...project, overlays: [...project.overlays, copy] }, newOverlayId: newId };
}

export function upsertOverlayKeyframe(
  project: StudioProject,
  overlayId: string,
  atMs: number,
  ease: KeyframeEase = 'smooth',
): StudioProject {
  return {
    ...project,
    overlays: project.overlays.map((o) => {
      if (o.id !== overlayId) return o;
      const clampedAt = Math.min(o.endMs, Math.max(o.startMs, Math.round(atMs)));
      const existing = o.keyframes ?? [];
      const near = existing.find((k) => Math.abs(k.atMs - clampedAt) <= 100);
      const nextKf: OverlayKeyframe = {
        atMs: clampedAt,
        ease,
        x: o.x,
        y: o.y,
        scale: o.scale,
        rotation: o.rotation,
        opacity: o.opacity,
      };
      const updated = near
        ? existing.map((k) => (k === near ? nextKf : k))
        : [...existing, nextKf].sort((a, b) => a.atMs - b.atMs);
      return { ...o, keyframes: updated };
    }),
  };
}

/* ── Audio operations ────────────────────────────────────────────────────── */

export function splitAudioTrackAt(project: StudioProject, trackId: string, playheadMs: number): StudioProject {
  const track = project.audio.find((t) => t.id === trackId);
  if (!track) return project;
  const local = playheadMs - track.startMs;
  if (local < 250 || track.durationMs - local < 250) return project;

  const left: AudioTrackModel = { ...track, durationMs: Math.round(local) };
  const right: AudioTrackModel = {
    ...track,
    id: uid('a'),
    startMs: Math.round(playheadMs),
    inMs: (track.inMs ?? 0) + Math.round(local),
    durationMs: Math.round(track.durationMs - local),
  };
  return {
    ...project,
    audio: project.audio.flatMap((t) => (t.id === trackId ? [left, right] : [t])),
  };
}

export function duplicateAudioTrack(project: StudioProject, trackId: string): StudioProject {
  const track = project.audio.find((t) => t.id === trackId);
  if (!track) return project;
  const copy: AudioTrackModel = {
    ...track,
    id: uid('a'),
    startMs: track.startMs + Math.min(track.durationMs, 1000),
  };
  return { ...project, audio: [...project.audio, copy] };
}

/** Detect beat marker timestamps (ms) from normalized 0..1 waveform peak samples. */
export function detectBeatMarkersMs(peaks: number[], trackDurationMs: number, minGapMs = 380): number[] {
  if (!peaks.length || trackDurationMs <= 0) return [];
  const avg = peaks.reduce((s, v) => s + v, 0) / peaks.length;
  const thresh = Math.max(0.45, avg * 1.32);
  const stepMs = trackDurationMs / peaks.length;
  const beats: number[] = [];
  let lastBeat = -minGapMs;

  for (let i = 1; i < peaks.length - 1; i++) {
    const cur = peaks[i]!;
    if (cur >= thresh && cur >= peaks[i - 1]! && cur >= peaks[i + 1]!) {
      const ms = Math.round(i * stepMs);
      if (ms - lastBeat >= minGapMs) {
        beats.push(ms);
        lastBeat = ms;
      }
    }
  }
  return beats;
}

/* ── SRT / VTT Subtitle Import & Export (§17) ────────────────────────────── */

function parseTimecodeMs(raw: string): number {
  const m = raw.trim().replace(',', '.').match(/(?:(\d{1,2}):)?(\d{1,2}):(\d{1,2})\.(\d{1,3})/);
  if (!m) return 0;
  const h = Number(m[1] || 0);
  const min = Number(m[2] || 0);
  const s = Number(m[3] || 0);
  const ms = Number((m[4] || '0').padEnd(3, '0'));
  return ((h * 60 + min) * 60 + s) * 1000 + ms;
}

function formatTimecode(ms: number, sep: ',' | '.'): string {
  const total = Math.max(0, Math.round(ms));
  const h = Math.floor(total / 3_600_000);
  const m = Math.floor((total % 3_600_000) / 60_000);
  const s = Math.floor((total % 60_000) / 1000);
  const rem = total % 1000;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}${sep}${String(rem).padStart(3, '0')}`;
}

/** Parse SRT or WebVTT subtitles into editable caption OverlayModel items. */
export function parseSubtitlesToOverlays(raw: string): OverlayModel[] {
  const normalized = raw.replace(/\r\n/g, '\n').replace(/^WEBVTT[^\n]*\n+/i, '').trim();
  if (!normalized) return [];
  const blocks = normalized.split(/\n{2,}/);
  const result: OverlayModel[] = [];

  for (const block of blocks) {
    const lines = block.split('\n').map((l) => l.trim()).filter(Boolean);
    const arrowIdx = lines.findIndex((l) => l.includes('-->'));
    if (arrowIdx < 0) continue;
    const [left, right] = lines[arrowIdx]!.split('-->');
    if (!left || !right) continue;
    const startMs = parseTimecodeMs(left);
    const endMs = Math.max(startMs + 400, parseTimecodeMs(right.split(/\s+/)[0] ?? right));
    const body = lines
      .slice(arrowIdx + 1)
      .join('\n')
      .replace(/<[^>]+>/g, '')
      .trim();
    if (!body) continue;

    // Optional speaker prefix "Mina: Hello"
    const speakerMatch = body.match(/^([A-Za-z0-9가-힣 _-]{1,20}):\s+(.+)$/s);
    const speaker = speakerMatch ? speakerMatch[1]!.trim() : undefined;
    const cleanText = speakerMatch ? speakerMatch[2]!.trim() : body;

    // Generate per-word karaoke timing evenly across caption span
    const tokens = cleanText.split(/\s+/).filter(Boolean);
    const span = Math.max(200, endMs - startMs);
    const words = tokens.map((w, idx) => ({
      word: w,
      startMs: Math.round(startMs + (span * idx) / tokens.length),
      endMs: Math.round(startMs + (span * (idx + 1)) / tokens.length),
    }));

    result.push({
      id: uid('cap'),
      kind: 'caption',
      startMs,
      endMs,
      x: 0.5,
      y: 0.85,
      scale: 1,
      rotation: 0,
      opacity: 1,
      text: cleanText,
      speaker,
      words,
      style: {
        color: '#FFFFFF',
        fontSize: 28,
        weight: '700',
        stroke: '#000000',
        strokeWidth: 3,
        boxColor: 'rgba(10,10,12,0.62)',
        padding: 10,
        align: 'center',
      },
      entrance: { type: 'fade', durationMs: 180 },
      exit: { type: 'fade', durationMs: 180 },
    });
  }
  return result;
}

export function exportOverlaysToSrt(overlays: OverlayModel[], format: 'srt' | 'vtt' = 'srt'): string {
  const subs = overlays
    .filter((o) => (o.kind === 'caption' || o.kind === 'text') && (o.text ?? '').trim().length > 0)
    .sort((a, b) => a.startMs - b.startMs);
  const sep = format === 'srt' ? ',' : '.';
  const body = subs
    .map((o, idx) => {
      const text = o.speaker ? `${o.speaker}: ${o.text ?? ''}` : (o.text ?? '');
      return `${idx + 1}\n${formatTimecode(o.startMs, sep)} --> ${formatTimecode(o.endMs, sep)}\n${text}`;
    })
    .join('\n\n');
  return format === 'vtt' ? `WEBVTT\n\n${body}` : body;
}

/* ── Missing media recovery (§22) ────────────────────────────────────────── */

export function relinkClipUri(project: StudioProject, clipId: string, newUri: string, durationMs?: number): StudioProject {
  return {
    ...project,
    clips: project.clips.map((c) => {
      if (c.id !== clipId) return c;
      const nextDuration = durationMs && durationMs > 0 ? durationMs : c.sourceDurationMs;
      return {
        ...c,
        uri: newUri,
        missing: false,
        sourceDurationMs: nextDuration,
        outMs: Math.min(nextDuration, c.outMs),
      };
    }),
  };
}

export function clipTimelineWindow(project: StudioProject, clipId: string): { startMs: number; durationMs: number } | null {
  const tl = buildTimeline(project);
  const w = tl.windows.find((x) => x.clip.id === clipId);
  if (!w) return null;
  return { startMs: w.startMs, durationMs: clipDurationMs(w.clip) };
}
