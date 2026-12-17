// Pluggable Multi-Provider Adapter Layer for Hallyu AI.
//
// Supports Rork AI Cloud (`rork`), Direct Google Gemini (`gemini` — non-paid-gated models
// via Vault/GEMINI_API_KEY), and arbitrary admin-registered OpenAI-compatible adapters
// (`openai_compatible` with HTTPS + SSRF-guarded base URLs and Vault secrets).
// Handles chat/reasoning/tools/vision, audio STT, speech TTS, and image generation cleanly.

import {
  isSafeProviderBaseUrl,
  isValidProviderId,
  redactSecrets,
  type AdapterKind,
  type ProviderId,
  type RoutingDecision,
} from './contracts.ts';
import { asArray, restSelect } from './rest.ts';

export type { ProviderId, AdapterKind };

export interface ToolCall {
  id: string;
  type: 'function';
  function: { name: string; arguments: string };
  /** Gemini 3 thought signature; must be echoed back with the functionCall part on the next turn. */
  thought_signature?: string;
}

// Google's documented placeholder for function calls whose real signature is unavailable
// (e.g. history produced by another provider or restored from storage).
const GEMINI_SIGNATURE_PLACEHOLDER = 'skip_thought_signature_validator';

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
  responseFormat?: 'json' | 'text';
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

export interface ProviderRuntime {
  id: ProviderId;
  providerType: AdapterKind;
  baseUrl: string;
  customHeaders: Record<string, string>;
  capabilities: Record<string, boolean>;
  enabled: boolean;
}

const PAID_ONLY_GEMINI_MODELS = new Set([
  'gemini-4-neon',
  'gemini-4-carbon',
  'gemini-4-argon',
  'gemini-3-pro-image',
  'gemini-nano-banana-3',
  'gemini-3.1-flash-lite-image',
  'gemini-omni-1.2-flash',
  'genie-4',
  'lyria-3-pro',
  'lyria-3-clip',
]);

const TOOLKIT_BASE = (Deno.env.get('TOOLKIT_URL') ?? Deno.env.get('EXPO_PUBLIC_TOOLKIT_URL') ?? 'https://toolkit.rork.com').replace(/\/+$/, '');
const GEMINI_DEFAULT_BASE = 'https://generativelanguage.googleapis.com/v1beta';

const STATIC_FALLBACKS: Record<string, ProviderRuntime> = {
  rork: {
    id: 'rork',
    providerType: 'rork',
    baseUrl: `${TOOLKIT_BASE}/v2/vercel/v1`,
    customHeaders: {},
    capabilities: { chat: true, tools: true, vision: true, audio: true, stt: true, tts: true, image_generation: true },
    enabled: true,
  },
  gemini: {
    id: 'gemini',
    providerType: 'gemini',
    baseUrl: GEMINI_DEFAULT_BASE,
    customHeaders: {},
    capabilities: { chat: true, tools: true, vision: true, audio: true, stt: true, tts: true, image_generation: false },
    enabled: true,
  },
};

let runtimeCache: { loadedAt: number; map: Map<string, ProviderRuntime> } | null = null;
const CACHE_TTL_MS = 15_000;

export function clearProviderCache(): void {
  runtimeCache = null;
}

export function isProviderId(value: unknown): value is ProviderId {
  return isValidProviderId(value);
}

function sanitizeCustomHeaders(raw: unknown): Record<string, string> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const blocked = new Set(['host', 'content-length', 'authorization', 'x-goog-api-key', 'cookie', 'connection']);
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    const key = k.trim();
    if (!key || blocked.has(key.toLowerCase())) continue;
    if (typeof v === 'string' && v.trim()) {
      out[key] = v.trim().slice(0, 500);
    }
  }
  return out;
}

