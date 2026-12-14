/**
 * Nari Cut — Structured, inspectable multimodal AI editor.
 *
 * - Sends real sampled clip frames + audio beat peaks + exact clip IDs when user consents
 * - Strictly validates every clipId, trim timestamp, speed, filterId, effectId & transitionId
 * - Separates planning from committing: returns `NariEditProposal` for review & partial approval
 *   (or explicit opt-in Autopilot), records every action in `project.nariHistory`
 * - Never hallucinates audio speech-to-text transcripts or fake frame analysis
 */

import { gatewayChat, NARI_DEFAULT_MODEL, type GatewayMessage } from '../api/aiGateway';
import { analyzeProjectForNari, type AnalyzedProjectEvidence } from './analyze';
import { EFFECTS, FILTERS, TEXT_PRESETS, TRANSITIONS } from './catalogs';
import { auditProjectFeatures } from './registry';
import {
  buildTimeline,
  emptyProject,
  SPEEDS,
  uid,
  type ClipModel,
  type NariActionLogEntry,
  type OverlayModel,
  type StudioProject,
  type StudioRatio,
} from './project';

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
  overlayDecisions: NariOverlayDecision[];
  audioPlan: { syncToBeats: boolean; duckMusic?: boolean; note: string };
  captionDraft: string;
  compatibilityNotes: string[];
  unsupportedOps: string[];
}

export interface NariTurnMessage {
  role: 'user' | 'assistant';
  content: string;
}

export interface NariCutPlanInput {
  prompt: string;
  base: StudioProject;
  inspectFootage?: boolean;
  model?: string;
  history?: NariTurnMessage[];
  signal?: AbortSignal;
  onStage?: (stage: string) => void;
}

export interface NariCutInput {
  prompt: string;
  base: StudioProject;
  model?: string;
  signal?: AbortSignal;
}

const SYSTEM = [
  'You are Nari Cut, the video editor inside Hallyu.',
  'Analyze only the actual sampled frames (if attached) and exact clip IDs/durations provided. Never invent speech transcripts unless text appears on screen or is already in captions.',
  'Reply with JSON ONLY (no markdown prose or fences).',
  'Schema:',
  '{"title":"Short Edit Title","creativeDirection":"1-2 sentences describing pacing and visual tone","ratio":"9:16",',
  '"clips":[{"clipId":"exact_clip_id","inMs":0,"outMs":2500,"speed":1,"filterId":"hallyu-rose","effects":["sparkle"],"transitionOut":{"id":"crossfade","durationMs":450},"reason":"why this cut/look fits","confidence":"high"}],',
  '"overlays":[{"kind":"text","text":"Short caption","preset":"drama-sub","startMs":200,"endMs":2400,"x":0.5,"y":0.84,"reason":"opening hook"}],',
  '"audioPlan":{"syncToBeats":false,"duckMusic":true,"note":"mix guidance"},',
  '"captionDraft":"Post caption suggestion #hallyucut",',
  '"unsupportedOps":[]}',
  'Rules:',
  '1) Use EXACT clipId values from the prompt clip list. Never invent clipIds.',
  '2) Keep inMs >= 0, outMs <= clip.sourceDurationMs, and outMs - inMs >= 250.',
  '3) filterId, transitionOut.id, effects[], and preset MUST strictly match the provided IDs.',
  '4) If the user asks for something impossible (e.g., speech-to-text from silent footage or unsupported native 3D), list it honestly in unsupportedOps instead of faking it.',
].join(' ');

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);

function extractJson(content: string): unknown {
  const cleaned = content.replace(/```json/gi, '').replace(/```/g, '').trim();
  const start = cleaned.indexOf('{');
  const end = cleaned.lastIndexOf('}');
  if (start < 0 || end <= start) throw new Error('Nari replied without a structured edit plan.');
  return JSON.parse(cleaned.slice(start, end + 1));
}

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
    patch.ratio === '9:16' || patch.ratio === '1:1' || patch.ratio === '4:5' || patch.ratio === '16:9'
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
      const nextIn = cp.inMs !== undefined ? Math.round(Number(cp.inMs)) : target.inMs;
      const nextOut = cp.outMs !== undefined ? Math.round(Number(cp.outMs)) : target.outMs;
      if (
        !Number.isFinite(nextIn) ||
        !Number.isFinite(nextOut) ||
        nextIn < 0 ||
        nextOut > target.sourceDurationMs ||
        nextOut - nextIn < 250
      ) {
        unsupportedOps.push(`Rejected out-of-range trim on clip ${targetIdx + 1} (${nextIn}..${nextOut}ms)`);
      } else {
        decision.inMs = nextIn;
        decision.outMs = nextOut;
      }
    }

    if (cp.speed !== undefined) {
      const sp = Number(cp.speed);
      if (Number.isFinite(sp) && (SPEEDS as readonly number[]).some((s) => Math.abs(s - sp) < 0.01)) {
        decision.speed = sp;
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

  const rawAudio = (patch.audioPlan && typeof patch.audioPlan === 'object' ? patch.audioPlan : {}) as Record<string, unknown>;
  const audioPlan = {
    syncToBeats: Boolean(rawAudio.syncToBeats),
    duckMusic: rawAudio.duckMusic === undefined ? true : Boolean(rawAudio.duckMusic),
    note: typeof rawAudio.note === 'string' ? rawAudio.note.slice(0, 160) : 'Keep music warm under speech.',
  };

  // Preview resulting compatibility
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
      overlayDecisions,
      audioPlan,
      captionDraft: '',
      compatibilityNotes: [],
      unsupportedOps,
    },
    {
      clips: new Set(clipDecisions.map((c) => c.clipId)),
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
    overlayDecisions,
    audioPlan,
    captionDraft: typeof patch.captionDraft === 'string' ? patch.captionDraft.slice(0, 220) : '',
    compatibilityNotes,
    unsupportedOps: [...new Set(unsupportedOps)],
  };
}

