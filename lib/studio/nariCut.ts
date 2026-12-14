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
import {
  applyNariProposal,
  validateNariProposal,
  type ApprovalSelection,
  type NariClipDecision,
  type NariEditProposal,
  type NariOverlayDecision,
  type NariTimelineEffectDecision,
} from './nariProposal';
import { buildTimeline, emptyProject, uid, type StudioProject } from './project';

export {
  applyNariProposal,
  validateNariProposal,
  type ApprovalSelection,
  type NariClipDecision,
  type NariEditProposal,
  type NariOverlayDecision,
  type NariTimelineEffectDecision,
};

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
  '"timelineEffects":[{"effectId":"light-leak","startMs":0,"endMs":1800,"intensity":0.9,"reason":"warm intro FX at 0:00"}],',
  '"overlays":[{"kind":"text","text":"Short caption","preset":"drama-sub","startMs":200,"endMs":2400,"x":0.5,"y":0.84,"reason":"opening hook"}],',
  '"audioPlan":{"syncToBeats":false,"duckMusic":true,"note":"mix guidance"},',
  '"captionDraft":"Post caption suggestion #hallyucut",',
  '"unsupportedOps":[]}',
  'Rules:',
  '1) Use EXACT clipId values from the prompt clip list. Never invent clipIds.',
  '2) Keep inMs >= 0, outMs <= clip.sourceDurationMs, and outMs - inMs >= 250.',
  '3) filterId, transitionOut.id, effects[], timelineEffects[].effectId, and preset MUST strictly match the provided IDs.',
  '4) Prefer placing timed intro/drop FX in timelineEffects (e.g. startMs: 0 for 0:00 opening intro effects) so users can drag & trim them on the FX lane.',
  '5) If the user asks for something impossible (e.g., speech-to-text from silent footage or unsupported native 3D), list it honestly in unsupportedOps instead of faking it.',
].join(' ');

function extractJson(content: string): unknown {
  const cleaned = content.replace(/```json/gi, '').replace(/```/g, '').trim();
  const start = cleaned.indexOf('{');
  const end = cleaned.lastIndexOf('}');
  if (start < 0 || end <= start) throw new Error('Nari replied without a structured edit plan.');
  return JSON.parse(cleaned.slice(start, end + 1));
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
    mode: 'studio_cut',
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
      timelineEffects: new Set(proposal.timelineEffects.map((_, idx) => idx)),
      overlays: new Set(proposal.overlayDecisions.map((_, idx) => idx)),
      applyRatio: true,
    },
    'autopilot',
    prompt,
  );
}
