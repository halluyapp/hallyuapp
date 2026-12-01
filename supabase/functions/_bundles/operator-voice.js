// GENERATED FILE — do not edit by hand.
// Source: supabase/functions/operator-voice/index.ts (plus its imports from supabase/functions/_shared).
// Regenerate with: node scripts/build-operator-bundles.mjs
// supabase/functions/_shared/supabase.ts
var SUPABASE_URL = (Deno.env.get("SUPABASE_URL") ?? "").replace(/\/$/, "");
var SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
var QueryBuilder = class {
  constructor(table) {
    this.table = table;
  }
  table;
  method = "GET";
  selectCols = "*";
  wantCount = false;
  singleRow = false;
  patchBody = null;
  filters = [];
  select(columns = "*", opts) {
    this.selectCols = columns;
    this.wantCount = opts?.count === "exact";
    if (opts?.head) this.method = "HEAD";
    return this;
  }
  update(values) {
    this.method = "PATCH";
    this.patchBody = values;
    return this;
  }
  eq(column, value) {
    this.filters.push([column, `eq.${value}`]);
    return this;
  }
  in(column, values) {
    const encoded = values.map((v) => `"${String(v).replace(/"/g, '\\"')}"`).join(",");
    this.filters.push([column, `in.(${encoded})`]);
    return this;
  }
  is(column, value) {
    this.filters.push([column, `is.${String(value)}`]);
    return this;
  }
  lt(column, value) {
    this.filters.push([column, `lt.${value}`]);
    return this;
  }
  lte(column, value) {
    this.filters.push([column, `lte.${value}`]);
    return this;
  }
  gt(column, value) {
    this.filters.push([column, `gt.${value}`]);
    return this;
  }
  gte(column, value) {
    this.filters.push([column, `gte.${value}`]);
    return this;
  }
  order(column, opts) {
    const dir = opts?.ascending === false ? "desc" : "asc";
    const nulls = opts?.nullsFirst === false ? ".nullslast" : opts?.nullsFirst === true ? ".nullsfirst" : "";
    this.filters.push(["order", `${column}.${dir}${nulls}`]);
    return this;
  }
  limit(n) {
    this.filters.push(["limit", String(n)]);
    return this;
  }
  single() {
    this.singleRow = true;
    return this;
  }
  async execute() {
    const url = new URL(`${SUPABASE_URL}/rest/v1/${this.table}`);
    if (this.method !== "PATCH") {
      url.searchParams.set("select", this.selectCols);
    }
    for (const [k, v] of this.filters) {
      url.searchParams.append(k, v);
    }
    const prefer = [];
    if (this.wantCount) prefer.push("count=exact");
    if (this.method === "PATCH") prefer.push("return=minimal");
    const headers = {
      apikey: SERVICE_ROLE_KEY,
      Authorization: `Bearer ${SERVICE_ROLE_KEY}`,
      "x-application-name": "hallyu-edge",
      Accept: this.singleRow ? "application/vnd.pgrst.object+json" : "application/json"
    };
    if (prefer.length > 0) headers.Prefer = prefer.join(",");
    if (this.patchBody !== null) headers["Content-Type"] = "application/json";
    const res = await fetch(url, {
      method: this.method,
      headers,
      body: this.patchBody !== null ? JSON.stringify(this.patchBody) : void 0
    });
    const contentRange = res.headers.get("content-range");
    let count = null;
    if (contentRange && contentRange.includes("/")) {
      const parsed = Number(contentRange.split("/")[1]);
      if (Number.isFinite(parsed)) count = parsed;
    }
    if (!res.ok) {
      const text2 = await res.text().catch(() => "");
      return { data: null, count, error: { message: text2.slice(0, 300) || `HTTP ${res.status}`, status: res.status } };
    }
    if (this.method === "HEAD" || res.status === 204) {
      return { data: null, count, error: null };
    }
    const text = await res.text();
    const data = text ? JSON.parse(text) : null;
    return { data, count, error: null };
  }
  then(onfulfilled, onrejected) {
    return this.execute().then(onfulfilled, onrejected);
  }
};
function adminClient() {
  if (!SUPABASE_URL || !SERVICE_ROLE_KEY) {
    throw new Error("SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY must be set as function secrets");
  }
  return {
    async rpc(fn, params = {}) {
      const res = await fetch(`${SUPABASE_URL}/rest/v1/rpc/${fn}`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          apikey: SERVICE_ROLE_KEY,
          Authorization: `Bearer ${SERVICE_ROLE_KEY}`,
          "x-application-name": "hallyu-edge"
        },
        body: JSON.stringify(params)
      });
      if (!res.ok) {
        const text2 = await res.text().catch(() => "");
        return { data: null, error: { message: text2.slice(0, 300) || `HTTP ${res.status}`, status: res.status } };
      }
      const text = await res.text();
      return { data: text ? JSON.parse(text) : null, error: null };
    },
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    from(table) {
      return new QueryBuilder(table);
    },
    storage: {
      from(bucket) {
        return {
          async remove(paths) {
            const res = await fetch(`${SUPABASE_URL}/storage/v1/object/${bucket}`, {
              method: "DELETE",
              headers: {
                "Content-Type": "application/json",
                apikey: SERVICE_ROLE_KEY,
                Authorization: `Bearer ${SERVICE_ROLE_KEY}`,
                "x-application-name": "hallyu-edge"
              },
              body: JSON.stringify({ prefixes: paths })
            });
            if (!res.ok) {
              const text2 = await res.text().catch(() => "");
              return { data: null, error: { message: text2.slice(0, 300) || `HTTP ${res.status}`, status: res.status } };
            }
            const text = await res.text();
            return { data: text ? JSON.parse(text) : [], error: null };
          }
        };
      }
    }
  };
}

