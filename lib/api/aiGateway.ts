// All Nari AI requests flow through `operator-voice` (Direct Google Gemini default ->
// Coarena automatic fallback) using server-side credentials.
// Error rules (never retried): 401, 402, 413.
// 429 honors `Retry-After`. 5xx and network faults: at most 2 retries.

import { SUPABASE_ANON_KEY, SUPABASE_URL } from '../../constants/keys';
import { createSseParser, deltaFromPayload, summarizeToolEventsFallback } from '../ai/parsers';
import { ensureBackendSessionToken } from './client';

export interface GatewayImageAttachment {
  mimeType: string;
  base64Data: string;
}

export interface GatewayMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

/** Curated modern Google Gemini lineup for Nari & Hallyu Cut Studio. */
export const NARI_MODELS: Array<{ id: string; label: string; blurb: string; vision?: boolean; audio?: boolean }> = [
  { id: 'gemini:gemini-3.1-pro-preview', label: 'Gemini 3.1 Pro', blurb: 'Google Flagship · multimodal video editing director & vision', vision: true, audio: true },
  { id: 'gemini:gemini-3.5-flash-lite', label: 'Gemini 3.5 Flash Lite', blurb: 'Google Direct · fast & sharp · real-time assistant', vision: true, audio: true },
  { id: 'gemini:gemini-4-hydrogen', label: 'Gemini 4 Flash', blurb: 'Google Next-Gen · multimodal high speed generation', vision: true, audio: true },
  { id: 'gemini:gemini-4-carbon', label: 'Gemini 4 Carbon', blurb: 'Google Deep Think · deep creative reasoning & script analysis', vision: true },
  { id: 'gemini:gemini-3.5-transcribe', label: 'Gemini 3.5 Transcribe', blurb: 'Google Audio · speech-to-text auto-captions', audio: true },
];

export const NARI_DEFAULT_MODEL = NARI_MODELS[0].id;

export interface GatewayChatResult {
  content: string;
  model: string;
}

export class GatewayError extends Error {
  readonly status: number;
  readonly code: string | null;

  constructor(status: number, message: string, code: string | null = null) {
    super(message);
    this.name = 'GatewayError';
    this.status = status;
    this.code = code;
  }
}

const NO_RETRY = (status: number) =>
  status === 401 || status === 402 || status === 413;

export interface ChatParams {
  model: string;
  system: string;
  history: GatewayMessage[];
  images?: GatewayImageAttachment[];
  temperature?: number;
  maxTokens?: number;
  signal?: AbortSignal;
  /** Optional specialized execution mode on operator-voice (e.g. 'studio_cut' skips social persona/tools). */
  mode?: 'studio_cut';
  /** Stable per user action (one send); retries reuse it. */
  idempotencyKey?: string;
}

async function resolveGatewayTarget(stream: boolean, params: ChatParams, idempotencyKey: string): Promise<{
  url: string;
  headers: Record<string, string>;
  body: string;
  isEdgeProxy: boolean;
}> {
  if (!SUPABASE_URL || !SUPABASE_ANON_KEY) {
    throw new GatewayError(0, 'AI gateway is not configured on this build.');
  }
  const token = await ensureBackendSessionToken();
  if (!token) {
    throw new GatewayError(401, 'Sign in to chat with Nari.');
  }

  return {
    url: `${SUPABASE_URL}/functions/v1/operator-voice`,
    headers: {
      'Content-Type': 'application/json',
      ...(stream ? { Accept: 'text/event-stream' } : {}),
      apikey: SUPABASE_ANON_KEY,
      Authorization: `Bearer ${token}`,
      'idempotency-key': idempotencyKey,
    },
    body: JSON.stringify({
      action: 'chat',
      model: params.model,
      system: params.system,
      messages: params.history,
      images: params.images ?? [],
      temperature: params.temperature ?? 0.7,
      maxTokens: params.maxTokens ?? (stream ? 2048 : 1024),
      ...(params.mode ? { mode: params.mode } : {}),
      stream,
    }),
    isEdgeProxy: true,
  };
}

