import type { Post } from './model';

/**
 * Pure post reconciliation helpers shared by sync adoption & realtime handlers.
 * Any server state other than `active` (e.g. `deleted`, `removed`, `hidden`) is treated as gone.
 */
export const IN_FLIGHT_PUBLISH_GRACE_MS = 90_000;

export function isServerPostRemoved(eventType: string | undefined, state: string | null | undefined): boolean {
  if (eventType === 'DELETE') return true;
  if (typeof state === 'string' && state.trim().length > 0 && state !== 'active') return true;
  return false;
}

export function selectReconcileCandidateIds(
  posts: readonly Post[],
  isUuidFn: (id: string) => boolean,
  nowMs = Date.now(),
  graceMs = IN_FLIGHT_PUBLISH_GRACE_MS,
): string[] {
  const cutoff = nowMs - graceMs;
  const ids: string[] = [];
  for (const p of posts) {
    if (!isUuidFn(p.id)) continue;
    const createdMs = Date.parse(p.createdAt) || 0;
    if (createdMs < cutoff) ids.push(p.id);
  }
  return ids;
}

export function pruneInactivePosts(
  posts: readonly Post[],
  candidateIds: readonly string[],
  aliveIds: ReadonlySet<string>,
): Post[] {
  if (!candidateIds.length) return [...posts];
  const gone = new Set(candidateIds.filter((id) => !aliveIds.has(id)));
  if (gone.size === 0) return [...posts];
  return posts.filter((p) => !gone.has(p.id));
}
