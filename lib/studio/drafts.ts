import AsyncStorage from '@react-native-async-storage/async-storage';
import type { StudioProject } from './project';

/**
 * Device-local studio draft: "Save draft" on the publish screen parks the whole
 * cut (clips, overlays, audio, name) on the device; the hub offers it back as
 * "Continue cut". No server round-trip — a draft never leaves the phone.
 */

const KEY = 'hallyu.studio.draft.v1';

export interface StudioDraft {
  project: StudioProject;
  savedAt: number;
  /** Cover frame (data URL or file uri) for the hub's draft card. */
  thumb?: string;
}

export async function saveStudioDraft(project: StudioProject, thumb?: string): Promise<void> {
  const payload: StudioDraft = { project, savedAt: Date.now(), thumb };
  await AsyncStorage.setItem(KEY, JSON.stringify(payload));
}

export async function loadStudioDraft(): Promise<StudioDraft | null> {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as StudioDraft;
    if (!parsed?.project?.v) return null;
    return parsed;
  } catch {
    return null;
  }
}

export async function clearStudioDraft(): Promise<void> {
  try {
    await AsyncStorage.removeItem(KEY);
  } catch {
    /* best effort */
  }
}