export interface ApprovalSelection {
  clips: Set<string>;
  overlays: Set<number>;
  applyRatio?: boolean;
  applyBeatSync?: boolean;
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

  if (!skipLog) {
    const entry: NariActionLogEntry = {
      id: uid('nh'),
      at: Date.now(),
      prompt: prompt.slice(0, 140),
      mode,
      summary: `${proposal.clipDecisions.filter((d) => approved.clips.has(d.clipId)).length} clip edit(s), ${approved.overlays.size} overlay(s)`,
      analysisMode: proposal.analysisMode,
      status: 'applied',
    };
    next.nariHistory = [entry, ...(next.nariHistory ?? [])].slice(0, 20);
  }

  return next;
}

/** Plan a structured Nari Cut proposal (with genuine multimodal frame evidence when consented). */
export async function planNariCut({
  prompt,
  base,
  inspectFootage = true,
  model,
  history = [],
  signal,
  onStage,
}: NariCutPlanInput): Promise<{ proposal: NariEditProposal; evidence: AnalyzedProjectEvidence }> {
  const project = base.clips.length ? base : emptyProject();
  const evidence = await analyzeProjectForNari(project, { inspectFootage, onStage, signal });
  if (signal?.aborted) throw new Error('Cancelled');

  onStage?.('Planning edit with Nari…');
  const totalMs = buildTimeline(project).totalMs;
  const clipLines = evidence.clipSummaries.map(
    (c) =>
      `- clip ${c.index + 1} (clipId="${c.clipId}"): window ${c.inMs}..${c.outMs}ms of sourceDurationMs=${c.sourceDurationMs}ms, speed=${c.speed}x, filter=${c.filterId}, still=${c.still}${c.label ? `, label="${c.label}"` : ''}`,
  );
  const frameNote =
    evidence.frames.length > 0
      ? `Attached ${evidence.frames.length} sampled frames:\n${evidence.frameLabels.join('\n')}`
      : `Analysis mode: metadata_only (${evidence.unavailableReason ?? 'no frames available'}). Do not pretend you saw video content.`;

  const beatNote =
    evidence.beatMarkersMs.length > 0
      ? `Detected music beat markers (ms): ${evidence.beatMarkersMs.slice(0, 18).join(', ')}`
      : 'No music track beat markers detected.';

  const userMsg = [
    `Clips (${project.clips.length}, total=${Math.round(totalMs)}ms, ratio=${project.ratio}):`,
    clipLines.join('\n') || '- (none)',
    '',
    frameNote,
    beatNote,
    `Available filters: ${FILTERS.map((f) => f.id).join(', ')}`,
    `Available transitions: ${TRANSITIONS.filter((t) => t.id !== 'cut').map((t) => t.id).join(', ')}`,
    `Available effects: ${EFFECTS.slice(0, 35).map((e) => e.id).join(', ')}`,
    `Text presets: ${TEXT_PRESETS.map((t) => t.id).join(', ')}`,
    '',
    `User request: ${prompt.trim()}`,
  ].join('\n');

  const messages: GatewayMessage[] = [
    ...history.slice(-4).map((m) => ({ role: m.role, content: m.content })),
    { role: 'user', content: userMsg },
  ];

  const res = await gatewayChat({
    model: model ?? NARI_DEFAULT_MODEL,
    system: SYSTEM,
    history: messages,
    images: evidence.frames.length > 0 ? evidence.frames : undefined,
    temperature: 0.7,
    maxTokens: 2048,
    signal,
    idempotencyKey: uid('ncut'),
  });

  const raw = extractJson(res.content);
  const proposal = validateNariProposal(raw, project, evidence);
  return { proposal, evidence };
}

/** Backwards-compatible convenience helper applying all proposed decisions immediately. */
export async function generateNariCut({ prompt, base, model, signal }: NariCutInput): Promise<StudioProject> {
  const { proposal } = await planNariCut({ prompt, base, inspectFootage: true, model, signal });
  return applyNariProposal(
    base.clips.length ? base : emptyProject(),
    proposal,
    {
      clips: new Set(proposal.clipDecisions.map((c) => c.clipId)),
      overlays: new Set(proposal.overlayDecisions.map((_, idx) => idx)),
      applyRatio: true,
    },
    'autopilot',
    prompt,
  );
}
