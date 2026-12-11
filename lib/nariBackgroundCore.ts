/**
 * Pure background Nari task runner core (zero React Native / Expo runtime imports).
 * Directly unit-testable with `node:test`.
 */
import { summarizeToolEventsFallback } from './ai/parsers';

export type NariScope = 'dm' | 'nari';
export type NariRunStatus = 'running' | 'completed' | 'stopped' | 'error';

export interface CoreAgentToolEvent {
  tool: string;
  status: 'running' | 'done' | 'error';
  summary?: string;
  undo_id?: string | null;
}

export interface CoreGatewayMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface CoreGatewayImageAttachment {
  mimeType: string;
  base64Data: string;
}

export interface CoreAgentStreamParams {
  model: string;
  messages: CoreGatewayMessage[];
  images?: CoreGatewayImageAttachment[];
  temperature?: number;
  maxTokens?: number;
  signal?: AbortSignal;
  idempotencyKey?: string;
  onDelta: (text: string) => void;
  onToolEvent?: (event: CoreAgentToolEvent) => void;
}

export interface CoreGatewayChatResult {
  content: string;
  model: string;
}

export interface NariSeedMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  model?: string | null;
  imageUri?: string | null;
  sharedDramaId?: string;
  createdAt: string;
}

export interface NariBackgroundRun {
  runId: string;
  scope: NariScope;
  draftKey: string;
  threadId: string | null;
  threadTitle: string;
  model: string;
  seedMessages: NariSeedMessage[];
  userMessageId: string;
  userContent: string;
  assistantMessageId: string;
  assistantContent: string;
  servedModel: string | null;
  toolEvents: CoreAgentToolEvent[];
  status: NariRunStatus;
  errorMessage: string | null;
  startedAt: number;
  updatedAt: number;
  finishedAt: number | null;
}

export interface NariRunDependencies {
  createThread: (title: string, model: string) => Promise<{ id: string; title?: string; model?: string | null }>;
  saveMessage: (threadId: string, role: 'user' | 'assistant', content: string, model?: string | null) => Promise<unknown>;
  streamAgent: (params: CoreAgentStreamParams) => Promise<CoreGatewayChatResult & { toolEvents: CoreAgentToolEvent[] }>;
}

export interface StartNariRunParams {
  scope: NariScope;
  threadId: string | null;
  threadTitle?: string;
  model: string;
  history: NariSeedMessage[];
  userMessageId: string;
  userText: string;
  gatewayMessages: CoreGatewayMessage[];
  saveUser?: boolean;
  images?: CoreGatewayImageAttachment[];
}

export interface NariBackgroundCompletionEvent {
  run: NariBackgroundRun;
  outcome: 'completed' | 'error';
}

export type NariPreferredView =
  | { mode: 'run'; runId: string }
  | { mode: 'thread'; threadId: string }
  | { mode: 'new' };

export function mergeMessagesWithBackgroundRun(
  baseMessages: NariSeedMessage[],
  run: NariBackgroundRun | null,
): Array<
  NariSeedMessage & {
    liveStreaming?: boolean;
    toolEvents?: CoreAgentToolEvent[];
  }
> {
  if (!run) return baseMessages;

  const base =
    baseMessages.length > 0
      ? baseMessages
      : run.seedMessages;

  const last = base[base.length - 1];

  // If DB already contains the final saved assistant message from this run, enrich it with toolEvents.
  if (
    run.status === 'completed' &&
    last &&
    last.role === 'assistant' &&
    last.content === run.assistantContent
  ) {
    return [
      ...base.slice(0, -1),
      { ...last, model: run.servedModel || last.model, toolEvents: run.toolEvents },
    ];
  }

  // Ensure the run's user turn isn't dropped if DB rows were fetched before saveUser committed.
  const needsUserAppend =
    (!last || last.role !== 'user' || last.content !== run.userContent) &&
    run.status === 'running';

  const normalizedBase: Array<NariSeedMessage & { liveStreaming?: boolean; toolEvents?: CoreAgentToolEvent[] }> =
    needsUserAppend && baseMessages.length > 0
      ? [
          ...base,
          {
            id: run.userMessageId,
            role: 'user',
            content: run.userContent,
            createdAt: new Date(run.startedAt).toISOString(),
          },
        ]
      : [...base];

  if (run.status === 'stopped' && !run.assistantContent.trim()) {
    return normalizedBase;
  }

  // If DB already saved a stopped partial reply, avoid duplicating.
  if (
    run.status === 'stopped' &&
    last &&
    last.role === 'assistant' &&
    last.content === run.assistantContent
  ) {
    return normalizedBase;
  }

  const assistantItem: NariSeedMessage & { liveStreaming?: boolean; toolEvents?: CoreAgentToolEvent[] } = {
    id: run.assistantMessageId,
    role: 'assistant',
    content: run.assistantContent,
    model: run.servedModel || run.model,
    createdAt: new Date(run.finishedAt ?? run.startedAt).toISOString(),
    liveStreaming: run.status === 'running',
    toolEvents: run.toolEvents,
  };

  return [...normalizedBase, assistantItem];
}

