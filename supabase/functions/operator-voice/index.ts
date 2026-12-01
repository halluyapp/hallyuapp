// Hallyu AI 2.0 — Voice Gateway (`operator-voice`).
//
// Uses `GEMINI_VOICE_API_KEY` (falling back cleanly to `GEMINI_API_KEY` server secret) with
// `gemini-3.5-transcribe` (STT) and `gemini-3.8-flash-lite-tts` (TTS). Supports status checks,
// real upstream probing, audio transcription, end-to-end DM `voice_turn` dispatch, and unary TTS
// synthesis with honest degradation to text when unavailable.

import { adminClient } from '../_shared/supabase.ts';
import { corsHeaders, jsonResponse, errorResponse } from '../_shared/cors.ts';
import { redactSecrets } from '../_shared/operator/contracts.ts';
import { resolveCallerIdentity, restInsert, restPatch, SUPABASE_URL, SERVICE_ROLE_KEY } from '../_shared/operator/rest.ts';

const GEMINI_BASE = 'https://generativelanguage.googleapis.com/v1beta';
const STT_MODEL = (Deno.env.get('GEMINI_VOICE_STT_MODEL') ?? 'gemini-3.5-transcribe').trim();
const TTS_MODEL = (Deno.env.get('GEMINI_VOICE_TTS_MODEL') ?? 'gemini-3.8-flash-lite-tts').trim();

function voiceApiKey(): string {
  return (Deno.env.get('GEMINI_VOICE_API_KEY') ?? Deno.env.get('GEMINI_API_KEY') ?? '').trim();
}

async function transcribeWithGemini(audioBase64: string, mimeType: string, key: string): Promise<{ ok: boolean; transcript?: string; error?: string; status: number }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 30_000);
  try {
    const res = await fetch(`${GEMINI_BASE}/models/${encodeURIComponent(STT_MODEL)}:generateContent`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': key,
        'User-Agent': 'aistudio-build',
      },
      body: JSON.stringify({
        contents: [
          {
            role: 'user',
            parts: [
              { inlineData: { mimeType: mimeType || 'audio/webm', data: audioBase64 } },
              { text: 'Transcribe this spoken message accurately. Output only the spoken transcript without commentary.' },
            ],
          },
        ],
      }),
      signal: controller.signal,
    });
    const text = await res.text().catch(() => '');
    if (!res.ok) {
      return { ok: false, status: res.status, error: redactSecrets(text.slice(0, 240)) || `HTTP ${res.status}` };
    }
    const payload = JSON.parse(text) as { candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }> };
    const transcript = (payload.candidates?.[0]?.content?.parts ?? [])
      .map((p) => p.text ?? '')
      .join(' ')
      .trim();
    if (!transcript) return { ok: false, status: 422, error: 'Empty transcript returned by Gemini STT.' };
    return { ok: true, status: 200, transcript };
  } catch (err) {
    return { ok: false, status: 500, error: redactSecrets((err as Error).message.slice(0, 200)) };
  } finally {
    clearTimeout(timer);
  }
}

async function synthesizeWithGemini(textInput: string, voiceName: string, key: string): Promise<{
  ok: boolean;
  audioBase64: string | null;
  mimeType: string | null;
  error?: string;
  status: number;
}> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 30_000);
  try {
    const res = await fetch(`${GEMINI_BASE}/models/${encodeURIComponent(TTS_MODEL)}:generateContent`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': key,
        'User-Agent': 'aistudio-build',
      },
      body: JSON.stringify({
        contents: [
          {
            role: 'user',
            parts: [{ text: textInput.slice(0, 1500) }],
          },
        ],
        generationConfig: {
          responseModalities: ['AUDIO'],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: { voiceName: voiceName || 'Kore' },
            },
          },
        },
      }),
      signal: controller.signal,
    });
    const raw = await res.text().catch(() => '');
    if (!res.ok) {
      return { ok: false, status: res.status, audioBase64: null, mimeType: null, error: redactSecrets(raw.slice(0, 240)) || `HTTP ${res.status}` };
    }
    const payload = JSON.parse(raw) as {
      candidates?: Array<{ content?: { parts?: Array<{ inlineData?: { data?: string; mimeType?: string } }> } }>;
    };
    const inline = payload.candidates?.[0]?.content?.parts?.find((p) => p.inlineData?.data)?.inlineData;
    if (!inline?.data) {
      return { ok: false, status: 502, audioBase64: null, mimeType: null, error: 'Gemini TTS returned no audio payload.' };
    }
    return { ok: true, status: 200, audioBase64: inline.data, mimeType: inline.mimeType || 'audio/wav' };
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
  const key = voiceApiKey();
  const admin = adminClient();

  if (action === 'status') {
    const configured = Boolean(key);
    let sttReady = configured;
    let ttsReady = configured;
    let error: string | null = configured ? null : 'GEMINI_VOICE_API_KEY is not configured';

    if (configured && body.probe === true) {
      try {
        const probeRes = await fetch(`${GEMINI_BASE}/models/${encodeURIComponent(STT_MODEL)}`, {
          headers: { 'x-goog-api-key': key },
        });
        sttReady = probeRes.ok;
        if (!probeRes.ok) error = `STT probe HTTP ${probeRes.status}`;
        const ttsProbe = await fetch(`${GEMINI_BASE}/models/${encodeURIComponent(TTS_MODEL)}`, {
          headers: { 'x-goog-api-key': key },
        });
        ttsReady = ttsProbe.ok;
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
      endpoint: GEMINI_BASE,
      error,
    });
  }

  if (!key) {
    return errorResponse('Voice engine is not configured on the server (GEMINI_VOICE_API_KEY missing).', 503);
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

    const stt = await transcribeWithGemini(audioBase64, mimeType, key);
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
      const stt = await transcribeWithGemini(audioBase64, mimeType, key);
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

    const voiceName = String(body.voice_name ?? 'Kore');
    const tts = await synthesizeWithGemini(textInput, voiceName, key);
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
