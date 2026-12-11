/**
 * App-level singleton instance & React hook for persistent background Nari runs.
 */
import { useSyncExternalStore } from 'react';
import { agentChatStream } from './api/aiGateway';
import { createNariThread, saveNariMessage } from './api/nariChat';
import { NariBackgroundManager, type NariBackgroundRun } from './nariBackgroundCore';

export * from './nariBackgroundCore';

export const nariBackgroundManager = new NariBackgroundManager({
  createThread: (title, model) => createNariThread(title, model),
  saveMessage: (threadId, role, content, model) => saveNariMessage(threadId, role, content, model),
  streamAgent: (params) => agentChatStream(params),
});

export function useNariBackgroundRuns(): NariBackgroundRun[] {
  return useSyncExternalStore(
    nariBackgroundManager.subscribe,
    nariBackgroundManager.getSnapshot,
    nariBackgroundManager.getSnapshot,
  );
}
