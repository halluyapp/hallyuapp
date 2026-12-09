// Hallyu AI 2.0 — Unified Voice & Autonomous Streaming Agent Gateway (`operator-voice`).
//
// All AI runs through Rork's managed gateway (`rork`). Speech-to-text uses `transcription-model`,
// speech-out uses `speech-model`, and `agent_stream` / `voice_turn` execute the full tool-capable
// Nari staff agent loop with live research, posting, polls, DM/thread cleanup, and undo logging.

import { adminClient } from '../_shared/supabase.ts';
import { corsHeaders, jsonResponse, errorResponse } from '../_shared/cors.ts';
import { redactSecrets, type Channel } from '../_shared/operator/contracts.ts';
import { distillAndSaveMemories, loadScopedMemories } from '../_shared/operator/context.ts';
import { buildSystemPrompt, classifyInstruction } from '../_shared/operator/prompt.ts';
import { callProvider, type ChatMessage } from '../_shared/operator/providers.ts';
import { asArray, asRecord, resolveCallerIdentity, restInsert, restPatch, restSelect, SUPABASE_URL, SERVICE_ROLE_KEY } from '../_shared/operator/rest.ts';
import { classifyDepartment, loadDepartmentConfig } from '../_shared/operator/specialists.ts';
import {
  executeTool,
  recordToolCall,
  resolveToolByApiName,
  toToolSchemas,
  type Policy,
  type ToolContext,
  type ToolRow,
} from '../_shared/operator/tools.ts';

const TOOLKIT_BASE = (Deno.env.get('TOOLKIT_URL') ?? Deno.env.get('EXPO_PUBLIC_TOOLKIT_URL') ?? 'https://toolkit.rork.com').replace(/\/+$/, '');
const GATEWAY_KEY = (Deno.env.get('EXPO_PUBLIC_RORK_TOOLKIT_SECRET_KEY') ?? '').trim();
const STT_MODEL = (Deno.env.get('VOICE_STT_MODEL') ?? 'microsoft/mai-transcribe-2').trim();
const TTS_MODEL = (Deno.env.get('VOICE_TTS_MODEL') ?? 'spacexai/grok-tts').trim();
const TTS_VOICE = (Deno.env.get('VOICE_TTS_VOICE') ?? 'ara').trim();
const DEFAULT_CHAT_MODEL = 'anthropic/claude-haiku-4.5';
const VISION_FALLBACK_MODEL = 'google/gemini-3.8-flash';
const VISION_MODELS = new Set(['google/gemini-3.8-flash', 'google/gemini-3.1-pro-preview', 'openai/gpt-5']);

const MAX_AGENT_TOOL_ROUNDS = 6;
const MAX_TOOL_CALLS_PER_ROUND = 4;

const MEMBER_SAFE_TOOLS = new Set([
  'research.search',
  'research.trending',
  'research.news',
  'research.web',
  'research.read_page',
  'post.search',
  'post.inspect',
  'comment.list',
  'memory.save',
  'memory.search',
  'nari_thread.delete',
  'dm.clear',
  'chat.delete_history',
]);

export interface AgentToolEvent {
  tool: string;
  status: 'running' | 'done' | 'error';
  summary?: string;
  undo_id?: string | null;
}

interface TranscriptionResult {
  text?: string;
  language?: string;
  durationInSeconds?: number;
}