// supabase/functions/_shared/cors.ts
var corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS"
};
function jsonResponse(body, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" }
  });
}
function errorResponse(message, status = 400) {
  return jsonResponse({ error: message }, status);
}

// supabase/functions/_shared/operator/contracts.ts
function redactSecrets(input) {
  return input.replace(/sbp_[0-9a-fA-F]{16,}/g, "[REDACTED_SBP_TOKEN]").replace(/sk-[a-zA-Z0-9_-]{12,}/g, "[REDACTED_API_KEY]").replace(/coa_[a-zA-Z0-9_-]{12,}/g, "[REDACTED_COARENA_KEY]").replace(/AIza[0-9A-Za-z_-]{20,}/g, "[REDACTED_GOOGLE_KEY]").replace(/Bearer\s+[A-Za-z0-9\-._~+/]+=*/gi, "Bearer [REDACTED_TOKEN]").replace(/eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/g, "[REDACTED_JWT]");
}

// supabase/functions/_shared/operator/rest.ts
var SUPABASE_URL2 = (Deno.env.get("SUPABASE_URL") ?? "").replace(/\/$/, "");
var SERVICE_ROLE_KEY2 = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
function asArray(value) {
  return Array.isArray(value) ? value : [];
}
async function restRequest(method, table, query, body, extraHeaders) {
  if (!SUPABASE_URL2 || !SERVICE_ROLE_KEY2) {
    return { ok: false, status: 500, data: null, error: "SUPABASE_URL or SERVICE_ROLE_KEY missing" };
  }
  const url = `${SUPABASE_URL2}/rest/v1/${table}${query ? `?${query}` : ""}`;
  const headers = {
    apikey: SERVICE_ROLE_KEY2,
    Authorization: `Bearer ${SERVICE_ROLE_KEY2}`,
    "x-application-name": "hallyu-operator",
    Accept: "application/json",
    ...extraHeaders
  };
  if (body !== void 0) {
    headers["Content-Type"] = "application/json";
    if (!headers.Prefer) headers.Prefer = "return=representation";
  }
  const response = await fetch(url, {
    method,
    headers,
    body: body !== void 0 ? JSON.stringify(body) : void 0
  });
  const text = await response.text().catch(() => "");
  if (!response.ok) {
    return { ok: false, status: response.status, data: null, error: text.slice(0, 400) || `HTTP ${response.status}` };
  }
  let parsed = null;
  if (text) {
    try {
      parsed = JSON.parse(text);
    } catch {
      parsed = text;
    }
  }
  return { ok: true, status: response.status, data: parsed };
}
function restInsert(table, values) {
  return restRequest("POST", table, "", values);
}
function restPatch(table, query, values) {
  return restRequest("PATCH", table, query, values);
}
async function resolveCallerIdentity(token) {
  if (!token || !SUPABASE_URL2 || !SERVICE_ROLE_KEY2) return null;
  const admin = adminClient();
  let row;
  const userResponse = await fetch(`${SUPABASE_URL2}/auth/v1/user`, {
    headers: { apikey: SERVICE_ROLE_KEY2, Authorization: `Bearer ${token}` }
  });
  if (userResponse.ok) {
    const user = await userResponse.json().catch(() => null);
    if (user?.id) {
      const profile = await admin.from("profiles").select("id,role,handle,display_name,account_status").eq("auth_sub", user.id).limit(1);
      row = asArray(profile.data)[0];
    }
  }
  if (!row) {
    const rpcRes = await fetch(`${SUPABASE_URL2}/rest/v1/rpc/current_profile_id`, {
      method: "POST",
      headers: {
        apikey: SERVICE_ROLE_KEY2,
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json"
      },
      body: "{}"
    });
    if (rpcRes.ok) {
      const profileId = await rpcRes.json().catch(() => null);
      if (typeof profileId === "string" && profileId.length > 0) {
        const profile = await admin.from("profiles").select("id,role,handle,display_name,account_status").eq("id", profileId).limit(1);
        row = asArray(profile.data)[0];
      }
    }
  }
  if (!row || row.account_status !== "active") return null;
  return {
    profileId: String(row.id),
    role: String(row.role ?? "member"),
    handle: String(row.handle ?? ""),
    displayName: String(row.display_name ?? ""),
    accountStatus: String(row.account_status)
  };
}

