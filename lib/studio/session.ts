import { useCallback, useEffect, useState } from 'react';
import type { StudioProject } from './project';

/**
 * The in-flight cut. Routes (capture → edit → publish) share one project through this
 * module store instead of stuffing a JSON document through router params.
 */

let current: StudioProject | null = null;
const listeners = new Set<() => void>();

function emit() {
  for (const l of listeners) l();
}

export function getStudioProject(): StudioProject | null {
  return current;
}

export function startStudioProject(project: StudioProject): void {
  current = project;
  emit();
}

export function updateStudioProject(fn: (p: StudioProject) => StudioProject): void {
  if (!current) return;
  current = { ...fn(current), updatedAt: Date.now() };
  emit();
}

export function clearStudioProject(): void {
  current = null;
  emit();
}

export function subscribeStudio(fn: () => void): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

export function useStudioProject(): StudioProject | null {
  const [project, setProject] = useState<StudioProject | null>(current);
  useEffect(() => subscribeStudio(() => setProject(current)), []);
  return project;
}

/** Force a re-render when an external caller mutates the project identity. */
export function useStudioRefresh(): () => void {
  const [, setTick] = useState(0);
  return useCallback(() => setTick((t) => t + 1), []);
}