export async function loadProviderRuntime(provider: ProviderId, forceRefresh = false): Promise<ProviderRuntime> {
  const slug = provider.trim().toLowerCase();
  const now = Date.now();
  if (!forceRefresh && runtimeCache && now - runtimeCache.loadedAt < CACHE_TTL_MS) {
    const cached = runtimeCache.map.get(slug);
    if (cached) return cached;
  }

  const res = await restSelect(
    'operator_provider',
    'select=provider,provider_type,base_url,custom_headers,capabilities,enabled',
  );
  if (res.ok && Array.isArray(res.data)) {
    const map = new Map<string, ProviderRuntime>();
    for (const row of asArray<Record<string, unknown>>(res.data)) {
      const id = String(row.provider ?? '').trim().toLowerCase();
      if (!id) continue;
      const pTypeRaw = String(row.provider_type ?? (id === 'gemini' ? 'gemini' : id === 'rork' ? 'rork' : 'openai_compatible'));
      const providerType: AdapterKind =
        pTypeRaw === 'gemini' ? 'gemini' : pTypeRaw === 'rork' ? 'rork' : 'openai_compatible';
      const defaultBase =
        providerType === 'gemini'
          ? GEMINI_DEFAULT_BASE
          : providerType === 'rork'
            ? `${TOOLKIT_BASE}/v2/vercel/v1`
            : '';
      const rawUrl = String(row.base_url ?? defaultBase).trim().replace(/\/+$/, '');
      const capsObj = row.capabilities && typeof row.capabilities === 'object' && !Array.isArray(row.capabilities)
        ? (row.capabilities as Record<string, boolean>)
        : {};
      map.set(id, {
        id,
        providerType,
        baseUrl: rawUrl || defaultBase,
        customHeaders: sanitizeCustomHeaders(row.custom_headers),
        capabilities: capsObj,
        enabled: row.enabled !== false,
      });
    }
    runtimeCache = { loadedAt: now, map };
    const found = map.get(slug);
    if (found) return found;
  }

  if (STATIC_FALLBACKS[slug]) return STATIC_FALLBACKS[slug];
  throw new ProviderError(slug, `unknown provider: ${slug}`, 0, 'unknown_provider', false);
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
  const slug = provider.trim().toLowerCase();
  const vaultKey = await vaultCredential(slug);
  if (vaultKey) return vaultKey;

  if (slug === 'rork') {
    const envKey = (Deno.env.get('EXPO_PUBLIC_RORK_TOOLKIT_SECRET_KEY') ?? '').trim();
    if (envKey) return envKey;
  }
  if (slug === 'gemini') {
    const envKey = (Deno.env.get('GEMINI_API_KEY') ?? '').trim();
    if (envKey) return envKey;
  }
  const dynamicEnv = `${slug.replace(/[^a-z0-9]+/gi, '_').toUpperCase()}_API_KEY`;
  const customEnv = (Deno.env.get(dynamicEnv) ?? '').trim();
  if (customEnv) return customEnv;

  throw new ProviderError(slug, `No API key configured for provider "${slug}"`, 0, 'missing_credential', false);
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
      ...(m.tool_calls ? { tool_calls: m.tool_calls.map(({ thought_signature: _sig, ...tc }) => tc) } : {}),
    };
  });
}

function stripUnsupportedJsonSchemaKeys(schema: unknown): unknown {
  if (Array.isArray(schema)) return schema.map(stripUnsupportedJsonSchemaKeys);
  if (!schema || typeof schema !== 'object') return schema;
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(schema as Record<string, unknown>)) {
    if (k === '$schema' || k === 'additionalProperties') continue;
    out[k] = stripUnsupportedJsonSchemaKeys(v);
  }
  return out;
}

export function cleanAssistantContent(rawContent: unknown, reasoningFallback?: unknown): string {
  const strip = (value: string) =>
    value
      .replace(/<think>[\s\S]*?<\/think>/gi, '')
      .replace(/<think>[\s\S]*$/gi, '')
      .trim();

  const primary = typeof rawContent === 'string' ? strip(rawContent) : '';
  if (primary) return primary;
  const fallback = typeof reasoningFallback === 'string' ? strip(reasoningFallback) : '';
  return fallback;
}

