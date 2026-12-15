/**
 * Hallyu Cut — Unified StudioEngine.
 *
 * Single platform-agnostic editing controller consumed by the Web canvas editor,
 * Native Skia/Expo editor, Publish/Export flow, and Nari AI Operator tools.
 *
 * Enforces deterministic project mutations, atomic 50-step Undo/Redo history,
 * continuous-gesture transactions (drag/pinch/scrub collapse into 1 undo entry),
 * compatibility auditing, and crash-safe autosaving.
 */

import { useEffect, useState } from 'react';
import { saveAutosaveSnapshot } from './drafts';
import { upsertKeyframeOnList } from './keyframes';
import {
  autoCutClipToBeats,
  duplicateClip,
  extractAudioFromClip,
  insertFreezeFrame,
  reorderClip,
  replaceClipMedia,
  rippleDeleteClip,
  slideClip,
  slipClip,
  splitClipAtPlayhead,
  toggleClipReverse,
  trimClip,
} from './operations';
import {
  buildTimeline,
  cloneProject,
  emptyProject,
  migrateProject,
  uid,
  validateProject,
  type AudioTrackModel,
  type ExportSettings,
  type KeyframeEase,
  type OverlayKeyframe,
  type OverlayModel,
  type ProjectIssue,
  type StudioProject,
  type StudioRatio,
  type Timeline,
  type TimelineEffectModel,
} from './project';
import { auditProjectFeatures } from './registry';
import { getStudioProject, startStudioProject, subscribeStudio } from './session';

const MAX_HISTORY = 50;

export interface EngineResult<T = undefined> {
  ok: boolean;
  project: StudioProject;
  data?: T;
  message?: string;
}

export interface StudioEngineState {
  project: StudioProject | null;
  canUndo: boolean;
  canRedo: boolean;
  undoCount: number;
  redoCount: number;
  inTransaction: boolean;
  transactionLabel: string | null;
}

export interface StudioEngine {
  getProject(): StudioProject | null;
  getState(): StudioEngineState;
  getTimeline(): Timeline;
  openProject(project: StudioProject): StudioProject;
  createProject(patch?: Partial<StudioProject>): StudioProject;
  subscribe(listener: (state: StudioEngineState) => void): () => void;

  commit(label: string, fn: (draft: StudioProject) => StudioProject): StudioProject | null;
  mutate(fn: (draft: StudioProject) => StudioProject): StudioProject | null;
  mutateCoalesced(label: string, fn: (draft: StudioProject) => StudioProject, windowMs?: number): StudioProject | null;
  flushCoalesced(): void;
  beginTransaction(label?: string): boolean;
  commitTransaction(): boolean;
  cancelTransaction(): boolean;
  undo(): StudioProject | null;
  redo(): StudioProject | null;
  clearHistory(): void;

  splitClip(playheadMs: number, preferredClipId?: string | null): EngineResult<{ rightClipId: string | null }>;
  trimClip(clipId: string, inMs: number, outMs: number): EngineResult;
  slipClip(clipId: string, deltaSourceMs: number): EngineResult;
  slideClip(clipId: string, deltaSourceMs: number): EngineResult<{ shiftedMs: number }>;
  duplicateClip(clipId: string): EngineResult<{ newClipId: string | null }>;
  replaceClipMedia(
    clipId: string,
    newUri: string,
    newSourceDurationMs: number,
    options?: { still?: boolean; label?: string },
  ): EngineResult;
  rippleDeleteClip(clipId: string): EngineResult;
  reorderClip(clipId: string, toIndex: number): EngineResult;
  insertFreezeFrame(clipId: string, freezeUri: string, holdMs?: number): EngineResult<{ newClipId: string | null }>;
  toggleReverse(clipId: string): EngineResult;
  extractClipAudio(clipId: string): EngineResult<{ audioTrackId: string | null }>;
  autoCutToBeats(clipId: string, beatMarkersMs: number[]): EngineResult<{ splitCount: number }>;

  addOverlay(overlay: Omit<OverlayModel, 'id'> & { id?: string }): EngineResult<{ overlayId: string }>;
  updateOverlay(overlayId: string, patch: Partial<OverlayModel>): EngineResult;
  removeOverlay(overlayId: string): EngineResult;
  upsertOverlayKeyframe(
    overlayId: string,
    atMs: number,
    patch?: Partial<Omit<OverlayKeyframe, 'atMs'>>,
    ease?: KeyframeEase,
  ): EngineResult;

