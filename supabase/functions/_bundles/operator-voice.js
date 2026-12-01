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
function restSelect(table, query) {
  return restRequest("GET", table, query);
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
      if (!row) {
        const link = await admin.from("profile_auth_links").select("profile_id").eq("auth_user_id", user.id).limit(1);
        const linkedId = asArray(link.data)[0]?.profile_id;
        if (typeof linkedId === "string" && linkedId.length > 0) {
          const linkedProfile = await admin.from("profiles").select("id,role,handle,display_name,account_status").eq("id", linkedId).limit(1);
          row = asArray(linkedProfile.data)[0];
        }
      }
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

// supabase/functions/_shared/operator/context.ts
var MAX_MEMORIES = 12;
async function loadScopedMemories(channel, callerIsAdmin, world) {
  const allowedAcl = channel === "admin_control" && callerIsAdmin ? ["member", "moderator", "admin"] : ["member"];
  const aclFilter = `acl_role=in.(${allowedAcl.join(",")})`;
  const res = await restSelect(
    "operator_memory",
    `select=id,scope,scope_id,key,value,memory_class,provenance_kind,acl_role,visibility,confirmed_by_owner,updated_at&archived_at=is.null&${aclFilter}&order=updated_at.desc&limit=40`
  );
  if (!res.ok || !Array.isArray(res.data)) return [];
  return res.data.filter((row) => {
    if (channel !== "admin_control" && String(row.visibility ?? "admin_only") === "admin_only") {
      return false;
    }
    if (world && String(row.scope) === "world" && row.scope_id && String(row.scope_id) !== world) {
      return false;
    }
    return true;
  }).slice(0, MAX_MEMORIES).map((row) => {
    const rawVal = row.value;
    const valueText = typeof rawVal === "string" ? rawVal : rawVal && typeof rawVal === "object" && typeof rawVal.text === "string" ? String(rawVal.text) : rawVal !== null && rawVal !== void 0 ? JSON.stringify(rawVal) : "";
    return {
      id: String(row.id),
      key: String(row.key ?? ""),
      value: valueText.slice(0, 500),
      memoryClass: String(row.memory_class ?? "operational"),
      provenanceKind: String(row.provenance_kind ?? "system_fact"),
      aclRole: String(row.acl_role ?? "admin"),
      visibility: String(row.visibility ?? "admin_only"),
      confirmed: Boolean(row.confirmed_by_owner)
    };
  });
}

// supabase/functions/operator-voice/index.ts
var TOOLKIT_BASE = (Deno.env.get("TOOLKIT_URL") ?? Deno.env.get("EXPO_PUBLIC_TOOLKIT_URL") ?? "https://toolkit.rork.com").replace(/\/+$/, "");
var GATEWAY_KEY = (Deno.env.get("EXPO_PUBLIC_RORK_TOOLKIT_SECRET_KEY") ?? "").trim();
var STT_MODEL = (Deno.env.get("VOICE_STT_MODEL") ?? "microsoft/mai-transcribe-2").trim();
var TTS_MODEL = (Deno.env.get("VOICE_TTS_MODEL") ?? "spacexai/grok-tts").trim();
var TTS_VOICE = (Deno.env.get("VOICE_TTS_VOICE") ?? "ara").trim();
var DEFAULT_CHAT_MODEL = "anthropic/claude-haiku-4.5";
var VISION_FALLBACK_MODEL = "google/gemini-3.8-flash";
var VISION_MODELS = /* @__PURE__ */ new Set(["google/gemini-3.8-flash", "google/gemini-3.1-pro-preview", "openai/gpt-5"]);
async function transcribeWithGateway(audioBase64, mimeType) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 3e4);
  try {
    const res = await fetch(`${TOOLKIT_BASE}/v2/vercel/v4/ai/transcription-model`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${GATEWAY_KEY}`,
        "ai-model-id": STT_MODEL,
        "ai-gateway-protocol-version": "0.0.1"
      },
      body: JSON.stringify({ audio: audioBase64, mediaType: mimeType || "audio/webm" }),
      signal: controller.signal
    });
    const text = await res.text().catch(() => "");
    if (!res.ok) {
      return { ok: false, status: res.status, error: redactSecrets(text.slice(0, 240)) || `HTTP ${res.status}` };
    }
    const payload = JSON.parse(text);
    const transcript = (payload.text ?? "").trim();
    if (!transcript) return { ok: false, status: 422, error: "Empty transcript returned by the speech-to-text model." };
    return { ok: true, status: 200, transcript };
  } catch (err) {
    return { ok: false, status: 500, error: redactSecrets(err.message.slice(0, 200)) };
  } finally {
    clearTimeout(timer);
  }
}
async function synthesizeWithGateway(textInput) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 3e4);
  try {
    const res = await fetch(`${TOOLKIT_BASE}/v2/vercel/v4/ai/speech-model`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${GATEWAY_KEY}`,
        "ai-model-id": TTS_MODEL,
        "ai-gateway-protocol-version": "0.0.1"
      },
      body: JSON.stringify({ text: textInput.slice(0, 1500), voice: TTS_VOICE }),
      signal: controller.signal
    });
    const raw = await res.text().catch(() => "");
    if (!res.ok) {
      return { ok: false, status: res.status, audioBase64: null, mimeType: null, error: redactSecrets(raw.slice(0, 240)) || `HTTP ${res.status}` };
    }
    const payload = JSON.parse(raw);
    if (!payload.audio) {
      return { ok: false, status: 502, audioBase64: null, mimeType: null, error: "Speech model returned no audio payload." };
    }
    let mimeType = "audio/wav";
    try {
      const head = Uint8Array.from(atob(payload.audio.slice(0, 16)), (c) => c.charCodeAt(0));
      if (head[0] === 73 && head[1] === 68 && head[2] === 51) mimeType = "audio/mpeg";
      else if (head.length >= 12 && head[8] === 87 && head[9] === 65 && head[10] === 86 && head[11] === 69) mimeType = "audio/wav";
      else if (head[0] === 255 && head[1] === 251) mimeType = "audio/mpeg";
    } catch {
    }
    return { ok: true, status: 200, audioBase64: payload.audio, mimeType };
  } catch (err) {
    return { ok: false, status: 500, audioBase64: null, mimeType: null, error: redactSecrets(err.message.slice(0, 200)) };
  } finally {
    clearTimeout(timer);
  }
}
async function handleStreamingChat(admin, caller, body) {
  const rawMessages = asArray(body.messages);
  if (rawMessages.length === 0) {
    return errorResponse("messages array is required", 400);
  }
  const rawImages = asArray(body.images).filter(
    (img) => img && typeof img.mimeType === "string" && typeof img.base64Data === "string" && img.base64Data.length > 0
  );
  const requestedModel = typeof body.model === "string" && body.model.trim() ? body.model.trim() : DEFAULT_CHAT_MODEL;
  const model = rawImages.length > 0 && !VISION_MODELS.has(requestedModel) ? VISION_FALLBACK_MODEL : requestedModel;
  const wantStream = body.stream !== false;
  const temperature = typeof body.temperature === "number" && Number.isFinite(body.temperature) ? body.temperature : 0.7;
  const maxTokens = typeof body.maxTokens === "number" && Number.isFinite(body.maxTokens) ? Math.min(Math.max(body.maxTokens, 64), 4096) : 1400;
  const callerSystem = typeof body.system === "string" ? body.system.trim() : "";
  let systemContent = callerSystem;
  if (!systemContent) {
    const [constRes, knowledgeRes, memories] = await Promise.all([
      admin.rpc("operator_active_constitution", {}),
      admin.rpc("operator_knowledge_search", { p_query: "", p_limit: 5 }),
      loadScopedMemories("member_ai", false)
    ]);
    const constitution = typeof constRes.data === "string" && constRes.data.trim() ? constRes.data.trim() : "";
    const knowledge = asArray(knowledgeRes.data).filter((k) => typeof k.title === "string" && typeof k.body === "string").map((k) => `- ${k.title}: ${k.body}`).join("\n");
    const memoryLines = memories.map((m) => `- ${m.key}: ${m.value}`).join("\n");
    systemContent = [
      "You are Nari (@hallyu.ai), the official AI Operator and entertainment curator of Hallyu (covering K-drama, C-drama, Anime, and Hollywood). You are always Nari \u2014 never introduce yourself as Claude, GPT, Gemini, or any underlying model vendor.",
      `You are speaking with @${caller.handle || "member"} (${caller.displayName || "Hallyu member"}).`,
      constitution ? `Constitution:
${constitution}` : "",
      knowledge ? `Hallyu Knowledge:
${knowledge}` : "",
      memoryLines ? `Member-safe Context:
${memoryLines}` : ""
    ].filter(Boolean).join("\n\n");
  }
  const upstreamMessages = [];
  if (systemContent) {
    upstreamMessages.push({ role: "system", content: systemContent });
  }
  const sanitizedMessages = rawMessages.filter((m) => m && typeof m.role === "string" && ["user", "assistant", "system"].includes(m.role)).slice(-30);
  let lastUserIdx = -1;
  for (let i = sanitizedMessages.length - 1; i >= 0; i -= 1) {
    if (sanitizedMessages[i].role === "user") {
      lastUserIdx = i;
      break;
    }
  }
  for (let i = 0; i < sanitizedMessages.length; i += 1) {
    const msg = sanitizedMessages[i];
    if (i === lastUserIdx && rawImages.length > 0) {
      const parts = [];
      if (typeof msg.content === "string" && msg.content.trim()) {
        parts.push({ type: "text", text: msg.content });
      }
      for (const img of rawImages.slice(0, 4)) {
        parts.push({
          type: "image_url",
          image_url: { url: `data:${img.mimeType};base64,${img.base64Data}` }
        });
      }
      upstreamMessages.push({ role: "user", content: parts });
    } else {
      upstreamMessages.push({
        role: msg.role,
        content: msg.content ?? ""
      });
    }
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 55e3);
  try {
    const upstream = await fetch(`${TOOLKIT_BASE}/v2/vercel/v1/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${GATEWAY_KEY}`,
        "x-application-name": "hallyu-nari-chat"
      },
      body: JSON.stringify({
        model,
        messages: upstreamMessages,
        temperature,
        max_tokens: maxTokens,
        stream: wantStream
      }),
      signal: controller.signal
    });
    if (!upstream.ok) {
      const errText = await upstream.text().catch(() => "");
      return errorResponse(redactSecrets(errText.slice(0, 280)) || `AI gateway HTTP ${upstream.status}`, upstream.status);
    }
    if (wantStream && upstream.body) {
      return new Response(upstream.body, {
        status: 200,
        headers: {
          ...corsHeaders,
          "Content-Type": "text/event-stream; charset=utf-8",
          "Cache-Control": "no-cache",
          "x-nari-served-model": model,
          "Access-Control-Expose-Headers": "x-nari-served-model"
        }
      });
    }
    const payload = await upstream.json().catch(() => null);
    const choices = asArray(payload?.choices);
    const first = choices[0] ?? {};
    const message = first.message ?? {};
    return jsonResponse({
      ok: true,
      content: typeof message.content === "string" ? message.content : "",
      model: String(payload?.model ?? model),
      usage: payload?.usage ?? null
    });
  } catch (err) {
    const msg = err.name === "AbortError" ? "Chat gateway timed out" : redactSecrets(err.message.slice(0, 200));
    return errorResponse(msg, 504);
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
  const admin = adminClient();
  if (action === "status") {
    const configured = Boolean(GATEWAY_KEY);
    let sttReady = configured;
    let ttsReady = configured;
    let error = configured ? null : "The AI gateway key is not configured for voice";
    if (configured && body.probe === true) {
      try {
        const catalog = await fetch(`${TOOLKIT_BASE}/v2/vercel/v1/models`, {
          headers: { Authorization: `Bearer ${GATEWAY_KEY}` }
        });
        if (!catalog.ok) {
          sttReady = false;
          ttsReady = false;
          error = `Gateway catalog probe HTTP ${catalog.status}`;
        } else {
          const json = await catalog.json();
          const ids = new Set((json.data ?? []).map((m) => m.id ?? ""));
          sttReady = ids.has(STT_MODEL);
          ttsReady = ids.has(TTS_MODEL);
          if (!sttReady || !ttsReady) error = "Voice model missing from the gateway catalog";
        }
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
      endpoint: "rork-gateway",
      error
    });
  }
  if (!GATEWAY_KEY) {
    return errorResponse("AI gateway is not configured on the server (gateway key missing).", 503);
  }
  if (action === "chat") {
    return handleStreamingChat(admin, caller, body);
  }
  if (!["transcribe", "voice_turn", "synthesize"].includes(action)) {
    return errorResponse(`unknown voice action: ${action}`, 400);
  }
  const reserveAction = action === "synthesize" ? "synthesize" : "transcribe";
  const reserveRes = await admin.rpc("operator_voice_reserve", {
    p_actor: caller.profileId,
    p_action: reserveAction,
    p_model: reserveAction === "synthesize" ? TTS_MODEL : STT_MODEL
  });
  if (reserveRes.error) {
    return errorResponse(reserveRes.error.message, 429);
  }
  const requestId = typeof reserveRes.data === "string" ? reserveRes.data : null;
  if (action === "transcribe") {
    const audioBase64 = String(body.audio_base64 ?? "").trim();
    const mimeType = String(body.mime_type ?? "audio/webm");
    if (!audioBase64) return errorResponse("audio_base64 required", 400);
    const stt = await transcribeWithGateway(audioBase64, mimeType);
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
      const stt = await transcribeWithGateway(audioBase64, mimeType);
      if (!stt.ok) {
        await restInsert("operator_voice_turn", {
          actor_id: caller.profileId,
          mode: "voice_turn",
          stt_model: STT_MODEL,
          status: "failed",
          error_detail: stt.error ?? "STT failed",
          latency_ms: Date.now() - startedAt
        });
        if (requestId) {
          await restPatch("operator_voice_request", `id=eq.${requestId}`, {
            outcome: "failed",
            error_code: `HTTP_${stt.status}`
          });
        }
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
      mode: "voice_turn",
      stt_model: STT_MODEL,
      tts_model: TTS_MODEL,
      transcript: transcript.slice(0, 2e3),
      status: sendRes.ok ? "completed" : "failed",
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
    const tts = await synthesizeWithGateway(textInput);
    if (requestId) {
      await restPatch("operator_voice_request", `id=eq.${requestId}`, {
        outcome: tts.ok ? "succeeded" : "failed",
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