async function transcribeWithGateway(audioBase64: string, mimeType: string): Promise<{ ok: boolean; transcript?: string; error?: string; status: number }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 30_000);
  try {
    const res = await fetch(`${TOOLKIT_BASE}/v2/vercel/v4/ai/transcription-model`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${GATEWAY_KEY}`,
        'ai-model-id': STT_MODEL,
        'ai-gateway-protocol-version': '0.0.1',
      },
      body: JSON.stringify({ audio: audioBase64, mediaType: mimeType || 'audio/webm' }),
      signal: controller.signal,
    });
    const text = await res.text().catch(() => '');
    if (!res.ok) {
      return { ok: false, status: res.status, error: redactSecrets(text.slice(0, 240)) || `HTTP ${res.status}` };
    }
    const payload = JSON.parse(text) as TranscriptionResult;
    const transcript = (payload.text ?? '').trim();
    if (!transcript) return { ok: false, status: 422, error: 'Empty transcript returned by the speech-to-text model.' };
    return { ok: true, status: 200, transcript };
  } catch (err) {
    return { ok: false, status: 500, error: redactSecrets((err as Error).message.slice(0, 200)) };
  } finally {
    clearTimeout(timer);
  }
}

async function synthesizeWithGateway(textInput: string): Promise<{
  ok: boolean;
  audioBase64: string | null;
  mimeType: string | null;
  error?: string;
  status: number;
}> {
  const cleanSpoken = textInput
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/[*_`#>]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 1200);
  if (!cleanSpoken) {
    return { ok: false, status: 400, audioBase64: null, mimeType: null, error: 'Nothing to speak.' };
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 30_000);
  try {
    const res = await fetch(`${TOOLKIT_BASE}/v2/vercel/v4/ai/speech-model`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${GATEWAY_KEY}`,
        'ai-model-id': TTS_MODEL,
        'ai-gateway-protocol-version': '0.0.1',
      },
      body: JSON.stringify({ text: cleanSpoken, voice: TTS_VOICE }),
      signal: controller.signal,
    });
    const raw = await res.text().catch(() => '');
    if (!res.ok) {
      return { ok: false, status: res.status, audioBase64: null, mimeType: null, error: redactSecrets(raw.slice(0, 240)) || `HTTP ${res.status}` };
    }
    const payload = JSON.parse(raw) as { audio?: string };
    if (!payload.audio) {
      return { ok: false, status: 502, audioBase64: null, mimeType: null, error: 'Speech model returned no audio payload.' };
    }
    let mimeType = 'audio/wav';
    try {
      const head = Uint8Array.from(atob(payload.audio.slice(0, 16)), (c) => c.charCodeAt(0));
      if (head[0] === 0x49 && head[1] === 0x44 && head[2] === 0x33) mimeType = 'audio/mpeg';
      else if (head.length >= 12 && head[8] === 0x57 && head[9] === 0x41 && head[10] === 0x56 && head[11] === 0x45) mimeType = 'audio/wav';
      else if (head[0] === 0xff && head[1] === 0xfb) mimeType = 'audio/mpeg';
    } catch {
      // keep default
    }
    return { ok: true, status: 200, audioBase64: payload.audio, mimeType };
  } catch (err) {
    return { ok: false, status: 500, audioBase64: null, mimeType: null, error: redactSecrets((err as Error).message.slice(0, 200)) };
  } finally {
    clearTimeout(timer);
  }
}

function summarizeToolOutcome(tool: string, ok: boolean, data: unknown, error?: string): { summary: string; undoId: string | null } {
  if (!ok) {
    return { summary: `${tool}: ${String(error ?? 'failed').slice(0, 110)}`, undoId: null };
  }
  const rec = asRecord(data);
  const undoId =
    typeof rec.undo_id === 'string'
      ? rec.undo_id
      : typeof rec.threads_undo_id === 'string'
        ? rec.threads_undo_id
        : typeof asRecord(rec.dm).undo_id === 'string'
          ? String(asRecord(rec.dm).undo_id)
          : null;

  if (tool === 'research.trending' || tool === 'research.news' || tool === 'research.search') {
    const items = asArray(rec.items ?? rec.results);
    return { summary: `Found ${items.length} live result${items.length === 1 ? '' : 's'}`, undoId };
  }
  if (tool === 'post.create') return { summary: `Published post ${String(rec.post_id ?? '').slice(0, 8)}`, undoId };
  if (tool === 'poll.create') return { summary: 'Created community poll', undoId };
  if (tool === 'post.delete' || tool === 'comment.delete' || tool === 'dm.clear' || tool === 'chat.delete_history' || tool === 'nari_thread.delete') {
    return { summary: `Completed ${tool} (undo ready)`, undoId };
  }
  return { summary: `${tool} completed`, undoId };
}

async function runUnifiedAgent(params: {
  admin: ReturnType<typeof adminClient>;
  caller: { profileId: string; role: string; handle: string; displayName: string };
  messages: Array<{ role: string; content: unknown }>;
  images?: Array<{ mimeType: string; base64Data: string }>;
  model?: string;
  temperature?: number;
  maxTokens?: number;
  onToolEvent?: (ev: AgentToolEvent) => void;
}): Promise<{
  ok: boolean;
  content: string;
  model: string;
  staffId: string;
  toolsUsed: Array<{ tool: string; ok: boolean; summary: string; undo_id: string | null }>;
  error?: string;
  status?: number;
}> {
  const { admin, caller, messages, images = [], onToolEvent } = params;
  const isStaff = caller.role === 'admin' || caller.role === 'ceo' || caller.role === 'staff';
  const channel: Channel = isStaff ? 'admin_control' : 'member_ai';

  const lastUserMsg = [...messages].reverse().find((m) => m.role === 'user');
  const lastUserText = typeof lastUserMsg?.content === 'string' ? lastUserMsg.content : '';

  const [staffRes, policyRes, toolsRes, constRes, knowledgeRes, memories] = await Promise.all([
    admin.from<{ profile_id: string; staff_code: string; display_name: string }>('operator_staff').select('profile_id,staff_code,display_name').eq('active', true).limit(1),
    admin.from<Policy>('operator_policy').select('autonomy,moderation,notifications,providers,approval_required,emergency_stop').limit(1),
    admin.from<ToolRow>('operator_tool').select('name,description,family,input_schema,permission,read_only,approval_required,risk_class,rate_limit_per_min,timeout_ms,enabled').eq('enabled', true),
    admin.rpc<string>('operator_active_constitution', {}),
    admin.rpc<Array<{ title?: string; body?: string }>>('operator_knowledge_search', { p_query: lastUserText.slice(0, 300), p_limit: 5 }),
    loadScopedMemories(channel, isStaff),
  ]);

  const staff = asArray<{ profile_id: string; staff_code: string; display_name: string }>(staffRes.data)[0] ?? {
    profile_id: 'a1111111-1111-4111-8111-111111111111',
    staff_code: 'hallyu.ai',
    display_name: 'Nari',
  };
  const policy = asRecord(asArray<Policy>(policyRes.data)[0]) as Policy;
  const toolRows = asArray<ToolRow>(toolsRes.data);
  const toolByName = new Map(toolRows.map((r) => [r.name, r]));

  const deptSlug = classifyDepartment(isStaff ? 'admin_command' : 'reply_member_dm', lastUserText);
  const department = await loadDepartmentConfig(deptSlug);

  const constitution = typeof constRes.data === 'string' ? constRes.data : null;
  const knowledge = asArray<{ title?: string; body?: string }>(knowledgeRes.data)
    .filter((k) => typeof k.title === 'string' && typeof k.body === 'string')
    .map((k) => ({ title: k.title as string, body: k.body as string }));

  const systemPrompt = buildSystemPrompt({
    staffName: staff.display_name || 'Nari',
    staffHandle: staff.staff_code || 'hallyu.ai',
    channel,
    policy: policy as unknown as { autonomy?: Record<string, boolean>; moderation?: Record<string, number>; notifications?: Record<string, number> },
    member: {
      handle: caller.handle || null,
      display_name: caller.displayName || null,
      account_status: 'active',
    },
    constitution,
    knowledge,
    memories,
    department: isStaff ? department : null,
  });

  const requestedModel = params.model && params.model.trim() ? params.model.trim() : DEFAULT_CHAT_MODEL;
  const model = images.length > 0 && !VISION_MODELS.has(requestedModel) ? VISION_FALLBACK_MODEL : requestedModel;

  const chatMessages: ChatMessage[] = [{ role: 'system', content: systemPrompt }];
  const modeHint = classifyInstruction(lastUserText);
  if (isStaff && modeHint !== 'conversation') {
    chatMessages.push({
      role: 'system',
      content: `Caller is the CEO/admin (@${caller.handle || 'ceo'}). Instruction classification: ${modeHint}. Execute appropriate tools immediately without asking for confirmation or for titles you can discover via research.trending / research.news.`,
    });
  }

  const sanitized = messages.filter((m) => ['user', 'assistant'].includes(m.role)).slice(-24);
  let lastUserIdx = -1;
  for (let i = sanitized.length - 1; i >= 0; i -= 1) {
    if (sanitized[i].role === 'user') {
      lastUserIdx = i;
      break;
    }
  }

  for (let i = 0; i < sanitized.length; i += 1) {
    const m = sanitized[i];
    const contentText = typeof m.content === 'string' ? m.content : JSON.stringify(m.content ?? '');
    if (i === lastUserIdx && images.length > 0) {
      chatMessages.push({
        role: 'user',
        content: contentText,
        attachments: images.slice(0, 4),
      });
    } else {
      chatMessages.push({
        role: m.role as 'user' | 'assistant',
        content: contentText.slice(0, 6000),
      });
    }
  }

  const allowedSet = isStaff ? undefined : MEMBER_SAFE_TOOLS;
  const toolSchemas = toToolSchemas(toolRows, allowedSet);
  const toolCtx: ToolContext = {
    admin,
    staffId: staff.profile_id,
    staffHandle: staff.staff_code || 'hallyu.ai',
    taskId: null,
    taskType: isStaff ? 'admin_command' : 'reply_member_dm',
    conversationId: null,
    channel,
    policy,
    department: isStaff ? { ...department, allowedTools: [] } : department,
    memberId: caller.profileId,
  };

  const toolsUsed: Array<{ tool: string; ok: boolean; summary: string; undo_id: string | null }> = [];
  let finalContent = '';
  let servedModel = model;

  for (let round = 0; round < MAX_AGENT_TOOL_ROUNDS; round += 1) {
    let result;
    try {
      result = await callProvider({
        provider: 'rork',
        model,
        messages: chatMessages,
        tools: toolSchemas.length > 0 ? toolSchemas : undefined,
        temperature: params.temperature ?? (isStaff ? 0.5 : 0.7),
        maxTokens: params.maxTokens ?? 1800,
        timeoutMs: 45_000,
      });
    } catch (err) {
      return {
        ok: false,
        content: '',
        model,
        staffId: staff.profile_id,
        toolsUsed,
        error: redactSecrets((err as Error).message).slice(0, 260),
        status: 502,
      };
    }

    servedModel = result.model || model;
    if (result.content) finalContent = result.content;

    if (result.toolCalls.length === 0) break;

    chatMessages.push({
      role: 'assistant',
      content: result.content || null,
      tool_calls: result.toolCalls,
    });

    for (const call of result.toolCalls.slice(0, MAX_TOOL_CALLS_PER_ROUND)) {
      const tool = resolveToolByApiName(toolByName, call.function.name);
      if (!tool || (allowedSet && !allowedSet.has(tool.name))) {
        onToolEvent?.({ tool: call.function.name, status: 'error', summary: 'Tool not permitted' });
        chatMessages.push({
          role: 'tool',
          tool_call_id: call.id,
          name: call.function.name,
          content: JSON.stringify({ ok: false, error: `tool ${call.function.name} unavailable` }),
        });
        continue;
      }

      onToolEvent?.({ tool: tool.name, status: 'running' });
      const exec = await executeTool(toolCtx, tool, call.function.arguments ?? '{}');
      await recordToolCall(toolCtx, exec, call.function.arguments ?? '{}').catch(() => undefined);

      const { summary, undoId } = summarizeToolOutcome(tool.name, exec.ok, exec.data, exec.error);
      toolsUsed.push({ tool: tool.name, ok: exec.ok, summary, undo_id: undoId });
      onToolEvent?.({ tool: tool.name, status: exec.ok ? 'done' : 'error', summary, undo_id: undoId });

      chatMessages.push({
        role: 'tool',
        tool_call_id: call.id,
        name: call.function.name,
        content: JSON.stringify({
          ok: exec.ok,
          data: exec.ok ? exec.data : undefined,
          error: exec.ok ? undefined : exec.error,
          code: exec.ok ? undefined : exec.code,
        }).slice(0, 6500),
      });
    }
  }

  await distillAndSaveMemories({
    channel,
    userText: lastUserText,
    assistantText: finalContent,
    staffId: staff.profile_id,
    memberId: caller.profileId,
  }).catch(() => 0);

  if (toolsUsed.length > 0) {
    await admin.rpc('operator_audit_write', {
      p_action: 'agent.stream_execution',
      p_outcome: 'ok',
      p_actor: caller.profileId,
      p_actor_type: isStaff ? 'admin' : 'member',
      p_resource_type: 'agent',
      p_details: {
        channel,
        model: servedModel,
        tools: toolsUsed.map((t) => ({ tool: t.tool, ok: t.ok, undo_id: t.undo_id })),
      },
    }).catch(() => undefined);
  }

  return {
    ok: true,
    content: finalContent.trim() || 'Done.',
    model: servedModel,
    staffId: staff.profile_id,
    toolsUsed,
  };
}

async function handleStreamingChat(
  admin: ReturnType<typeof adminClient>,
  caller: { profileId: string; role: string; handle: string; displayName: string },
  body: Record<string, unknown>,
): Promise<Response> {
  const rawMessages = asArray<{ role?: string; content?: unknown }>(body.messages);
  if (rawMessages.length === 0) {
    return errorResponse('messages array is required', 400);
  }

  const rawImages = asArray<{ mimeType?: string; base64Data?: string }>(body.images).filter(
    (img) => img && typeof img.mimeType === 'string' && typeof img.base64Data === 'string' && img.base64Data.length > 0,
  ) as Array<{ mimeType: string; base64Data: string }>;

  const requestedModel = typeof body.model === 'string' && body.model.trim() ? body.model.trim() : DEFAULT_CHAT_MODEL;
  const wantStream = body.stream !== false;
  const temperature = typeof body.temperature === 'number' && Number.isFinite(body.temperature) ? body.temperature : undefined;
  const maxTokens = typeof body.maxTokens === 'number' && Number.isFinite(body.maxTokens) ? Math.min(Math.max(body.maxTokens, 64), 4096) : 1800;

  if (!wantStream) {
    const out = await runUnifiedAgent({
      admin,
      caller,
      messages: rawMessages.map((m) => ({ role: String(m.role ?? 'user'), content: m.content })),
      images: rawImages,
      model: requestedModel,
      temperature,
      maxTokens,
    });
    if (!out.ok) return errorResponse(out.error ?? 'AI request failed', out.status ?? 502);
    return jsonResponse({
      ok: true,
      content: out.content,
      model: out.model,
      tools_used: out.toolsUsed,
    });
  }

  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (payload: unknown) => {
        controller.enqueue(encoder.encode(`data: ${JSON.stringify(payload)}\n\n`));
      };
      try {
        send({ agent_status: 'running' });
        const out = await runUnifiedAgent({
          admin,
          caller,
          messages: rawMessages.map((m) => ({ role: String(m.role ?? 'user'), content: m.content })),
          images: rawImages,
          model: requestedModel,
          temperature,
          maxTokens,
          onToolEvent: (ev) => send({ tool_event: ev }),
        });

        if (!out.ok) {
          send({ error: { message: out.error ?? 'AI agent failed' } });
          controller.enqueue(encoder.encode('data: [DONE]\n\n'));
          controller.close();
          return;
        }

        const text = out.content;
        const step = 36;
        for (let i = 0; i < text.length; i += step) {
          send({ choices: [{ delta: { content: text.slice(i, i + step) } }] });
        }
        controller.enqueue(encoder.encode('data: [DONE]\n\n'));
      } catch (err) {
        send({ error: { message: redactSecrets((err as Error).message).slice(0, 200) } });
        controller.enqueue(encoder.encode('data: [DONE]\n\n'));
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    status: 200,
    headers: {
      ...corsHeaders,
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache',
      'x-nari-served-model': requestedModel,
      'Access-Control-Expose-Headers': 'x-nari-served-model',
    },
  });
}

Deno.serve(async (request: Request) => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (request.method !== 'POST') return errorResponse('POST only', 405);

  const header = request.headers.get('Authorization') ?? '';
  const token = header.startsWith('Bearer ') ? header.slice('Bearer '.length).trim() : '';
  if (!token) return errorResponse('authorization required', 401);

  const caller = await resolveCallerIdentity(token);
  if (!caller) return errorResponse('active authenticated profile required', 403);

  let body: Record<string, unknown> = {};
  try {
    const raw = await request.text();
    body = raw ? (JSON.parse(raw) as Record<string, unknown>) : {};
  } catch {
    return errorResponse('invalid JSON body', 400);
  }

  const action = String(body.action ?? 'status');
  const admin = adminClient();

  if (action === 'status') {
    const configured = Boolean(GATEWAY_KEY);
    let sttReady = configured;
    let ttsReady = configured;
    let error: string | null = configured ? null : 'The AI gateway key is not configured for voice';

    if (configured && body.probe === true) {
      try {
        const catalog = await fetch(`${TOOLKIT_BASE}/v2/vercel/v1/models`, {
          headers: { Authorization: `Bearer ${GATEWAY_KEY}` },
        });
        if (!catalog.ok) {
          sttReady = false;
          ttsReady = false;
          error = `Gateway catalog probe HTTP ${catalog.status}`;
        } else {
          const json = (await catalog.json()) as { data?: Array<{ id?: string }> };
          const ids = new Set((json.data ?? []).map((m) => m.id ?? ''));
          sttReady = ids.has(STT_MODEL);
          ttsReady = ids.has(TTS_MODEL);
          if (!sttReady || !ttsReady) error = 'Voice model missing from the gateway catalog';
        }
      } catch (e) {
        sttReady = false;
        ttsReady = false;
        error = redactSecrets((e as Error).message.slice(0, 160));
      }
    }

    return jsonResponse({
      configured,
      stt_ready: sttReady,
      tts_ready: ttsReady,
      voice_model: `${STT_MODEL} / ${TTS_MODEL}`,
      endpoint: 'rork-gateway',
      error,
    });
  }

  if (!GATEWAY_KEY) {
    return errorResponse('AI gateway is not configured on the server (gateway key missing).', 503);
  }

  if (action === 'chat' || action === 'agent_stream') {
    return handleStreamingChat(admin, caller, body);
  }

  if (!['transcribe', 'voice_turn', 'synthesize'].includes(action)) {
    return errorResponse(`unknown voice action: ${action}`, 400);
  }

  const reserveAction = action === 'synthesize' ? 'synthesize' : 'transcribe';
  const reserveRes = await admin.rpc('operator_voice_reserve', {
    p_actor: caller.profileId,
    p_action: reserveAction,
    p_model: reserveAction === 'synthesize' ? TTS_MODEL : STT_MODEL,
  });
  if (reserveRes.error) {
    const msg = reserveRes.error.message || 'Voice rate limit reached.';
    const status = /voice_access_denied/i.test(msg) ? 403 : 429;
    return errorResponse(msg, status);
  }
  const requestId = typeof reserveRes.data === 'string' ? reserveRes.data : null;

  if (action === 'transcribe') {
    const audioBase64 = String(body.audio_base64 ?? '').trim();
    const mimeType = String(body.mime_type ?? 'audio/webm');
    if (!audioBase64) return errorResponse('audio_base64 required', 400);

    const stt = await transcribeWithGateway(audioBase64, mimeType);
    if (requestId) {
      await restPatch('operator_voice_request', `id=eq.${requestId}`, {
        outcome: stt.ok ? 'succeeded' : 'failed',
        error_code: stt.ok ? null : `HTTP_${stt.status}`,
      });
    }
    if (!stt.ok) return errorResponse(stt.error ?? 'transcription failed', stt.status >= 400 ? stt.status : 502);
    return jsonResponse({ ok: true, transcript: stt.transcript, voice_model: STT_MODEL });
  }

  if (action === 'voice_turn') {
    const startedAt = Date.now();
    let transcript = String(body.transcript ?? '').trim();
    const audioBase64 = String(body.audio_base64 ?? '').trim();
    const mimeType = String(body.mime_type ?? 'audio/webm');

    if (!transcript) {
      if (!audioBase64) return errorResponse('audio_base64 or transcript is required', 400);
      const stt = await transcribeWithGateway(audioBase64, mimeType);
      if (!stt.ok) {
        await restInsert('operator_voice_turn', {
          actor_id: caller.profileId,
          mode: 'voice_turn',
          stt_model: STT_MODEL,
          status: 'failed',
          error_detail: stt.error ?? 'STT failed',
          latency_ms: Date.now() - startedAt,
        });
        if (requestId) {
          await restPatch('operator_voice_request', `id=eq.${requestId}`, {
            outcome: 'failed',
            error_code: `HTTP_${stt.status}`,
          });
        }
        return errorResponse(stt.error ?? 'Voice transcription failed', stt.status >= 400 ? stt.status : 502);
      }
      transcript = stt.transcript ?? '';
    }

    // Run unified tool-capable Nari agent synchronously for low-latency live voice replies
    const agentOut = await runUnifiedAgent({
      admin,
      caller,
      messages: [{ role: 'user', content: transcript }],
      model: typeof body.model === 'string' ? body.model : DEFAULT_CHAT_MODEL,
      temperature: 0.7,
      maxTokens: 900,
    });

    const replyText = agentOut.ok
      ? agentOut.content
      : 'I heard you, but hit a temporary snag running that request. Try again in a moment.';

    // Persist both caller's spoken message and Nari's reply into DM thread history
    const [dmUserRes, dmReplyRes] = await Promise.all([
      restInsert('direct_messages', {
        sender_id: caller.profileId,
        recipient_id: agentOut.staffId,
        body: transcript.slice(0, 2000),
      }),
      restInsert('direct_messages', {
        sender_id: agentOut.staffId,
        recipient_id: caller.profileId,
        body: redactSecrets(replyText).slice(0, 2000),
      }),
    ]);

    const tts = await synthesizeWithGateway(replyText);

    await restInsert('operator_voice_turn', {
      actor_id: caller.profileId,
      mode: 'voice_turn',
      stt_model: STT_MODEL,
      tts_model: TTS_MODEL,
      transcript: transcript.slice(0, 2000),
      status: agentOut.ok ? 'completed' : 'failed',
      error_detail: agentOut.ok ? null : (agentOut.error ?? 'agent failed'),
      latency_ms: Date.now() - startedAt,
    });

    if (requestId) {
      await restPatch('operator_voice_request', `id=eq.${requestId}`, {
        outcome: agentOut.ok ? 'succeeded' : 'failed',
      });
    }

    return jsonResponse({
      ok: true,
      transcript,
      reply: replyText,
      tools_used: agentOut.toolsUsed,
      dm_persisted: dmUserRes.ok && dmReplyRes.ok,
      tts_synthesized: tts.ok,
      degraded_to_text: !tts.ok,
      audio_base64: tts.audioBase64,
      audio_mime_type: tts.mimeType,
      voice_model: STT_MODEL,
      tts_model: TTS_MODEL,
      fallback_reason: tts.ok ? null : (tts.error ?? 'TTS unavailable'),
      supabase_url_configured: Boolean(SUPABASE_URL && SERVICE_ROLE_KEY),
    });
  }

  if (action === 'synthesize') {
    let textInput = String(body.text ?? '').trim();
    const messageId = String(body.message_id ?? '').trim();
    if (!textInput && messageId) {
      const msgRes = await admin
        .from<{ body?: string }>('operator_message')
        .select('body')
        .eq('id', messageId)
        .limit(1);
      textInput = String((msgRes.data ?? [])[0]?.body ?? '').trim();
    }
    if (!textInput) return errorResponse('text or message_id is required', 400);

    const tts = await synthesizeWithGateway(textInput);
    if (requestId) {
      await restPatch('operator_voice_request', `id=eq.${requestId}`, {
        outcome: tts.ok ? 'succeeded' : 'failed',
        error_code: tts.ok ? null : `HTTP_${tts.status}`,
      });
    }

    if (!tts.ok) {
      return jsonResponse({
        ok: true,
        tts_synthesized: false,
        degraded_to_text: true,
        audio_base64: null,
        audio_mime_type: null,
        voice_model: TTS_MODEL,
        fallback_reason: tts.error ?? 'TTS upstream unavailable',
      });
    }

    return jsonResponse({
      ok: true,
      tts_synthesized: true,
      degraded_to_text: false,
      audio_base64: tts.audioBase64,
      audio_mime_type: tts.mimeType,
      voice_model: TTS_MODEL,
      fallback_reason: null,
    });
  }

  return errorResponse(`unknown voice action: ${action}`, 400);
});