export async function gatewayChat(params: ChatParams): Promise<GatewayChatResult> {
  const key = params.idempotencyKey ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  const target = await resolveGatewayTarget(false, params, key);

  let lastError: GatewayError | null = null;

  for (let attempt = 0; attempt < 3; attempt += 1) {
    if (attempt > 0) {
      const retryAfter = lastError?.status === 429 ? Number(lastError.message.match(/retry after (\d+)/i)?.[1] ?? 0) : 0;
      const backoff = retryAfter > 0 && retryAfter <= 30 ? retryAfter * 1000 : 1200 * attempt;
      await new Promise((r) => setTimeout(r, backoff));
    }
    let res: Response;
    try {
      res = await fetch(target.url, {
        method: 'POST',
        headers: target.headers,
        body: target.body,
        signal: params.signal,
      });
    } catch (err) {
      if (params.signal?.aborted) throw err;
      lastError = new GatewayError(0, err instanceof Error ? err.message : 'Network error');
      continue;
    }

    if (res.ok) {
      const json = (await res.json()) as {
        content?: string;
        model?: string;
        choices?: Array<{ message?: { content?: string } }>;
      };
      const content = typeof json.content === 'string' ? json.content : (json.choices?.[0]?.message?.content ?? '');
      return { content, model: json.model || params.model };
    }

    const detail = await res.text().catch(() => '');
    const errObj = errorFromBody(res.status, detail);
    if (NO_RETRY(res.status)) throw errObj;
    lastError = errObj;
    if (res.status < 500 && res.status !== 429) break;
  }

  throw lastError ?? new GatewayError(0, 'AI request failed');
}

export interface TranscribeAudioParams {
  audioBase64: string;
  mimeType: string;
  prompt?: string;
  signal?: AbortSignal;
}

export interface TranscribeAudioResult {
  transcript: string;
  model: string;
}

/** Transcribe audio via `operator-voice` STT route (authenticated user required). */
export async function gatewayTranscribeAudio(params: TranscribeAudioParams): Promise<TranscribeAudioResult> {
  if (!SUPABASE_URL || !SUPABASE_ANON_KEY) {
    throw new GatewayError(0, 'AI gateway is not configured on this build.');
  }
  const token = await ensureBackendSessionToken();
  if (!token) {
    throw new GatewayError(401, 'Sign in to use Auto Captions.');
  }

  const url = `${SUPABASE_URL}/functions/v1/operator-voice`;
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    apikey: SUPABASE_ANON_KEY,
    Authorization: `Bearer ${token}`,
  };
  const body = JSON.stringify({
    action: 'transcribe',
    audio_base64: params.audioBase64,
    mime_type: params.mimeType,
    ...(params.prompt ? { prompt: params.prompt } : {}),
  });

  let lastError: GatewayError | null = null;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    if (attempt > 0) {
      const retryAfter = lastError?.status === 429 ? Number(lastError.message.match(/retry after (\d+)/i)?.[1] ?? 0) : 0;
      const backoff = retryAfter > 0 && retryAfter <= 30 ? retryAfter * 1000 : 1200 * attempt;
      await new Promise((r) => setTimeout(r, backoff));
    }
    let res: Response;
    try {
      res = await fetch(url, { method: 'POST', headers, body, signal: params.signal });
    } catch (err) {
      if (params.signal?.aborted) throw err;
      lastError = new GatewayError(0, err instanceof Error ? err.message : 'Network error');
      continue;
    }

    if (res.ok) {
      const json = (await res.json()) as { transcript?: string; voice_model?: string };
      return {
        transcript: typeof json.transcript === 'string' ? json.transcript : '',
        model: json.voice_model || 'stt',
      };
    }

    const detail = await res.text().catch(() => '');
    const errObj = errorFromBody(res.status, detail);
    if (NO_RETRY(res.status)) throw errObj;
    lastError = errObj;
    if (res.status < 500 && res.status !== 429) break;
  }

  throw lastError ?? new GatewayError(0, 'Speech-to-text request failed');
}

// ─── Streaming ────────────────────────────────────────────────────────────────

interface StreamParams extends ChatParams {
  onDelta: (text: string) => void;
}

export { createSseParser, deltaFromPayload };

function errorFromBody(status: number, detail: string): GatewayError {
  let message = `AI request failed (${status})`;
  let code: string | null = null;
  try {
    const parsed = JSON.parse(detail) as { error?: { message?: string; code?: string } | string };
    if (typeof parsed.error === 'string') message = parsed.error;
    else if (parsed.error?.message) {
      message = parsed.error.message;
      code = parsed.error.code ?? null;
    }
  } catch {
    if (detail) message = detail.slice(0, 200);
  }
  return new GatewayError(status, message, code);
}

type AttemptResult =
  | { ok: true; servedModel?: string }
  | { ok: false; error: GatewayError; started: boolean };

interface StreamTimeouts {
  stallMs?: number;
  maxTotalMs?: number;
}

const DEFAULT_STALL_MS = 45_000;
const DEFAULT_MAX_TOTAL_MS = 180_000;

export { summarizeToolEventsFallback };

