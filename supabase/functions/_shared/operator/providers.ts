// Multi-Provider Adapter Layer for Hallyu AI 2.0.
//
// Isolated credentials & credit pools across Coarena, APINEX, Google Gemini (Direct),
// and optional OpenAI / DeepSeek endpoints. `callProvider` calls strictly one provider with
// zero hidden retries/fallback. Policy-governed failover happens only through `callWithRouting`
// when explicitly permitted by `operator_policy.providers.allow_fallback` and always emits
// transparent routing telemetry (`requested`, `served`, `fallbackUsed`, `substitutionReason`).

import {
  isValidProviderId,
  redactSecrets,
  type ProviderId,
  type RoutingDecision,
} from './contracts.ts';

export type { ProviderId };

export interface ToolCall {
  id: string;
  type: 'function';
  function: { name: string; arguments: string };
}

export interface AttachmentPart {
  mimeType: string;
  base64Data: string;
  label?: string;
}

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant' | 'tool';
  content: string | null;
  name?: string;
  tool_call_id?: string;
  tool_calls?: ToolCall[];
  attachments?: AttachmentPart[];
}

export interface ToolSchema {
  type: 'function';
  function: { name: string; description: string; parameters: Record<string, unknown> };
}

export interface ChatRequest {
  provider: ProviderId;
  model: string;
  messages: ChatMessage[];
  tools?: ToolSchema[];
  temperature?: number;
  maxTokens?: number;
  timeoutMs?: number;
}

export interface ChatUsage {
  input: number;
  output: number;
  total: number;
}

export interface ChatResult {
  provider: ProviderId;
  model: string;
  content: string;
  toolCalls: ToolCall[];
  usage: ChatUsage;
  latencyMs: number;
  httpStatus: number;
  finishReason: string;
  requestId?: string | null;
}

export class ProviderError extends Error {
  readonly provider: ProviderId;
  readonly status: number;
  readonly code: string;
  readonly retryable: boolean;

  constructor(provider: ProviderId, message: string, status: number, code: string, retryable: boolean) {
    super(redactSecrets(message));
    this.name = 'ProviderError';
    this.provider = provider;
    this.status = status;
    this.code = code;
    this.retryable = retryable;
  }
}

interface ProviderRuntime {
  id: ProviderId;
  baseUrl: string;
  apiKeyEnv: string;
  protocol: 'openai_compatible';
}

/**
 * One runtime for everything: Rork's own AI cloud (OpenAI-compatible gateway).
 * The key is Rork's project key — never a third-party credential stored in the DB.
 */
const TOOLKIT_BASE = (Deno.env.get('TOOLKIT_URL') ?? Deno.env.get('EXPO_PUBLIC_TOOLKIT_URL') ?? 'https://toolkit.rork.com').replace(/\/+$/, '');

const PROVIDERS: Record<ProviderId, ProviderRuntime> = {
  rork: { id: 'rork', baseUrl: `${TOOLKIT_BASE}/v2/vercel/v1`, apiKeyEnv: 'EXPO_PUBLIC_RORK_TOOLKIT_SECRET_KEY', protocol: 'openai_compatible' },
};

export function isProviderId(value: unknown): value is ProviderId {
  return isValidProviderId(value);
}

async function vaultCredential(provider: ProviderId): Promise<string | null> {
  const url = (Deno.env.get('SUPABASE_URL') ?? '').trim();
  const serviceKey = (Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '').trim();
  if (!url || !serviceKey) return null;
  try {
    const response = await fetch(`${url}/rest/v1/rpc/operator_provider_secret`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        apikey: serviceKey,
        Authorization: `Bearer ${serviceKey}`,
      },
      body: JSON.stringify({ p_provider: provider }),
    });
    if (!response.ok) return null;
    const value = (await response.json()) as unknown;
    return typeof value === 'string' && value.trim() ? value.trim() : null;
  } catch {
    return null;
  }
}

export async function providerCredential(provider: ProviderId): Promise<string> {
  const runtime = PROVIDERS[provider];
  const envKey = (Deno.env.get(runtime.apiKeyEnv) ?? '').trim();
  if (envKey) return envKey;
  const vaultKey = await vaultCredential(provider);
  if (vaultKey) return vaultKey;
  throw new ProviderError(provider, `${runtime.apiKeyEnv} is not configured`, 0, 'missing_credential', false);
}

