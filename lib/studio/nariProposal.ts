/**
 * Pure Nari Cut proposal validator & applier (framework-agnostic for unit testing).
 */

import type { AnalyzedProjectEvidence } from './analyze';
import { EFFECTS, FILTERS, TEXT_PRESETS, TRANSITIONS } from './catalogs';
import {
  buildTimeline,
  SPEEDS,
  uid,
  type ClipModel,
  type NariActionLogEntry,
  type OverlayModel,
  type StudioProject,
  type StudioRatio,
} from './project';
import { auditProjectFeatures } from './registry';

export interface NariClipDecision {
  clipId: string;
  index: number;
  inMs?: number;
  outMs?: number;
  speed?: number;
  filterId?: string;
  effects?: string[];
  transitionOut?: { id: string; durationMs: number } | null;
  reason: string;
  confidence: 'high' | 'medium' | 'low';
}

export interface NariOverlayDecision {
  kind: 'text' | 'caption' | 'sticker';
  text: string;
  preset?: string;
  startMs: number;
  endMs: number;
  x?: number;
  y?: number;
  speaker?: string;
  reason: string;
}

export interface NariTimelineEffectDecision {
  effectId: string;
  startMs: number;
  endMs: number;
  intensity?: number;
  speed?: number;
  reason: string;
}

export interface NariEditProposal {
  id: string;
  title: string;
  creativeDirection: string;
  ratio: StudioRatio;
  targetDurationMs: number;
  analysisMode: 'multimodal' | 'metadata_only';
  sampledFrameCount: number;
  unavailableReason?: string;
  clipDecisions: NariClipDecision[];
  timelineEffects: NariTimelineEffectDecision[];
  overlayDecisions: NariOverlayDecision[];
  audioPlan: { syncToBeats: boolean; duckMusic?: boolean; note: string };
  captionDraft: string;
  compatibilityNotes: string[];
  unsupportedOps: string[];
}

export interface ApprovalSelection {
  clips: Set<string>;
  timelineEffects?: Set<number>;
  overlays: Set<number>;
  applyRatio?: boolean;
  applyBeatSync?: boolean;
  beatMarkersMs?: number[];
}

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);

/**
 * Strictly validate an AI proposal against the real project clips and feature registry.
 * Invalid clip IDs, out-of-range trim bounds, and unknown effect/transition/filter IDs are rejected
 * cleanly and logged in `unsupportedOps`.
 */
