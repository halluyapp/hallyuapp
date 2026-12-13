/**
 * Nari Cut — Nari edits for you.
 *
 * Hand Nari a prompt (and the clip list you've loaded) and it returns a complete edit:
 * cuts, speeds, filters, effects, transitions, captions — a StudioProject patch merged
 * onto whatever you already had. Runs through the existing AI gateway; the model only
 * ever sees clip metadata and your prompt, never file bytes.
 */

import { gatewayChat, NARI_DEFAULT_MODEL, type GatewayMessage } from '../api/aiGateway';
import { EFFECTS, FILTERS, TEXT_PRESETS, TRANSITIONS } from './catalogs';
import { emptyProject, SPEEDS, uid, type StudioProject } from './project';

const SYSTEM = [
  'You are Nari Cut, the editor inside the Hallyu app. You receive a list of clips (by index, with durations in ms) and a creative prompt, and you return a complete edit as JSON.',
  'Reply with JSON ONLY — no prose, no code fences.',
  'Schema:',
  '{"clips":[{"i":0,"speed":1,"filterId":"hallyu-rose","effects":["sparkle"],"kenBurns":{"from":1,"to":1.08},"transitionOut":{"id":"crossfade","durationMs":500}}],',
  '"overlays":[{"kind":"text","text":"...","startMs":0,"endMs":2000,"preset":"drama-sub","x":0.5,"y":0.86,"entrance":"fade","exit":"fade"}],',
  '"audio":[],"ratio":"9:16","watermark":true,"outro":true}',
  'Rules: clips[] entries use "i" (0-based clip index) and only include fields you want to change; omit untouched clips. transitionOut goes on the clip BEFORE the join; id must be one of the transition ids you are given; null ends the list effect.',
  'filterId must come from the provided filter list. effects entries must come from the provided effect list (1–2 per clip max, sparingly).',
  'Text overlays: 0–4 total, short dramatic captions (Korean or English), preset from the list, timing inside the total duration.',
  'Match the prompt\'s mood precisely: fast punchy edits for reactions, slow warm dissolves for romance, glitchy neon for hype.',
].join(' ');

export interface NariCutInput {
  prompt: string;
  base: StudioProject;
  model?: string;
  signal?: AbortSignal;
}

function extractJson(content: string): unknown {
  const cleaned = content.replace(/```json/gi, '').replace(/```/g, '').trim();
  const start = cleaned.indexOf('{');
  const end = cleaned.lastIndexOf('}');
  if (start < 0 || end <= start) throw new Error('Nari replied without an edit plan.');
  return JSON.parse(cleaned.slice(start, end + 1));
}