function classifyStatus(status: number, body: string): { code: string; retryable: boolean } {
  const looksLikeHtml = /^\s*</.test(body);
  if (status === 401) return { code: 'auth_error', retryable: false };
  if (status === 403) {
    return looksLikeHtml ? { code: 'provider_blocked', retryable: true } : { code: 'auth_error', retryable: false };
  }
  if (status === 402) return { code: 'billing_error', retryable: false };
  if (status === 429) return { code: 'rate_limited', retryable: true };
  if (status === 408 || status === 504) return { code: 'timeout', retryable: true };
  if (status >= 500) return { code: 'provider_unavailable', retryable: true };
  if (status >= 400) return { code: 'bad_request', retryable: false };
  return { code: 'unknown', retryable: false };
}

function toOpenAiMessages(messages: ChatMessage[]): Array<Record<string, unknown>> {
  return messages.map((m) => {
    if (m.role === 'user' && m.attachments && m.attachments.length > 0) {
      const parts: Array<Record<string, unknown>> = [];
      if (m.content) parts.push({ type: 'text', text: m.content });
      for (const att of m.attachments) {
        if (att.mimeType.startsWith('image/')) {
          parts.push({ type: 'image_url', image_url: { url: `data:${att.mimeType};base64,${att.base64Data}` } });
        }
      }
      return { role: 'user', content: parts };
    }
    return {
      role: m.role,
      content: m.content,
      ...(m.name ? { name: m.name } : {}),
      ...(m.tool_call_id ? { tool_call_id: m.tool_call_id } : {}),
      ...(m.tool_calls ? { tool_calls: m.tool_calls } : {}),
    };
  });
}

/**
 * Call exactly one provider (`request.provider`). Never executes a silent cross-provider fallback.
 */
