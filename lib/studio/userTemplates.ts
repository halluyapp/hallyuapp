/**
 * "Save as template" / "Use template" — CapCut's real trick.
 *
 * A template is a finished edit with its clips turned into slots. Each slot keeps everything
 * about how the clip is cut (length, speed / velocity curve, effects, filter, transition,
 * keyframes, crop…). Using a template drops new media into the slots, so the beats, effects
 * and text land exactly where they did in the original.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { clipDurationMs, migrateProject, uid, type ClipModel, type StudioProject } from './project';

const KEY = 'hallyu.cut.userTemplates.v1';
const MAX = 40;

export interface UserTemplate {
  id: string;
  name: string;
  createdAt: number;
  slots: { durationMs: number; sourceSpanMs: number; still: boolean }[];
  totalMs: number;
  project: StudioProject;
}

export interface TemplateMedia {
  uri: string;
  durationMs: number;
  still: boolean;
}

export async function listUserTemplates(): Promise<UserTemplate[]> {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    const arr = raw ? (JSON.parse(raw) as UserTemplate[]) : [];
    return Array.isArray(arr) ? arr.filter((t) => t && Array.isArray(t.slots) && t.project) : [];
  } catch {
    return [];
  }
}

export function projectToTemplate(project: StudioProject, name: string): UserTemplate {
  const clips = project.clips.filter((c) => !c.missing);
  const slots = clips.map((c) => ({ durationMs: clipDurationMs(c), sourceSpanMs: Math.max(1, c.outMs - c.inMs), still: Boolean(c.still) }));
  // Strip the creator's media from the slots; keep the edit.
  const stripped: StudioProject = {
    ...project,
    id: uid('tpl'),
    clips: clips.map((c) => ({ ...c, uri: '', missing: true })),
  };
  return {
    id: uid('ut'),
    name: name.trim() || 'My template',
    createdAt: Date.now(),
    slots,
    totalMs: slots.reduce((s, x) => s + x.durationMs, 0),
    project: stripped,
  };
}

export async function saveUserTemplate(project: StudioProject, name: string): Promise<UserTemplate> {
  if (!project.clips.some((c) => !c.missing)) throw new Error('Add at least one clip before saving a template');
  const tpl = projectToTemplate(project, name);
  const cur = await listUserTemplates();
  await AsyncStorage.setItem(KEY, JSON.stringify([tpl, ...cur].slice(0, MAX)));
  return tpl;
}

export async function deleteUserTemplate(id: string): Promise<void> {
  const cur = await listUserTemplates();
  await AsyncStorage.setItem(KEY, JSON.stringify(cur.filter((t) => t.id !== id)));
}

/** Fill a template's slots with new media. Media is reused in order if there are fewer files than slots. */
export function applyUserTemplate(tpl: UserTemplate, media: TemplateMedia[]): StudioProject {
  if (!media.length) throw new Error('Pick at least one photo or video');
  const base = migrateProject(JSON.parse(JSON.stringify(tpl.project)));
  const clips: ClipModel[] = base.clips.map((slot, i) => {
    const m = media[i % media.length]!;
    const span = Math.max(1, slot.outMs - slot.inMs);
    const srcDur = m.still ? Math.max(span, m.durationMs) : Math.max(1, m.durationMs);
    // Take the slot's span from the middle-ish of longer clips (usually the good part), else all of it.
    const useSpan = Math.min(span, srcDur);
    const inMs = m.still ? 0 : Math.max(0, Math.min(srcDur - useSpan, Math.round((srcDur - useSpan) * 0.3)));
    return {
      ...slot,
      id: uid('clip'),
      uri: m.uri,
      still: m.still,
      missing: false,
      sourceDurationMs: srcDur,
      inMs,
      outMs: inMs + useSpan,
    };
  });
  return { ...base, id: uid('cut'), clips };
}