  addTimedEffect(effect: Omit<TimelineEffectModel, 'id'> & { id?: string }): EngineResult<{ effectId: string }>;
  updateTimedEffect(effectId: string, patch: Partial<TimelineEffectModel>): EngineResult;
  removeTimedEffect(effectId: string): EngineResult;

  addAudioTrack(track: Omit<AudioTrackModel, 'id'> & { id?: string }): EngineResult<{ trackId: string }>;
  updateAudioTrack(trackId: string, patch: Partial<AudioTrackModel>): EngineResult;
  removeAudioTrack(trackId: string): EngineResult;

  toggleTrack(track: 'video' | 'fx' | 'overlay' | 'audio', mode: 'lock' | 'mute' | 'hide'): EngineResult;
  setRatio(ratio: StudioRatio): EngineResult;
  setExportSettings(settings: Partial<ExportSettings>): EngineResult;

  validate(): ProjectIssue[];
  auditCompatibility(): ReturnType<typeof auditProjectFeatures>;
  autosaveNow(): Promise<void>;
}

export function createStudioEngine(opts?: { syncSession?: boolean; initialProject?: StudioProject | null }): StudioEngine {
  const syncSession = opts?.syncSession ?? true;
  let localProject: StudioProject | null = opts?.initialProject ? migrateProject(opts.initialProject) : null;
  let undoStack: StudioProject[] = [];
  let redoStack: StudioProject[] = [];
  let txBaseline: StudioProject | null = null;
  let txLabel: string | null = null;
  let txMutated = false;
  const listeners = new Set<(state: StudioEngineState) => void>();

  const readCurrent = (): StudioProject | null => {
    if (syncSession) return getStudioProject() ?? localProject;
    return localProject;
  };

  const writeCurrent = (next: StudioProject) => {
    const stamped = { ...next, updatedAt: Date.now() };
    localProject = stamped;
    if (syncSession) {
      startStudioProject(stamped);
    }
  };

  const stateSnapshot = (): StudioEngineState => ({
    project: readCurrent(),
    canUndo: undoStack.length > 0,
    canRedo: redoStack.length > 0,
    undoCount: undoStack.length,
    redoCount: redoStack.length,
    inTransaction: txBaseline !== null,
    transactionLabel: txLabel,
  });

  const notify = () => {
    const snap = stateSnapshot();
    for (const l of listeners) l(snap);
  };

  if (syncSession) {
    subscribeStudio(() => {
      const s = getStudioProject();
      if (s !== localProject) {
        localProject = s;
        notify();
      }
    });
  }

  const pushHistorySnapshot = (snap: StudioProject) => {
    undoStack.push(cloneProject(snap));
    if (undoStack.length > MAX_HISTORY) undoStack.shift();
    redoStack = [];
  };

  const requireProject = (): StudioProject => readCurrent() ?? emptyProject();

  let coalescedBaseline: StudioProject | null = null;
  let coalescedLabel: string | null = null;
  let coalescedTimer: ReturnType<typeof setTimeout> | null = null;

  const flushCoalescedInternal = () => {
    if (coalescedTimer) {
      clearTimeout(coalescedTimer);
      coalescedTimer = null;
    }
    if (!coalescedBaseline) return;
    const base = coalescedBaseline;
    const cur = readCurrent();
    coalescedBaseline = null;
    coalescedLabel = null;
    if (cur && JSON.stringify(cur) !== JSON.stringify(base)) {
      pushHistorySnapshot(base);
      notify();
    }
  };

  const applyCommit = (label: string, fn: (draft: StudioProject) => StudioProject): StudioProject | null => {
    const cur = readCurrent();
    if (!cur) return null;
    void label;
    flushCoalescedInternal();
    if (txBaseline) {
      // Collapse edits inside an active gesture transaction
      txMutated = true;
    } else {
      pushHistorySnapshot(cur);
    }
    const next = fn(cloneProject(cur));
    writeCurrent(next);
    notify();
    return readCurrent();
  };

  const applyMutate = (fn: (draft: StudioProject) => StudioProject): StudioProject | null => {
    const cur = readCurrent();
    if (!cur) return null;
    if (txBaseline) txMutated = true;
    const next = fn(cloneProject(cur));
    writeCurrent(next);
    notify();
    return readCurrent();
  };

  const applyMutateCoalesced = (label: string, fn: (draft: StudioProject) => StudioProject, windowMs = 360): StudioProject | null => {
    const cur = readCurrent();
    if (!cur) return null;
    if (txBaseline) {
      txMutated = true;
      const next = fn(cloneProject(cur));
      writeCurrent(next);
      notify();
      return readCurrent();
    }
    if (coalescedBaseline && coalescedLabel !== label) {
      flushCoalescedInternal();
    }
    if (!coalescedBaseline) {
      coalescedBaseline = cloneProject(readCurrent() ?? cur);
      coalescedLabel = label;
    }
    if (coalescedTimer) clearTimeout(coalescedTimer);
    const next = fn(cloneProject(readCurrent() ?? cur));
    writeCurrent(next);
    coalescedTimer = setTimeout(() => {
      flushCoalescedInternal();
    }, windowMs);
    notify();
    return readCurrent();
  };

  const engine: StudioEngine = {
    getProject: readCurrent,
    getState: stateSnapshot,
    getTimeline: () => buildTimeline(requireProject()),

    openProject(project) {
      const migrated = migrateProject(project);
      if (coalescedTimer) {
        clearTimeout(coalescedTimer);
        coalescedTimer = null;
      }
      coalescedBaseline = null;
      coalescedLabel = null;
      undoStack = [];
      redoStack = [];
      txBaseline = null;
      txLabel = null;
      txMutated = false;
      writeCurrent(migrated);
      notify();
      return readCurrent()!;
    },

    createProject(patch) {
      const base = emptyProject();
      const next = migrateProject({ ...base, ...patch });
      return engine.openProject(next);
    },

    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },

    commit: applyCommit,
    mutate: applyMutate,
    mutateCoalesced: applyMutateCoalesced,
    flushCoalesced: flushCoalescedInternal,

    beginTransaction(label = 'Edit') {
      flushCoalescedInternal();
      const cur = readCurrent();
      if (!cur || txBaseline) return false;
      txBaseline = cloneProject(cur);
      txLabel = label;
      txMutated = false;
      notify();
      return true;
    },

    commitTransaction() {
      if (!txBaseline) return false;
      const cur = readCurrent();
      const baseline = txBaseline;
      const changed = txMutated || (cur !== null && JSON.stringify(cur) !== JSON.stringify(baseline));
      txBaseline = null;
      txLabel = null;
      txMutated = false;
      if (changed) {
        pushHistorySnapshot(baseline);
      }
      notify();
      return true;
    },

    cancelTransaction() {
      if (!txBaseline) return false;
      const baseline = txBaseline;
      txBaseline = null;
      txLabel = null;
      txMutated = false;
      writeCurrent(baseline);
      notify();
      return true;
    },

    undo() {
      flushCoalescedInternal();
      if (txBaseline) engine.cancelTransaction();
      const prev = undoStack.pop();
      const cur = readCurrent();
      if (!prev || !cur) return null;
      redoStack.push(cloneProject(cur));
      writeCurrent(prev);
      notify();
      return readCurrent();
    },

    redo() {
      flushCoalescedInternal();
      if (txBaseline) engine.cancelTransaction();
      const next = redoStack.pop();
      const cur = readCurrent();
      if (!next || !cur) return null;
      undoStack.push(cloneProject(cur));
      writeCurrent(next);
      notify();
      return readCurrent();
    },

    clearHistory() {
      if (coalescedTimer) {
        clearTimeout(coalescedTimer);
        coalescedTimer = null;
      }
      coalescedBaseline = null;
      coalescedLabel = null;
      undoStack = [];
      redoStack = [];
      txBaseline = null;
      txLabel = null;
      txMutated = false;
      notify();
    },

    splitClip(playheadMs, preferredClipId) {
      const cur = requireProject();
      const res = splitClipAtPlayhead(cur, playheadMs, preferredClipId);
      if (!res.rightClipId) {
        return { ok: false, project: cur, data: { rightClipId: null }, message: 'Place playhead inside clip' };
      }
      const next = applyCommit('Split clip', () => res.project) ?? res.project;
      return { ok: true, project: next, data: { rightClipId: res.rightClipId } };
    },

    trimClip(clipId, inMs, outMs) {
      const next = applyCommit('Trim clip', (d) => trimClip(d, clipId, inMs, outMs)) ?? requireProject();
      return { ok: true, project: next };
    },

    slipClip(clipId, deltaSourceMs) {
      const next = applyCommit('Slip clip', (d) => slipClip(d, clipId, deltaSourceMs)) ?? requireProject();
      return { ok: true, project: next };
    },

    slideClip(clipId, deltaSourceMs) {
      let shifted = 0;
      const cur = requireProject();
      const preview = slideClip(cur, clipId, deltaSourceMs);
      shifted = preview.shiftedMs;
      if (!shifted) return { ok: false, project: cur, data: { shiftedMs: 0 }, message: 'Clip cannot slide further' };
      const next = applyCommit('Slide clip', () => preview.project) ?? preview.project;
      return { ok: true, project: next, data: { shiftedMs: shifted } };
    },

    duplicateClip(clipId) {
      const cur = requireProject();
      const res = duplicateClip(cur, clipId);
      if (!res.newClipId) return { ok: false, project: cur, data: { newClipId: null } };
      const next = applyCommit('Duplicate clip', () => res.project) ?? res.project;
      return { ok: true, project: next, data: { newClipId: res.newClipId } };
    },

    replaceClipMedia(clipId, newUri, newSourceDurationMs, options) {
      const next =
        applyCommit('Replace clip media', (d) => replaceClipMedia(d, clipId, newUri, newSourceDurationMs, options)) ??
        requireProject();
      return { ok: true, project: next };
    },

    rippleDeleteClip(clipId) {
      const next = applyCommit('Ripple delete clip', (d) => rippleDeleteClip(d, clipId)) ?? requireProject();
      return { ok: true, project: next };
    },

    reorderClip(clipId, toIndex) {
      const next = applyCommit('Reorder clip', (d) => reorderClip(d, clipId, toIndex)) ?? requireProject();
      return { ok: true, project: next };
    },

    insertFreezeFrame(clipId, freezeUri, holdMs = 1500) {
      const cur = requireProject();
      const res = insertFreezeFrame(cur, clipId, freezeUri, holdMs);
      if (!res.newClipId) return { ok: false, project: cur, data: { newClipId: null } };
      const next = applyCommit('Freeze frame', () => res.project) ?? res.project;
      return { ok: true, project: next, data: { newClipId: res.newClipId } };
    },

    toggleReverse(clipId) {
      const next = applyCommit('Reverse clip', (d) => toggleClipReverse(d, clipId)) ?? requireProject();
      return { ok: true, project: next };
    },

    extractClipAudio(clipId) {
      const cur = requireProject();
      const res = extractAudioFromClip(cur, clipId);
      if (!res.audioTrackId) return { ok: false, project: cur, data: { audioTrackId: null } };
      const next = applyCommit('Extract clip audio', () => res.project) ?? res.project;
      return { ok: true, project: next, data: { audioTrackId: res.audioTrackId } };
    },

    autoCutToBeats(clipId, beatMarkersMs) {
      const cur = requireProject();
      const res = autoCutClipToBeats(cur, clipId, beatMarkersMs);
      if (!res.splitCount) return { ok: false, project: cur, data: { splitCount: 0 } };
      const next = applyCommit('Auto cut to beats', () => res.project) ?? res.project;
      return { ok: true, project: next, data: { splitCount: res.splitCount } };
    },

    addOverlay(overlay) {
      const id = overlay.id || uid('o');
      const full: OverlayModel = { ...overlay, id };
      const next =
        applyCommit('Add overlay', (d) => ({ ...d, overlays: [...d.overlays, full] })) ?? requireProject();
      return { ok: true, project: next, data: { overlayId: id } };
    },

    updateOverlay(overlayId, patch) {
      const next =
        applyCommit('Update overlay', (d) => ({
          ...d,
          overlays: d.overlays.map((o) => (o.id === overlayId ? { ...o, ...patch } : o)),
        })) ?? requireProject();
      return { ok: true, project: next };
    },

    removeOverlay(overlayId) {
      const next =
        applyCommit('Remove overlay', (d) => ({
          ...d,
          overlays: d.overlays.filter((o) => o.id !== overlayId),
        })) ?? requireProject();
      return { ok: true, project: next };
    },

    upsertOverlayKeyframe(overlayId, atMs, patch, ease = 'smooth') {
      const next =
        applyCommit('Keyframe overlay', (d) => ({
          ...d,
          overlays: d.overlays.map((o) => {
            if (o.id !== overlayId) return o;
            const clampedAt = Math.min(o.endMs, Math.max(o.startMs, Math.round(atMs)));
            const kf: OverlayKeyframe = {
              atMs: clampedAt,
              ease,
              x: patch?.x ?? o.x,
              y: patch?.y ?? o.y,
              scale: patch?.scale ?? o.scale,
              rotation: patch?.rotation ?? o.rotation,
              opacity: patch?.opacity ?? o.opacity,
              cubic: patch?.cubic,
              filterIntensity: patch?.filterIntensity,
              blur: patch?.blur,
              audioVolume: patch?.audioVolume,
            };
            return { ...o, keyframes: upsertKeyframeOnList(o.keyframes, kf, 80) };
          }),
        })) ?? requireProject();
      return { ok: true, project: next };
    },

    addTimedEffect(effect) {
      const id = effect.id || uid('tfx');
      const full: TimelineEffectModel = { ...effect, id };
      const next =
        applyCommit('Add timed FX', (d) => ({
          ...d,
          timelineEffects: [...(d.timelineEffects ?? []), full],
        })) ?? requireProject();
      return { ok: true, project: next, data: { effectId: id } };
    },

    updateTimedEffect(effectId, patch) {
      const next =
        applyCommit('Update timed FX', (d) => ({
          ...d,
          timelineEffects: (d.timelineEffects ?? []).map((fx) => (fx.id === effectId ? { ...fx, ...patch } : fx)),
        })) ?? requireProject();
      return { ok: true, project: next };
    },

    removeTimedEffect(effectId) {
      const next =
        applyCommit('Remove timed FX', (d) => ({
          ...d,
          timelineEffects: (d.timelineEffects ?? []).filter((fx) => fx.id !== effectId),
        })) ?? requireProject();
      return { ok: true, project: next };
    },

    addAudioTrack(track) {
      const id = track.id || uid('a');
      const full: AudioTrackModel = { ...track, id };
      const next =
        applyCommit('Add audio track', (d) => ({ ...d, audio: [...d.audio, full] })) ?? requireProject();
      return { ok: true, project: next, data: { trackId: id } };
    },

    updateAudioTrack(trackId, patch) {
      const next =
        applyCommit('Update audio track', (d) => ({
          ...d,
          audio: d.audio.map((a) => (a.id === trackId ? { ...a, ...patch } : a)),
        })) ?? requireProject();
      return { ok: true, project: next };
    },

    removeAudioTrack(trackId) {
      const next =
        applyCommit('Remove audio track', (d) => ({
          ...d,
          audio: d.audio.filter((a) => a.id !== trackId),
        })) ?? requireProject();
      return { ok: true, project: next };
    },

    toggleTrack(track, mode) {
      const next =
        applyCommit('Toggle track', (d) => {
          const tracks = {
            lockedTracks: [...(d.tracks?.lockedTracks ?? [])],
            mutedTracks: [...(d.tracks?.mutedTracks ?? [])],
            hiddenTracks: [...(d.tracks?.hiddenTracks ?? [])],
          };
          const toggle = <T extends string>(arr: T[], val: T) => (arr.includes(val) ? arr.filter((x) => x !== val) : [...arr, val]);
          if (mode === 'lock') tracks.lockedTracks = toggle(tracks.lockedTracks, track);
          if (mode === 'mute' && (track === 'video' || track === 'audio')) {
            tracks.mutedTracks = toggle(tracks.mutedTracks, track);
          }
          if (mode === 'hide' && (track === 'overlay' || track === 'fx')) {
            tracks.hiddenTracks = toggle(tracks.hiddenTracks, track);
          }
          return { ...d, tracks };
        }) ?? requireProject();
      return { ok: true, project: next };
    },

    setRatio(ratio) {
      const next = applyCommit('Set aspect ratio', (d) => ({ ...d, ratio })) ?? requireProject();
      return { ok: true, project: next };
    },

    setExportSettings(settings) {
      const next =
        applyCommit('Set export settings', (d) => ({
          ...d,
          quality:
            settings.resolution === '720p'
              ? '720p'
              : settings.resolution === '1080p'
                ? '1080p'
                : d.quality,
          fps:
            settings.fps === 24 || settings.fps === 30 || settings.fps === 60
              ? settings.fps
              : d.fps,
          exportSettings: {
            resolution: d.exportSettings?.resolution ?? d.quality,
            fps: d.exportSettings?.fps ?? d.fps,
            ...d.exportSettings,
            ...settings,
          },
        })) ?? requireProject();
      return { ok: true, project: next };
    },

    validate: () => validateProject(requireProject()),
    auditCompatibility: () => auditProjectFeatures(requireProject()),
    async autosaveNow() {
      const cur = readCurrent();
      if (cur && cur.clips.length > 0) {
        await saveAutosaveSnapshot(cur);
      }
    },
  };

  return engine;
}

export const studioEngine: StudioEngine = createStudioEngine({ syncSession: true });

export function useStudioEngine(): StudioEngineState & { engine: StudioEngine } {
  const [state, setState] = useState<StudioEngineState>(() => studioEngine.getState());
  useEffect(() => studioEngine.subscribe(setState), []);
  return { ...state, engine: studioEngine };
}