export async function callProvider(request: ChatRequest): Promise<ChatResult> {
  if (!isProviderId(request.provider)) {
    throw new ProviderError('rork', `unknown provider: ${String(request.provider)}`, 0, 'unknown_provider', false);
  }
  const runtime = PROVIDERS[request.provider];
  const apiKey = await providerCredential(request.provider);

  const timeoutMs = Math.min(Math.max(request.timeoutMs ?? 45_000, 5_000), 120_000);
  const body: Record<string, unknown> = {
    model: request.model,
    messages: toOpenAiMessages(request.messages),
    temperature: request.temperature ?? 0.6,
    max_tokens: request.maxTokens ?? 1_600,
    stream: false,
  };
  if (request.tools && request.tools.length > 0) {
    body.tools = request.tools;
    body.tool_choice = 'auto';
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const startedAt = Date.now();
  let response: Response;
  try {
    response = await fetch(`${runtime.baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${apiKey}`,
        'x-application-name': 'hallyu-operator',
      },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
  } catch (error) {
    clearTimeout(timer);
    const aborted = error instanceof Error && error.name === 'AbortError';
    throw new ProviderError(
      request.provider,
      aborted ? `request timed out after ${timeoutMs}ms` : `network error: ${(error as Error).message}`,
      0,
      aborted ? 'timeout' : 'network_error',
      true,
    );
  }
  clearTimeout(timer);
  const latencyMs = Date.now() - startedAt;

  const text = await response.text().catch(() => '');
  if (!response.ok) {
    const { code, retryable } = classifyStatus(response.status, text);
    throw new ProviderError(
      request.provider,
      `${request.provider} HTTP ${response.status}: ${text.slice(0, 400)}`,
      response.status,
      code,
      retryable,
    );
  }

  let payload: Record<string, unknown>;
  try {
    payload = JSON.parse(text) as Record<string, unknown>;
  } catch {
    throw new ProviderError(request.provider, `${request.provider} returned non-JSON`, response.status, 'bad_response', true);
  }

  const choices = Array.isArray(payload.choices) ? (payload.choices as Array<Record<string, unknown>>) : [];
  const first = choices[0] ?? {};
  const message = (first.message ?? {}) as Record<string, unknown>;
  const rawToolCalls = Array.isArray(message.tool_calls) ? (message.tool_calls as ToolCall[]) : [];
  const usageRaw = (payload.usage ?? {}) as Record<string, number>;
  const input = Number(usageRaw.prompt_tokens ?? 0) || 0;
  const output = Number(usageRaw.completion_tokens ?? 0) || 0;

  return {
    provider: request.provider,
    model: String(payload.model ?? request.model),
    content: typeof message.content === 'string' ? message.content : '',
    toolCalls: rawToolCalls.filter((call) => call && call.type === 'function' && call.function?.name),
    usage: { input, output, total: Number(usageRaw.total_tokens ?? input + output) || input + output },
    latencyMs,
    httpStatus: response.status,
    finishReason: String(first.finish_reason ?? 'stop'),
    requestId: typeof payload.id === 'string' ? payload.id : response.headers.get('x-request-id'),
  };
}

/**
 * Policy-governed, observable provider call: attempts the resolved target provider, and ONLY
 * executes a failover target if `allowFailover` is true and a distinct secondary route is supplied.
 */
export async function callWithRouting(
  baseRequest: Omit<ChatRequest, 'provider' | 'model'>,
  decision: RoutingDecision,
  allowFailover: boolean,
  failoverTarget?: { provider: ProviderId; model: string } | null,
): Promise<{
  result: ChatResult;
  requestedProvider: ProviderId;
  requestedModel: string;
  servedProvider: ProviderId;
  servedModel: string;
  fallbackUsed: boolean;
  substitutionReason: string | null;
}> {
  try {
    const result = await callProvider({
      ...baseRequest,
      provider: decision.servedProvider,
      model: decision.servedModel,
    });
    const substituted = result.model !== decision.requestedModel || decision.modelSubstituted;
    return {
      result,
      requestedProvider: decision.requestedProvider,
      requestedModel: decision.requestedModel,
      servedProvider: result.provider,
      servedModel: result.model,
      fallbackUsed: decision.fallbackUsed,
      substitutionReason: substituted
        ? decision.substitutionReason ?? `upstream_model_${result.model}`
        : null,
    };
  } catch (primaryErr) {
    if (
      !allowFailover ||
      !failoverTarget ||
      (failoverTarget.provider === decision.servedProvider && failoverTarget.model === decision.servedModel)
    ) {
      throw primaryErr;
    }
    const secondary = await callProvider({
      ...baseRequest,
      provider: failoverTarget.provider,
      model: failoverTarget.model,
    });
    const errCode = primaryErr instanceof ProviderError ? primaryErr.code : 'primary_failed';
    return {
      result: secondary,
      requestedProvider: decision.requestedProvider,
      requestedModel: decision.requestedModel,
      servedProvider: secondary.provider,
      servedModel: secondary.model,
      fallbackUsed: true,
      substitutionReason: `failover_after_${decision.servedProvider}_${errCode}`,
    };
  }
}

/**
 * Reachability probe used by the health monitor & Control Centre Probe button.
 */
export async function probeProvider(
  provider: ProviderId,
  model: string,
): Promise<{ ok: boolean; status: number; detail: string; latencyMs: number }> {
  const runtime = PROVIDERS[provider];
  const startedAt = Date.now();
  try {
    const apiKey = await providerCredential(provider);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15_000);
    let response: Response;
    try {
      response = await fetch(`${runtime.baseUrl}/models`, {
        method: 'GET',
        headers: { Authorization: `Bearer ${apiKey}` },
        signal: controller.signal,
      });
    } finally {
      clearTimeout(timer);
    }
    const latencyMs = Date.now() - startedAt;
    if (response.ok) return { ok: true, status: response.status, detail: `verified (${model})`, latencyMs };
    const text = (await response.text().catch(() => '')).slice(0, 160);
    return { ok: false, status: response.status, detail: redactSecrets(text) || `HTTP ${response.status}`, latencyMs };
  } catch (error) {
    const latencyMs = Date.now() - startedAt;
    if (error instanceof ProviderError) {
      return { ok: false, status: error.status, detail: `${error.code}: ${error.message.slice(0, 160)}`, latencyMs };
    }
    return { ok: false, status: 0, detail: redactSecrets((error as Error).message.slice(0, 160)), latencyMs };
  }
}
