import test from 'node:test';
import assert from 'node:assert/strict';
import {
  formatProvisioningFailureMessage,
  isTransientNetworkError,
  isUnrecoverableJwtError,
} from '../lib/authRecovery';
import {
  mergeMessagesWithBackgroundRun,
  NariBackgroundManager,
  type NariSeedMessage,
} from '../lib/nariBackgroundCore';
import { summarizeToolEventsFallback } from '../lib/ai/parsers';

test('authRecovery distinguishes unrecoverable JWT errors from transient network failures', () => {
  const jwtErr = { code: 'PGRST301', message: 'No suitable key or wrong key type' };
  assert.equal(isUnrecoverableJwtError(jwtErr), true);
  assert.equal(isTransientNetworkError(jwtErr), false);

  const googleResult = formatProvisioningFailureMessage(jwtErr, 'google', true);
  assert.equal(googleResult.code, 'credentials');
  assert.match(googleResult.message, /email and password/i);

  const netErr = new Error('TypeError: Failed to fetch');
  assert.equal(isUnrecoverableJwtError(netErr), false);
  assert.equal(isTransientNetworkError(netErr), true);

  const offlineResult = formatProvisioningFailureMessage(netErr, 'google', false);
  assert.equal(offlineResult.code, 'network');
  assert.match(offlineResult.message, /offline/i);
});

test('NariBackgroundManager completes run & saves reply after UI unsubscribes', async () => {
  const saved: Array<{ threadId: string; role: string; content: string; model?: string | null }> = [];
  const completionEvents: string[] = [];

  const manager = new NariBackgroundManager({
    createThread: async (title, model) => ({ id: 'thread-kdrama-1', title, model }),
    saveMessage: async (threadId, role, content, model) => {
      saved.push({ threadId, role, content, model });
    },
    streamAgent: async ({ onDelta, onToolEvent }) => {
      onToolEvent?.({ tool: 'research.trending', status: 'running' });
      await new Promise((r) => setTimeout(r, 15));
      onToolEvent?.({ tool: 'research.trending', status: 'done', summary: 'Found top 3 dramas' });
      onDelta('1. When Life Gives You Tangerines\n');
      await new Promise((r) => setTimeout(r, 15));
      onDelta('2. Study Group');
      return {
        content: '1. When Life Gives You Tangerines\n2. Study Group',
        model: 'anthropic/claude-haiku-4.5',
        toolEvents: [{ tool: 'research.trending', status: 'done', summary: 'Found top 3 dramas' }],
      };
    },
  });

  const userMsg: NariSeedMessage = {
    id: 'local-user-1',
    role: 'user',
    content: 'Latest K-dramas?',
    createdAt: new Date().toISOString(),
  };

  let listenerCalls = 0;
  const unsub = manager.subscribe(() => {
    listenerCalls += 1;
  });
  const unsubDone = manager.subscribeCompletion((ev) => {
    completionEvents.push(`${ev.outcome}:${ev.run.threadId}`);
  });

  const { runId, promise } = manager.startRun({
    scope: 'dm',
    threadId: null,
    model: 'anthropic/claude-haiku-4.5',
    history: [userMsg],
    userMessageId: userMsg.id,
    userText: userMsg.content,
    gatewayMessages: [{ role: 'user', content: userMsg.content }],
  });

  // Simulate user navigating away immediately (UI listener detaches)
  unsub();
  assert.ok(listenerCalls >= 1);

  const finalRun = await promise;
  unsubDone();

  assert.equal(finalRun.runId, runId);
  assert.equal(finalRun.status, 'completed');
  assert.equal(finalRun.threadId, 'thread-kdrama-1');
  assert.match(finalRun.assistantContent, /When Life Gives You Tangerines/);
  assert.equal(saved.length, 2);
  assert.deepEqual(saved[0], { threadId: 'thread-kdrama-1', role: 'user', content: 'Latest K-dramas?', model: undefined });
  assert.equal(saved[1].role, 'assistant');
  assert.match(saved[1].content, /Study Group/);
  assert.deepEqual(completionEvents, ['completed:thread-kdrama-1']);
});