function stripMessageAttachmentsForTextFallback(messages: ChatMessage[]): ChatMessage[] {
  let strippedAny = false;
  const mapped = messages.map((m) => {
    if (m.attachments && m.attachments.length > 0) {
      strippedAny = true;
      const baseText = m.content ?? '';
      const note = `[${m.attachments.length} visual attachment(s) omitted for text failover]`;
      return {
        ...m,
        attachments: undefined,
        content: baseText ? `${baseText}\n\n${note}` : note,
      };
    }
    return m;
  });
  return strippedAny ? mapped : messages;
}

function safeJsonArgs(raw: string | undefined): Record<string, unknown> {
  if (!raw) return {};
  try {
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? (parsed as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
}

async function callGeminiProvider(
  runtime: ProviderRuntime,
  request: ChatRequest,
  apiKey: string,
): Promise<ChatResult> {
  if (PAID_ONLY_GEMINI_MODELS.has(request.model)) {
    throw new ProviderError(
      runtime.id,
      `Model "${request.model}" requires a paid Gemini API key, which is disabled.`,
      403,
      'paid_model_disabled',
      false,
    );
  }

  const base = runtime.baseUrl.replace(/\/+$/, '').replace(/\/v1beta\/v1beta$/, '/v1beta');
  const safeBase = isSafeProviderBaseUrl(base);
  if (!safeBase.ok) {
    throw new ProviderError(runtime.id, `Unsafe provider base URL: ${safeBase.reason}`, 0, 'invalid_base_url', false);
  }

  const systemParts: Array<{ text: string }> = [];
  const contents: Array<Record<string, unknown>> = [];
  const callIdToName = new Map<string, string>();

  for (const m of request.messages) {
    if (m.role === 'system') {
      if (m.content) systemParts.push({ text: m.content });
      continue;
    }
    if (m.role === 'assistant') {
      const parts: Array<Record<string, unknown>> = [];
      if (m.content) parts.push({ text: m.content });
      for (const tc of m.tool_calls ?? []) {
        callIdToName.set(tc.id, tc.function.name);
        parts.push({
          functionCall: {
            name: tc.function.name,
            args: safeJsonArgs(tc.function.arguments),
          },
          thoughtSignature: tc.thought_signature || GEMINI_SIGNATURE_PLACEHOLDER,
        });
      }
      if (parts.length > 0) contents.push({ role: 'model', parts });
      continue;
    }
    if (m.role === 'tool') {
      const fnName = m.name || (m.tool_call_id ? callIdToName.get(m.tool_call_id) : '') || 'tool';
      let parsedResp: unknown = { result: m.content ?? '' };
      try {
        if (m.content) parsedResp = JSON.parse(m.content);
      } catch {
        parsedResp = { result: m.content ?? '' };
      }
      contents.push({
        role: 'user',
        parts: [{ functionResponse: { name: fnName, response: { output: parsedResp } } }],
      });
      continue;
    }

    const parts: Array<Record<string, unknown>> = [];
    if (m.content) parts.push({ text: m.content });
    for (const att of m.attachments ?? []) {
      parts.push({ inlineData: { mimeType: att.mimeType, data: att.base64Data } });
    }
    if (parts.length > 0) contents.push({ role: 'user', parts });
  }

  const isGemini4 = /^gemini-4/i.test(request.model);
  const generationConfig: Record<string, unknown> = {
    maxOutputTokens: request.maxTokens ?? 1_600,
  };
  if (request.responseFormat === 'json' && (!request.tools || request.tools.length === 0)) {
    generationConfig.responseMimeType = 'application/json';
  }
  if (!isGemini4 && typeof request.temperature === 'number') {
    generationConfig.temperature = request.temperature;
  }

  const body: Record<string, unknown> = {
    contents,
    generationConfig,
  };
  if (systemParts.length > 0) {
    body.systemInstruction = { parts: systemParts };
  }
  if (request.tools && request.tools.length > 0) {
    body.tools = [
      {
        functionDeclarations: request.tools.map((t) => ({
          name: t.function.name,
          description: t.function.description,
          parameters: stripUnsupportedJsonSchemaKeys(t.function.parameters),
        })),
      },
    ];
  }

  const timeoutMs = Math.min(Math.max(request.timeoutMs ?? 45_000, 5_000), 120_000);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const startedAt = Date.now();
  let response: Response;
  try {
    const endpoint = `${base}/models/${encodeURIComponent(request.model)}:generateContent`;
    response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey,
        'User-Agent': 'aistudio-build',
        ...runtime.customHeaders,
      },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
  } catch (error) {
    clearTimeout(timer);
    const aborted = error instanceof Error && error.name === 'AbortError';
    throw new ProviderError(
      runtime.id,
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
      runtime.id,
      `${runtime.id} HTTP ${response.status}: ${text.slice(0, 400)}`,
      response.status,
      code,
      retryable,
    );
  }

  let payload: Record<string, unknown>;
  try {
    payload = JSON.parse(text) as Record<string, unknown>;
  } catch {
    throw new ProviderError(runtime.id, `${runtime.id} returned non-JSON`, response.status, 'bad_response', true);
  }

  const candidates = Array.isArray(payload.candidates) ? (payload.candidates as Array<Record<string, unknown>>) : [];
  const first = candidates[0] ?? {};
  const contentObj = (first.content ?? {}) as Record<string, unknown>;
  const parts = Array.isArray(contentObj.parts) ? (contentObj.parts as Array<Record<string, unknown>>) : [];

  const textChunks: string[] = [];
  const toolCalls: ToolCall[] = [];
  for (let idx = 0; idx < parts.length; idx += 1) {
    const p = parts[idx];
    if (p.thought === true) continue;
    if (typeof p.text === 'string' && p.text) {
      textChunks.push(p.text);
    }
    if (p.functionCall && typeof p.functionCall === 'object') {
      const fc = p.functionCall as Record<string, unknown>;
      const fnName = String(fc.name ?? '').trim();
      if (fnName) {
        toolCalls.push({
          id: `gemini_call_${Date.now()}_${idx}`,
          type: 'function',
          function: {
            name: fnName,
            arguments: JSON.stringify(fc.args ?? {}),
          },
          ...(typeof p.thoughtSignature === 'string' && p.thoughtSignature
            ? { thought_signature: p.thoughtSignature }
            : {}),
        });
      }
    }
  }

  const usageMeta = (payload.usageMetadata ?? {}) as Record<string, number>;
  const input = Number(usageMeta.promptTokenCount ?? 0) || 0;
  const output = Number(usageMeta.candidatesTokenCount ?? 0) || 0;

  return {
    provider: runtime.id,
    model: String(payload.modelVersion ?? request.model),
    content: textChunks.join('').trim(),
    toolCalls,
    usage: { input, output, total: Number(usageMeta.totalTokenCount ?? input + output) || input + output },
    latencyMs,
    httpStatus: response.status,
    finishReason: String(first.finishReason ?? (toolCalls.length > 0 ? 'tool_calls' : 'stop')),
    requestId: response.headers.get('x-goog-request-id') ?? response.headers.get('x-request-id'),
  };
}

/**
 * Call exactly one provider (`request.provider`). Never executes a silent cross-provider fallback.
 */
export async function callProvider(request: ChatRequest): Promise<ChatResult> {
  if (!isProviderId(request.provider)) {
    throw new ProviderError('rork', `unknown provider: ${String(request.provider)}`, 0, 'unknown_provider', false);
  }
  const runtime = await loadProviderRuntime(request.provider);
  const apiKey = await providerCredential(runtime.id);

  if (runtime.providerType === 'gemini') {
    return callGeminiProvider(runtime, request, apiKey);
  }

  const safeBase = isSafeProviderBaseUrl(runtime.baseUrl);
  if (!safeBase.ok) {
    throw new ProviderError(runtime.id, `Unsafe provider base URL: ${safeBase.reason}`, 0, 'invalid_base_url', false);
  }

  const timeoutMs = Math.min(Math.max(request.timeoutMs ?? 45_000, 5_000), 120_000);
  const buildBody = (withResponseFormat: boolean) => {
    const payload: Record<string, unknown> = {
      model: request.model,
      messages: toOpenAiMessages(request.messages),
      temperature: request.temperature ?? 0.6,
      max_tokens: request.maxTokens ?? 1_600,
      stream: false,
    };
    if (withResponseFormat && request.responseFormat === 'json' && (!request.tools || request.tools.length === 0)) {
      payload.response_format = { type: 'json_object' };
    }
    if (request.tools && request.tools.length > 0) {
      payload.tools = request.tools;
      payload.tool_choice = 'auto';
    }
    return payload;
  };

  const executeFetch = async (withResponseFormat: boolean) => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    const started = Date.now();
    try {
      const resp = await fetch(`${runtime.baseUrl.replace(/\/+$/, '')}/chat/completions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          'User-Agent': 'HallyuApp/1.0',
          Authorization: `Bearer ${apiKey}`,
          'x-application-name': 'hallyu-operator',
          ...runtime.customHeaders,
        },
        body: JSON.stringify(buildBody(withResponseFormat)),
        signal: controller.signal,
      });
      clearTimeout(timer);
      return { resp, latencyMs: Date.now() - started };
    } catch (error) {
      clearTimeout(timer);
      const aborted = error instanceof Error && error.name === 'AbortError';
      throw new ProviderError(
        runtime.id,
        aborted ? `request timed out after ${timeoutMs}ms` : `network error: ${(error as Error).message}`,
        0,
        aborted ? 'timeout' : 'network_error',
        true,
      );
    }
  };

  const wantJsonMode = request.responseFormat === 'json' && (!request.tools || request.tools.length === 0);
  let { resp: response, latencyMs } = await executeFetch(wantJsonMode);
  let text = await response.text().catch(() => '');

  if (!response.ok && response.status === 400 && wantJsonMode) {
    const retry = await executeFetch(false);
    response = retry.resp;
    latencyMs = retry.latencyMs;
    text = await response.text().catch(() => '');
  }

  if (!response.ok) {
    const { code, retryable } = classifyStatus(response.status, text);
    throw new ProviderError(
      runtime.id,
      `${runtime.id} HTTP ${response.status}: ${text.slice(0, 400)}`,
      response.status,
      code,
      retryable,
    );
  }

  let payload: Record<string, unknown>;
  try {
    payload = JSON.parse(text) as Record<string, unknown>;
  } catch {
    throw new ProviderError(runtime.id, `${runtime.id} returned non-JSON`, response.status, 'bad_response', true);
  }

  const choices = Array.isArray(payload.choices) ? (payload.choices as Array<Record<string, unknown>>) : [];
  const first = choices[0] ?? {};
  const message = (first.message ?? {}) as Record<string, unknown>;
  const rawToolCalls = Array.isArray(message.tool_calls) ? (message.tool_calls as ToolCall[]) : [];
  const usageRaw = (payload.usage ?? {}) as Record<string, number>;
  const input = Number(usageRaw.prompt_tokens ?? 0) || 0;
  const output = Number(usageRaw.completion_tokens ?? 0) || 0;

  return {
    provider: runtime.id,
    model: String(payload.model ?? request.model),
    content: cleanAssistantContent(message.content, message.reasoning_content),
    toolCalls: rawToolCalls.filter((call) => call && call.type === 'function' && call.function?.name),
    usage: { input, output, total: Number(usageRaw.total_tokens ?? input + output) || input + output },
    latencyMs,
    httpStatus: response.status,
    finishReason: String(first.finish_reason ?? 'stop'),
    requestId: typeof payload.id === 'string' ? payload.id : response.headers.get('x-request-id'),
  };
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

function base64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64.replace(/^data:[^;]+;base64,/, '').trim());
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) {
    out[i] = bin.charCodeAt(i);
  }
  return out;
}

export async function transcribeAudioWithProvider(params: {
  provider: ProviderId;
  model: string;
  base64Data: string;
  mimeType: string;
  prompt?: string;
}): Promise<{ text: string; provider: ProviderId; model: string }> {
  const runtime = await loadProviderRuntime(params.provider);
  const apiKey = await providerCredential(runtime.id);

  if (runtime.providerType === 'gemini') {
    const model = params.model || 'gemini-3.5-transcribe';
    if (PAID_ONLY_GEMINI_MODELS.has(model)) {
      throw new ProviderError(runtime.id, `Model "${model}" requires paid Gemini key`, 403, 'paid_model_disabled', false);
    }
    const base = runtime.baseUrl.replace(/\/+$/, '');
    const res = await fetch(`${base}/models/${encodeURIComponent(model)}:generateContent`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey,
        'User-Agent': 'aistudio-build',
        ...runtime.customHeaders,
      },
      body: JSON.stringify({
        contents: [
          {
            role: 'user',
            parts: [
              {
                text: params.prompt ||
                  'Transcribe the spoken audio verbatim into clean plain text without timestamps or extra commentary.',
              },
              { inlineData: { mimeType: params.mimeType || 'audio/mp4', data: params.base64Data } },
            ],
          },
        ],
        ...(params.prompt ? { generationConfig: { maxOutputTokens: 4096 } } : {}),
      }),
    });
    const raw = await res.text().catch(() => '');
    if (!res.ok) {
      const { code, retryable } = classifyStatus(res.status, raw);
      throw new ProviderError(runtime.id, `Gemini STT HTTP ${res.status}: ${raw.slice(0, 300)}`, res.status, code, retryable);
    }
    const payload = JSON.parse(raw) as { candidates?: Array<{ content?: { parts?: Array<{ text?: string; thought?: boolean }> } }> };
    const text = (payload.candidates?.[0]?.content?.parts ?? [])
      .filter((p) => !p.thought && typeof p.text === 'string')
      .map((p) => p.text)
      .join(' ')
      .trim();
    return { text, provider: runtime.id, model };
  }

  const audioBytes = base64ToBytes(params.base64Data);
  const ext = (params.mimeType || 'audio/mp4').includes('wav')
    ? 'wav'
    : (params.mimeType || '').includes('webm')
      ? 'webm'
      : 'm4a';
  const form = new FormData();
  form.append('file', new Blob([audioBytes], { type: params.mimeType || 'audio/mp4' }), `voice.${ext}`);
  form.append('model', params.model || 'whisper-1');
  if (params.prompt) form.append('prompt', params.prompt);

  const res = await fetch(`${runtime.baseUrl.replace(/\/+$/, '')}/audio/transcriptions`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      ...runtime.customHeaders,
    },
    body: form,
  });
  const raw = await res.text().catch(() => '');
  if (!res.ok) {
    const { code, retryable } = classifyStatus(res.status, raw);
    throw new ProviderError(runtime.id, `STT HTTP ${res.status}: ${raw.slice(0, 300)}`, res.status, code, retryable);
  }
  const parsed = JSON.parse(raw) as { text?: string };
  return { text: String(parsed.text ?? '').trim(), provider: runtime.id, model: params.model };
}

export async function synthesizeSpeechWithProvider(params: {
  provider: ProviderId;
  model: string;
  text: string;
  voice?: string;
}): Promise<{ base64Data: string; mimeType: string; provider: ProviderId; model: string }> {
  const runtime = await loadProviderRuntime(params.provider);
  const apiKey = await providerCredential(runtime.id);
  const clipped = params.text.trim().slice(0, 1400);

  if (runtime.providerType === 'gemini') {
    const model = params.model || 'gemini-3.8-flash-lite-tts';
    if (PAID_ONLY_GEMINI_MODELS.has(model)) {
      throw new ProviderError(runtime.id, `Model "${model}" requires paid Gemini key`, 403, 'paid_model_disabled', false);
    }
    const base = runtime.baseUrl.replace(/\/+$/, '').replace(/\/v1($|\/)/, '/v1beta$1');
    const res = await fetch(`${base}/models/${encodeURIComponent(model)}:generateContent`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': apiKey,
        'User-Agent': 'aistudio-build',
        ...runtime.customHeaders,
      },
      body: JSON.stringify({
        contents: [{ role: 'user', parts: [{ text: clipped }] }],
        generationConfig: {
          responseModalities: ['AUDIO'],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: { voiceName: params.voice || 'Kore' },
            },
          },
        },
      }),
    });
    const raw = await res.text().catch(() => '');
    if (!res.ok) {
      const { code, retryable } = classifyStatus(res.status, raw);
      throw new ProviderError(runtime.id, `Gemini TTS HTTP ${res.status}: ${raw.slice(0, 300)}`, res.status, code, retryable);
    }
    const payload = JSON.parse(raw) as {
      candidates?: Array<{ content?: { parts?: Array<{ inlineData?: { data?: string; mimeType?: string } }> } }>;
    };
    const inline = (payload.candidates?.[0]?.content?.parts ?? []).find((p) => p.inlineData?.data)?.inlineData;
    if (!inline?.data) {
      throw new ProviderError(runtime.id, 'Gemini TTS returned empty audio', 502, 'empty_audio', true);
    }
    return {
      base64Data: inline.data,
      mimeType: inline.mimeType || 'audio/wav',
      provider: runtime.id,
      model,
    };
  }

  const res = await fetch(`${runtime.baseUrl.replace(/\/+$/, '')}/audio/speech`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
      ...runtime.customHeaders,
    },
    body: JSON.stringify({
      model: params.model || 'tts-1',
      input: clipped,
      voice: params.voice || 'nova',
      response_format: 'mp3',
    }),
  });
  if (!res.ok) {
    const errText = await res.text().catch(() => '');
    const { code, retryable } = classifyStatus(res.status, errText);
    throw new ProviderError(runtime.id, `TTS HTTP ${res.status}: ${errText.slice(0, 300)}`, res.status, code, retryable);
  }
  const buf = new Uint8Array(await res.arrayBuffer());
  return {
    base64Data: bytesToBase64(buf),
    mimeType: res.headers.get('content-type') || 'audio/mpeg',
    provider: runtime.id,
    model: params.model,
  };
}

function aspectRatioToSize(aspectRatio?: string): string {
  switch ((aspectRatio || '').trim()) {
    case '16:9':
      return '1792x1024';
    case '9:16':
    case '2:3':
    case '3:4':
      return '1024x1792';
    case '1:1':
    default:
      return '1024x1024';
  }
}

export async function generateImageWithProvider(params: {
  provider: ProviderId;
  model: string;
  prompt: string;
  aspectRatio?: string;
}): Promise<{ base64Data: string; mimeType: string; provider: ProviderId; model: string }> {
  const runtime = await loadProviderRuntime(params.provider);
  if (runtime.providerType === 'gemini' || PAID_ONLY_GEMINI_MODELS.has(params.model)) {
    throw new ProviderError(
      runtime.id,
      'Gemini image models require a paid API key. Configure an OpenAI-compatible image provider in Control Center or use research.images for real stills.',
      403,
      'paid_model_disabled',
      false,
    );
  }
  const safeBase = isSafeProviderBaseUrl(runtime.baseUrl);
  if (!safeBase.ok) {
    throw new ProviderError(runtime.id, `Unsafe provider base URL: ${safeBase.reason}`, 0, 'invalid_base_url', false);
  }
  const apiKey = await providerCredential(runtime.id);
  const res = await fetch(`${runtime.baseUrl.replace(/\/+$/, '')}/images/generations`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
      ...runtime.customHeaders,
    },
    body: JSON.stringify({
      model: params.model,
      prompt: params.prompt.slice(0, 1500),
      n: 1,
      size: aspectRatioToSize(params.aspectRatio),
      response_format: 'b64_json',
    }),
  });
  const raw = await res.text().catch(() => '');
  if (!res.ok) {
    const { code, retryable } = classifyStatus(res.status, raw);
    throw new ProviderError(runtime.id, `Image generation HTTP ${res.status}: ${raw.slice(0, 300)}`, res.status, code, retryable);
  }
  const parsed = JSON.parse(raw) as { data?: Array<{ b64_json?: string; url?: string }> };
  const first = parsed.data?.[0];
  if (first?.b64_json) {
    return { base64Data: first.b64_json, mimeType: 'image/png', provider: runtime.id, model: params.model };
  }
  if (first?.url) {
    const imgRes = await fetch(first.url);
    if (imgRes.ok) {
      const mimeType = imgRes.headers.get('content-type') || 'image/png';
      const buf = new Uint8Array(await imgRes.arrayBuffer());
      return { base64Data: bytesToBase64(buf), mimeType, provider: runtime.id, model: params.model };
    }
  }
  throw new ProviderError(runtime.id, 'Image provider returned neither b64_json nor readable url', 502, 'empty_image', true);
}

/**
 * Policy-governed, observable provider call: attempts the resolved target provider, and ONLY
 * executes distinct failover target(s) if `allowFailover` is true and targets are supplied.
 */
export async function callWithRouting(
  baseRequest: Omit<ChatRequest, 'provider' | 'model'>,
  decision: RoutingDecision,
  allowFailover: boolean,
  failoverTargets?: { provider: ProviderId; model: string } | Array<{ provider: ProviderId; model: string }> | null,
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
    const rawTargets = Array.isArray(failoverTargets)
      ? failoverTargets
      : failoverTargets
        ? [failoverTargets]
        : [];
    const seen = new Set<string>([`${decision.servedProvider}:${decision.servedModel}`]);
    const targets = rawTargets.filter((t) => {
      const k = `${t.provider}:${t.model}`;
      if (!t.provider || !t.model || seen.has(k)) return false;
      seen.add(k);
      return true;
    });

    if (!allowFailover || targets.length === 0) {
      throw primaryErr;
    }

    const errCode = primaryErr instanceof ProviderError ? primaryErr.code : 'primary_failed';
    let lastError: unknown = primaryErr;

    for (const target of targets) {
      try {
        const secondary = await callProvider({
          ...baseRequest,
          provider: target.provider,
          model: target.model,
        });
        return {
          result: secondary,
          requestedProvider: decision.requestedProvider,
          requestedModel: decision.requestedModel,
          servedProvider: secondary.provider,
          servedModel: secondary.model,
          fallbackUsed: true,
          substitutionReason: `failover_after_${decision.servedProvider}_${errCode}`,
        };
      } catch (err) {
        lastError = err;
        const hasAttachments = baseRequest.messages.some((m) => m.attachments && m.attachments.length > 0);
        if (hasAttachments && err instanceof ProviderError && err.status >= 400 && err.status < 500) {
          try {
            const textOnly = await callProvider({
              ...baseRequest,
              messages: stripMessageAttachmentsForTextFallback(baseRequest.messages),
              provider: target.provider,
              model: target.model,
            });
            return {
              result: textOnly,
              requestedProvider: decision.requestedProvider,
              requestedModel: decision.requestedModel,
              servedProvider: textOnly.provider,
              servedModel: textOnly.model,
              fallbackUsed: true,
              substitutionReason: `failover_text_only_after_${decision.servedProvider}_${errCode}`,
            };
          } catch (textErr) {
            lastError = textErr;
          }
        }
      }
    }

    throw lastError;
  }
}

/**
 * Reachability probe used by the health monitor & Control Centre Probe button.
 */
export async function probeProvider(
  provider: ProviderId,
  model: string,
): Promise<{ ok: boolean; status: number; detail: string; latencyMs: number }> {
  const startedAt = Date.now();
  try {
    const runtime = await loadProviderRuntime(provider, true);
    const safeBase = isSafeProviderBaseUrl(runtime.baseUrl);
    if (!safeBase.ok) {
      return { ok: false, status: 0, detail: `blocked url: ${safeBase.reason}`, latencyMs: Date.now() - startedAt };
    }
    const apiKey = await providerCredential(runtime.id);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15_000);
    let response: Response;
    try {
      const url = `${runtime.baseUrl.replace(/\/+$/, '')}/models`;
      const headers: Record<string, string> =
        runtime.providerType === 'gemini'
          ? { 'x-goog-api-key': apiKey, 'User-Agent': 'aistudio-build', ...runtime.customHeaders }
          : { Authorization: `Bearer ${apiKey}`, ...runtime.customHeaders };
      response = await fetch(url, { method: 'GET', headers, signal: controller.signal });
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
