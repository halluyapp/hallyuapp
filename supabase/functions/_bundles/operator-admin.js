// GENERATED FILE — do not edit by hand.
// Source: supabase/functions/operator-admin/index.ts (plus its imports from supabase/functions/_shared).
// Regenerate with: node scripts/build-operator-bundles.mjs
// supabase/functions/_shared/supabase.ts
var globalEnv = typeof Deno !== "undefined" ? Deno.env : { get: (k) => process.env[k] ?? "" };
var SUPABASE_URL = (globalEnv.get("SUPABASE_URL") ?? "").replace(/\/$/, "");
var SERVICE_ROLE_KEY = globalEnv.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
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
    if (opts?.head && this.method === "GET") this.method = "HEAD";
    return this;
  }
  update(values) {
    this.method = "PATCH";
    this.patchBody = values;
    return this;
  }
  insert(values) {
    this.method = "POST";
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
      if (this.method === "POST" && (k === "limit" || k === "order")) continue;
      url.searchParams.append(k, v);
    }
    const prefer = [];
    if (this.wantCount) prefer.push("count=exact");
    if (this.method === "PATCH") prefer.push("return=minimal");
    if (this.method === "POST") prefer.push("return=representation");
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
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, idempotency-key, accept",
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
var PROVIDER_SLUG_RE = /^[a-z0-9_.-]{2,48}$/;
function isValidProviderId(value) {
  return typeof value === "string" && PROVIDER_SLUG_RE.test(value.trim().toLowerCase());
}
function isPrivateIpv4(host) {
  const m = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host);
  if (!m) return false;
  const octets = m.slice(1, 5).map(Number);
  if (octets.some((o) => o < 0 || o > 255)) return true;
  const [a, b] = octets;
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 100 && b >= 64 && b <= 127) return true;
  return false;
}
function isSafeResearchUrl(rawUrl) {
  let parsed;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    return { ok: false, reason: "invalid_url" };
  }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    return { ok: false, reason: "unsupported_scheme" };
  }
  if (parsed.username || parsed.password) {
    return { ok: false, reason: "embedded_credentials_disallowed" };
  }
  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (!host || host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local") || host.endsWith(".internal") || host === "metadata.google.internal") {
    return { ok: false, reason: "internal_hostname_blocked" };
  }
  if (isPrivateIpv4(host)) {
    return { ok: false, reason: "private_ipv4_blocked" };
  }
  if (host === "::1" || host === "::" || host.startsWith("fc") || host.startsWith("fd") || host.startsWith("fe80") || host.startsWith("::ffff:")) {
    return { ok: false, reason: "private_ipv6_blocked" };
  }
  return { ok: true, url: parsed };
}
function isSafeProviderBaseUrl(rawUrl) {
  const safe = isSafeResearchUrl(rawUrl);
  if (!safe.ok) return safe;
  if (safe.url.protocol !== "https:") {
    return { ok: false, reason: "https_required_for_providers" };
  }
  return safe;
}
function redactSecrets(input) {
  return input.replace(/sbp_[0-9a-fA-F]{16,}/g, "[REDACTED_SBP_TOKEN]").replace(/sk-[a-zA-Z0-9_-]{12,}/g, "[REDACTED_API_KEY]").replace(/coa_[a-zA-Z0-9_-]{12,}/g, "[REDACTED_COARENA_KEY]").replace(/AIza[0-9A-Za-z_-]{20,}/g, "[REDACTED_GOOGLE_KEY]").replace(/Bearer\s+[A-Za-z0-9\-._~+/]+=*/gi, "Bearer [REDACTED_TOKEN]").replace(/eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/g, "[REDACTED_JWT]");
}
function isTimezoneValid(tz) {
  if (!tz || typeof tz !== "string") return false;
  try {
    Intl.DateTimeFormat("en-US", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}
function validateCampaignWindows(input) {
  if (!isTimezoneValid(input.timezone)) {
    return { valid: false, error: `invalid timezone: ${input.timezone}` };
  }
  const parse = (val) => {
    if (!val) return null;
    const ms = Date.parse(val);
    return Number.isFinite(ms) ? ms : NaN;
  };
  const s = parse(input.startsAt);
  const e = parse(input.endsAt);
  const ns = parse(input.nominationStartsAt);
  const ne = parse(input.nominationEndsAt);
  const vs = parse(input.votingStartsAt);
  const ve = parse(input.votingEndsAt);
  for (const [label, ms] of [
    ["startsAt", s],
    ["endsAt", e],
    ["nominationStartsAt", ns],
    ["nominationEndsAt", ne],
    ["votingStartsAt", vs],
    ["votingEndsAt", ve]
  ]) {
    if (ms !== null && Number.isNaN(ms)) {
      return { valid: false, error: `malformed timestamp for ${label}` };
    }
  }
  if (s !== null && e !== null && e <= s) {
    return { valid: false, error: "endsAt must be after startsAt" };
  }
  if (ns !== null && ne !== null && ne <= ns) {
    return { valid: false, error: "nominationEndsAt must be after nominationStartsAt" };
  }
  if (vs !== null && ve !== null && ve <= vs) {
    return { valid: false, error: "votingEndsAt must be after votingStartsAt" };
  }
  if (ne !== null && vs !== null && vs < ne) {
    return { valid: false, error: "voting cannot open before nomination phase ends" };
  }
  return { valid: true };
}

// supabase/functions/_shared/operator/rest.ts
var restGlobalEnv = typeof Deno !== "undefined" ? Deno.env : { get: (k) => process.env[k] ?? "" };
var SUPABASE_URL2 = (restGlobalEnv.get("SUPABASE_URL") ?? "").replace(/\/$/, "");
var SERVICE_ROLE_KEY2 = restGlobalEnv.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
function asArray(value) {
  return Array.isArray(value) ? value : [];
}
function asRecord(value) {
  return value && typeof value === "object" && !Array.isArray(value) ? value : {};
}
function firstRow(data) {
  if (Array.isArray(data)) return data[0] ?? null;
  if (data && typeof data === "object") return data;
  return null;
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
function restDelete(table, query) {
  return restRequest("DELETE", table, query, void 0, { Prefer: "return=representation" });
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
        const link = await admin.from("profile_auth_links").select("profile_id").eq("auth_sub", user.id).limit(1);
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
async function resolveAdminCaller(token) {
  const identity = await resolveCallerIdentity(token);
  if (!identity) return null;
  if (identity.role !== "admin" && identity.role !== "ceo") return null;
  return identity;
}

// supabase/functions/_shared/operator/providers.ts
var ProviderError = class extends Error {
  provider;
  status;
  code;
  retryable;
  constructor(provider, message, status, code, retryable) {
    super(redactSecrets(message));
    this.name = "ProviderError";
    this.provider = provider;
    this.status = status;
    this.code = code;
    this.retryable = retryable;
  }
};
var TOOLKIT_BASE = (Deno.env.get("TOOLKIT_URL") ?? Deno.env.get("EXPO_PUBLIC_TOOLKIT_URL") ?? "https://toolkit.rork.com").replace(/\/+$/, "");
var GEMINI_DEFAULT_BASE = "https://generativelanguage.googleapis.com/v1beta";
var STATIC_FALLBACKS = {
  rork: {
    id: "rork",
    providerType: "rork",
    baseUrl: `${TOOLKIT_BASE}/v2/vercel/v1`,
    customHeaders: {},
    capabilities: { chat: true, tools: true, vision: true, audio: true, stt: true, tts: true, image_generation: true },
    enabled: true
  },
  gemini: {
    id: "gemini",
    providerType: "gemini",
    baseUrl: GEMINI_DEFAULT_BASE,
    customHeaders: {},
    capabilities: { chat: true, tools: true, vision: true, audio: true, stt: true, tts: true, image_generation: false },
    enabled: true
  }
};
var runtimeCache = null;
var CACHE_TTL_MS = 15e3;
function clearProviderCache() {
  runtimeCache = null;
}
function sanitizeCustomHeaders(raw) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const blocked = /* @__PURE__ */ new Set(["host", "content-length", "authorization", "x-goog-api-key", "cookie", "connection"]);
  const out = {};
  for (const [k, v] of Object.entries(raw)) {
    const key = k.trim();
    if (!key || blocked.has(key.toLowerCase())) continue;
    if (typeof v === "string" && v.trim()) {
      out[key] = v.trim().slice(0, 500);
    }
  }
  return out;
}
async function loadProviderRuntime(provider, forceRefresh = false) {
  const slug = provider.trim().toLowerCase();
  const now = Date.now();
  if (!forceRefresh && runtimeCache && now - runtimeCache.loadedAt < CACHE_TTL_MS) {
    const cached = runtimeCache.map.get(slug);
    if (cached) return cached;
  }
  const res = await restSelect(
    "operator_provider",
    "select=provider,provider_type,base_url,custom_headers,capabilities,enabled"
  );
  if (res.ok && Array.isArray(res.data)) {
    const map = /* @__PURE__ */ new Map();
    for (const row of asArray(res.data)) {
      const id = String(row.provider ?? "").trim().toLowerCase();
      if (!id) continue;
      const pTypeRaw = String(row.provider_type ?? (id === "gemini" ? "gemini" : id === "rork" ? "rork" : "openai_compatible"));
      const providerType = pTypeRaw === "gemini" ? "gemini" : pTypeRaw === "rork" ? "rork" : "openai_compatible";
      const defaultBase = providerType === "gemini" ? GEMINI_DEFAULT_BASE : providerType === "rork" ? `${TOOLKIT_BASE}/v2/vercel/v1` : "";
      const rawUrl = String(row.base_url ?? defaultBase).trim().replace(/\/+$/, "");
      const capsObj = row.capabilities && typeof row.capabilities === "object" && !Array.isArray(row.capabilities) ? row.capabilities : {};
      map.set(id, {
        id,
        providerType,
        baseUrl: rawUrl || defaultBase,
        customHeaders: sanitizeCustomHeaders(row.custom_headers),
        capabilities: capsObj,
        enabled: row.enabled !== false
      });
    }
    runtimeCache = { loadedAt: now, map };
    const found = map.get(slug);
    if (found) return found;
  }
  if (STATIC_FALLBACKS[slug]) return STATIC_FALLBACKS[slug];
  throw new ProviderError(slug, `unknown provider: ${slug}`, 0, "unknown_provider", false);
}
async function vaultCredential(provider) {
  const url = (Deno.env.get("SUPABASE_URL") ?? "").trim();
  const serviceKey = (Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "").trim();
  if (!url || !serviceKey) return null;
  try {
    const response = await fetch(`${url}/rest/v1/rpc/operator_provider_secret`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        apikey: serviceKey,
        Authorization: `Bearer ${serviceKey}`
      },
      body: JSON.stringify({ p_provider: provider })
    });
    if (!response.ok) return null;
    const value = await response.json();
    return typeof value === "string" && value.trim() ? value.trim() : null;
  } catch {
    return null;
  }
}
async function providerCredential(provider) {
  const slug = provider.trim().toLowerCase();
  const vaultKey = await vaultCredential(slug);
  if (vaultKey) return vaultKey;
  if (slug === "rork") {
    const envKey = (Deno.env.get("EXPO_PUBLIC_RORK_TOOLKIT_SECRET_KEY") ?? "").trim();
    if (envKey) return envKey;
  }
  if (slug === "gemini") {
    const envKey = (Deno.env.get("GEMINI_API_KEY") ?? "").trim();
    if (envKey) return envKey;
  }
  const dynamicEnv = `${slug.replace(/[^a-z0-9]+/gi, "_").toUpperCase()}_API_KEY`;
  const customEnv = (Deno.env.get(dynamicEnv) ?? "").trim();
  if (customEnv) return customEnv;
  throw new ProviderError(slug, `No API key configured for provider "${slug}"`, 0, "missing_credential", false);
}
async function probeProvider(provider, model) {
  const startedAt = Date.now();
  try {
    const runtime = await loadProviderRuntime(provider, true);
    const safeBase = isSafeProviderBaseUrl(runtime.baseUrl);
    if (!safeBase.ok) {
      return { ok: false, status: 0, detail: `blocked url: ${safeBase.reason}`, latencyMs: Date.now() - startedAt };
    }
    const apiKey = await providerCredential(runtime.id);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15e3);
    let response;
    try {
      const url = `${runtime.baseUrl.replace(/\/+$/, "")}/models`;
      const headers = runtime.providerType === "gemini" ? { "x-goog-api-key": apiKey, "User-Agent": "aistudio-build", ...runtime.customHeaders } : { Authorization: `Bearer ${apiKey}`, ...runtime.customHeaders };
      response = await fetch(url, { method: "GET", headers, signal: controller.signal });
    } finally {
      clearTimeout(timer);
    }
    const latencyMs = Date.now() - startedAt;
    if (response.ok) return { ok: true, status: response.status, detail: `verified (${model})`, latencyMs };
    const text = (await response.text().catch(() => "")).slice(0, 160);
    return { ok: false, status: response.status, detail: redactSecrets(text) || `HTTP ${response.status}`, latencyMs };
  } catch (error) {
    const latencyMs = Date.now() - startedAt;
    if (error instanceof ProviderError) {
      return { ok: false, status: error.status, detail: `${error.code}: ${error.message.slice(0, 160)}`, latencyMs };
    }
    return { ok: false, status: 0, detail: redactSecrets(error.message.slice(0, 160)), latencyMs };
  }
}

