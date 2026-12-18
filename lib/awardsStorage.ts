import { parseWorldFilter, type AwardsWorldFilter } from './awardsLogic';

export const AWARDS_WORLD_STORAGE_KEY = 'hallyu_awards_2026_world';

function getAsyncStorage(): {
  getItem: (k: string) => Promise<string | null>;
  setItem: (k: string, v: string) => Promise<void>;
} | null {
  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const mod = require('@react-native-async-storage/async-storage');
    return (mod?.default ?? mod) || null;
  } catch {
    return null;
  }
}

export function normalizeStoredAwardsWorld(raw: string | null | undefined): AwardsWorldFilter | null {
  const parsed = parseWorldFilter(raw);
  if (!parsed || parsed === 'Global') return null;
  return parsed;
}

export function readStoredAwardsWorldSync(): AwardsWorldFilter | null {
  if (typeof window === 'undefined') return null;
  try {
    return normalizeStoredAwardsWorld(window.localStorage?.getItem(AWARDS_WORLD_STORAGE_KEY));
  } catch {
    return null;
  }
}

export async function readStoredAwardsWorld(): Promise<AwardsWorldFilter | null> {
  const syncVal = readStoredAwardsWorldSync();
  if (syncVal) return syncVal;
  try {
    const raw = await getAsyncStorage()?.getItem(AWARDS_WORLD_STORAGE_KEY);
    return normalizeStoredAwardsWorld(raw);
  } catch {
    return null;
  }
}

export async function writeStoredAwardsWorld(world: AwardsWorldFilter): Promise<void> {
  const safe = world === 'Global' ? 'all' : world;
  if (typeof window !== 'undefined') {
    try {
      window.localStorage?.setItem(AWARDS_WORLD_STORAGE_KEY, safe);
    } catch {
      /* ignore */
    }
  }
  try {
    await getAsyncStorage()?.setItem(AWARDS_WORLD_STORAGE_KEY, safe);
  } catch {
    /* ignore */
  }
}