test('NariBackgroundManager lets switching threads/new chat keep prior run alive and supports explicit stop', async () => {
  const saved: Array<{ threadId: string; role: string; content: string }> = [];

  const manager = new NariBackgroundManager({
    createThread: async (title) => ({ id: `t-${title.slice(0, 4)}` }),
    saveMessage: async (threadId, role, content) => {
      saved.push({ threadId, role, content });
    },
    streamAgent: async ({ signal, onDelta, messages }) => {
      const prompt = messages[messages.length - 1]?.content ?? '';
      onDelta(`Working on ${prompt}`);
      await new Promise((resolve, reject) => {
        const timer = setTimeout(resolve, prompt === 'slow' ? 80 : 20);
        signal?.addEventListener('abort', () => {
          clearTimeout(timer);
          const err = new Error('Aborted');
          err.name = 'AbortError';
          reject(err);
        });
      });
      return { content: `Finished ${prompt}`, model: 'anthropic/claude-haiku-4.5', toolEvents: [] };
    },
  });

  const slow = manager.startRun({
    scope: 'dm',
    threadId: 'thread-A',
    model: 'anthropic/claude-haiku-4.5',
    history: [{ id: 'u1', role: 'user', content: 'slow', createdAt: new Date().toISOString() }],
    userMessageId: 'u1',
    userText: 'slow',
    gatewayMessages: [{ role: 'user', content: 'slow' }],
  });

  // Switch view to New Chat and start another thread while thread-A is still running
  manager.setPreferredView('dm', { mode: 'new' });
  const fast = manager.startRun({
    scope: 'dm',
    threadId: 'thread-B',
    model: 'anthropic/claude-haiku-4.5',
    history: [{ id: 'u2', role: 'user', content: 'fast', createdAt: new Date().toISOString() }],
    userMessageId: 'u2',
    userText: 'fast',
    gatewayMessages: [{ role: 'user', content: 'fast' }],
  });

  assert.equal(manager.isThreadRunning('thread-A'), true);
  assert.equal(manager.isThreadRunning('thread-B'), true);

  const [resA, resB] = await Promise.all([slow.promise, fast.promise]);
  assert.equal(resA.status, 'completed');
  assert.equal(resB.status, 'completed');
  assert.equal(resA.assistantContent, 'Finished slow');
  assert.equal(resB.assistantContent, 'Finished fast');

  // Verify explicit stopRun aborts and records stopped status + saves partial text
  const stoppable = manager.startRun({
    scope: 'nari',
    threadId: 'thread-C',
    model: 'anthropic/claude-haiku-4.5',
    history: [{ id: 'u3', role: 'user', content: 'slow', createdAt: new Date().toISOString() }],
    userMessageId: 'u3',
    userText: 'slow',
    gatewayMessages: [{ role: 'user', content: 'slow' }],
  });
  await new Promise((r) => setTimeout(r, 10));
  assert.equal(manager.stopRun(stoppable.runId), true);
  const stoppedRun = await stoppable.promise;
  assert.equal(stoppedRun.status, 'stopped');
  assert.match(stoppedRun.assistantContent, /Working on slow/);
  assert.ok(saved.some((s) => s.threadId === 'thread-C' && s.role === 'assistant' && s.content.includes('Working on slow')));
});

test('NariBackgroundManager handles errors cleanly and uses tool fallback when response text is empty', async () => {
  const manager = new NariBackgroundManager({
    createThread: async () => ({ id: 't-fallback' }),
    saveMessage: async () => {},
    streamAgent: async ({ messages }) => {
      if (messages[0]?.content === 'fail') {
        throw new Error('Upstream timed out');
      }
      return {
        content: '   ',
        model: 'anthropic/claude-haiku-4.5',
        toolEvents: [{ tool: 'post.create', status: 'done', summary: 'Published K-drama poll' }],
      };
    },
  });

  const okRun = await manager.startRun({
    scope: 'dm',
    threadId: 't-fallback',
    model: 'anthropic/claude-haiku-4.5',
    history: [{ id: 'u1', role: 'user', content: 'create poll', createdAt: new Date().toISOString() }],
    userMessageId: 'u1',
    userText: 'create poll',
    gatewayMessages: [{ role: 'user', content: 'create poll' }],
  }).promise;

  assert.equal(okRun.status, 'completed');
  assert.match(okRun.assistantContent, /Completed actions:/);
  assert.match(okRun.assistantContent, /Published K-drama poll/);

  const errRun = await manager.startRun({
    scope: 'dm',
    threadId: 't-err',
    model: 'anthropic/claude-haiku-4.5',
    history: [{ id: 'u2', role: 'user', content: 'fail', createdAt: new Date().toISOString() }],
    userMessageId: 'u2',
    userText: 'fail',
    gatewayMessages: [{ role: 'user', content: 'fail' }],
  }).promise;

  assert.equal(errRun.status, 'error');
  assert.equal(errRun.errorMessage, 'Upstream timed out');
  assert.equal(errRun.assistantContent, '⚠︎ Upstream timed out');
  assert.equal(summarizeToolEventsFallback([]), 'Done.');
});

test('mergeMessagesWithBackgroundRun avoids duplicates and attaches toolEvents on re-open', () => {
  const userRow: NariSeedMessage = {
    id: 'db-u1',
    role: 'user',
    content: 'Hello Nari',
    createdAt: '2026-12-09T00:00:00Z',
  };
  const completedAssistantRow: NariSeedMessage = {
    id: 'db-a1',
    role: 'assistant',
    content: 'Hi! Here is your update.',
    model: 'anthropic/claude-haiku-4.5',
    createdAt: '2026-12-09T00:00:05Z',
  };

  const completedRun = {
    runId: 'run-1',
    scope: 'dm' as const,
    draftKey: 'thread-1',
    threadId: 'thread-1',
    threadTitle: 'Hello Nari',
    model: 'anthropic/claude-haiku-4.5',
    seedMessages: [userRow],
    userMessageId: 'db-u1',
    userContent: 'Hello Nari',
    assistantMessageId: 'local-nari-1',
    assistantContent: 'Hi! Here is your update.',
    servedModel: 'anthropic/claude-haiku-4.5',
    toolEvents: [{ tool: 'research.trending', status: 'done' as const, summary: 'Done' }],
    status: 'completed' as const,
    errorMessage: null,
    startedAt: 1000,
    updatedAt: 2000,
    finishedAt: 2000,
  };

  const mergedAlreadySaved = mergeMessagesWithBackgroundRun([userRow, completedAssistantRow], completedRun);
  assert.equal(mergedAlreadySaved.length, 2);
  assert.equal(mergedAlreadySaved[1].id, 'db-a1');
  assert.equal(mergedAlreadySaved[1].toolEvents?.length, 1);

  const mergedNotYetSaved = mergeMessagesWithBackgroundRun([userRow], completedRun);
  assert.equal(mergedNotYetSaved.length, 2);
  assert.equal(mergedNotYetSaved[1].id, 'local-nari-1');
  assert.equal(mergedNotYetSaved[1].liveStreaming, false);
});