// supabase/functions/operator-admin/index.ts
Deno.serve(async (request) => {
  if (request.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (request.method !== "POST") return errorResponse("POST only", 405);
  const header = request.headers.get("Authorization") ?? "";
  const token = header.startsWith("Bearer ") ? header.slice("Bearer ".length).trim() : "";
  if (!token) return errorResponse("authorization required", 401);
  const caller = await resolveAdminCaller(token);
  if (!caller) return errorResponse("admin access required", 403);
  let body = {};
  try {
    const text = await request.text();
    body = text ? JSON.parse(text) : {};
  } catch {
    return errorResponse("invalid JSON body", 400);
  }
  const action = String(body.action ?? "");
  const admin = adminClient();
  try {
    switch (action) {
      case "overview": {
        const [analytics, providers, workers, tasks, approvals, policyRes, deptsRes] = await Promise.all([
          admin.rpc("operator_platform_analytics", {}),
          admin.from("operator_provider").select("provider,label,model_id,enabled,is_default,health,last_ok_at,last_error_at,last_error_code,rpm_limit,provider_type"),
          admin.from("operator_worker_health").select("worker_id,last_seen_at,version,tasks_processed,last_error").order("last_seen_at", { ascending: false }).limit(5),
          admin.from("operator_task").select("status").limit(5e3),
          admin.from("operator_approval").select("id,status").eq("status", "pending"),
          admin.from("operator_policy").select("emergency_stop,autonomy").limit(1),
          restSelect("operator_department", "select=slug,name,enabled,autonomy_mode&order=name.asc")
        ]);
        const counts = {};
        for (const row of asArray(tasks.data)) {
          const key = String(row.status ?? "unknown");
          counts[key] = (counts[key] ?? 0) + 1;
        }
        const pol = asArray(policyRes.data)[0] ?? {};
        return jsonResponse({
          analytics: analytics.data ?? null,
          providers: providers.data ?? [],
          workers: workers.data ?? [],
          task_counts: counts,
          pending_approvals: asArray(approvals.data).length,
          emergency_stop: pol.emergency_stop === true,
          departments: deptsRes.ok ? deptsRes.data : [],
          caller
        });
      }
      case "conversations": {
        const result = await admin.from("operator_conversation").select("id,channel,member_profile_id,external_thread_id,subject,status,preferred_provider,preferred_model,last_inbound_at,last_outbound_at,created_at").order("last_inbound_at", { ascending: false, nullsFirst: false }).limit(60);
        const rows = asArray(result.data);
        const memberIds = Array.from(
          new Set(rows.map((r) => typeof r.member_profile_id === "string" ? r.member_profile_id : "").filter(Boolean))
        );
        const memberMap = /* @__PURE__ */ new Map();
        if (memberIds.length > 0) {
          const profilesRes = await admin.from("profiles").select("id,handle,display_name").in("id", memberIds);
          for (const p of asArray(profilesRes.data)) {
            memberMap.set(String(p.id), { handle: String(p.handle ?? ""), display_name: String(p.display_name ?? "") });
          }
        }
        return jsonResponse({
          conversations: rows.map((row) => {
            const m = typeof row.member_profile_id === "string" ? memberMap.get(row.member_profile_id) : void 0;
            return { ...row, member_handle: m?.handle ?? null, member_display_name: m?.display_name ?? null };
          })
        });
      }
      case "conversation": {
        const conversationId = String(body.conversation_id ?? "");
        if (!conversationId) return errorResponse("conversation_id required", 400);
        const [context, messages, recentTasks] = await Promise.all([
          admin.rpc("operator_conversation_context", { p_conversation: conversationId, p_limit: 60 }),
          admin.from("operator_message").select("id,direction,author_type,author_profile_id,body,delivery_status,created_at").eq("conversation_id", conversationId).order("created_at", { ascending: true }).limit(120),
          restSelect(
            "operator_task",
            `select=id,task_type,department,status,plan,steps,verification_status,verification_summary,requested_provider,requested_model,served_provider,served_model,fallback_used,substitution_reason,error_code,error_detail,created_at,updated_at,finished_at&conversation_id=eq.${conversationId}&order=created_at.desc&limit=10`
          )
        ]);
        return jsonResponse({
          context: context.data ?? null,
          messages: messages.data ?? [],
          tasks: recentTasks.ok ? recentTasks.data : []
        });
      }
      case "thread_status": {
        const conversationId = String(body.conversation_id ?? "").trim();
        const taskFilter = conversationId ? `conversation_id=eq.${conversationId}` : `requester_profile_id=eq.${caller.profileId}`;
        const [tasksRes, approvalsRes] = await Promise.all([
          restSelect(
            "operator_task",
            `select=id,task_type,department,status,plan,steps,verification_status,verification_summary,served_provider,served_model,fallback_used,substitution_reason,error_code,error_detail,created_at,updated_at&${taskFilter}&order=created_at.desc&limit=8`
          ),
          restSelect(
            "operator_approval",
            "select=id,task_id,action,required_role,status,risk_class,payload,payload_hash,expires_at,created_at&status=eq.pending&order=created_at.desc&limit=10"
          )
        ]);
        return jsonResponse({
          tasks: tasksRes.ok ? tasksRes.data : [],
          pending_approvals: approvalsRes.ok ? approvalsRes.data : []
        });
      }
      case "admin_message": {
        const text = String(body.body ?? "").trim();
        if (!text) return errorResponse("body required", 400);
        const conversationId = body.conversation_id ? String(body.conversation_id) : String(
          (await admin.rpc("operator_ensure_conversation", {
            p_channel: "admin_control",
            p_member: caller.profileId,
            p_thread: null,
            p_subject: "Admin control"
          })).data ?? ""
        );
        if (!conversationId) return errorResponse("could not open admin conversation", 500);
        const inserted = await restInsert("operator_message", {
          conversation_id: conversationId,
          direction: "inbound",
          author_profile_id: caller.profileId,
          author_type: "staff",
          body: text.slice(0, 4e3),
          delivery_status: "not_required"
        });
        if (!inserted.ok) return errorResponse("could not record message", 500);
        const department = typeof body.department === "string" ? body.department : void 0;
        const provider = typeof body.provider === "string" ? body.provider : void 0;
        const model = typeof body.model === "string" ? body.model : void 0;
        const task = await admin.rpc("operator_create_task", {
          p_task_type: "admin_command",
          p_input: {
            instruction: text.slice(0, 4e3),
            conversation_id: conversationId,
            ...department ? { department } : {},
            ...provider ? { provider } : {},
            ...model ? { model } : {}
          },
          p_conversation: conversationId,
          p_requester: caller.profileId,
          p_destination_type: "operator_conversation",
          p_destination_id: conversationId,
          p_idempotency_key: `admin:${caller.profileId}:${Date.now()}`,
          p_priority: 2,
          p_source_event: null
        });
        if (task.error) return errorResponse(`could not queue command: ${task.error.message}`, 500);
        return jsonResponse({ ok: true, conversation_id: conversationId, task_id: task.data });
      }
      case "tasks": {
        const status = body.status ? String(body.status) : "";
        const dept = body.department ? String(body.department) : "";
        const limit = Math.min(Math.max(Number(body.limit ?? 50), 1), 100);
        const filters = [
          "select=id,task_type,department,status,priority,attempt_count,max_attempts,error_code,error_detail,provider,model,requested_provider,requested_model,served_provider,served_model,model_substituted,substitution_reason,fallback_used,plan,steps,verification_status,verification_summary,dead_lettered_at,dead_letter_reason,cancelled_at,created_at,updated_at,available_at,finished_at",
          status ? `status=eq.${encodeURIComponent(status)}` : "",
          dept ? `department=eq.${encodeURIComponent(dept)}` : "",
          "order=created_at.desc",
          `limit=${limit}`
        ].filter(Boolean).join("&");
        const res = await restSelect("operator_task", filters);
        if (!res.ok) return errorResponse(res.error ?? "failed loading tasks", 500);
        return jsonResponse({ tasks: res.data ?? [] });
      }
      case "task_detail": {
        const taskId = String(body.task_id ?? "");
        if (!taskId) return errorResponse("task_id required", 400);
        const [taskRes, toolsRes, auditRes] = await Promise.all([
          restSelect("operator_task", `select=*&id=eq.${taskId}&limit=1`),
          restSelect("operator_tool_call", `select=id,tool,args,result,outcome,error_code,error_detail,duration_ms,created_at&task_id=eq.${taskId}&order=created_at.asc`),
          restSelect("operator_audit", `select=id,action,outcome,actor_type,details,created_at&task_id=eq.${taskId}&order=created_at.asc`)
        ]);
        return jsonResponse({
          task: firstRow(taskRes.data),
          tool_calls: toolsRes.ok ? toolsRes.data : [],
          audit: auditRes.ok ? auditRes.data : []
        });
      }
      case "task_retry":
      case "task_dead_letter_recover": {
        const taskId = String(body.task_id ?? "");
        if (!taskId) return errorResponse("task_id required", 400);
        const patched = await restPatch("operator_task", `id=eq.${taskId}`, {
          status: "queued",
          available_at: (/* @__PURE__ */ new Date()).toISOString(),
          error_code: null,
          error_detail: null,
          dead_lettered_at: null,
          dead_letter_reason: null,
          lease_owner: null,
          lease_expires_at: null,
          attempt_count: 0
        });
        if (!patched.ok) return errorResponse(patched.error ?? "retry failed", 500);
        const row = firstRow(patched.data);
        return jsonResponse({ ok: true, task: row });
      }
      case "task_cancel": {
        const taskId = String(body.task_id ?? "");
        if (!taskId) return errorResponse("task_id required", 400);
        const reason = String(body.reason ?? "Cancelled by administrator");
        const cancelRes = await admin.rpc("operator_cancel_task", {
          p_task_id: taskId,
          p_actor_id: caller.profileId,
          p_reason: reason.slice(0, 300)
        });
        if (cancelRes.error) return errorResponse(cancelRes.error.message, 500);
        return jsonResponse({ ok: true, result: cancelRes.data });
      }
      case "departments": {
        const [deptsRes, taskStatsRes] = await Promise.all([
          restSelect("operator_department", "select=*&order=name.asc"),
          restSelect("operator_task", "select=department,status&limit=1000")
        ]);
        const countsByDept = {};
        for (const t of asArray(taskStatsRes.data)) {
          const slug = String(t.department ?? "administrative_ops");
          if (!countsByDept[slug]) countsByDept[slug] = { total: 0, failed: 0, active: 0 };
          countsByDept[slug].total += 1;
          const st = String(t.status ?? "");
          if (["failed", "dead", "dead_letter"].includes(st)) countsByDept[slug].failed += 1;
          if (["queued", "leased", "running", "executing", "awaiting_approval"].includes(st)) countsByDept[slug].active += 1;
        }
        return jsonResponse({
          departments: deptsRes.ok ? deptsRes.data : [],
          stats: countsByDept
        });
      }
      case "department_update": {
        const slug = String(body.slug ?? "");
        if (!slug) return errorResponse("slug required", 400);
        const patch = { updated_by: caller.profileId, updated_at: (/* @__PURE__ */ new Date()).toISOString() };
        if (typeof body.enabled === "boolean") patch.enabled = body.enabled;
        if (typeof body.autonomy_mode === "string" && ["autonomous", "supervised", "paused"].includes(body.autonomy_mode)) {
          patch.autonomy_mode = body.autonomy_mode;
        }
        if (typeof body.routing_role === "string") patch.routing_role = body.routing_role;
        const res = await restPatch("operator_department", `slug=eq.${encodeURIComponent(slug)}`, patch);
        if (!res.ok) return errorResponse(res.error ?? "department update failed", 500);
        return jsonResponse({ ok: true, department: firstRow(res.data) });
      }
      case "campaigns": {
        const [campRes, actRes] = await Promise.all([
          restSelect("operator_campaign", "select=*&order=created_at.desc&limit=60"),
          restSelect("operator_campaign_action", "select=*&order=run_at.desc&limit=100")
        ]);
        if (!campRes.ok) return errorResponse(campRes.error ?? "campaigns fetch failed", 500);
        return jsonResponse({
          campaigns: campRes.data ?? [],
          actions: actRes.ok ? actRes.data ?? [] : []
        });
      }
      case "campaign_save": {
        const tz = String(body.timezone ?? "UTC");
        const check = validateCampaignWindows({
          timezone: tz,
          startsAt: body.starts_at ? String(body.starts_at) : null,
          endsAt: body.ends_at ? String(body.ends_at) : null
        });
        if (!check.valid) return errorResponse(check.error, 400);
        const rpcRes = await fetch(`${SUPABASE_URL2}/rest/v1/rpc/operator_campaign_save`, {
          method: "POST",
          headers: {
            apikey: SERVICE_ROLE_KEY2,
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json"
          },
          body: JSON.stringify({
            p_id: body.id ?? null,
            p_expected_version: body.expected_version ?? null,
            p_name: String(body.name ?? ""),
            p_kind: String(body.kind ?? "campaign"),
            p_description: String(body.description ?? ""),
            p_objective: String(body.objective ?? ""),
            p_timezone: tz,
            p_starts_at: body.starts_at ?? null,
            p_ends_at: body.ends_at ?? null,
            p_status: String(body.status ?? "draft")
          })
        });
        const text = await rpcRes.text().catch(() => "");
        if (!rpcRes.ok) return errorResponse(text.slice(0, 300) || "campaign save failed", 400);
        return jsonResponse({ ok: true, campaign: text ? JSON.parse(text) : null });
      }
      case "campaign_schedule": {
        const rpcRes = await fetch(`${SUPABASE_URL2}/rest/v1/rpc/operator_campaign_schedule`, {
          method: "POST",
          headers: {
            apikey: SERVICE_ROLE_KEY2,
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json"
          },
          body: JSON.stringify({
            p_campaign: body.campaign_id,
            p_expected_version: body.expected_version ?? 1,
            p_series: body.series_id ?? crypto.randomUUID(),
            p_body: String(body.body ?? ""),
            p_at: String(body.run_at ?? new Date(Date.now() + 6e4).toISOString()),
            p_timezone: String(body.timezone ?? "UTC"),
            p_repeat_days: Number(body.repeat_days ?? 0),
            p_count: Number(body.count ?? 1)
          })
        });
        const text = await rpcRes.text().catch(() => "");
        if (!rpcRes.ok) return errorResponse(text.slice(0, 300) || "campaign schedule failed", 400);
        return jsonResponse({ ok: true, result: text ? JSON.parse(text) : null });
      }
      case "campaign_action_cancel": {
        const rpcRes = await fetch(`${SUPABASE_URL2}/rest/v1/rpc/operator_campaign_action_cancel`, {
          method: "POST",
          headers: { apikey: SERVICE_ROLE_KEY2, Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
          body: JSON.stringify({ p_action: body.action_id })
        });
        const text = await rpcRes.text().catch(() => "");
        if (!rpcRes.ok) return errorResponse(text.slice(0, 300) || "cancel action failed", 400);
        return jsonResponse({ ok: true });
      }
      case "campaign_ballot_launch": {
        const rpcRes = await fetch(`${SUPABASE_URL2}/rest/v1/rpc/operator_campaign_ballot_launch`, {
          method: "POST",
          headers: { apikey: SERVICE_ROLE_KEY2, Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
          body: JSON.stringify({
            p_campaign: body.campaign_id,
            p_version: Number(body.expected_version ?? 1),
            p_key: body.key ?? crypto.randomUUID(),
            p_question: String(body.question ?? ""),
            p_options: asArray(body.options),
            p_closes: String(body.closes_at ?? ""),
            p_month: body.ballot_month ?? null
          })
        });
        const text = await rpcRes.text().catch(() => "");
        if (!rpcRes.ok) return errorResponse(text.slice(0, 300) || "ballot launch failed", 400);
        return jsonResponse({ ok: true, result: text ? JSON.parse(text) : null });
      }
      case "campaign_finish": {
        const rpcRes = await fetch(`${SUPABASE_URL2}/rest/v1/rpc/operator_campaign_finish`, {
          method: "POST",
          headers: { apikey: SERVICE_ROLE_KEY2, Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
          body: JSON.stringify({
            p_campaign: body.campaign_id,
            p_version: Number(body.expected_version ?? 1),
            p_cancel: Boolean(body.cancel)
          })
        });
        const text = await rpcRes.text().catch(() => "");
        if (!rpcRes.ok) return errorResponse(text.slice(0, 300) || "campaign finish failed", 400);
        return jsonResponse({ ok: true, result: text ? JSON.parse(text) : null });
      }
      case "campaign_report": {
        const rpcRes = await fetch(`${SUPABASE_URL2}/rest/v1/rpc/operator_campaign_report`, {
          method: "POST",
          headers: { apikey: SERVICE_ROLE_KEY2, Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
          body: JSON.stringify({ p_campaign: body.campaign_id })
        });
        const text = await rpcRes.text().catch(() => "");
        if (!rpcRes.ok) return errorResponse(text.slice(0, 300) || "report failed", 400);
        return jsonResponse({ ok: true, report: text ? JSON.parse(text) : null });
      }
      case "content_list": {
        const [draftsRes, recentPostsRes] = await Promise.all([
          restSelect("operator_post_draft", "select=*&order=updated_at.desc&limit=50"),
          restSelect("posts", "select=id,title,body,world,type,state,created_at&author_id=eq.a1111111-1111-4111-8111-111111111111&order=created_at.desc&limit=30")
        ]);
        return jsonResponse({
          drafts: draftsRes.ok ? draftsRes.data ?? [] : [],
          published: recentPostsRes.ok ? recentPostsRes.data ?? [] : []
        });
      }
      case "content_draft_save": {
        const id = body.id ? String(body.id) : null;
        const payload = {
          author_id: "a1111111-1111-4111-8111-111111111111",
          world: body.world ? String(body.world) : null,
          post_type: String(body.post_type ?? "post"),
          title: body.title ? String(body.title) : null,
          body: String(body.body ?? "").trim(),
          status: String(body.status ?? "draft"),
          updated_at: (/* @__PURE__ */ new Date()).toISOString()
        };
        if (!payload.body) return errorResponse("draft body is required", 400);
        const res = id ? await restPatch("operator_post_draft", `id=eq.${id}`, payload) : await restInsert("operator_post_draft", payload);
        if (!res.ok) return errorResponse(res.error ?? "draft save failed", 500);
        return jsonResponse({ ok: true, draft: firstRow(res.data) });
      }
      case "content_draft_publish": {
        const id = String(body.id ?? "");
        if (!id) return errorResponse("draft id required", 400);
        const draftRes = await restSelect("operator_post_draft", `select=*&id=eq.${id}&limit=1`);
        const draft = firstRow(draftRes.data);
        if (!draft) return errorResponse("draft not found", 404);
        const created = await admin.rpc("operator_create_post", {
          p_title: draft.title ?? null,
          p_body: String(draft.body ?? ""),
          p_type: String(draft.post_type ?? "post"),
          p_world: draft.world ?? null,
          p_kind: null,
          p_spoiler: String(draft.spoiler ?? "none"),
          p_visibility: "public",
          p_hashtags: asArray(draft.hashtags)
        });
        if (created.error) return errorResponse(created.error.message, 500);
        const postId = String(created.data?.post_id ?? "");
        const mediaRefs = asArray(draft.media_refs).slice(0, 4);
        const attachedMedia = [];
        if (postId && mediaRefs.length > 0 && SUPABASE_URL2 && SERVICE_ROLE_KEY2) {
          let position = 0;
          const staffAuthorId = String(draft.author_id ?? "a1111111-1111-4111-8111-111111111111");
          for (const ref of mediaRefs) {
            if (position >= 4) break;
            const existingPath = typeof ref.storage_path === "string" ? ref.storage_path.trim() : "";
            const rawUrl = typeof ref.url === "string" ? ref.url.trim() : "";
            try {
              let storagePath = existingPath.startsWith(`u/${staffAuthorId}/`) ? existingPath : "";
              if (!storagePath && rawUrl) {
                const safe = isSafeResearchUrl(rawUrl);
                if (!safe.ok) continue;
                const ctrl = new AbortController();
                const timer = setTimeout(() => ctrl.abort(), 15e3);
                let imgBytes = null;
                let mimeType = "image/jpeg";
                try {
                  const res = await fetch(safe.url.toString(), {
                    headers: { "User-Agent": "HallyuOperator/3.0 (media-upload; contact: staff@hallyu.app)", Accept: "image/*" },
                    signal: ctrl.signal
                  });
                  if (res.ok) {
                    const hdr = (res.headers.get("content-type") || "").toLowerCase().split(";")[0].trim();
                    if (/^image\/(jpeg|jpg|png|webp|gif)$/.test(hdr)) mimeType = hdr;
                    const buf = new Uint8Array(await res.arrayBuffer());
                    if (buf.byteLength > 0 && buf.byteLength <= 8 * 1024 * 1024) imgBytes = buf;
                  }
                } finally {
                  clearTimeout(timer);
                }
                if (!imgBytes) continue;
                const ext = mimeType === "image/png" ? "png" : mimeType === "image/webp" ? "webp" : mimeType === "image/gif" ? "gif" : "jpg";
                storagePath = `u/${staffAuthorId}/nari_${crypto.randomUUID()}.${ext}`;
                const upRes = await fetch(`${SUPABASE_URL2.replace(/\/+$/, "")}/storage/v1/object/media/${storagePath}`, {
                  method: "PUT",
                  headers: {
                    apikey: SERVICE_ROLE_KEY2,
                    Authorization: `Bearer ${SERVICE_ROLE_KEY2}`,
                    "Content-Type": mimeType,
                    "x-upsert": "false"
                  },
                  body: imgBytes
                });
                if (!upRes.ok) continue;
              }
              if (storagePath) {
                const attached = await admin.rpc("operator_attach_post_media", {
                  p_post_id: postId,
                  p_storage_path: storagePath,
                  p_kind: "image",
                  p_position: position++
                });
                if (!attached.error && attached.data) attachedMedia.push(attached.data);
              }
            } catch {
            }
          }
        }
        await restPatch("operator_post_draft", `id=eq.${id}`, {
          status: "published",
          published_post_id: postId || null,
          reviewed_by: caller.profileId,
          reviewed_at: (/* @__PURE__ */ new Date()).toISOString(),
          published_at: (/* @__PURE__ */ new Date()).toISOString()
        });
        return jsonResponse({ ok: true, post_id: postId, media: attachedMedia });
      }
      case "content_draft_delete": {
        const id = String(body.id ?? "");
        if (!id) return errorResponse("draft id required", 400);
        const res = await restDelete("operator_post_draft", `id=eq.${id}`);
        if (!res.ok) return errorResponse(res.error ?? "delete failed", 500);
        return jsonResponse({ ok: true });
      }
      case "moderation": {
        const [queue, cases] = await Promise.all([
          admin.rpc("operator_moderation_queue", { p_limit: 50 }),
          admin.from("operator_moderation_case").select("id,target_type,target_id,rule_code,rule_text,confidence,decision,action_taken,appeal_status,created_at").order("created_at", { ascending: false }).limit(50)
        ]);
        return jsonResponse({ queue: queue.data ?? [], cases: cases.data ?? [] });
      }
      case "moderation_decide": {
        const targetType = String(body.target_type ?? "");
        const targetId = String(body.target_id ?? "");
        const modAction = String(body.mod_action ?? "remove");
        const reason = String(body.reason ?? "Moderator decision from Command Centre");
        if (!targetType || !targetId) return errorResponse("target_type and target_id required", 400);
        const res = await admin.rpc("operator_moderate_content", {
          p_target_type: targetType,
          p_target_id: targetId,
          p_action: modAction,
          p_reason: reason.slice(0, 500),
          p_case_id: null
        });
        if (res.error) return errorResponse(res.error.message, 500);
        return jsonResponse({ ok: true, result: res.data });
      }
      case "research": {
        const result = await restSelect("operator_research_item", "select=*&order=created_at.desc&limit=60");
        return jsonResponse({ research: result.ok ? result.data ?? [] : [] });
      }
      case "research_run": {
        const topic = String(body.topic ?? "Trending K-drama, C-drama & anime releases");
        const task = await admin.rpc("operator_create_task", {
          p_task_type: "entertainment_digest",
          p_input: { instruction: topic, topic },
          p_conversation: null,
          p_requester: caller.profileId,
          p_destination_type: null,
          p_destination_id: null,
          p_idempotency_key: `research:${caller.profileId}:${Date.now()}`,
          p_priority: 3,
          p_source_event: null
        });
        if (task.error) return errorResponse(task.error.message, 500);
        return jsonResponse({ ok: true, task_id: task.data });
      }
      case "research_update_verification": {
        const id = String(body.id ?? "");
        const verification = String(body.verification ?? "unverified");
        if (!id) return errorResponse("id required", 400);
        const res = await restPatch("operator_research_item", `id=eq.${id}`, { verification });
        if (!res.ok) return errorResponse(res.error ?? "update failed", 500);
        return jsonResponse({ ok: true, item: firstRow(res.data) });
      }
      case "schedules": {
        const res = await restSelect("operator_schedule", "select=*&order=name.asc");
        if (!res.ok) return errorResponse(res.error ?? "schedules failed", 500);
        const schedules = asArray(res.data).map((row) => ({
          ...row,
          cadence_seconds: row.interval_seconds ?? null,
          input: row.payload ?? null
        }));
        return jsonResponse({ schedules });
      }
      case "schedule_toggle": {
        const name = String(body.name ?? "");
        if (!name || typeof body.enabled !== "boolean") return errorResponse("name and boolean enabled required", 400);
        const res = await restPatch("operator_schedule", `name=eq.${encodeURIComponent(name)}`, {
          enabled: body.enabled,
          paused_reason: body.enabled ? null : "Paused from Command Centre"
        });
        if (!res.ok) return errorResponse(res.error ?? "schedule toggle failed", 500);
        return jsonResponse({ ok: true, schedule: firstRow(res.data) });
      }
      case "schedule_save": {
        const name = String(body.name ?? "").trim();
        const taskType = String(body.task_type ?? "").trim();
        if (!name || !taskType) return errorResponse("name and task_type required", 400);
        const res = await restInsert("operator_schedule", {
          name,
          task_type: taskType,
          label: body.label ? String(body.label) : name,
          interval_seconds: Number(body.interval_seconds ?? 3600),
          timezone: String(body.timezone ?? "UTC"),
          enabled: body.enabled !== false,
          created_by: caller.profileId,
          next_run_at: (/* @__PURE__ */ new Date()).toISOString()
        });
        if (!res.ok) return errorResponse(res.error ?? "schedule create failed", 500);
        return jsonResponse({ ok: true, schedule: firstRow(res.data) });
      }
      case "analytics_intelligence": {
        const [analyticsRes, usageRes, tasksRes] = await Promise.all([
          admin.rpc("operator_platform_analytics", {}),
          restSelect("operator_provider_usage", "select=provider,model,served_model,outcome,input_tokens,output_tokens,total_tokens,latency_ms,substituted,created_at&order=created_at.desc&limit=300"),
          restSelect("operator_task", "select=department,status,verification_status,attempt_count,created_at&order=created_at.desc&limit=500")
        ]);
        return jsonResponse({
          analytics: analyticsRes.data ?? null,
          usage: usageRes.ok ? usageRes.data ?? [] : [],
          tasks: tasksRes.ok ? tasksRes.data ?? [] : [],
          generated_at: (/* @__PURE__ */ new Date()).toISOString()
        });
      }
      case "memory_list": {
        const memClass = body.memory_class ? String(body.memory_class) : "";
        const q = [
          "select=id,scope,scope_id,key,value,category,memory_class,provenance_kind,acl_role,visibility,confirmed_by_owner,archived_at,created_at,updated_at",
          memClass ? `memory_class=eq.${encodeURIComponent(memClass)}` : "",
          "archived_at=is.null",
          "order=updated_at.desc",
          "limit=80"
        ].filter(Boolean).join("&");
        const [memRes, knowRes] = await Promise.all([
          restSelect("operator_memory", q),
          restSelect("operator_knowledge", "select=slug,title,body,source_url,visibility,version,is_active,updated_at&order=updated_at.desc&limit=60")
        ]);
        const memories = asArray(memRes.ok ? memRes.data : []).map((m) => ({
          ...m,
          value: typeof m.value === "string" ? m.value : m.value && typeof m.value === "object" && "text" in m.value && typeof m.value.text === "string" ? String(m.value.text) : JSON.stringify(m.value ?? "")
        }));
        return jsonResponse({
          memories,
          knowledge: knowRes.ok ? knowRes.data ?? [] : []
        });
      }
      case "memory_upsert": {
        const id = body.id ? String(body.id) : null;
        const key = String(body.key ?? "").trim();
        const value = String(body.value ?? "").trim();
        if (!key || !value) return errorResponse("key and value required", 400);
        const rawScope = String(body.scope ?? "operational");
        const scope = ["member", "admin", "operational", "platform", "research"].includes(rawScope) ? rawScope : "operational";
        const rawAcl = String(body.acl_role ?? "admin");
        const aclRole = ["member", "moderator", "admin"].includes(rawAcl) ? rawAcl : "admin";
        const visibility = aclRole === "member" ? "owner_only" : aclRole === "moderator" ? "moderator_safe" : "admin_only";
        const payload = {
          scope,
          scope_id: body.scope_id ? String(body.scope_id) : scope === "member" ? caller.profileId : null,
          key: key.slice(0, 120),
          value: { text: value.slice(0, 1e3) },
          memory_class: String(body.memory_class ?? "operational"),
          provenance_kind: "user_stated",
          acl_role: aclRole,
          visibility,
          confirmed_by_owner: body.confirmed_by_owner !== false,
          created_by: caller.profileId,
          updated_at: (/* @__PURE__ */ new Date()).toISOString()
        };
        const res = id ? await restPatch("operator_memory", `id=eq.${id}`, payload) : await restInsert("operator_memory", payload);
        if (!res.ok) return errorResponse(res.error ?? "memory upsert failed", 500);
        return jsonResponse({ ok: true, memory: firstRow(res.data) });
      }
      case "memory_delete": {
        const id = String(body.id ?? "");
        if (!id) return errorResponse("id required", 400);
        const res = await restPatch("operator_memory", `id=eq.${id}`, { archived_at: (/* @__PURE__ */ new Date()).toISOString() });
        if (!res.ok) return errorResponse(res.error ?? "memory archive failed", 500);
        return jsonResponse({ ok: true });
      }
      case "providers": {
        const [provRes, modRes, usageRes, policyRes] = await Promise.all([
          restSelect("operator_provider", "select=*&order=priority.asc"),
          restSelect("operator_model", "select=provider_id,model_id,route_key,label,tier,enabled,is_default,supports_tools,supports_vision,supports_audio,supports_image_generation,health_status&order=sort_order.asc"),
          restSelect("operator_provider_usage", "select=provider,model,served_model,outcome,input_tokens,output_tokens,total_tokens,latency_ms,substituted,substitution_reason,fallback_from_provider,created_at&order=created_at.desc&limit=200"),
          restSelect("operator_policy", "select=providers&limit=1")
        ]);
        const provList = asArray(provRes.ok ? provRes.data : []);
        const secretFlags = await Promise.all(
          provList.map(async (p) => {
            const slug = String(p.provider ?? "");
            try {
              await providerCredential(slug);
              return [slug, true];
            } catch {
              return [slug, false];
            }
          })
        );
        const secretMap = new Map(secretFlags);
        return jsonResponse({
          providers: provList.map((p) => ({ ...p, has_secret: secretMap.get(String(p.provider ?? "")) === true })),
          models: modRes.ok ? modRes.data ?? [] : [],
          recent_usage: usageRes.ok ? usageRes.data ?? [] : [],
          routing_policy: firstRow(policyRes.data)?.providers ?? {}
        });
      }
      case "provider_probe": {
        clearProviderCache();
        const providerRaw = String(body.provider ?? "");
        if (!isValidProviderId(providerRaw)) return errorResponse("valid provider required", 400);
        const provLookup = await restSelect("operator_provider", `select=model_id&provider=eq.${providerRaw}&limit=1`);
        const defaultFallback = providerRaw === "coarena" ? "gpt-6-luna" : "gemini-3.5-flash-lite";
        const model = String(body.model ?? firstRow(provLookup.data)?.model_id ?? defaultFallback);
        const probe = await probeProvider(providerRaw, model);
        await restPatch("operator_provider", `provider=eq.${providerRaw}`, {
          health: probe.ok ? "healthy" : probe.status === 402 ? "billing_error" : probe.status === 401 ? "auth_error" : probe.status === 403 ? "unavailable" : "degraded",
          ...probe.ok ? { last_ok_at: (/* @__PURE__ */ new Date()).toISOString(), last_error_code: null } : { last_error_at: (/* @__PURE__ */ new Date()).toISOString(), last_error_detail: probe.detail },
          updated_at: (/* @__PURE__ */ new Date()).toISOString()
        });
        return jsonResponse({ ok: true, provider: providerRaw, model, probe });
      }
      case "provider_toggle": {
        clearProviderCache();
        const providerRaw = String(body.provider ?? "");
        if (!isValidProviderId(providerRaw) || typeof body.enabled !== "boolean") {
          return errorResponse("provider and boolean enabled required", 400);
        }
        const res = await restPatch("operator_provider", `provider=eq.${providerRaw}`, {
          enabled: body.enabled,
          updated_at: (/* @__PURE__ */ new Date()).toISOString()
        });
        if (!res.ok) return errorResponse(res.error ?? "provider toggle failed", 500);
        return jsonResponse({ ok: true });
      }
      case "provider_upsert": {
        clearProviderCache();
        const slug = String(body.provider ?? "").trim().toLowerCase();
        if (!isValidProviderId(slug)) {
          return errorResponse("provider slug must be 2\u201348 lowercase letters, numbers, dots, underscores, or hyphens", 400);
        }
        const label = String(body.label ?? slug).trim().slice(0, 100);
        const modelId = String(body.model_id ?? "").trim().slice(0, 160);
        if (!modelId) return errorResponse("default model_id is required", 400);
        const pTypeRaw = String(body.provider_type ?? (slug === "gemini" ? "gemini" : slug === "rork" ? "rork" : "openai_compatible"));
        const providerType = pTypeRaw === "gemini" ? "gemini" : pTypeRaw === "rork" ? "rork" : "openai_compatible";
        const baseUrl = String(body.base_url ?? "").trim().replace(/\/+$/, "");
        const safe = isSafeProviderBaseUrl(baseUrl);
        if (!safe.ok) return errorResponse(`Invalid base URL: ${safe.reason}`, 400);
        const caps = asRecord(body.capabilities);
        const capabilities = {
          chat: caps.chat !== false,
          tools: caps.tools !== false,
          vision: caps.vision === true,
          streaming: caps.streaming !== false,
          json: caps.json !== false,
          reasoning: caps.reasoning === true,
          audio: caps.audio === true || caps.stt === true || caps.tts === true,
          stt: caps.stt === true,
          tts: caps.tts === true,
          image_generation: caps.image_generation === true
        };
        const customHeaders = body.custom_headers && typeof body.custom_headers === "object" && !Array.isArray(body.custom_headers) ? body.custom_headers : {};
        const existing = await restSelect("operator_provider", `select=provider&provider=eq.${encodeURIComponent(slug)}&limit=1`);
        const rowPayload = {
          provider: slug,
          label,
          model_id: modelId,
          base_url: baseUrl,
          provider_type: providerType,
          capabilities,
          custom_headers: customHeaders,
          priority: typeof body.priority === "number" ? Math.trunc(body.priority) : 20,
          enabled: body.enabled !== false,
          notes: body.notes ? String(body.notes).slice(0, 300) : `Custom ${providerType} adapter`,
          updated_at: (/* @__PURE__ */ new Date()).toISOString()
        };
        const upRes = firstRow(existing.data) ? await restPatch("operator_provider", `provider=eq.${encodeURIComponent(slug)}`, rowPayload) : await restInsert("operator_provider", { ...rowPayload, is_default: false, health: "unknown" });
        if (!upRes.ok) return errorResponse(upRes.error ?? "provider save failed", 500);
        const routeKey = `${slug}:${modelId}`;
        const existingModel = await restSelect("operator_model", `select=id&route_key=eq.${encodeURIComponent(routeKey)}&limit=1`);
        const modelPayload = {
          provider_id: slug,
          model_id: modelId,
          route_key: routeKey,
          label: `${label} \xB7 ${modelId}`,
          tier: capabilities.reasoning ? "reasoning_pro" : "standard",
          enabled: body.enabled !== false,
          supports_tools: capabilities.tools,
          supports_vision: capabilities.vision,
          supports_streaming: capabilities.streaming,
          supports_json: capabilities.json,
          supports_reasoning: capabilities.reasoning,
          supports_audio: capabilities.audio,
          supports_image_generation: capabilities.image_generation,
          health_status: "unknown",
          updated_at: (/* @__PURE__ */ new Date()).toISOString()
        };
        if (firstRow(existingModel.data)) {
          await restPatch("operator_model", `route_key=eq.${encodeURIComponent(routeKey)}`, modelPayload);
        } else {
          await restInsert("operator_model", { ...modelPayload, is_default: false });
        }
        await admin.rpc("operator_audit_write", {
          p_action: "provider.upserted",
          p_outcome: "succeeded",
          p_actor: caller.profileId,
          p_actor_type: "admin",
          p_resource_type: "provider",
          p_resource_id: slug,
          p_details: { provider_type: providerType, model_id: modelId, base_url: baseUrl }
        });
        return jsonResponse({ ok: true, provider: slug, model_id: modelId, route_key: routeKey });
      }
      case "provider_set_secret": {
        clearProviderCache();
        const slug = String(body.provider ?? "").trim().toLowerCase();
        if (!isValidProviderId(slug)) return errorResponse("valid provider required", 400);
        const secret = typeof body.secret === "string" ? body.secret.trim() : "";
        if (secret.length > 0 && secret.length < 8) {
          return errorResponse("API key must be at least 8 characters (or empty to clear)", 400);
        }
        const res = await admin.rpc("operator_set_provider_secret", {
          p_provider: slug,
          p_secret: secret,
          p_actor: caller.profileId
        });
        if (res.error) return errorResponse(redactSecrets(res.error.message), 400);
        return jsonResponse({ ok: true, provider: slug, configured: secret.length > 0 });
      }
      case "routing_update": {
        clearProviderCache();
        const polRes = await restSelect("operator_policy", "select=providers&limit=1");
        const currentProviders = asRecord(firstRow(polRes.data)?.providers);
        const currentRoutes = asRecord(currentProviders.routing_policies);
        const incomingRoutes = asRecord(body.routing_policies);
        const mergedRoutes = { ...currentRoutes };
        for (const key of [
          "primary_reasoning",
          "secondary_fallback",
          "fast_classification",
          "research",
          "vision",
          "voice",
          "stt",
          "tts",
          "image_generation"
        ]) {
          if (typeof incomingRoutes[key] === "string" && incomingRoutes[key].trim()) {
            mergedRoutes[key] = incomingRoutes[key].trim();
          }
        }
        const updatedProviders = {
          ...currentProviders,
          ...typeof body.allow_fallback === "boolean" ? { allow_fallback: body.allow_fallback } : {},
          routing_policies: mergedRoutes
        };
        const patchRes = await restPatch("operator_policy", "id=eq.true", {
          providers: updatedProviders,
          updated_at: (/* @__PURE__ */ new Date()).toISOString(),
          updated_by: caller.profileId
        });
        if (!patchRes.ok) return errorResponse(patchRes.error ?? "routing update failed", 500);
        await admin.rpc("operator_audit_write", {
          p_action: "provider.routing.updated",
          p_outcome: "succeeded",
          p_actor: caller.profileId,
          p_actor_type: "admin",
          p_resource_type: "operator_policy",
          p_resource_id: "providers",
          p_details: { routing_keys: Object.keys(incomingRoutes) }
        });
        return jsonResponse({ ok: true, routing_policy: updatedProviders });
      }
      case "set_active_model": {
        const provider = String(body.provider ?? "");
        const model = String(body.model ?? "");
        if (!provider || !model) return errorResponse("provider and model required", 400);
        const rpcResponse = await fetch(`${SUPABASE_URL2}/rest/v1/rpc/operator_set_active_model`, {
          method: "POST",
          headers: {
            apikey: SERVICE_ROLE_KEY2,
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json"
          },
          body: JSON.stringify({
            p_provider: provider,
            p_model: model,
            p_actor: caller.profileId
          })
        });
        const rpcText = await rpcResponse.text().catch(() => "");
        if (!rpcResponse.ok) return errorResponse(rpcText.slice(0, 300) || "model switch failed", 400);
        return jsonResponse({ ok: true, result: rpcText ? JSON.parse(rpcText) : null });
      }
      case "models": {
        const rpcRes = await admin.rpc("operator_list_models");
        if (rpcRes.error) return errorResponse(rpcRes.error.message, 500);
        return jsonResponse({ models: rpcRes.data ?? [] });
      }
      case "active_model": {
        const rpcRes = await admin.rpc("operator_get_active_model");
        if (rpcRes.error) return errorResponse(rpcRes.error.message, 500);
        return jsonResponse({ active: rpcRes.data ?? null });
      }
      case "tools": {
        const result = await restSelect(
          "operator_tool",
          "select=name,description,family,permission,read_only,approval_required,risk_class,rate_limit_per_min,timeout_ms,enabled&order=family.asc,name.asc"
        );
        return jsonResponse({ tools: result.ok ? result.data ?? [] : [] });
      }
      case "tool_update": {
        const name = String(body.name ?? "");
        if (!name) return errorResponse("tool name required", 400);
        const patch = { updated_at: (/* @__PURE__ */ new Date()).toISOString() };
        if (typeof body.enabled === "boolean") patch.enabled = body.enabled;
        if (typeof body.approval_required === "boolean") patch.approval_required = body.approval_required;
        if (typeof body.rate_limit_per_min === "number") patch.rate_limit_per_min = body.rate_limit_per_min;
        const res = await restPatch("operator_tool", `name=eq.${encodeURIComponent(name)}`, patch);
        if (!res.ok) return errorResponse(res.error ?? "tool update failed", 500);
        return jsonResponse({ ok: true, tool: firstRow(res.data) });
      }
      case "approvals": {
        const result = await restSelect(
          "operator_approval",
          "select=id,task_id,action,requested_by,required_role,status,risk_class,payload_hash,expires_at,consumed_at,decided_by,decided_at,note,payload,created_at&order=created_at.desc&limit=80"
        );
        return jsonResponse({ approvals: result.ok ? result.data ?? [] : [] });
      }
      case "approval_decide": {
        const approvalId = String(body.approval_id ?? "");
        const decision = String(body.decision ?? "");
        if (!approvalId || !["approved", "rejected"].includes(decision)) {
          return errorResponse("approval_id and decision (approved|rejected) required", 400);
        }
        const rpcResponse = await fetch(`${SUPABASE_URL2}/rest/v1/rpc/operator_decide_approval`, {
          method: "POST",
          headers: {
            apikey: SERVICE_ROLE_KEY2,
            Authorization: `Bearer ${token}`,
            "Content-Type": "application/json"
          },
          body: JSON.stringify({
            p_approval: approvalId,
            p_decision: decision,
            p_note: body.note ? String(body.note).slice(0, 500) : null
          })
        });
        const rpcText = await rpcResponse.text().catch(() => "");
        if (!rpcResponse.ok) return errorResponse(rpcText.slice(0, 300) || "approval decision failed", 400);
        return jsonResponse({ ok: true, result: rpcText ? JSON.parse(rpcText) : null });
      }
      case "policy": {
        const result = await restSelect(
          "operator_policy",
          "select=autonomy,moderation,notifications,providers,approval_required,emergency_stop,updated_at,updated_by&limit=1"
        );
        return jsonResponse({ policy: firstRow(result.data) });
      }
      case "policy_update": {
        const patch = {};
        for (const key of ["autonomy", "moderation", "notifications", "providers"]) {
          if (body[key] && typeof body[key] === "object") patch[key] = body[key];
        }
        if (typeof body.emergency_stop === "boolean") patch.emergency_stop = body.emergency_stop;
        if (Object.keys(patch).length === 0) return errorResponse("nothing to update", 400);
        patch.updated_at = (/* @__PURE__ */ new Date()).toISOString();
        patch.updated_by = caller.profileId;
        const result = await restPatch("operator_policy", "id=eq.true", patch);
        if (!result.ok) return errorResponse(result.error ?? "policy update failed", 500);
        await admin.rpc("operator_audit_write", {
          p_action: "policy.updated",
          p_outcome: "ok",
          p_actor: caller.profileId,
          p_actor_type: "admin",
          p_resource_type: "operator_policy",
          p_resource_id: "singleton",
          p_details: { keys: Object.keys(patch) }
        });
        return jsonResponse({ ok: true });
      }
      case "emergency_stop_toggle": {
        if (typeof body.enabled !== "boolean") return errorResponse("boolean enabled required", 400);
        const res = await restPatch("operator_policy", "id=eq.true", {
          emergency_stop: body.enabled,
          updated_at: (/* @__PURE__ */ new Date()).toISOString(),
          updated_by: caller.profileId
        });
        if (!res.ok) return errorResponse(res.error ?? "emergency stop update failed", 500);
        await admin.rpc("operator_audit_write", {
          p_action: body.enabled ? "policy.emergency_stop_on" : "policy.emergency_stop_off",
          p_outcome: "ok",
          p_actor: caller.profileId,
          p_actor_type: "admin",
          p_resource_type: "operator_policy",
          p_resource_id: "singleton",
          p_details: { emergency_stop: body.enabled }
        });
        return jsonResponse({ ok: true, emergency_stop: body.enabled });
      }
      case "audit": {
        const limit = Math.min(Math.max(Number(body.limit ?? 80), 1), 200);
        const offset = Math.max(Number(body.offset ?? 0), 0);
        const filterAction = body.filter_action ? String(body.filter_action).trim() : "";
        const q = [
          "select=id,task_id,actor_profile_id,actor_type,action,outcome,resource_type,resource_id,details,created_at",
          filterAction ? `action=ilike.*${encodeURIComponent(filterAction)}*` : "",
          "order=created_at.desc",
          `limit=${limit}`,
          `offset=${offset}`
        ].filter(Boolean).join("&");
        const result = await restSelect("operator_audit", q);
        const rows = asArray(result.data).map((r) => ({
          ...r,
          details: r.details ? JSON.parse(redactSecrets(JSON.stringify(r.details))) : null
        }));
        return jsonResponse({ audit: rows });
      }
      case "constitution_list": {
        const res = await restSelect("operator_constitution", "select=*&order=created_at.desc&limit=20");
        return jsonResponse({ versions: res.ok ? res.data ?? [] : [] });
      }
      case "constitution_publish": {
        const version = String(body.version ?? "").trim();
        const constitutionBody = String(body.body ?? "").trim();
        if (!version || !constitutionBody) return errorResponse("version and body required", 400);
        const rpcRes = await fetch(`${SUPABASE_URL2}/rest/v1/rpc/operator_constitution_publish`, {
          method: "POST",
          headers: { apikey: SERVICE_ROLE_KEY2, Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
          body: JSON.stringify({ p_version: version, p_body: constitutionBody })
        });
        const text = await rpcRes.text().catch(() => "");
        if (!rpcRes.ok) return errorResponse(text.slice(0, 300) || "constitution publish failed", 400);
        return jsonResponse({ ok: true });
      }
      case "knowledge_edit": {
        const rpcRes = await fetch(`${SUPABASE_URL2}/rest/v1/rpc/operator_knowledge_edit`, {
          method: "POST",
          headers: { apikey: SERVICE_ROLE_KEY2, Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
          body: JSON.stringify({
            p_slug: String(body.slug ?? ""),
            p_title: String(body.title ?? ""),
            p_body: String(body.body ?? ""),
            p_source_url: body.source_url ?? null,
            p_visibility: String(body.visibility ?? "staff"),
            p_tags: asArray(body.tags),
            p_expected_version: body.expected_version ?? null,
            p_active: body.is_active !== false
          })
        });
        const text = await rpcRes.text().catch(() => "");
        if (!rpcRes.ok) return errorResponse(text.slice(0, 300) || "knowledge edit failed", 400);
        return jsonResponse({ ok: true, result: text ? JSON.parse(text) : null });
      }
      case "health": {
        const [providers, workers, tasks] = await Promise.all([
          admin.from("operator_provider").select("provider,label,model_id,enabled,is_default,health,last_ok_at,last_error_at,last_error_code,rpm_limit"),
          admin.from("operator_worker_health").select("worker_id,last_seen_at,version,tasks_processed,last_error").order("last_seen_at", { ascending: false }).limit(5),
          admin.from("operator_task").select("status").limit(5e3)
        ]);
        const counts = {};
        for (const row of asArray(tasks.data)) {
          const key = String(row.status ?? "unknown");
          counts[key] = (counts[key] ?? 0) + 1;
        }
        return jsonResponse({ providers: providers.data ?? [], workers: workers.data ?? [], task_counts: counts });
      }
      case "undo_list": {
        const limit = Math.min(Math.max(Number(body.limit ?? 60), 1), 150);
        const res = await restSelect(
          "operator_undo_log",
          `select=id,actor_id,task_id,tool_name,entity_type,entity_id,summary,snapshot,restored_at,restored_by,created_at&order=created_at.desc&limit=${limit}`
        );
        if (!res.ok) return errorResponse(res.error ?? "failed loading undo log", 500);
        return jsonResponse({ entries: res.data ?? [] });
      }
      case "undo_restore": {
        const undoId = String(body.undo_id ?? "").trim();
        if (!undoId) return errorResponse("undo_id required", 400);
        const res = await admin.rpc("operator_restore_undo", {
          p_undo_id: undoId,
          p_actor: caller.profileId
        });
        if (res.error) return errorResponse(res.error.message, 400);
        return jsonResponse({ ok: true, result: res.data });
      }
      case "schedule_run_now": {
        const name = String(body.name ?? "").trim();
        if (!name) return errorResponse("schedule name required", 400);
        const schedRes = await restSelect("operator_schedule", `select=*&name=eq.${encodeURIComponent(name)}&limit=1`);
        const sched = firstRow(schedRes.data);
        if (!sched) return errorResponse("schedule not found", 404);
        const task = await admin.rpc("operator_create_task", {
          p_task_type: String(sched.task_type ?? "research"),
          p_input: { ...asRecord(sched.payload), schedule_name: name, channel: "system_schedule", manual_trigger: true },
          p_conversation: null,
          p_requester: caller.profileId,
          p_destination_type: null,
          p_destination_id: null,
          p_idempotency_key: `manual:${name}:${Date.now()}`,
          p_priority: 2,
          p_source_event: null
        });
        if (task.error) return errorResponse(task.error.message, 500);
        await restPatch("operator_schedule", `id=eq.${String(sched.id)}`, {
          last_run_at: (/* @__PURE__ */ new Date()).toISOString(),
          last_task_id: task.data,
          last_status: "triggered_now"
        });
        await admin.rpc("operator_redispatch_queued", { p_limit: 3 }).catch(() => 0);
        return jsonResponse({ ok: true, task_id: task.data });
      }
      case "delete_chat_history": {
        const threadId = body.thread_id ? String(body.thread_id).trim() : "";
        if (threadId) {
          const res2 = await admin.rpc("operator_delete_nari_thread", { p_thread_id: threadId, p_actor: caller.profileId });
          if (res2.error) return errorResponse(res2.error.message, 400);
          return jsonResponse({ ok: true, result: res2.data });
        }
        const targetProfile = body.profile_id ? String(body.profile_id).trim() : caller.profileId;
        const res = await admin.rpc("operator_clear_dm_history", {
          p_profile_a: targetProfile,
          p_profile_b: "a1111111-1111-4111-8111-111111111111",
          p_actor: caller.profileId
        });
        if (res.error) return errorResponse(res.error.message, 400);
        return jsonResponse({ ok: true, result: res.data });
      }
      default:
        return errorResponse(`unknown action: ${action || "(none)"}`, 400);
    }
  } catch (error) {
    return errorResponse(redactSecrets(error.message).slice(0, 400), 500);
  }
});