// supabase/functions/operator-voice/index.ts
var GEMINI_BASE = "https://generativelanguage.googleapis.com/v1beta";
var STT_MODEL = (Deno.env.get("GEMINI_VOICE_STT_MODEL") ?? "gemini-3.5-transcribe").trim();
var TTS_MODEL = (Deno.env.get("GEMINI_VOICE_TTS_MODEL") ?? "gemini-3.8-flash-lite-tts").trim();
function voiceApiKey() {
  return (Deno.env.get("GEMINI_VOICE_API_KEY") ?? Deno.env.get("GEMINI_API_KEY") ?? "").trim();
}
async function transcribeWithGemini(audioBase64, mimeType, key) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 3e4);
  try {
    const res = await fetch(`${GEMINI_BASE}/models/${encodeURIComponent(STT_MODEL)}:generateContent`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": key,
        "User-Agent": "aistudio-build"
      },
      body: JSON.stringify({
        contents: [
          {
            role: "user",
            parts: [
              { inlineData: { mimeType: mimeType || "audio/webm", data: audioBase64 } },
              { text: "Transcribe this spoken message accurately. Output only the spoken transcript without commentary." }
            ]
          }
        ]
      }),
      signal: controller.signal
    });
    const text = await res.text().catch(() => "");
    if (!res.ok) {
      return { ok: false, status: res.status, error: redactSecrets(text.slice(0, 240)) || `HTTP ${res.status}` };
    }
    const payload = JSON.parse(text);
    const transcript = (payload.candidates?.[0]?.content?.parts ?? []).map((p) => p.text ?? "").join(" ").trim();
    if (!transcript) return { ok: false, status: 422, error: "Empty transcript returned by Gemini STT." };
    return { ok: true, status: 200, transcript };
  } catch (err) {
    return { ok: false, status: 500, error: redactSecrets(err.message.slice(0, 200)) };
  } finally {
    clearTimeout(timer);
  }
}
async function synthesizeWithGemini(textInput, voiceName, key) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 3e4);
  try {
    const res = await fetch(`${GEMINI_BASE}/models/${encodeURIComponent(TTS_MODEL)}:generateContent`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-goog-api-key": key,
        "User-Agent": "aistudio-build"
      },
      body: JSON.stringify({
        contents: [
          {
            role: "user",
            parts: [{ text: textInput.slice(0, 1500) }]
          }
        ],
        generationConfig: {
          responseModalities: ["AUDIO"],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: { voiceName: voiceName || "Kore" }
            }
          }
        }
      }),
      signal: controller.signal
    });
    const raw = await res.text().catch(() => "");
    if (!res.ok) {
      return { ok: false, status: res.status, audioBase64: null, mimeType: null, error: redactSecrets(raw.slice(0, 240)) || `HTTP ${res.status}` };
    }
    const payload = JSON.parse(raw);
    const inline = payload.candidates?.[0]?.content?.parts?.find((p) => p.inlineData?.data)?.inlineData;
    if (!inline?.data) {
      return { ok: false, status: 502, audioBase64: null, mimeType: null, error: "Gemini TTS returned no audio payload." };
    }
    return { ok: true, status: 200, audioBase64: inline.data, mimeType: inline.mimeType || "audio/wav" };
  } catch (err) {
    return { ok: false, status: 500, audioBase64: null, mimeType: null, error: redactSecrets(err.message.slice(0, 200)) };
  } finally {
    clearTimeout(timer);
  }
}
Deno.serve(async (request) => {
  if (request.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (request.method !== "POST") return errorResponse("POST only", 405);
  const header = request.headers.get("Authorization") ?? "";
  const token = header.startsWith("Bearer ") ? header.slice("Bearer ".length).trim() : "";
  if (!token) return errorResponse("authorization required", 401);
  const caller = await resolveCallerIdentity(token);
  if (!caller) return errorResponse("active authenticated profile required", 403);
  let body = {};
  try {
    const raw = await request.text();
    body = raw ? JSON.parse(raw) : {};
  } catch {
    return errorResponse("invalid JSON body", 400);
  }
  const action = String(body.action ?? "status");
  const key = voiceApiKey();
  const admin = adminClient();
  if (action === "status") {
    const configured = Boolean(key);
    let sttReady = configured;
    let ttsReady = configured;
    let error = configured ? null : "GEMINI_VOICE_API_KEY is not configured";
    if (configured && body.probe === true) {
      try {
        const probeRes = await fetch(`${GEMINI_BASE}/models/${encodeURIComponent(STT_MODEL)}`, {
          headers: { "x-goog-api-key": key }
        });
        sttReady = probeRes.ok;
        if (!probeRes.ok) error = `STT probe HTTP ${probeRes.status}`;
        const ttsProbe = await fetch(`${GEMINI_BASE}/models/${encodeURIComponent(TTS_MODEL)}`, {
          headers: { "x-goog-api-key": key }
        });
        ttsReady = ttsProbe.ok;
      } catch (e) {
        sttReady = false;
        ttsReady = false;
        error = redactSecrets(e.message.slice(0, 160));
      }
    }
    return jsonResponse({
      configured,
      stt_ready: sttReady,
      tts_ready: ttsReady,
      voice_model: `${STT_MODEL} / ${TTS_MODEL}`,
      endpoint: GEMINI_BASE,
      error
    });
  }
  if (!key) {
    return errorResponse("Voice engine is not configured on the server (GEMINI_VOICE_API_KEY missing).", 503);
  }
  const reserveRes = await admin.rpc("operator_voice_reserve", {
    p_actor: caller.profileId,
    p_action: action,
    p_model: action === "synthesize" ? TTS_MODEL : STT_MODEL
  });
  if (reserveRes.error) {
    return errorResponse(reserveRes.error.message, 429);
  }
  const requestId = typeof reserveRes.data === "string" ? reserveRes.data : null;
  if (action === "transcribe") {
    const audioBase64 = String(body.audio_base64 ?? "").trim();
    const mimeType = String(body.mime_type ?? "audio/webm");
    if (!audioBase64) return errorResponse("audio_base64 required", 400);
    const stt = await transcribeWithGemini(audioBase64, mimeType, key);
    if (requestId) {
      await restPatch("operator_voice_request", `id=eq.${requestId}`, {
        outcome: stt.ok ? "succeeded" : "failed",
        error_code: stt.ok ? null : `HTTP_${stt.status}`
      });
    }
    if (!stt.ok) return errorResponse(stt.error ?? "transcription failed", stt.status >= 400 ? stt.status : 502);
    return jsonResponse({ ok: true, transcript: stt.transcript, voice_model: STT_MODEL });
  }
  if (action === "voice_turn") {
    const startedAt = Date.now();
    let transcript = String(body.transcript ?? "").trim();
    const audioBase64 = String(body.audio_base64 ?? "").trim();
    const mimeType = String(body.mime_type ?? "audio/webm");
    if (!transcript) {
      if (!audioBase64) return errorResponse("audio_base64 or transcript is required", 400);
      const stt = await transcribeWithGemini(audioBase64, mimeType, key);
      if (!stt.ok) {
        await restInsert("operator_voice_turn", {
          actor_id: caller.profileId,
          stt_model: STT_MODEL,
          status: "stt_failed",
          error_detail: stt.error ?? "STT failed",
          latency_ms: Date.now() - startedAt
        });
        return errorResponse(stt.error ?? "Voice transcription failed", stt.status >= 400 ? stt.status : 502);
      }
      transcript = stt.transcript ?? "";
    }
    const sendRes = await fetch(`${SUPABASE_URL2}/rest/v1/rpc/send_direct_message`, {
      method: "POST",
      headers: {
        apikey: SERVICE_ROLE_KEY2,
        Authorization: `Bearer ${token}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify({
        p_recipient_handle: "hallyu.ai",
        p_body: transcript.slice(0, 2e3)
      })
    });
    const dmPayload = await sendRes.text().catch(() => "");
    await restInsert("operator_voice_turn", {
      actor_id: caller.profileId,
      stt_model: STT_MODEL,
      tts_model: TTS_MODEL,
      transcript: transcript.slice(0, 2e3),
      status: sendRes.ok ? "dispatched" : "dm_dispatch_failed",
      error_detail: sendRes.ok ? null : dmPayload.slice(0, 300),
      latency_ms: Date.now() - startedAt
    });
    if (requestId) {
      await restPatch("operator_voice_request", `id=eq.${requestId}`, {
        outcome: sendRes.ok ? "succeeded" : "failed"
      });
    }
    if (!sendRes.ok) {
      return errorResponse(dmPayload.slice(0, 250) || "Could not dispatch voice message to Nari.", 500);
    }
    return jsonResponse({
      ok: true,
      transcript,
      stage: "dispatched_to_nari",
      voice_model: STT_MODEL
    });
  }
  if (action === "synthesize") {
    let textInput = String(body.text ?? "").trim();
    const messageId = String(body.message_id ?? "").trim();
    if (!textInput && messageId) {
      const msgRes = await admin.from("operator_message").select("body").eq("id", messageId).limit(1);
      textInput = String((msgRes.data ?? [])[0]?.body ?? "").trim();
    }
    if (!textInput) return errorResponse("text or message_id is required", 400);
    const voiceName = String(body.voice_name ?? "Kore");
    const tts = await synthesizeWithGemini(textInput, voiceName, key);
    if (requestId) {
      await restPatch("operator_voice_request", `id=eq.${requestId}`, {
        outcome: tts.ok ? "succeeded" : "degraded",
        error_code: tts.ok ? null : `HTTP_${tts.status}`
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
        fallback_reason: tts.error ?? "TTS upstream unavailable"
      });
    }
    return jsonResponse({
      ok: true,
      tts_synthesized: true,
      degraded_to_text: false,
      audio_base64: tts.audioBase64,
      audio_mime_type: tts.mimeType,
      voice_model: TTS_MODEL,
      fallback_reason: null
    });
  }
  return errorResponse(`unknown voice action: ${action}`, 400);
});