export function validateNariProposal(
  raw: unknown,
  base: StudioProject,
  evidence?: Pick<AnalyzedProjectEvidence, 'analysisMode' | 'frames' | 'unavailableReason'>,
): NariEditProposal {
  const patch = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const unsupportedOps: string[] = Array.isArray(patch.unsupportedOps)
    ? patch.unsupportedOps.filter((s): s is string => typeof s === 'string' && s.trim().length > 0)
    : [];

  const ratio: StudioRatio =
    patch.ratio === '9:16' || patch.ratio === '1:1' || patch.ratio === '4:5' || patch.ratio === '16:9' || patch.ratio === '2.35:1'
      ? patch.ratio
      : base.ratio;

  const clipDecisions: NariClipDecision[] = [];
  const rawClips = Array.isArray(patch.clips) ? (patch.clips as Record<string, unknown>[]) : [];

  for (const cp of rawClips) {
    let target: ClipModel | undefined;
    let targetIdx = -1;

    if (typeof cp.clipId === 'string') {
      targetIdx = base.clips.findIndex((c) => c.id === cp.clipId);
      target = targetIdx >= 0 ? base.clips[targetIdx] : undefined;
    } else if (typeof cp.i === 'number' || typeof cp.index === 'number') {
      const idx = typeof cp.i === 'number' ? cp.i : Number(cp.index);
      if (idx >= 0 && idx < base.clips.length) {
        targetIdx = idx;
        target = base.clips[idx];
      }
    }

    if (!target) {
      unsupportedOps.push(`Ignored unknown clip reference (${String(cp.clipId ?? cp.i ?? '?')})`);
      continue;
    }

    const decision: NariClipDecision = {
      clipId: target.id,
      index: targetIdx,
      reason: typeof cp.reason === 'string' && cp.reason.trim() ? cp.reason.trim().slice(0, 140) : 'Adjusted clip pacing and look',
      confidence: cp.confidence === 'high' || cp.confidence === 'low' ? cp.confidence : 'medium',
    };

    if (cp.inMs !== undefined || cp.outMs !== undefined) {
      const rawIn = cp.inMs !== undefined ? Math.round(Number(cp.inMs)) : target.inMs;
      const rawOut = cp.outMs !== undefined ? Math.round(Number(cp.outMs)) : target.outMs;
      if (!Number.isFinite(rawIn) || !Number.isFinite(rawOut) || target.sourceDurationMs < 250) {
        unsupportedOps.push(`Rejected invalid trim on clip ${targetIdx + 1} (${rawIn}..${rawOut}ms)`);
      } else {
        const clampedIn = Math.max(0, Math.min(target.sourceDurationMs - 250, rawIn));
        const clampedOut = Math.min(target.sourceDurationMs, Math.max(clampedIn + 250, rawOut));
        if (clampedIn !== rawIn || clampedOut !== rawOut) {
          unsupportedOps.push(
            `Clamped clip ${targetIdx + 1} trim from ${rawIn}..${rawOut}ms to ${clampedIn}..${clampedOut}ms`,
          );
        }
        decision.inMs = clampedIn;
        decision.outMs = clampedOut;
      }
    }

    if (cp.speed !== undefined) {
      const sp = Number(cp.speed);
      if (Number.isFinite(sp) && sp > 0) {
        let nearest: number = SPEEDS[0]!;
        let bestDiff = Infinity;
        for (const preset of SPEEDS) {
          const diff = Math.abs(preset - sp);
          if (diff < bestDiff) {
            bestDiff = diff;
            nearest = preset;
          }
        }
        if (Math.abs(nearest - sp) >= 0.05) {
          unsupportedOps.push(`Snapped speed ${sp}x on clip ${targetIdx + 1} to ${nearest}x`);
        }
        decision.speed = nearest;
      } else {
        unsupportedOps.push(`Ignored unsupported speed ${String(cp.speed)} on clip ${targetIdx + 1}`);
      }
    }

    if (cp.filterId !== undefined) {
      if (typeof cp.filterId === 'string' && FILTERS.some((f) => f.id === cp.filterId)) {
        decision.filterId = cp.filterId;
      } else {
        unsupportedOps.push(`Ignored unknown filter "${String(cp.filterId)}"`);
      }
    }

    if (Array.isArray(cp.effects)) {
      const validFx: string[] = [];
      for (const fx of cp.effects) {
        if (typeof fx === 'string' && EFFECTS.some((d) => d.id === fx)) {
          if (validFx.length < 3) validFx.push(fx);
        } else {
          unsupportedOps.push(`Ignored unknown effect "${String(fx)}"`);
        }
      }
      decision.effects = validFx;
    }

    if (cp.transitionOut === null) {
      decision.transitionOut = null;
    } else if (cp.transitionOut && typeof cp.transitionOut === 'object') {
      const t = cp.transitionOut as { id?: string; durationMs?: number };
      if (typeof t.id === 'string' && TRANSITIONS.some((d) => d.id === t.id && d.id !== 'cut')) {
        decision.transitionOut = {
          id: t.id,
          durationMs: Math.min(1500, Math.max(200, Math.round(Number(t.durationMs) || 450))),
        };
      } else if (t.id) {
        unsupportedOps.push(`Ignored unknown transition "${String(t.id)}"`);
      }
    }

    clipDecisions.push(decision);
  }

  const overlayDecisions: NariOverlayDecision[] = [];
  const rawOverlays = Array.isArray(patch.overlays) ? (patch.overlays as Record<string, unknown>[]) : [];
  for (const o of rawOverlays.slice(0, 6)) {
    const kind = o.kind === 'sticker' ? 'sticker' : o.kind === 'caption' ? 'caption' : 'text';
    const text = typeof o.text === 'string' ? o.text.trim().slice(0, 120) : '';
    if (!text) continue;
    const startMs = Math.max(0, Math.round(Number(o.startMs) || 0));
    const endMs = Math.max(startMs + 500, Math.round(Number(o.endMs) || startMs + 2200));
    const preset = typeof o.preset === 'string' && TEXT_PRESETS.some((p) => p.id === o.preset) ? o.preset : 'drama-sub';
    overlayDecisions.push({
      kind,
      text,
      preset,
      startMs,
      endMs,
      x: o.x !== undefined ? clamp01(Number(o.x)) : 0.5,
      y: o.y !== undefined ? clamp01(Number(o.y)) : undefined,
      speaker: typeof o.speaker === 'string' ? o.speaker.slice(0, 24) : undefined,
      reason: typeof o.reason === 'string' ? o.reason.slice(0, 100) : 'Editorial title/caption',
    });
  }

  const timelineEffects: NariTimelineEffectDecision[] = [];
  const rawTimelineFx = Array.isArray(patch.timelineEffects) ? (patch.timelineEffects as Record<string, unknown>[]) : [];
  const baseTotal = Math.max(2000, buildTimeline(base).totalMs);
  for (const fx of rawTimelineFx.slice(0, 6)) {
    const effectId = typeof fx.effectId === 'string' ? fx.effectId.trim() : '';
    if (!effectId || !EFFECTS.some((d) => d.id === effectId)) {
      if (effectId) unsupportedOps.push(`Ignored unknown timeline effect "${effectId}"`);
      continue;
    }
    const startMs = Math.max(0, Math.min(baseTotal - 250, Math.round(Number(fx.startMs) || 0)));
    const endMs = Math.min(baseTotal, Math.max(startMs + 250, Math.round(Number(fx.endMs) || startMs + 1800)));
    const intensity = fx.intensity !== undefined ? Math.min(1.5, Math.max(0.1, Number(fx.intensity) || 0.85)) : 0.85;
    const speed = fx.speed !== undefined ? Math.min(2.5, Math.max(0.25, Number(fx.speed) || 1)) : 1;
    timelineEffects.push({
      effectId,
      startMs,
      endMs,
      intensity,
      speed,
      reason: typeof fx.reason === 'string' && fx.reason.trim() ? fx.reason.trim().slice(0, 100) : 'Timed timeline effect',
    });
  }

  const rawAudio = (patch.audioPlan && typeof patch.audioPlan === 'object' ? patch.audioPlan : {}) as Record<string, unknown>;
  const audioPlan = {
    syncToBeats: Boolean(rawAudio.syncToBeats),
    duckMusic: rawAudio.duckMusic === undefined ? true : Boolean(rawAudio.duckMusic),
    note: typeof rawAudio.note === 'string' ? rawAudio.note.slice(0, 160) : 'Keep music warm under speech.',
  };

  const simulated = applyNariProposal(
    base,
    {
      id: 'sim',
      title: '',
      creativeDirection: '',
      ratio,
      targetDurationMs: 0,
      analysisMode: evidence?.analysisMode ?? 'metadata_only',
      sampledFrameCount: evidence?.frames.length ?? 0,
      clipDecisions,
      timelineEffects,
      overlayDecisions,
      audioPlan,
      captionDraft: '',
      compatibilityNotes: [],
      unsupportedOps,
    },
    {
      clips: new Set(clipDecisions.map((c) => c.clipId)),
      timelineEffects: new Set(timelineEffects.map((_, idx) => idx)),
      overlays: new Set(overlayDecisions.map((_, idx) => idx)),
      applyRatio: true,
      applyBeatSync: false,
    },
    'review',
    '',
    true,
  );

  const compatReport = auditProjectFeatures(simulated);
  const compatibilityNotes = [...compatReport.webWarnings, ...compatReport.nativeWarnings].slice(0, 5);
  const tl = buildTimeline(simulated);

  return {
    id: uid('prop'),
    title: typeof patch.title === 'string' && patch.title.trim() ? patch.title.trim().slice(0, 48) : (base.name ?? 'Nari Cut'),
    creativeDirection:
      typeof patch.creativeDirection === 'string' && patch.creativeDirection.trim()
        ? patch.creativeDirection.trim().slice(0, 240)
        : 'Balanced dramatic cuts and color look matching your prompt.',
    ratio,
    targetDurationMs: tl.totalMs,
    analysisMode: evidence?.analysisMode ?? 'metadata_only',
    sampledFrameCount: evidence?.frames.length ?? 0,
    unavailableReason: evidence?.unavailableReason,
    clipDecisions,
    timelineEffects,
    overlayDecisions,
    audioPlan,
    captionDraft: typeof patch.captionDraft === 'string' ? patch.captionDraft.slice(0, 220) : '',
    compatibilityNotes,
    unsupportedOps: [...new Set(unsupportedOps)],
  };
}

