// Raw AI providers in-app, through Rork's Vercel AI Gateway proxy.
//
// Base: `${EXPO_PUBLIC_TOOLKIT_URL}/v2/vercel` (OpenAI-compatible paths as on
// ai-gateway.vercel.sh). Bearer: EXPO_PUBLIC_RORK_TOOLKIT_SECRET_KEY — safe to
// hold in the app bundle because Rork injects delegated auth for this project.
//
// Error rules (never retried): 401, 402 INSUFFICIENT_BALANCE, 413
// FUNCTION_PAYLOAD_TOO_LARGE. 429 counts per project: honor `Retry-After`.
// 5xx and network faults: at most 2 retries. One `idempotency-key` per user
// action, made once before the loop.

// Fall back to Rork's hosted toolkit so a missing env in any build pipeline
// (EAS, CI, a stale .env) can never blank the AI endpoint again.
const TOOLKIT_URL = process.env.EXPO_PUBLIC_TOOLKIT_URL || 'https://toolkit.rork.com';
const BASE = `${TOOLKIT_URL}/v2/vercel`;
const API_KEY = process.env.EXPO_PUBLIC_RORK_TOOLKIT_SECRET_KEY ?? '';

export interface GatewayMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

/** Curated raw-provider line-up for Nari Chat (ids verified in the live catalog). */
export const NARI_MODELS: Array<{ id: string; label: string; blurb: string }> = [
  { id: 'anthropic/claude-haiku-4.5', label: 'Claude Haiku 4.5', blurb: 'Fast & sharp · default' },
  { id: 'anthropic/claude-sonnet-5.5', label: 'Claude Sonnet 5.5', blurb: 'Deepest quality · 1M context' },
  { id: 'openai/gpt-5', label: 'GPT-5', blurb: 'OpenAI flagship' },
  { id: 'openai/gpt-5-mini', label: 'GPT-5 mini', blurb: 'OpenAI · quick' },
  { id: 'google/gemini-3.8-flash', label: 'Gemini 3.8 Flash', blurb: 'Google · quick' },
  { id: 'google/gemini-3.1-pro-preview', label: 'Gemini 3.1 Pro', blurb: 'Google · deep' },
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

interface ChatParams {
  model: string;
  system: string;
  history: GatewayMessage[];
  temperature?: number;
  maxTokens?: number;
  signal?: AbortSignal;
  /** Stable per user action (one send); retries reuse it so billing stays single. */
  idempotencyKey?: string;
}

export async function gatewayChat(params: ChatParams): Promise<GatewayChatResult> {
  if (!BASE || !API_KEY) {
    throw new GatewayError(0, 'AI gateway is not configured on this build.');
  }

  const body = {
    model: params.model,
    max_tokens: params.maxTokens ?? 1024,
    temperature: params.temperature ?? 0.7,
    messages: [{ role: 'system', content: params.system }, ...params.history],
  };
  const key = params.idempotencyKey ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`;

  let lastError: GatewayError | null = null;

  for (let attempt = 0; attempt < 3; attempt += 1) {
    if (attempt > 0) {
      const retryAfter = lastError?.status === 429 ? Number(lastError.message.match(/retry after (\d+)/i)?.[1] ?? 0) : 0;
      const backoff = retryAfter > 0 && retryAfter <= 30 ? retryAfter * 1000 : 1200 * attempt;
      await new Promise((r) => setTimeout(r, backoff));
    }
    let res: Response;
    try {
      res = await fetch(`${BASE}/v1/chat/completions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${API_KEY}`,
          'idempotency-key': key,
        },
        body: JSON.stringify(body),
        signal: params.signal,
      });
    } catch (err) {
      if (params.signal?.aborted) throw err;
      lastError = new GatewayError(0, err instanceof Error ? err.message : 'Network error');
      continue;
    }

    if (res.ok) {
      const json = (await res.json()) as {
        choices?: Array<{ message?: { content?: string } }>;
      };
      const content = json.choices?.[0]?.message?.content ?? '';
      return { content, model: params.model };
    }

    const detail = await res.text().catch(() => '');
    let message = `AI request failed (${res.status})`;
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

    if (NO_RETRY(res.status)) throw new GatewayError(res.status, message, code);
    lastError = new GatewayError(res.status, message, code);
    if (res.status < 500 && res.status !== 429) break;
  }

  throw lastError ?? new GatewayError(0, 'AI request failed');
}

// ─── Streaming ────────────────────────────────────────────────────────────────
//
// Same endpoint and auth as `gatewayChat`, with `stream: true` (OpenAI-compatible SSE). Tokens are
// handed to `onDelta` as they arrive. Web reads the fetch body stream; native (React Native's fetch
// has no body stream) uses XMLHttpRequest progress events, which deliver the growing response text.
// If the gateway answers with plain JSON instead of an event stream, the whole answer is emitted
// once, so callers never need a separate non-streaming path. Retries follow the same rules as
// `gatewayChat`, but only before the first token arrives — a half-streamed answer is never replayed.

interface StreamParams extends ChatParams {
  onDelta: (text: string) => void;
}

/** Pull `choices[0].delta.content` (or a full `message.content`) out of one SSE data payload. */
function deltaFromPayload(payload: string): string {
  try {
    const json = JSON.parse(payload) as {
      choices?: { delta?: { content?: string | null }; message?: { content?: string | null } }[];
    };
    const choice = json.choices?.[0];
    return choice?.delta?.content ?? choice?.message?.content ?? '';
  } catch {
    return '';
  }
}

/** Incremental SSE line parser: feed it raw text chunks, it returns the decoded deltas. */
function createSseParser(onDelta: (t: string) => void) {
  let buffer = '';
  let done = false;
  return {
    push(chunk: string) {
      if (done) return;
      buffer += chunk;
      let nl = buffer.indexOf('\n');
      while (nl !== -1) {
        const line = buffer.slice(0, nl).replace(/\r$/, '');
        buffer = buffer.slice(nl + 1);
        if (line.startsWith('data:')) {
          const data = line.slice(5).trim();
          if (data === '[DONE]') {
            done = true;
            return;
          }
          const text = deltaFromPayload(data);
          if (text) onDelta(text);
        }
        nl = buffer.indexOf('\n');
      }
    },
    flush() {
      if (!done && buffer.startsWith('data:')) {
        const data = buffer.slice(5).trim();
        if (data && data !== '[DONE]') {
          const text = deltaFromPayload(data);
          if (text) onDelta(text);
        }
      }
      buffer = '';
    },
  };
}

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

type AttemptResult = { ok: true } | { ok: false; error: GatewayError; started: boolean };

function attemptWeb(url: string, headers: Record<string, string>, body: string, signal: AbortSignal | undefined, emit: (t: string) => void): Promise<AttemptResult> {
  return (async (): Promise<AttemptResult> => {
    let started = false;
    const onDelta = (t: string) => {
      started = true;
      emit(t);
    };
    let res: Response;
    try {
      res = await fetch(url, { method: 'POST', headers, body, signal });
    } catch (err) {
      if (signal?.aborted) throw err;
      return { ok: false, error: new GatewayError(0, err instanceof Error ? err.message : 'Network error'), started };
    }
    if (!res.ok) {
      const detail = await res.text().catch(() => '');
      return { ok: false, error: errorFromBody(res.status, detail), started };
    }
    const type = res.headers.get('content-type') ?? '';
    if (!type.includes('event-stream') || !res.body || typeof res.body.getReader !== 'function') {
      const text = await res.text();
      if (type.includes('event-stream')) {
        const p = createSseParser(onDelta);
        p.push(text);
        p.flush();
      } else {
        const content = deltaFromPayload(text);
        if (content) onDelta(content);
      }
      return { ok: true };
    }
    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    const parser = createSseParser(onDelta);
    try {
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        parser.push(decoder.decode(value, { stream: true }));
      }
      parser.flush();
    } catch (err) {
      if (signal?.aborted) throw err;
      return { ok: false, error: new GatewayError(0, err instanceof Error ? err.message : 'Stream interrupted'), started };
    }
    return { ok: true };
  })();
}

function attemptNative(url: string, headers: Record<string, string>, body: string, signal: AbortSignal | undefined, emit: (t: string) => void): Promise<AttemptResult> {
  return new Promise<AttemptResult>((resolve, reject) => {
    let started = false;
    const onDelta = (t: string) => {
      started = true;
      emit(t);
    };
    const xhr = new XMLHttpRequest();
    const parser = createSseParser(onDelta);
    let seen = 0;
    let isStream: boolean | null = null;

    const drain = () => {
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

    const onAbort = () => xhr.abort();
    signal?.addEventListener('abort', onAbort);
    const cleanup = () => signal?.removeEventListener('abort', onAbort);

    xhr.open('POST', url);
    Object.entries(headers).forEach(([k, v]) => xhr.setRequestHeader(k, v));
    xhr.responseType = 'text';
    // Setting onprogress turns on React Native's incremental response events.
    xhr.onprogress = drain;
    xhr.onreadystatechange = () => {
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
        resolve({ ok: true });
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
      const err = new Error('Aborted');
      err.name = 'AbortError';
      reject(err);
    };
    xhr.send(body);
  });
}

/**
 * Stream a chat completion. Resolves with the full text once the stream ends; rejects with an
 * `AbortError` when `signal` aborts (the caller keeps whatever `onDelta` already delivered).
 */
export async function gatewayChatStream(params: StreamParams): Promise<GatewayChatResult> {
  if (!BASE || !API_KEY) {
    throw new GatewayError(0, 'AI gateway is not configured on this build.');
  }
  const url = `${BASE}/v1/chat/completions`;
  const body = JSON.stringify({
    model: params.model,
    max_tokens: params.maxTokens ?? 2048,
    temperature: params.temperature ?? 0.7,
    stream: true,
    messages: [{ role: 'system', content: params.system }, ...params.history],
  });
  const key = params.idempotencyKey ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    Accept: 'text/event-stream',
    Authorization: `Bearer ${API_KEY}`,
    'idempotency-key': key,
  };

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
      ? await attemptWeb(url, headers, body, params.signal, emit)
      : await attemptNative(url, headers, body, params.signal, emit);
    if (result.ok) return { content: full, model: params.model };
    lastError = result.error;
    // Never replay once tokens reached the screen, and never retry the hard failures.
    if (result.started || NO_RETRY(result.error.status)) throw result.error;
    if (result.error.status !== 0 && result.error.status < 500 && result.error.status !== 429) break;
  }
  throw lastError ?? new GatewayError(0, 'AI request failed');
}