function makeTimeoutError(reason: 'stall' | 'total'): GatewayError {
  return new GatewayError(
    408,
    reason === 'stall'
      ? 'Nari stopped receiving updates from the server. Tap Retry to ask again.'
      : 'Nari took too long to finish this request. Tap Retry to ask again.',
    'STREAM_TIMEOUT',
  );
}

function attemptWeb(
  url: string,
  headers: Record<string, string>,
  body: string,
  signal: AbortSignal | undefined,
  emit: (t: string) => void,
  onEvent?: (json: Record<string, unknown>) => void,
  timeouts?: StreamTimeouts,
): Promise<AttemptResult> {
  return (async (): Promise<AttemptResult> => {
    const stallMs = timeouts?.stallMs ?? DEFAULT_STALL_MS;
    const maxTotalMs = timeouts?.maxTotalMs ?? DEFAULT_MAX_TOTAL_MS;
    let started = false;
    const onDelta = (t: string) => {
      started = true;
      emit(t);
    };
    const handleEvent = (json: Record<string, unknown>) => {
      if (json.tool_event) started = true;
      onEvent?.(json);
    };

    const internalCtrl = new AbortController();
    let abortReason: 'external' | 'stall' | 'total' | null = signal?.aborted ? 'external' : null;
    if (abortReason === 'external') internalCtrl.abort();

    let activeReader: ReadableStreamDefaultReader<Uint8Array> | null = null;
    let stallTimer: ReturnType<typeof setTimeout> | null = null;
    let totalTimer: ReturnType<typeof setTimeout> | null = null;

    const triggerAbort = (reason: 'stall' | 'total') => {
      if (abortReason) return;
      abortReason = reason;
      internalCtrl.abort();
      if (activeReader) {
        void activeReader.cancel().catch(() => {});
      }
    };

    const resetStallTimer = () => {
      if (stallTimer) clearTimeout(stallTimer);
      stallTimer = setTimeout(() => triggerAbort('stall'), stallMs);
    };

    const onExternalAbort = () => {
      abortReason = 'external';
      internalCtrl.abort();
      if (activeReader) {
        void activeReader.cancel().catch(() => {});
      }
    };
    signal?.addEventListener('abort', onExternalAbort);
    totalTimer = setTimeout(() => triggerAbort('total'), maxTotalMs);
    resetStallTimer();

    const cleanupTimers = () => {
      if (stallTimer) clearTimeout(stallTimer);
      if (totalTimer) clearTimeout(totalTimer);
      signal?.removeEventListener('abort', onExternalAbort);
    };

    try {
      let res: Response;
      try {
        res = await fetch(url, { method: 'POST', headers, body, signal: internalCtrl.signal });
      } catch (err) {
        if (abortReason === 'external' || signal?.aborted) throw err;
        if (abortReason === 'stall' || abortReason === 'total') {
          return { ok: false, error: makeTimeoutError(abortReason), started };
        }
        return { ok: false, error: new GatewayError(0, err instanceof Error ? err.message : 'Network error'), started };
      }

      resetStallTimer();
      if (!res.ok) {
        const detail = await res.text().catch(() => '');
        return { ok: false, error: errorFromBody(res.status, detail), started };
      }

      const servedModel = res.headers.get('x-nari-served-model') ?? undefined;
      const type = res.headers.get('content-type') ?? '';
      if (!type.includes('event-stream') || !res.body || typeof res.body.getReader !== 'function') {
        const text = await res.text();
        resetStallTimer();
        if (type.includes('event-stream')) {
          const p = createSseParser(onDelta, handleEvent);
          p.push(text);
          p.flush();
        } else {
          const content = deltaFromPayload(text);
          if (content) onDelta(content);
        }
        return { ok: true, servedModel };
      }

      const reader = res.body.getReader();
      activeReader = reader;
      const decoder = new TextDecoder();
      const parser = createSseParser(onDelta, handleEvent);
      try {
        for (;;) {
          const { value, done } = await reader.read();
          if (abortReason === 'external' || signal?.aborted) {
            const abortErr = new Error('Aborted');
            abortErr.name = 'AbortError';
            throw abortErr;
          }
          if (abortReason === 'stall' || abortReason === 'total') {
            return { ok: false, error: makeTimeoutError(abortReason), started };
          }
          if (done) break;
          resetStallTimer();
          parser.push(decoder.decode(value, { stream: true }));
        }
        parser.flush();
      } catch (err) {
        if (abortReason === 'external' || signal?.aborted) throw err;
        if (abortReason === 'stall' || abortReason === 'total') {
          return { ok: false, error: makeTimeoutError(abortReason), started };
        }
        return { ok: false, error: new GatewayError(0, err instanceof Error ? err.message : 'Stream interrupted'), started };
      }
      return { ok: true, servedModel };
    } finally {
      cleanupTimers();
    }
  })();
}