export class NariBackgroundManager {
  private runs = new Map<string, NariBackgroundRun>();
  private controllers = new Map<string, AbortController>();
  private preferredViews = new Map<NariScope, NariPreferredView>();
  private listeners = new Set<() => void>();
  private completionListeners = new Set<(event: NariBackgroundCompletionEvent) => void>();
  private snapshot: NariBackgroundRun[] = [];
  private deps: NariRunDependencies;

  constructor(deps: NariRunDependencies) {
    this.deps = deps;
  }

  private emit() {
    this.snapshot = Array.from(this.runs.values()).sort((a, b) => b.startedAt - a.startedAt);
    for (const listener of this.listeners) listener();
  }

  private emitCompletion(event: NariBackgroundCompletionEvent) {
    for (const listener of this.completionListeners) listener(event);
  }

  private patchRun(runId: string, updater: (prev: NariBackgroundRun) => NariBackgroundRun) {
    const prev = this.runs.get(runId);
    if (!prev) return;
    this.runs.set(runId, updater(prev));
    this.emit();
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  subscribeCompletion = (listener: (event: NariBackgroundCompletionEvent) => void): (() => void) => {
    this.completionListeners.add(listener);
    return () => {
      this.completionListeners.delete(listener);
    };
  };

  setPreferredView(scope: NariScope, view: NariPreferredView): void {
    this.preferredViews.set(scope, view);
  }

  getPreferredView(scope: NariScope): NariPreferredView | null {
    return this.preferredViews.get(scope) ?? null;
  }

  getSnapshot = (): NariBackgroundRun[] => this.snapshot;

  getRun(runId: string | null | undefined): NariBackgroundRun | null {
    if (!runId) return null;
    return this.runs.get(runId) ?? null;
  }

  getLatestRunForThread(threadId: string | null | undefined): NariBackgroundRun | null {
    if (!threadId) return null;
    for (const run of this.snapshot) {
      if (run.threadId === threadId) return run;
    }
    return null;
  }

  getActiveRunForScope(scope: NariScope): NariBackgroundRun | null {
    for (const run of this.snapshot) {
      if (run.scope === scope && run.status === 'running') return run;
    }
    return null;
  }

  getLatestRunForScope(scope: NariScope): NariBackgroundRun | null {
    for (const run of this.snapshot) {
      if (run.scope === scope) return run;
    }
    return null;
  }

  isThreadRunning(threadId: string): boolean {
    for (const run of this.snapshot) {
      if (run.threadId === threadId && run.status === 'running') return true;
    }
    return false;
  }

  stopRun(runId: string): boolean {
    const ctrl = this.controllers.get(runId);
    if (!ctrl) return false;
    ctrl.abort();
    return true;
  }

  dismissThreadRuns(threadId: string): void {
    let changed = false;
    for (const [id, run] of this.runs.entries()) {
      if (run.threadId === threadId) {
        this.controllers.get(id)?.abort();
        this.controllers.delete(id);
        this.runs.delete(id);
        changed = true;
      }
    }
    for (const [scope, view] of this.preferredViews.entries()) {
      if (view.mode === 'thread' && view.threadId === threadId) {
        this.preferredViews.set(scope, { mode: 'new' });
      } else if (view.mode === 'run' && !this.runs.has(view.runId)) {
        this.preferredViews.set(scope, { mode: 'new' });
      }
    }
    if (changed) this.emit();
  }

  clearAllScopeRuns(scope: NariScope): void {
    let changed = false;
    for (const [id, run] of this.runs.entries()) {
      if (run.scope === scope) {
        this.controllers.get(id)?.abort();
        this.controllers.delete(id);
        this.runs.delete(id);
        changed = true;
      }
    }
    this.preferredViews.set(scope, { mode: 'new' });
    if (changed) this.emit();
  }

  startRun(params: StartNariRunParams): { runId: string; promise: Promise<NariBackgroundRun> } {
    const now = Date.now();
    const rand = Math.random().toString(36).slice(2, 7);
    const runId = `run-${now}-${rand}`;
    const assistantMessageId = `local-nari-${now}-${rand}`;
    const draftKey = params.threadId ?? `draft-${params.scope}-${now}`;
    const initialRun: NariBackgroundRun = {
      runId,
      scope: params.scope,
      draftKey,
      threadId: params.threadId,
      threadTitle: params.threadTitle || params.userText.slice(0, 60) || 'New chat',
      model: params.model,
      seedMessages: params.history,
      userMessageId: params.userMessageId,
      userContent: params.userText,
      assistantMessageId,
      assistantContent: '',
      servedModel: null,
      toolEvents: [],
      status: 'running',
      errorMessage: null,
      startedAt: now,
      updatedAt: now,
      finishedAt: null,
    };

    const controller = new AbortController();
    this.runs.set(runId, initialRun);
    this.controllers.set(runId, controller);
    this.preferredViews.set(params.scope, { mode: 'run', runId });
    this.emit();

    const promise = this.executeRun(runId, controller, params);
    return { runId, promise };
  }

  private async executeRun(
    runId: string,
    controller: AbortController,
    params: StartNariRunParams,
  ): Promise<NariBackgroundRun> {
    const saveUser = params.saveUser ?? true;
    let tid = params.threadId;

    try {
      if (!tid) {
        const thread = await this.deps.createThread(params.userText.slice(0, 60) || 'New chat', params.model);
        tid = thread.id;
        this.patchRun(runId, (prev) => ({
          ...prev,
          threadId: tid,
          threadTitle: thread.title || prev.threadTitle,
          updatedAt: Date.now(),
        }));
      }

      if (saveUser) {
        await this.deps.saveMessage(tid, 'user', params.userText);
      }

      const result = await this.deps.streamAgent({
        model: params.model,
        messages: params.gatewayMessages,
        images: params.images,
        signal: controller.signal,
        idempotencyKey: `nari-${params.scope}-${tid}-${runId}`,
        onToolEvent: (ev) => {
          this.patchRun(runId, (prev) => {
            const existing = [...prev.toolEvents];
            const idx = existing.findIndex((t) => t.tool === ev.tool && t.status === 'running');
            if (idx >= 0 && ev.status !== 'running') {
              existing[idx] = ev;
            } else {
              existing.push(ev);
            }
            return { ...prev, toolEvents: existing, updatedAt: Date.now() };
          });
        },
        onDelta: (delta) => {
          this.patchRun(runId, (prev) => ({
            ...prev,
            assistantContent: prev.assistantContent + delta,
            updatedAt: Date.now(),
          }));
        },
      });

      const finalBody = result.content.trim() || summarizeToolEventsFallback(result.toolEvents);
      const servedModel = result.model || params.model;

      this.patchRun(runId, (prev) => ({
        ...prev,
        assistantContent: finalBody,
        servedModel,
        toolEvents: result.toolEvents,
        status: 'completed',
        updatedAt: Date.now(),
        finishedAt: Date.now(),
      }));

      if (tid) {
        await this.deps.saveMessage(tid, 'assistant', finalBody, servedModel).catch(() => {});
      }

      const finalRun = this.runs.get(runId)!;
      this.emitCompletion({ run: finalRun, outcome: 'completed' });
      return finalRun;
    } catch (err) {
      const aborted = err instanceof Error && err.name === 'AbortError';
      if (aborted) {
        const current = this.runs.get(runId);
        const partial = current?.assistantContent ?? '';
        if (partial.trim() && tid) {
          await this.deps.saveMessage(tid, 'assistant', partial, params.model).catch(() => {});
        }
        this.patchRun(runId, (prev) => ({
          ...prev,
          status: 'stopped',
          updatedAt: Date.now(),
          finishedAt: Date.now(),
        }));
        return this.runs.get(runId)!;
      }

      const message = err instanceof Error ? err.message : 'Nari could not answer right now.';
      this.patchRun(runId, (prev) => ({
        ...prev,
        assistantContent: `⚠︎ ${message}`,
        status: 'error',
        errorMessage: message,
        updatedAt: Date.now(),
        finishedAt: Date.now(),
      }));
      const finalRun = this.runs.get(runId)!;
      this.emitCompletion({ run: finalRun, outcome: 'error' });
      return finalRun;
    } finally {
      this.controllers.delete(runId);
    }
  }
}
