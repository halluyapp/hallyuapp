// Hallyu AI 2.0 — Voice & Streaming Chat Gateway (`operator-voice`).
//
// All AI runs through Rork's managed gateway (the single `rork` provider). Speech-to-text uses
// the gateway's transcription route, speech-out its speech route, and streaming member chat uses
// the authenticated Rork chat completions SSE proxy so no gateway key ever needs to ship to the client.

import { adminClient } from '../_shared/supabase.ts';
import { corsHeaders, jsonResponse, errorResponse } from '../_shared/cors.ts';
import { redactSecrets } from '../_shared/operator/contracts.ts';
import { loadScopedMemories } from '../_shared/operator/context.ts';
import { asArray, resolveCallerIdentity, restInsert, restPatch, SUPABASE_URL, SERVICE_ROLE_KEY } from '../_shared/operator/rest.ts';

const TOOLKIT_BASE = (Deno.env.get('TOOLKIT_URL') ?? Deno.env.get('EXPO_PUBLIC_TOOLKIT_URL') ?? 'https://toolkit.rork.com').replace(/\/+$/, '');
const GATEWAY_KEY = (Deno.env.get('EXPO_PUBLIC_RORK_TOOLKIT_SECRET_KEY') ?? '').trim();
const STT_MODEL = (Deno.env.get('VOICE_STT_MODEL') ?? 'microsoft/mai-transcribe-2').trim();
const TTS_MODEL = (Deno.env.get('VOICE_TTS_MODEL') ?? 'spacexai/grok-tts').trim();
const TTS_VOICE = (Deno.env.get('VOICE_TTS_VOICE') ?? 'ara').trim();
const DEFAULT_CHAT_MODEL = 'anthropic/claude-haiku-4.5';
const VISION_FALLBACK_MODEL = 'google/gemini-3.8-flash';
const VISION_MODELS = new Set(['google/gemini-3.8-flash', 'google/gemini-3.1-pro-preview', 'openai/gpt-5']);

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
      body: JSON.stringify({ text: textInput.slice(0, 1500), voice: TTS_VOICE }),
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
    // Sniff the container format instead of trusting a label.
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
  );

  const requestedModel = typeof body.model === 'string' && body.model.trim() ? body.model.trim() : DEFAULT_CHAT_MODEL;
  const model = rawImages.length > 0 && !VISION_MODELS.has(requestedModel) ? VISION_FALLBACK_MODEL : requestedModel;
  const wantStream = body.stream !== false;
  const temperature = typeof body.temperature === 'number' && Number.isFinite(body.temperature) ? body.temperature : 0.7;
  const maxTokens = typeof body.maxTokens === 'number' && Number.isFinite(body.maxTokens) ? Math.min(Math.max(body.maxTokens, 64), 4096) : 1400;

  // Enforce strict member-safe ACL identity grounding when caller does not supply full identity context
  const callerSystem = typeof body.system === 'string' ? body.system.trim() : '';
  let systemContent = callerSystem;
  if (!systemContent) {
    const [constRes, knowledgeRes, memories] = await Promise.all([
      admin.rpc<string>('operator_active_constitution', {}),
      admin.rpc<Array<{ title?: string; body?: string }>>('operator_knowledge_search', { p_query: '', p_limit: 5 }),
      loadScopedMemories('member_ai', false),
    ]);
    const constitution = typeof constRes.data === 'string' && constRes.data.trim() ? constRes.data.trim() : '';
    const knowledge = asArray<{ title?: string; body?: string }>(knowledgeRes.data)
      .filter((k) => typeof k.title === 'string' && typeof k.body === 'string')
      .map((k) => `- ${k.title}: ${k.body}`)
      .join('\n');
    const memoryLines = memories.map((m) => `- ${m.key}: ${m.value}`).join('\n');

    systemContent = [
      'You are Nari (@hallyu.ai), the official AI Operator and entertainment curator of Hallyu (covering K-drama, C-drama, Anime, and Hollywood). You are always Nari — never introduce yourself as Claude, GPT, Gemini, or any underlying model vendor.',
      `You are speaking with @${caller.handle || 'member'} (${caller.displayName || 'Hallyu member'}).`,
      constitution ? `Constitution:\n${constitution}` : '',
      knowledge ? `Hallyu Knowledge:\n${knowledge}` : '',
      memoryLines ? `Member-safe Context:\n${memoryLines}` : '',
    ]
      .filter(Boolean)
      .join('\n\n');
  }

  const upstreamMessages: Array<Record<string, unknown>> = [];
  if (systemContent) {
    upstreamMessages.push({ role: 'system', content: systemContent });
  }

  const sanitizedMessages = rawMessages
    .filter((m) => m && typeof m.role === 'string' && ['user', 'assistant', 'system'].includes(m.role))
    .slice(-30);

  let lastUserIdx = -1;
  for (let i = sanitizedMessages.length - 1; i >= 0; i -= 1) {
    if (sanitizedMessages[i].role === 'user') {
      lastUserIdx = i;
      break;
    }
  }

  for (let i = 0; i < sanitizedMessages.length; i += 1) {
    const msg = sanitizedMessages[i];
    if (i === lastUserIdx && rawImages.length > 0) {
      const parts: Array<Record<string, unknown>> = [];
      if (typeof msg.content === 'string' && msg.content.trim()) {
        parts.push({ type: 'text', text: msg.content });
      }
      for (const img of rawImages.slice(0, 4)) {
        parts.push({
          type: 'image_url',
          image_url: { url: `data:${img.mimeType};base64,${img.base64Data}` },
        });
      }
      upstreamMessages.push({ role: 'user', content: parts });
    } else {
      upstreamMessages.push({
        role: msg.role,
        content: msg.content ?? '',
      });
    }
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 55_000);
  try {
    const upstream = await fetch(`${TOOLKIT_BASE}/v2/vercel/v1/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${GATEWAY_KEY}`,
        'x-application-name': 'hallyu-nari-chat',
      },
      body: JSON.stringify({
        model,
        messages: upstreamMessages,
        temperature,
        max_tokens: maxTokens,
        stream: wantStream,
      }),
      signal: controller.signal,
    });

    if (!upstream.ok) {
      const errText = await upstream.text().catch(() => '');
      return errorResponse(redactSecrets(errText.slice(0, 280)) || `AI gateway HTTP ${upstream.status}`, upstream.status);
    }

    if (wantStream && upstream.body) {
      return new Response(upstream.body, {
        status: 200,
        headers: {
          ...corsHeaders,
          'Content-Type': 'text/event-stream; charset=utf-8',
          'Cache-Control': 'no-cache',
          'x-nari-served-model': model,
          'Access-Control-Expose-Headers': 'x-nari-served-model',
        },
      });
    }

    const payload = (await upstream.json().catch(() => null)) as Record<string, unknown> | null;
    const choices = asArray<Record<string, unknown>>(payload?.choices);
    const first = choices[0] ?? {};
    const message = (first.message ?? {}) as Record<string, unknown>;
    return jsonResponse({
      ok: true,
      content: typeof message.content === 'string' ? message.content : '',
      model: String(payload?.model ?? model),
      usage: payload?.usage ?? null,
    });
  } catch (err) {
    const msg = (err as Error).name === 'AbortError' ? 'Chat gateway timed out' : redactSecrets((err as Error).message.slice(0, 200));
    return errorResponse(msg, 504);
  } finally {
    clearTimeout(timer);
  }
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

  if (action === 'chat') {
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
    return errorResponse(reserveRes.error.message, 429);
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

    // Dispatch the transcript as an ordinary DM from the member to `@hallyu.ai`
    const sendRes = await fetch(`${SUPABASE_URL}/rest/v1/rpc/send_direct_message`, {
      method: 'POST',
      headers: {
        apikey: SERVICE_ROLE_KEY,
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        p_recipient_handle: 'hallyu.ai',
        p_body: transcript.slice(0, 2000),
      }),
    });

    const dmPayload = await sendRes.text().catch(() => '');
    await restInsert('operator_voice_turn', {
      actor_id: caller.profileId,
      mode: 'voice_turn',
      stt_model: STT_MODEL,
      tts_model: TTS_MODEL,
      transcript: transcript.slice(0, 2000),
      status: sendRes.ok ? 'completed' : 'failed',
      error_detail: sendRes.ok ? null : dmPayload.slice(0, 300),
      latency_ms: Date.now() - startedAt,
    });

    if (requestId) {
      await restPatch('operator_voice_request', `id=eq.${requestId}`, {
        outcome: sendRes.ok ? 'succeeded' : 'failed',
      });
    }

    if (!sendRes.ok) {
      return errorResponse(dmPayload.slice(0, 250) || 'Could not dispatch voice message to Nari.', 500);
    }

    return jsonResponse({
      ok: true,
      transcript,
      stage: 'dispatched_to_nari',
      voice_model: STT_MODEL,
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