/** Clamp/validate anything the model produced onto the real project. */
function mergePatch(base: StudioProject, raw: unknown): StudioProject {
  const patch = (raw ?? {}) as Record<string, unknown>;
  const next: StudioProject = { ...base, clips: base.clips.map((c) => ({ ...c })), overlays: [], audio: [...base.audio] };

  if (patch.ratio === '9:16' || patch.ratio === '1:1' || patch.ratio === '4:5' || patch.ratio === '16:9') next.ratio = patch.ratio;
  if (patch.watermark === false) next.watermark = false;
  if (patch.outro === false) next.outro = false;

  const clipPatches = Array.isArray(patch.clips) ? (patch.clips as Record<string, unknown>[]) : [];
  for (const cp of clipPatches) {
    const idx = typeof cp.i === 'number' ? cp.i : typeof cp.index === 'number' ? cp.index : -1;
    const clip = next.clips[idx];
    if (!clip) continue;
    const speed = Number(cp.speed);
    if (Number.isFinite(speed) && (SPEEDS as readonly number[]).some((s) => Math.abs(s - speed) < 0.01)) clip.speed = speed;
    if (typeof cp.filterId === 'string' && FILTERS.some((f) => f.id === cp.filterId)) clip.filterId = cp.filterId;
    if (Array.isArray(cp.effects)) {
      clip.effects = (cp.effects as string[]).filter((e) => EFFECTS.some((d) => d.id === e)).slice(0, 3);
    }
    if (cp.kenBurns && typeof cp.kenBurns === 'object') {
      const kb = cp.kenBurns as { from?: number; to?: number };
      clip.kenBurns = { from: Math.min(2, Math.max(1, Number(kb.from) || 1)), to: Math.min(2, Math.max(1, Number(kb.to) || 1.08)) };
    }
    if (cp.transitionOut === null) clip.transitionOut = null;
    else if (cp.transitionOut && typeof cp.transitionOut === 'object') {
      const t = cp.transitionOut as { id?: string; durationMs?: number };
      if (typeof t.id === 'string' && TRANSITIONS.some((d) => d.id === t.id && d.id !== 'cut')) {
        clip.transitionOut = {
          id: t.id,
          durationMs: Math.min(1500, Math.max(200, Math.round(Number(t.durationMs) || 500))),
        };
      }
    }
  }

  const overlays = Array.isArray(patch.overlays) ? (patch.overlays as Record<string, unknown>[]) : [];
  for (const o of overlays.slice(0, 6)) {
    const kind = o.kind === 'sticker' ? 'sticker' : 'text';
    const text = typeof o.text === 'string' ? o.text.slice(0, 120) : kind === 'text' ? '' : '';
    if (kind === 'text' && !text.trim()) continue;
    const presetId = typeof o.preset === 'string' ? o.preset : 'drama-sub';
    const preset = TEXT_PRESETS.find((t) => t.id === presetId) ?? TEXT_PRESETS[0]!;
    const startMs = Math.max(0, Math.round(Number(o.startMs) || 0));
    const endMs = Math.max(startMs + 600, Math.round(Number(o.endMs) || startMs + 2400));
    const entrance = typeof o.entrance === 'string' ? o.entrance : 'fade';
    const exit = typeof o.exit === 'string' ? o.exit : 'fade';
    next.overlays.push({
      id: uid('o'),
      kind,
      startMs,
      endMs,
      x: clamp01(Number(o.x) || 0.5),
      y: clamp01(Number(o.y) || preset.y),
      scale: 1,
      rotation: 0,
      opacity: 1,
      text,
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
      entrance: { type: entrance, durationMs: 350 },
      exit: { type: exit, durationMs: 350 },
    });
  }

  return next;
}

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);

export async function generateNariCut({ prompt, base, model, signal }: NariCutInput): Promise<StudioProject> {
  const project = base.clips.length ? base : emptyProject();
  const totalMs = project.clips.reduce((sum, c) => sum + (c.outMs - c.inMs) / c.speed, 0);
  const clipList = project.clips.map((c, i) => `- clip ${i}: ${Math.round((c.outMs - c.inMs) / 1000)}s`).join('\n');
  const history: GatewayMessage[] = [
    {
      role: 'user',
      content: [
        `Clips loaded (${project.clips.length}):`,
        clipList || '- (none yet)',
        `Total timeline: ${Math.round(totalMs / 1000)}s. Target platform: vertical 9:16.`,
        ``,
        `Available filters: ${FILTERS.map((f) => f.id).join(', ')}`,
        `Available transitions: ${TRANSITIONS.filter((t) => t.id !== 'cut').map((t) => t.id).join(', ')}`,
        `Available effects: ${EFFECTS.map((e) => e.id).join(', ')}`,
        `Text presets: ${TEXT_PRESETS.map((t) => t.id).join(', ')}`,
        ``,
        `Creative prompt: ${prompt.trim()}`,
      ].join('\n'),
    },
  ];

  const res = await gatewayChat({
    model: model ?? NARI_DEFAULT_MODEL,
    system: SYSTEM,
    history,
    temperature: 0.75,
    maxTokens: 1800,
    signal,
    idempotencyKey: uid('ncut'),
  });
  return mergePatch(project, extractJson(res.content));
}
