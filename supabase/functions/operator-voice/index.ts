// Hallyu AI 2.0 — Voice Gateway (`operator-voice`).
//
// All AI runs through Rork's managed gateway (the single `rork` provider). Speech-to-text uses
// the gateway's transcription route, speech-out its speech route; both are OpenAI-gateway-style
// JSON endpoints keyed by the `ai-model-id` header. No third-party voice credentials exist.
// Supports status checks, real catalog probing, audio transcription, end-to-end DM `voice_turn`
// dispatch, and unary TTS synthesis with honest degradation to text when unavailable.

import { adminClient } from '../_shared/supabase.ts';
import { corsHeaders, jsonResponse, errorResponse } from '../_shared/cors.ts';
import { redactSecrets } from '../_shared/operator/contracts.ts';
import { resolveCallerIdentity, restInsert, restPatch, SUPABASE_URL, SERVICE_ROLE_KEY } from '../_shared/operator/rest.ts';

const TOOLKIT_BASE = (Deno.env.get('TOOLKIT_URL') ?? Deno.env.get('EXPO_PUBLIC_TOOLKIT_URL') ?? 'https://toolkit.rork.com').replace(/\/+$/, '');
const GATEWAY_KEY = (Deno.env.get('EXPO_PUBLIC_RORK_TOOLKIT_SECRET_KEY') ?? '').trim();
const STT_MODEL = (Deno.env.get('VOICE_STT_MODEL') ?? 'microsoft/mai-transcribe-2').trim();
const TTS_MODEL = (Deno.env.get('VOICE_TTS_MODEL') ?? 'spacexai/grok-tts').trim();
const TTS_VOICE = (Deno.env.get('VOICE_TTS_VOICE') ?? 'ara').trim();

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
    // The answer is base64 audio, not streamed bytes. Sniff the format instead of trusting a label.
    let mimeType = 'audio/wav';
    try {
      const head = Uint8Array.from(atob(payload.audio.slice(0, 16)), (c) => c.charCodeAt(0));
      if (head[0] === 0x49 && head[1] === 0x44 && head[2] === 0x33) mimeType = 'audio/mpeg';
      else if (head.length >= 12 && head[8] === 0x57 && head[9] === 0x41 && head[10] === 0x56 && head[11] === 0x45) mimeType = 'audio/wav';
      else if (head[0] === 0xff && head[1] === 0xfb) mimeType = 'audio/mpeg';
    } catch {
      // keep the default
    }
    return { ok: true, status: 200, audioBase64: payload.audio, mimeType };
  } catch (err) {
    return { ok: false, status: 500, audioBase64: null, mimeType: null, error: redactSecrets((err as Error).message.slice(0, 200)) };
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
    return errorResponse('Voice engine is not configured on the server (gateway key missing).', 503);
  }

  const reserveRes = await admin.rpc('operator_voice_reserve', {
    p_actor: caller.profileId,
    p_action: action,
    p_model: action === 'synthesize' ? TTS_MODEL : STT_MODEL,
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
          stt_model: STT_MODEL,
          status: 'stt_failed',
          error_detail: stt.error ?? 'STT failed',
          latency_ms: Date.now() - startedAt,
        });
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
      stt_model: STT_MODEL,
      tts_model: TTS_MODEL,
      transcript: transcript.slice(0, 2000),
      status: sendRes.ok ? 'dispatched' : 'dm_dispatch_failed',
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
        outcome: tts.ok ? 'succeeded' : 'degraded',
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