function attemptNative(
  url: string,
  headers: Record<string, string>,
  body: string,
  signal: AbortSignal | undefined,
  emit: (t: string) => void,
  onEvent?: (json: Record<string, unknown>) => void,
  timeouts?: StreamTimeouts,
): Promise<AttemptResult> {
  return new Promise<AttemptResult>((resolve, reject) => {
    const stallMs = timeouts?.stallMs ?? DEFAULT_STALL_MS;
    const maxTotalMs = timeouts?.maxTotalMs ?? DEFAULT_MAX_TOTAL_MS;
    let started = false;
    let abortReason: 'external' | 'stall' | 'total' | null = null;
    const onDelta = (t: string) => {
      started = true;
      emit(t);
    };
    const handleEvent = (json: Record<string, unknown>) => {
      if (json.tool_event) started = true;
      onEvent?.(json);
    };
    const xhr = new XMLHttpRequest();
    const parser = createSseParser(onDelta, handleEvent);
    let seen = 0;
    let isStream: boolean | null = null;
    let stallTimer: ReturnType<typeof setTimeout> | null = null;
    let totalTimer: ReturnType<typeof setTimeout> | null = null;

    const resetStallTimer = () => {
      if (stallTimer) clearTimeout(stallTimer);
      stallTimer = setTimeout(() => {
        abortReason = 'stall';
        xhr.abort();
      }, stallMs);
    };

    const drain = () => {
      resetStallTimer();
      if (xhr.status < 200 || xhr.status >= 300) return;
      if (isStream === null) {
        const type = xhr.getResponseHeader('content-type') ?? '';
        isStream = type.includes('event-stream') || xhr.responseText.trimStart().startsWith('data:');
      }
      if (!isStream) return;
      const text = xhr.responseText ?? '';
      if (text.length > seen) {
        parser.push(text.slice(seen));
        seen = text.length;
      }
    };

    const onAbort = () => {
      abortReason = 'external';
      xhr.abort();
    };
    signal?.addEventListener('abort', onAbort);
    const cleanup = () => {
      if (stallTimer) clearTimeout(stallTimer);
      if (totalTimer) clearTimeout(totalTimer);
      signal?.removeEventListener('abort', onAbort);
    };

    totalTimer = setTimeout(() => {
      abortReason = 'total';
      xhr.abort();
    }, maxTotalMs);
    resetStallTimer();

    xhr.open('POST', url);
    Object.entries(headers).forEach(([k, v]) => xhr.setRequestHeader(k, v));
    xhr.responseType = 'text';
    xhr.onprogress = drain;
    xhr.onreadystatechange = () => {
      if (xhr.readyState >= 2) resetStallTimer();
      if (xhr.readyState === 3) drain();
    };
    xhr.onload = () => {
      cleanup();
      if (xhr.status >= 200 && xhr.status < 300) {
        drain();
        if (isStream) parser.flush();
        else {
          const content = deltaFromPayload(xhr.responseText ?? '');
          if (content) onDelta(content);
        }
        const servedModel = xhr.getResponseHeader('x-nari-served-model') ?? undefined;
        resolve({ ok: true, servedModel });
      } else {
        resolve({ ok: false, error: errorFromBody(xhr.status, xhr.responseText ?? ''), started });
      }
    };
    xhr.onerror = () => {
      cleanup();
      resolve({ ok: false, error: new GatewayError(0, 'Network error'), started });
    };
    xhr.onabort = () => {
      cleanup();
      if (abortReason === 'stall' || abortReason === 'total') {
        resolve({ ok: false, error: makeTimeoutError(abortReason), started });
        return;
      }
      const err = new Error('Aborted');
      err.name = 'AbortError';
      reject(err);
    };
    xhr.send(body);
  });
}

/**
 * Stream a chat completion via the authenticated Edge Function proxy (or direct gateway when configured).
 * Resolves with the full text and actual served model once the stream ends.
 */
