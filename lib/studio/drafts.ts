import AsyncStorage from '@react-native-async-storage/async-storage';
import { cloneProject, migrateProject, uid, type GradeParams, type StudioProject } from './project';

/**
 * Device-local multi-project persistence, crash recovery autosave, and custom grade presets.
 * Backward-compatible with legacy single-draft key `hallyu.studio.draft.v1`.
 */

const LEGACY_KEY = 'hallyu.studio.draft.v1';
const INDEX_KEY = 'hallyu.studio.drafts.v2';
const AUTOSAVE_KEY = 'hallyu.studio.autosave.v2';
const CUSTOM_GRADES_KEY = 'hallyu.studio.customGrades.v1';
const MAX_DRAFTS = 24;

export interface StudioDraft {
  id: string;
  project: StudioProject;
  savedAt: number;
  /** Cover frame (data URL or file uri) for the hub's draft card. */
  thumb?: string;
}

export interface CustomGradePreset {
  id: string;
  label: string;
  grade: GradeParams;
  createdAt: number;
}

async function readIndex(): Promise<StudioDraft[]> {
  try {
    const raw = await AsyncStorage.getItem(INDEX_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as StudioDraft[];
      if (Array.isArray(parsed)) {
        return parsed
          .filter((d) => d && d.project)
          .map((d) => ({
            ...d,
            id: d.id || d.project.id || uid('proj'),
            project: migrateProject(d.project),
          }));
      }
    }
    // Migrate legacy single-draft key once if present
    const legacyRaw = await AsyncStorage.getItem(LEGACY_KEY);
    if (legacyRaw) {
      const legacy = JSON.parse(legacyRaw) as { project?: StudioProject; savedAt?: number; thumb?: string };
      if (legacy?.project) {
        const proj = migrateProject(legacy.project);
        const migrated: StudioDraft = {
          id: proj.id || uid('proj'),
          project: proj,
          savedAt: legacy.savedAt ?? Date.now(),
          thumb: legacy.thumb,
        };
        await AsyncStorage.setItem(INDEX_KEY, JSON.stringify([migrated]));
        return [migrated];
      }
    }
    return [];
  } catch {
    return [];
  }
}

async function writeIndex(list: StudioDraft[]): Promise<void> {
  const trimmed = list
    .sort((a, b) => b.savedAt - a.savedAt)
    .slice(0, MAX_DRAFTS);
  await AsyncStorage.setItem(INDEX_KEY, JSON.stringify(trimmed));
}

export async function listStudioDrafts(): Promise<StudioDraft[]> {
  return readIndex();
}

export async function saveStudioDraft(project: StudioProject, thumb?: string): Promise<StudioDraft> {
  const normalized = migrateProject(project);
  const id = normalized.id || uid('proj');
  const nextProj: StudioProject = { ...normalized, id, updatedAt: Date.now() };
  const list = await readIndex();
  const existing = list.find((d) => d.id === id);
  const entry: StudioDraft = {
    id,
    project: nextProj,
    savedAt: Date.now(),
    thumb: thumb ?? existing?.thumb,
  };
  const updated = [entry, ...list.filter((d) => d.id !== id)];
  await writeIndex(updated);
  // Keep legacy key synced with most recent draft for backward-compatibility
  await AsyncStorage.setItem(LEGACY_KEY, JSON.stringify(entry)).catch(() => undefined);
  return entry;
}

export async function loadStudioDraft(id?: string): Promise<StudioDraft | null> {
  const list = await readIndex();
  if (!list.length) return null;
  if (id) return list.find((d) => d.id === id) ?? null;
  return list[0] ?? null;
}

export async function duplicateStudioDraft(id: string): Promise<StudioDraft | null> {
  const list = await readIndex();
  const src = list.find((d) => d.id === id);
  if (!src) return null;
  const newId = uid('proj');
  const cloned = cloneProject(src.project);
  cloned.id = newId;
  cloned.name = `${cloned.name || 'Untitled Cut'} Copy`;
  cloned.createdAt = Date.now();
  cloned.updatedAt = Date.now();
  return saveStudioDraft(cloned, src.thumb);
}

export async function renameStudioDraft(id: string, name: string): Promise<StudioDraft | null> {
  const list = await readIndex();
  const src = list.find((d) => d.id === id);
  if (!src) return null;
  const updated: StudioDraft = {
    ...src,
    project: { ...src.project, name: name.trim() || 'Untitled Cut', updatedAt: Date.now() },
    savedAt: Date.now(),
  };
  await writeIndex(list.map((d) => (d.id === id ? updated : d)));
  return updated;
}

export async function deleteStudioDraft(id: string): Promise<void> {
  const list = await readIndex();
  const next = list.filter((d) => d.id !== id);
  await writeIndex(next);
  if (!next.length) await AsyncStorage.removeItem(LEGACY_KEY).catch(() => undefined);
}

export async function clearStudioDraft(): Promise<void> {
  try {
    await AsyncStorage.removeItem(LEGACY_KEY);
    await AsyncStorage.removeItem(INDEX_KEY);
  } catch {
    /* best effort */
  }
}

/* ── Crash Recovery Autosave ─────────────────────────────────────────────── */

export async function saveAutosaveSnapshot(project: StudioProject): Promise<void> {
  try {
    await AsyncStorage.setItem(AUTOSAVE_KEY, JSON.stringify({ project, savedAt: Date.now() }));
  } catch {
    /* storage quota best-effort */
  }
}

export async function loadAutosaveSnapshot(): Promise<{ project: StudioProject; savedAt: number } | null> {
  try {
    const raw = await AsyncStorage.getItem(AUTOSAVE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { project?: unknown; savedAt?: number };
    if (!parsed?.project) return null;
    return { project: migrateProject(parsed.project), savedAt: parsed.savedAt ?? Date.now() };
  } catch {
    return null;
  }
}

export async function clearAutosaveSnapshot(): Promise<void> {
  try {
    await AsyncStorage.removeItem(AUTOSAVE_KEY);
  } catch {
    /* best effort */
  }
}

/* ── Custom User Color Presets (§10) ─────────────────────────────────────── */

export async function listCustomGrades(): Promise<CustomGradePreset[]> {
  try {
    const raw = await AsyncStorage.getItem(CUSTOM_GRADES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as CustomGradePreset[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export async function saveCustomGrade(label: string, grade: GradeParams): Promise<CustomGradePreset[]> {
  const cur = await listCustomGrades();
  const entry: CustomGradePreset = { id: uid('cg'), label: label.trim() || 'Custom Look', grade, createdAt: Date.now() };
  const next = [entry, ...cur].slice(0, 20);
  await AsyncStorage.setItem(CUSTOM_GRADES_KEY, JSON.stringify(next));
  return next;
}