/** Commit an approved (full or partial) NariEditProposal onto a copy of `base`. */
export function applyNariProposal(
  base: StudioProject,
  proposal: NariEditProposal,
  approved: ApprovalSelection,
  mode: 'review' | 'autopilot',
  prompt: string,
  skipLog = false,
): StudioProject {
  const next: StudioProject = {
    ...base,
    name: proposal.title || base.name,
    ratio: approved.applyRatio ? proposal.ratio : base.ratio,
    clips: base.clips.map((c) => ({ ...c, effects: [...c.effects] })),
    timelineEffects: [...(base.timelineEffects ?? [])],
    overlays: [...base.overlays],
    audio: base.audio.map((a) => ({
      ...a,
      ducking: proposal.audioPlan.duckMusic ?? a.ducking,
    })),
    hallyuMeta: proposal.captionDraft
      ? { ...(base.hallyuMeta ?? {}), captionDraft: proposal.captionDraft }
      : base.hallyuMeta,
  };

  for (const dec of proposal.clipDecisions) {
    if (!approved.clips.has(dec.clipId)) continue;
    const clip = next.clips.find((c) => c.id === dec.clipId);
    if (!clip) continue;
    if (dec.inMs !== undefined && dec.outMs !== undefined) {
      clip.inMs = dec.inMs;
      clip.outMs = dec.outMs;
    }
    if (dec.speed !== undefined) clip.speed = dec.speed;
    if (dec.filterId !== undefined) clip.filterId = dec.filterId;
    if (dec.effects !== undefined) clip.effects = [...dec.effects];
    if (dec.transitionOut !== undefined) {
      clip.transitionOut = dec.transitionOut ? { ...dec.transitionOut } : null;
    }
  }

  let appliedFxCount = 0;
  proposal.timelineEffects.forEach((fx, idx) => {
    if (approved.timelineEffects && !approved.timelineEffects.has(idx)) return;
    appliedFxCount += 1;
    next.timelineEffects!.push({
      id: uid('tfx'),
      effectId: fx.effectId,
      startMs: fx.startMs,
      endMs: fx.endMs,
      params: {
        intensity: fx.intensity ?? 0.85,
        speed: fx.speed ?? 1,
      },
    });
  });

  proposal.overlayDecisions.forEach((od, idx) => {
    if (!approved.overlays.has(idx)) return;
    const preset = TEXT_PRESETS.find((t) => t.id === od.preset) ?? TEXT_PRESETS[0]!;
    const item: OverlayModel = {
      id: uid('no'),
      kind: od.kind,
      startMs: od.startMs,
      endMs: od.endMs,
      x: od.x ?? 0.5,
      y: od.y ?? preset.y,
      scale: 1,
      rotation: 0,
      opacity: 1,
      text: od.text,
      speaker: od.speaker,
      style: {
        color: preset.color,
        fontSize: preset.fontSize,
        weight: preset.weight,
        stroke: preset.stroke,
        strokeWidth: preset.strokeWidth,
        shadow: preset.shadow,
        boxColor: preset.boxColor ?? null,
        align: 'center',
      },
      entrance: { type: 'fade', durationMs: 280 },
      exit: { type: 'fade', durationMs: 280 },
      keyframes: [],
    };
    next.overlays.push(item);
  });

  if (approved.applyBeatSync && next.clips.length > 0) {
    const rawBeats = (approved.beatMarkersMs ?? [])
      .filter((ms) => Number.isFinite(ms) && ms > 300)
      .sort((a, b) => a - b);
    let cursorMs = 0;
    for (let i = 0; i < next.clips.length; i += 1) {
      const clip = next.clips[i]!;
      const spd = Math.max(0.25, clip.speed || 1);
      const curTlDur = Math.max(400, Math.round((clip.outMs - clip.inMs) / spd));
      const targetEnd = cursorMs + curTlDur;

      let snappedEnd = targetEnd;
      if (rawBeats.length > 0) {
        let best = targetEnd;
        let bestDist = Infinity;
        for (const b of rawBeats) {
          if (b <= cursorMs + 400) continue;
          const dist = Math.abs(b - targetEnd);
          if (dist < bestDist && dist <= 700) {
            bestDist = dist;
            best = b;
          }
        }
        snappedEnd = best;
      } else {
        // Fallback 750ms rhythmic grid (80 BPM half-beat)
        snappedEnd = Math.max(cursorMs + 500, Math.round(targetEnd / 750) * 750);
      }

      const desiredSrcSpan = Math.round((snappedEnd - cursorMs) * spd);
      const maxSpan = Math.max(400, clip.sourceDurationMs - clip.inMs);
      const nextOut = Math.min(clip.sourceDurationMs, clip.inMs + Math.max(400, Math.min(maxSpan, desiredSrcSpan)));
      clip.outMs = nextOut;
      cursorMs += Math.round((clip.outMs - clip.inMs) / spd);
    }
  }

  if (!skipLog) {
    const clipCount = proposal.clipDecisions.filter((d) => approved.clips.has(d.clipId)).length;
    const entry: NariActionLogEntry = {
      id: uid('nh'),
      at: Date.now(),
      prompt: prompt.slice(0, 140),
      mode,
      summary: `${clipCount} clip(s), ${appliedFxCount} FX strip(s), ${approved.overlays.size} overlay(s)${approved.applyBeatSync ? ' · Beat Sync' : ''}`,
      analysisMode: proposal.analysisMode,
      status: 'applied',
    };
    next.nariHistory = [entry, ...(next.nariHistory ?? [])].slice(0, 20);
  }

  return next;
}