export async function gatewayChatStream(params: StreamParams): Promise<GatewayChatResult> {
  const key = params.idempotencyKey ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  const target = await resolveGatewayTarget(true, params, key);

  let full = '';
  const emit = (t: string) => {
    full += t;
    params.onDelta(t);
  };
  const useWeb = typeof window !== 'undefined' && typeof document !== 'undefined' && typeof TextDecoder !== 'undefined';

  let lastError: GatewayError | null = null;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    if (attempt > 0) {
      const retryAfter = lastError?.status === 429 ? Number(lastError.message.match(/retry after (\d+)/i)?.[1] ?? 0) : 0;
      const backoff = retryAfter > 0 && retryAfter <= 30 ? retryAfter * 1000 : 1200 * attempt;
      await new Promise((r) => setTimeout(r, backoff));
      if (params.signal?.aborted) {
        const err = new Error('Aborted');
        err.name = 'AbortError';
        throw err;
      }
    }
    const result = useWeb
      ? await attemptWeb(target.url, target.headers, target.body, params.signal, emit)
      : await attemptNative(target.url, target.headers, target.body, params.signal, emit);
    if (result.ok) return { content: full, model: result.servedModel || params.model };
    lastError = result.error;
    if (result.started || NO_RETRY(result.error.status)) throw result.error;
    if (result.error.status !== 0 && result.error.status < 500 && result.error.status !== 429) break;
  }
  throw lastError ?? new GatewayError(0, 'AI request failed');
}

export interface AgentToolEvent {
  tool: string;
  status: 'running' | 'done' | 'error';
  summary?: string;
  undo_id?: string | null;
}

export interface AgentStreamParams {
  model: string;
  messages: GatewayMessage[];
  images?: GatewayImageAttachment[];
  temperature?: number;
  maxTokens?: number;
  signal?: AbortSignal;
  idempotencyKey?: string;
  onDelta: (text: string) => void;
  onToolEvent?: (event: AgentToolEvent) => void;
}

/**
 * Stream a full-power unified Nari agent turn through `operator-voice` (`action: 'agent_stream'`),
 * receiving real-time tool execution events (research, posting, polls, cleanup, undo) plus answer text.
 */
export async function agentChatStream(
  params: AgentStreamParams,
): Promise<GatewayChatResult & { toolEvents: AgentToolEvent[] }> {
  if (!SUPABASE_URL || !SUPABASE_ANON_KEY) {
    throw new GatewayError(0, 'Backend connection is not configured.');
  }
  const token = await ensureBackendSessionToken();
  if (!token) {
    throw new GatewayError(401, 'Sign in to use the Nari AI Agent.');
  }

  const key = params.idempotencyKey ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  const url = `${SUPABASE_URL}/functions/v1/operator-voice`;
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Accept: 'text/event-stream',
    apikey: SUPABASE_ANON_KEY,
    Authorization: `Bearer ${token}`,
    'idempotency-key': key,
  };
  const body = JSON.stringify({
    action: 'agent_stream',
    model: params.model,
    messages: params.messages,
    images: params.images ?? [],
    temperature: params.temperature,
    maxTokens: params.maxTokens ?? 1800,
    stream: true,
  });

  let full = '';
  const toolEvents: AgentToolEvent[] = [];
  let streamError: GatewayError | null = null;

  const emit = (t: string) => {
    full += t;
    params.onDelta(t);
  };
  const onEvent = (json: Record<string, unknown>) => {
    const rawTool = json.tool_event as AgentToolEvent | undefined;
    if (rawTool && typeof rawTool.tool === 'string') {
      const idx = toolEvents.findIndex((t) => t.tool === rawTool.tool && t.status === 'running');
      if (idx >= 0 && rawTool.status !== 'running') {
        toolEvents[idx] = rawTool;
      } else {
        toolEvents.push(rawTool);
      }
      params.onToolEvent?.(rawTool);
    }
    const errObj = json.error as { message?: string } | string | undefined;
    if (errObj) {
      const msg = typeof errObj === 'string' ? errObj : errObj.message || 'Agent execution failed';
      streamError = new GatewayError(500, msg);
    }
  };

  const useWeb = typeof window !== 'undefined' && typeof document !== 'undefined' && typeof TextDecoder !== 'undefined';
  const timeouts: StreamTimeouts = { stallMs: 45_000, maxTotalMs: 180_000 };
  const result = useWeb
    ? await attemptWeb(url, headers, body, params.signal, emit, onEvent, timeouts)
    : await attemptNative(url, headers, body, params.signal, emit, onEvent, timeouts);

  if (!result.ok) throw result.error;
  if (streamError && !full.trim()) throw streamError;
  if (!full.trim() && toolEvents.some((t) => t.status === 'error') && !toolEvents.some((t) => t.status === 'done')) {
    const firstErr = toolEvents.find((t) => t.status === 'error');
    throw new GatewayError(500, firstErr?.summary || 'Nari could not complete that action.');
  }
  return { content: full, model: result.servedModel || params.model, toolEvents };
}

