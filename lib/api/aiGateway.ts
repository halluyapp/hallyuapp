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
