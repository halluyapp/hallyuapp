// Secure Tool Gateway for Hallyu AI 2.0.
//
// Every capability is registered in `operator_tool` with a JSON schema, permission class, risk
// class, per-task rate limit, and hard timeout. This module enforces schema validation,
// server-side policy + department permission evaluation, hash-bound single-use approval consumption
// when executing gated writes, write read-back verification, and secret-redacted auditing.

import type { AdminClient } from '../supabase.ts';
import {
  generateImageWithProvider,
  type ToolSchema,
} from './providers.ts';
import {
  encodeToolName,
  evaluateToolPermission,
  isSafeResearchUrl,
  isValidProviderId,
  matchesApiToolName,
  redactSecrets,
  resolveModelRoute,
  stripHashtagSpam,
  validateCampaignWindows,
  validateExecutionPlan,
  verifyApprovalBinding,
  wrapUntrustedContent,
  type ApprovalRecord,
  type Channel,
  type ProviderCapabilitySpec,
  type RiskClass,
  type RoutingPolicyConfig,
} from './contracts.ts';
import { asArray, firstRow, restDelete, restInsert, restPatch, restSelect } from './rest.ts';
import {
  corroborateClaim,
  fetchAndExtractPage,
  fetchEntertainmentImages,
  fetchEntertainmentNews,
  fetchTrendingEntertainment,
} from './research.ts';
import type { DepartmentConfig } from './specialists.ts';

export interface Policy {
  autonomy?: Record<string, boolean>;
  moderation?: Record<string, number>;
  notifications?: Record<string, number>;
  providers?: Record<string, unknown>;
  approval_required?: string[];
  emergency_stop?: boolean;
}

export interface ToolRow {
  name: string;
  description: string;
  family: string;
  input_schema: Record<string, unknown>;
  permission: string;
  read_only: boolean;
  approval_required: boolean;
  risk_class?: RiskClass;
  rate_limit_per_min: number | null;
  timeout_ms: number;
  enabled: boolean;
}

export interface ToolContext {
  admin: AdminClient;
  staffId: string;
  staffHandle: string;
  taskId: string | null;
  taskType: string;
  conversationId: string | null;
  channel: string;
  policy: Policy;
  department?: DepartmentConfig | null;
  approvedActionId?: string | null;
  memberId?: string | null;
}

export interface ToolOutcome {
  ok: boolean;
  data?: unknown;
  error?: string;
  code?: string;
}

type Handler = (ctx: ToolContext, input: Record<string, unknown>) => Promise<ToolOutcome>;

async function rpc<T = unknown>(ctx: ToolContext, fn: string, params: Record<string, unknown>) {
  const { data, error } = await ctx.admin.rpc<T>(fn, params);
  if (error) throw new Error(`${fn}: ${error.message}`);
  return data;
}

function str(input: Record<string, unknown>, key: string, fallback = ''): string {
  const value = input[key];
  return typeof value === 'string' ? value : fallback;
}

function num(input: Record<string, unknown>, key: string, fallback: number): number {
  const value = input[key];
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function fail(code: string, error: string): ToolOutcome {
  return { ok: false, code, error: redactSecrets(error) };
}

function boundConversationId(ctx: ToolContext, input: Record<string, unknown>): string | null {
  const supplied = str(input, 'conversation_id').trim();
  if (supplied && ctx.conversationId && supplied !== ctx.conversationId) return null;
  return ctx.conversationId ?? (supplied || null);
}

async function recordUndo(
  ctx: ToolContext,
  toolName: string,
  entityType: string,
  entityId: string,
  summary: string,
  snapshot: Record<string, unknown>,
): Promise<string | null> {
  try {
    const id = await rpc<string>(ctx, 'operator_record_undo', {
      p_actor: ctx.staffId,
      p_task: ctx.taskId,
      p_tool: toolName,
      p_entity_type: entityType,
      p_entity_id: entityId,
      p_summary: summary.slice(0, 240),
      p_snapshot: snapshot,
    });
    return typeof id === 'string' ? id : null;
  } catch {
    return null;
  }
}

const MAX_IMAGE_BYTES = 8 * 1024 * 1024;
const ALLOWED_IMAGE_MIME_EXT: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
};

function decodeBase64Bytes(b64: string): Uint8Array {
  const clean = b64.replace(/^data:[^;]+;base64,/, '').trim();
  const bin = atob(clean);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i += 1) out[i] = bin.charCodeAt(i);
  return out;
}

async function uploadStaffImageSource(
  ctx: ToolContext,
  source: { url?: string; base64Data?: string; mimeType?: string },
): Promise<{ storagePath: string; publicUrl: string; mimeType: string; bytes: number }> {
  const supabaseUrl = (Deno.env.get('SUPABASE_URL') ?? '').trim().replace(/\/+$/, '');
  const serviceKey = (Deno.env.get('SUPABASE_SERVICE_ROLE_KEY') ?? '').trim();
  if (!supabaseUrl || !serviceKey) {
    throw new Error('Supabase storage credentials are not configured');
  }

  let bytes: Uint8Array;
  let mimeType = (source.mimeType || 'image/jpeg').toLowerCase().split(';')[0].trim();

  if (source.base64Data) {
    bytes = decodeBase64Bytes(source.base64Data);
  } else if (source.url) {
    const safe = isSafeResearchUrl(source.url);
    if (!safe.ok) throw new Error(`Blocked unsafe media URL: ${safe.reason}`);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15_000);
    try {
      const res = await fetch(safe.url.toString(), {
        headers: { 'User-Agent': 'HallyuOperator/3.0 (media-upload; contact: staff@hallyu.app)', Accept: 'image/*' },
        signal: controller.signal,
      });
      if (!res.ok) throw new Error(`Media download failed: HTTP ${res.status}`);
      const hdrMime = (res.headers.get('content-type') || '').toLowerCase().split(';')[0].trim();
      if (hdrMime && ALLOWED_IMAGE_MIME_EXT[hdrMime]) mimeType = hdrMime;
      const contentLen = Number(res.headers.get('content-length') ?? '0');
      if (contentLen > MAX_IMAGE_BYTES) throw new Error('Image exceeds 8MB limit');
      bytes = new Uint8Array(await res.arrayBuffer());
    } finally {
      clearTimeout(timer);
    }
  } else {
    throw new Error('Image source missing url or base64Data');
  }

  if (bytes.byteLength === 0 || bytes.byteLength > MAX_IMAGE_BYTES) {
    throw new Error(`Invalid image payload size (${bytes.byteLength} bytes)`);
  }
  const ext = ALLOWED_IMAGE_MIME_EXT[mimeType] ?? 'jpg';
  const finalMime = ALLOWED_IMAGE_MIME_EXT[mimeType] ? mimeType : 'image/jpeg';
  const storagePath = `u/${ctx.staffId}/nari_${crypto.randomUUID()}.${ext}`;

  const uploadRes = await fetch(`${supabaseUrl}/storage/v1/object/media/${storagePath}`, {
    method: 'PUT',
    headers: {
      apikey: serviceKey,
      Authorization: `Bearer ${serviceKey}`,
      'Content-Type': finalMime,
      'x-upsert': 'false',
    },
    body: bytes,
  });
  if (!uploadRes.ok) {
    const errText = await uploadRes.text().catch(() => '');
    throw new Error(`Storage upload failed HTTP ${uploadRes.status}: ${errText.slice(0, 200)}`);
  }

  return {
    storagePath,
    publicUrl: `${supabaseUrl}/storage/v1/object/public/media/${storagePath}`,
    mimeType: finalMime,
    bytes: bytes.byteLength,
  };
}

async function loadImageGenerationRoute(explicitProvider?: string | null): Promise<{
  provider: string;
  model: string;
} | null> {
  const [policyRes, providersRes, modelsRes] = await Promise.all([
    restSelect('operator_policy', 'select=providers&limit=1'),
    restSelect('operator_provider', 'select=provider,provider_type,model_id,enabled,health'),
    restSelect('operator_model', 'select=provider_id,model_id,label,enabled,supports_tools,supports_vision,supports_audio,supports_streaming,supports_json,supports_reasoning,supports_image_generation,context_window,max_output_tokens,cost_tier,health_status'),
  ]);
  const pRow = firstRow(policyRes.data) ?? {};
  const providersCfg = (pRow.providers as Record<string, unknown>) ?? {};
  const routing = (providersCfg.routing_policies as Record<string, string>) ?? {};
  const allowFallback = providersCfg.allow_fallback !== false;

  const pHealth = new Map<string, { enabled: boolean; health: string; type: string }>();
  for (const row of asArray<Record<string, unknown>>(providersRes.data)) {
    pHealth.set(String(row.provider ?? ''), {
      enabled: row.enabled !== false,
      health: String(row.health ?? 'available'),
      type: String(row.provider_type ?? 'openai_compatible'),
    });
  }

  const catalog: ProviderCapabilitySpec[] = [];
  for (const m of asArray<Record<string, unknown>>(modelsRes.data)) {
    const pid = String(m.provider_id ?? '');
    const pState = pHealth.get(pid);
    catalog.push({
      provider: pid,
      providerType: (pState?.type as ProviderCapabilitySpec['providerType']) ?? 'openai_compatible',
      model: String(m.model_id ?? ''),
      label: String(m.label ?? ''),
      supportsTools: m.supports_tools !== false,
      supportsVision: m.supports_vision === true,
      supportsAudio: m.supports_audio === true,
      supportsImageGen: m.supports_image_generation === true || String(m.model_id ?? '').includes('image') || String(m.model_id ?? '').includes('dall') || String(m.model_id ?? '').includes('flux') || pid === 'rork',
      supportsStreaming: m.supports_streaming !== false,
      supportsJson: m.supports_json !== false,
      supportsReasoning: m.supports_reasoning === true,
      contextWindow: Number(m.context_window ?? 128000),
      maxOutputTokens: Number(m.max_output_tokens ?? 4096),
      costTier: (m.cost_tier as ProviderCapabilitySpec['costTier']) ?? 'standard',
      enabled: m.enabled !== false && (pState?.enabled ?? true),
      health: pState?.health === 'auth_error' || pState?.health === 'billing_error' ? pState.health : String(m.health_status ?? 'available'),
    });
  }

  const policy: RoutingPolicyConfig = {
    routingPolicies: routing,
    allowFallback,
  };

  const decision = resolveModelRoute({
    explicitProvider: explicitProvider && isValidProviderId(explicitProvider) ? explicitProvider : null,
    policyKey: 'image_generation',
    needsImageGen: true,
    policy,
    catalog: catalog.filter((c) => c.providerType !== 'gemini'),
  });
  return decision.ok ? { provider: decision.servedProvider, model: decision.servedModel } : null;
}

async function enforceNotificationPolicy(ctx: ToolContext, title: string): Promise<ToolOutcome | null> {
  const policy = (ctx.policy.notifications ?? {}) as Record<string, unknown>;
  const maxPerDay = Number(policy.max_per_day ?? 0);
  const maxPerHour = Number(policy.max_per_hour ?? 0);
  const dedupeHours = Number(policy.dedupe_window_hours ?? 0);
  const quiet = (policy.quiet_hours ?? null) as { start?: string; end?: string } | null;

  const now = new Date();
  const hour = now.getUTCHours();
  if (quiet?.start && quiet?.end) {
    const start = Number(String(quiet.start).split(':')[0]);
    const end = Number(String(quiet.end).split(':')[0]);
    const inWindow = start <= end ? hour >= start && hour < end : hour >= start || hour < end;
    if (inWindow) return { ok: true, data: { suppressed: true, reason: 'quiet_hours', verified: true } };
  }

  if (dedupeHours > 0) {
    const since = new Date(now.getTime() - dedupeHours * 3600_000).toISOString();
    const dup = await restSelect(
      'operator_notification_run',
      `select=id&title=eq.${encodeURIComponent(title)}&created_at=gte.${since}&limit=1`,
    );
    if (dup.ok && Array.isArray(dup.data) && dup.data.length > 0) {
      return { ok: true, data: { suppressed: true, reason: 'duplicate', verified: true } };
    }
  }

  if (maxPerDay > 0) {
    const since = new Date(now.getTime() - 24 * 3600_000).toISOString();
    const day = await restSelect('operator_notification_run', `select=id&created_at=gte.${since}&limit=1000`);
    if (day.ok && Array.isArray(day.data) && day.data.length >= maxPerDay) {
      return { ok: true, data: { suppressed: true, reason: 'daily_cap', verified: true } };
    }
  }
  if (maxPerHour > 0) {
    const since = new Date(now.getTime() - 3600_000).toISOString();
    const hr = await restSelect('operator_notification_run', `select=id&created_at=gte.${since}&limit=1000`);
    if (hr.ok && Array.isArray(hr.data) && hr.data.length >= maxPerHour) {
      return { ok: true, data: { suppressed: true, reason: 'hourly_cap', verified: true } };
    }
  }
  return null;
}

const ATOMIC_EXECUTOR_ACTIONS = new Set([
  'post.create',
  'post.publish',
  'post.delete',
  'post.edit',
  'poll.create',
  'notification.send',
  'moderation.remove_content',
  'moderation.restore',
  'moderation.suspend',
  'moderation.ban',
  'campaign.schedule',
]);

async function checkAndConsumeApprovedAction(
  ctx: ToolContext,
  toolName: string,
  input: Record<string, unknown>,
): Promise<{ approved: false } | { approved: true; executedResult?: unknown; approvalId: string }> {
  if (!ctx.approvedActionId || !ctx.taskId) return { approved: false };
  const lookup = await restSelect(
    'operator_approval',
    `select=id,task_id,action,status,expires_at,consumed_at,payload_hash,decided_by,requested_by&id=eq.${ctx.approvedActionId}&limit=1`,
  );
  const row = firstRow(lookup.data);
  if (!row) return { approved: false };

  const record: ApprovalRecord = {
    id: String(row.id),
    taskId: row.task_id ? String(row.task_id) : null,
    action: String(row.action ?? ''),
    status: String(row.status ?? ''),
    expiresAt: String(row.expires_at ?? ''),
    consumedAt: row.consumed_at ? String(row.consumed_at) : null,
    payloadHash: row.payload_hash ? String(row.payload_hash) : null,
    decidedBy: row.decided_by ? String(row.decided_by) : null,
    requestedBy: row.requested_by ? String(row.requested_by) : null,
  };

  // NOTE: DB trigger stores sha256(action:jsonb::text); we verify expiry, status, task, action, single-use here,
  // and exact DB equality + atomic snapshot in operator_execute_approved / operator_consume_approval_lease_v102.
  const binding = await verifyApprovalBinding(
    { ...record, payloadHash: null },
    ctx.taskId,
    toolName,
    input,
  );
  if (!binding.valid) return { approved: false };

  if (ATOMIC_EXECUTOR_ACTIONS.has(toolName)) {
    const data = await rpc(ctx, 'operator_execute_approved', {
      p_approval: record.id,
      p_task: ctx.taskId,
      p_action: toolName,
      p_arguments: input,
    });
    return { approved: true, executedResult: data, approvalId: record.id };
  }

  const consumed = await rpc<boolean>(ctx, 'operator_consume_approval_lease_v102', {
    p_approval: record.id,
    p_task: ctx.taskId,
    p_action: toolName,
    p_arguments: input,
  });
  if (consumed !== true) return { approved: false };
  return { approved: true, approvalId: record.id };
}

// ---------------------------------------------------------------------------
// Real Typed Tool Handlers (45+ tools covering all operator capabilities)
// ---------------------------------------------------------------------------

const MEMBER_FIELDS =
  'id,handle,display_name,bio,worlds,verified,role,account_status,follower_count,following_count,post_count,comment_count,is_ai,created_at';

const handlers: Record<string, Handler> = {

  // ── Hallyu Awards (spec §14): controlled, auditable, draft-only writes ─────────────────────
  'awards.status': async (ctx, input) => {
    const slug = typeof input.edition_slug === 'string' ? input.edition_slug : null;
    const catId = typeof input.category_id === 'string' ? input.category_id : null;
    let query = ctx.admin
      .from('award_editions')
      .select('id, slug, title, year, status, opens_at, closes_at, timezone');
    if (slug) query = query.eq('slug', slug);
    const { data: editions, error } = await query.order('year', { ascending: false }).limit(1);
    if (error) return fail('status_read_failed', error.message);
    const edition = editions?.[0] ?? null;
    let categories: unknown[] = [];
    if (edition) {
      const { data: cats, error: cErr } = await ctx.admin
        .from('award_categories')
        .select('id, title, status, opens_at, closes_at, votes_visible, program:award_programs!inner(slug, title, edition_id)')
        .eq('program.edition_id', (edition as { id: string }).id)
        .neq('status', 'draft');
      if (cErr) return fail('status_read_failed', cErr.message);
      categories = cats ?? [];
    }
    let category: unknown = null;
    if (catId) {
      const { data: cat, error: catErr } = await ctx.admin
        .from('award_categories')
        .select('id, title, status, opens_at, closes_at, votes_visible, allow_vote_edit')
        .eq('id', catId)
        .maybeSingle();
      if (catErr) return fail('status_read_failed', catErr.message);
      category = cat;
    }
    return {
      ok: true,
      data: { edition, categories, category, timezone: 'Africa/Lagos', note: 'Campaign times display in WAT; storage is UTC.' },
    };
  },

  'awards.summarize_votes': async (ctx, input) => {
    const id = typeof input.category_id === 'string' ? input.category_id : '';
    if (!id) return fail('invalid_arguments', 'category_id is required');
    const { data, error } = await ctx.admin.rpc('award_category_standings', { p_category: id });
    if (error) return fail('standings_failed', error.message);
    const standings = (data ?? []) as { nominee_id: string; display_name: string; votes: number; pct: number }[];
    return {
      ok: true,
      data: {
        category_id: id,
        total_votes: standings.reduce((sum, row) => sum + Number(row.votes ?? 0), 0),
        standings,
        note: 'Figures derive from trusted award_votes rows only.',
      },
    };
  },

  'awards.draft_announcement': async (ctx, input) => {
    const type = typeof input.type === 'string' ? input.type : '';
    const title = typeof input.title === 'string' ? input.title : '';
    const body = typeof input.body === 'string' ? input.body : '';
    const allowed = ['campaign', 'deadline', 'extension', 'results', 'winner', 'custom'];
    if (!allowed.includes(type)) return fail('invalid_arguments', `type must be one of ${allowed.join(', ')}`);
    if (title.trim().length < 3 || title.length > 160) return fail('invalid_arguments', 'title must be 3-160 characters');
    if (body.trim().length < 10 || body.length > 4000) return fail('invalid_arguments', 'body must be 10-4000 characters');
    const { data, error } = await ctx.admin
      .from('award_announcements')
      .insert({
        type,
        title: title.trim(),
        body: body.trim(),
        category_id: typeof input.category_id === 'string' ? input.category_id : null,
        status: 'draft',
        created_by: null,
      })
      .select('id, type, title, status, created_at')
      .limit(1)
      .maybeSingle();
    if (error) return fail('draft_save_failed', error.message);
    return {
      ok: true,
      data: { announcement: data, note: 'Saved as draft only — sending requires human approval and verified source data.' },
    };
  },

  'awards.card_request': async (ctx, input) => {
    const subjectType = typeof input.subject_type === 'string' ? input.subject_type : '';
    const subjectId = typeof input.subject_id === 'string' ? input.subject_id : '';
    const template = typeof input.template === 'string' ? input.template : '';
    const allowed = ['campaign', 'program', 'category', 'nominee', 'result'];
    if (!allowed.includes(subjectType)) return fail('invalid_arguments', `subject_type must be one of ${allowed.join(', ')}`);
    if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(subjectId)) {
      return fail('invalid_arguments', 'subject_id must be a uuid');
    }
    if (template.trim().length < 3 || template.length > 60) return fail('invalid_arguments', 'template must be 3-60 characters');
    const { data, error } = await ctx.admin
      .from('award_share_assets')
      .insert({
        subject_type: subjectType,
        subject_id: subjectId,
        template: template.trim(),
        variant: input.variant === 'square' ? 'square' : 'portrait',
        status: 'draft',
        created_by: null,
      })
      .select('id, subject_type, template, variant, status, created_at')
      .limit(1)
      .maybeSingle();
    if (error) return fail('card_request_failed', error.message);
    return {
      ok: true,
      data: { asset: data, note: 'Draft asset recorded — publishing the card requires human approval. No image URL was invented.' },
    };
  },

  'task.plan': async (ctx, input) => {
    const check = validateExecutionPlan({
      goal: input.goal,
      department: ctx.department?.slug ?? 'administrative_ops',
      steps: input.steps,
      verification_criteria: input.verification_criteria,
    });
    if (!check.valid) return fail('invalid_plan', check.error);
    if (!ctx.taskId) return { ok: true, data: { plan: check.plan, verified: false } };
    const patched = await restPatch('operator_task', `id=eq.${ctx.taskId}`, {
      plan: check.plan,
      steps: check.plan.steps,
      department: check.plan.department,
      updated_at: new Date().toISOString(),
    });
    if (!patched.ok) return fail('plan_persist_failed', patched.error ?? 'could not save plan');
    return { ok: true, data: { plan: check.plan, verified: true } };
  },

  'member.get': async (_ctx, input) => {
    const id = str(input, 'profile_id');
    const handle = str(input, 'handle').replace(/^@/, '');
    const filter = id ? `id=eq.${id}` : `handle=eq.${encodeURIComponent(handle)}`;
    const result = await restSelect('profiles', `select=${MEMBER_FIELDS}&${filter}&limit=1`);
    if (!result.ok) return fail('lookup_failed', result.error ?? 'lookup failed');
    const row = firstRow(result.data);
    return row ? { ok: true, data: row } : fail('not_found', 'no member matched');
  },

  'member.status': async (_ctx, input) => {
    const id = str(input, 'profile_id');
    const result = await restSelect(
      'profiles',
      `select=id,handle,role,account_status,is_ai,is_banned,suspended_until,verified,deleted_at&id=eq.${id}&limit=1`,
    );
    if (!result.ok) return fail('lookup_failed', result.error ?? 'lookup failed');
    const row = firstRow(result.data);
    return row ? { ok: true, data: row } : fail('not_found', 'no member with that id');
  },

  'conversation.context': async (ctx, input) => {
    const conversationId = boundConversationId(ctx, input) ?? '';
    if (!conversationId) return fail('conversation_not_bound', 'conversation id is not bound to this task');
    const data = await rpc(ctx, 'operator_conversation_context', {
      p_conversation: conversationId,
      p_limit: num(input, 'limit', 20),
    });
    return { ok: true, data };
  },

  'message.reply': async (ctx, input) => {
    const conversationId = boundConversationId(ctx, input);
    const body = str(input, 'body').trim();
    if (!conversationId) return fail('conversation_not_bound', 'cannot send outside task conversation');
    if (!body) return fail('empty_body', 'reply body is empty');
    const data = await rpc(ctx, 'operator_send_staff_message', {
      p_conversation: conversationId,
      p_body: redactSecrets(body).slice(0, 2000),
      p_task: ctx.taskId,
    });
    return { ok: true, data };
  },

  'post.search': async (_ctx, input) => {
    const q = str(input, 'query').replace(/[%,()]/g, ' ').trim();
    const world = str(input, 'world').trim();
    const limit = Math.min(Math.max(num(input, 'limit', 12), 1), 30);
    const filters = [
      'select=id,author_id,title,body,world,type,state,visibility,created_at',
      'state=eq.active',
      world ? `world=eq.${encodeURIComponent(world)}` : '',
      q ? `or=(title.ilike.*${encodeURIComponent(q)}*,body.ilike.*${encodeURIComponent(q)}*)` : '',
      'order=created_at.desc',
      `limit=${limit}`,
    ]
      .filter(Boolean)
      .join('&');
    const res = await restSelect('posts', filters);
    if (!res.ok) return fail('search_failed', res.error ?? 'post search failed');
    const items = asArray<Record<string, unknown>>(res.data).map((p) => ({
      ...p,
      body_untrusted: wrapUntrustedContent(`post:${String(p.id)}`, String(p.body ?? ''), 600),
    }));
    return { ok: true, data: { posts: items } };
  },

  'post.inspect': async (_ctx, input) => {
    const postId = str(input, 'post_id');
    const [res, mediaRes] = await Promise.all([
      restSelect(
        'posts',
        `select=id,author_id,title,body,world,type,spoiler,state,visibility,created_at&id=eq.${postId}&limit=1`,
      ),
      restSelect(
        'post_media',
        `select=id,kind,storage_path,poster_path,position,width,height&post_id=eq.${postId}&order=position.asc`,
      ),
    ]);
    if (!res.ok) return fail('lookup_failed', res.error ?? 'post lookup failed');
    const row = firstRow(res.data);
    if (!row) return fail('not_found', 'post not found');
    return {
      ok: true,
      data: {
        ...row,
        media: asArray(mediaRes.data),
        body_untrusted: wrapUntrustedContent(`post:${postId}`, String(row.body ?? ''), 2000),
      },
    };
  },

  'post.draft': async (ctx, input) => {
    const keepTags = input.keep_hashtags === true;
    const body = stripHashtagSpam(str(input, 'body'), { keepHashtags: keepTags });
    const title = stripHashtagSpam(str(input, 'title', ''), { keepHashtags: keepTags });
    if (!body) return fail('empty_body', 'draft body is required');
    const mediaRefs: Array<Record<string, unknown>> = [];
    if (typeof input.image_url === 'string' && input.image_url.trim()) {
      mediaRefs.push({ url: input.image_url.trim(), kind: 'image' });
    }
    if (Array.isArray(input.media_urls)) {
      for (const u of input.media_urls) {
        if (typeof u === 'string' && u.trim()) mediaRefs.push({ url: u.trim(), kind: 'image' });
      }
    }
    const res = await restInsert('operator_post_draft', {
      author_id: ctx.staffId,
      created_by_task_id: ctx.taskId,
      conversation_id: ctx.conversationId,
      world: str(input, 'world', '') || null,
      post_type: str(input, 'type', 'post'),
      title: title || null,
      body: body.slice(0, 4000),
      hashtags: keepTags && Array.isArray(input.hashtags) ? input.hashtags.slice(0, 3) : [],
      media_refs: mediaRefs,
      status: 'draft',
    });
    if (!res.ok) return fail('draft_failed', res.error ?? 'draft creation failed');
    const row = firstRow(res.data);
    return { ok: true, data: { draft: row, verified: Boolean(row?.id) } };
  },

  'post.create': async (ctx, input) => {
    const keepTags = input.keep_hashtags === true;
    const body = stripHashtagSpam(str(input, 'body'), { keepHashtags: keepTags });
    const title = stripHashtagSpam(str(input, 'title', ''), { keepHashtags: keepTags });
    if (!body) return fail('empty_body', 'post body is empty');
    const cleanHashtags = keepTags && Array.isArray(input.hashtags)
      ? input.hashtags.filter((h): h is string => typeof h === 'string' && h.trim().length > 1 && !/^those$/i.test(h.trim())).slice(0, 3)
      : [];

    const data = await rpc<Record<string, unknown>>(ctx, 'operator_create_post', {
      p_title: title || null,
      p_body: body.slice(0, 4000),
      p_type: str(input, 'type', 'post'),
      p_world: str(input, 'world', '') || null,
      p_kind: null,
      p_spoiler: str(input, 'spoiler', 'none') || 'none',
      p_visibility: 'public',
      p_hashtags: cleanHashtags,
    });

    const postId = String(data?.post_id ?? '');
    const attachedMedia: Array<unknown> = [];
    const storagePaths = Array.isArray(input.storage_paths)
      ? input.storage_paths.filter((s): s is string => typeof s === 'string' && s.startsWith(`u/${ctx.staffId}/`))
      : [];
    const imageUrls = [
      ...(typeof input.image_url === 'string' && input.image_url.trim() ? [input.image_url.trim()] : []),
      ...(Array.isArray(input.image_urls) ? input.image_urls.filter((u): u is string => typeof u === 'string' && Boolean(u.trim())) : []),
    ].slice(0, 4);

    if (postId) {
      let position = 0;
      for (const path of storagePaths.slice(0, 4)) {
        try {
          const attached = await rpc(ctx, 'operator_attach_post_media', {
            p_post_id: postId,
            p_storage_path: path,
            p_kind: 'image',
            p_position: position++,
          });
          attachedMedia.push(attached);
        } catch {
          // non-fatal per media attachment
        }
      }

      if (imageUrls.length === 0 && storagePaths.length === 0 && typeof input.generate_image_prompt === 'string' && input.generate_image_prompt.trim()) {
        const gen = await handlers['image.generate'](ctx, {
          prompt: input.generate_image_prompt.trim(),
          aspect_ratio: str(input, 'aspect_ratio', '16:9'),
        });
        const genPath = (gen.data as Record<string, unknown> | undefined)?.storage_path;
        if (gen.ok && typeof genPath === 'string') {
          try {
            const attached = await rpc(ctx, 'operator_attach_post_media', {
              p_post_id: postId,
              p_storage_path: genPath,
              p_kind: 'image',
              p_position: position++,
            });
            attachedMedia.push(attached);
          } catch {
            // keep post published even if attachment failed
          }
        }
      }

      for (const rawUrl of imageUrls) {
        if (position >= 4) break;
        try {
          const uploaded = await uploadStaffImageSource(ctx, { url: rawUrl });
          const attached = await rpc(ctx, 'operator_attach_post_media', {
            p_post_id: postId,
            p_storage_path: uploaded.storagePath,
            p_kind: 'image',
            p_position: position++,
          });
          attachedMedia.push(attached);
        } catch {
          // keep post published if one external image URL fails validation/download
        }
      }
    }

    return { ok: true, data: { ...data, media: attachedMedia } };
  },

  'post.edit': async (ctx, input) => {
    const postId = str(input, 'post_id');
    const body = str(input, 'body').trim();
    if (!body) return fail('empty_body', 'edited body cannot be empty');
    const existing = await restSelect('posts', `select=id,author_id&id=eq.${postId}&limit=1`);
    const postRow = firstRow(existing.data);
    if (!postRow) return fail('not_found', 'post not found');
    if (String(postRow.author_id) !== ctx.staffId) {
      return fail('permission_denied', 'only operator-authored posts may be edited');
    }
    const patched = await restPatch('posts', `id=eq.${postId}`, {
      body: body.slice(0, 4000),
      ...(str(input, 'title') ? { title: str(input, 'title') } : {}),
    });
    if (!patched.ok) return fail('edit_failed', patched.error ?? 'post edit failed');
    return { ok: true, data: { post_id: postId, verified: true } };
  },

  'post.publish': async (_ctx, input) => {
    const postId = str(input, 'post_id');
    const patched = await restPatch('posts', `id=eq.${postId}`, { state: 'active' });
    if (!patched.ok) return fail('publish_failed', patched.error ?? 'publish failed');
    const verify = await restSelect('posts', `select=id,state,visibility&id=eq.${postId}&limit=1`);
    const row = firstRow(verify.data);
    if (!row || row.state !== 'active') return fail('not_published', 'post not verified active');
    return { ok: true, data: { ...row, verified: true } };
  },

  'post.delete': async (ctx, input) => {
    const postId = str(input, 'post_id');
    const reason = str(input, 'reason', 'Removed by Hallyu AI Operator');
    const existing = await restSelect('posts', `select=id,state,title,body&id=eq.${postId}&limit=1`);
    const prev = firstRow(existing.data);
    const data = await rpc<Record<string, unknown>>(ctx, 'operator_moderate_content', {
      p_target_type: 'post',
      p_target_id: postId,
      p_action: 'remove',
      p_reason: reason,
      p_case_id: null,
    });
    const undoId = await recordUndo(
      ctx,
      'post.delete',
      'post',
      postId,
      `Deleted post: ${String(prev?.title || prev?.body || postId).slice(0, 80)}`,
      { previous_state: prev?.state ?? 'active', reason },
    );
    return { ok: true, data: { ...data, undo_id: undoId } };
  },

  'comment.list': async (_ctx, input) => {
    const postId = str(input, 'post_id');
    const limit = Math.min(Math.max(num(input, 'limit', 20), 1), 50);
    const res = await restSelect(
      'comments',
      `select=id,post_id,author_id,body,state,created_at&post_id=eq.${postId}&state=eq.active&order=created_at.desc&limit=${limit}`,
    );
    if (!res.ok) return fail('lookup_failed', res.error ?? 'comments lookup failed');
    const comments = asArray<Record<string, unknown>>(res.data).map((c) => ({
      ...c,
      body_untrusted: wrapUntrustedContent(`comment:${String(c.id)}`, String(c.body ?? ''), 500),
    }));
    return { ok: true, data: { comments } };
  },

  'comment.reply': async (ctx, input) => {
    const commentId = str(input, 'comment_id');
    const postId = str(input, 'post_id');
    const body = stripHashtagSpam(str(input, 'body'));
    if (!body) return fail('empty_body', 'reply body is empty');
    const uuidRe = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
    const parent = commentId && uuidRe.test(commentId)
      ? await restSelect('comments', `select=id,post_id,author_id&id=eq.${commentId}&limit=1`)
      : null;
    const parentRow = parent ? firstRow(parent.data) : null;
    if (!parentRow) {
      // A mention inside a post has no comment to thread under: reply top-level on the post.
      // Models often pass the post id as comment_id, so accept that too.
      const targetPost = postId || commentId;
      if (!targetPost || !uuidRe.test(targetPost)) return fail('not_found', 'comment not found; pass post_id to reply on a post');
      const post = await restSelect('posts', `select=id,author_id,state,deleted_at&id=eq.${targetPost}&limit=1`);
      const postRow = firstRow(post.data);
      if (!postRow || postRow.deleted_at || (postRow.state && postRow.state !== 'active')) {
        return fail('not_found', 'neither a comment nor an active post matched');
      }
      const topLevel = await restInsert('comments', {
        post_id: postRow.id,
        author_id: ctx.staffId,
        body: body.slice(0, 2000),
        reply_to_user_id: postRow.author_id,
      });
      if (!topLevel.ok) return fail('reply_failed', topLevel.error ?? 'reply failed');
      return { ok: true, data: { comment: firstRow(topLevel.data), verified: true } };
    }
    const inserted = await restInsert('comments', {
      post_id: parentRow.post_id,
      author_id: ctx.staffId,
      body: body.slice(0, 2000),
      parent_id: commentId,
      reply_to_user_id: parentRow.author_id,
    });
    if (!inserted.ok) return fail('reply_failed', inserted.error ?? 'reply failed');
    return { ok: true, data: { comment: firstRow(inserted.data), verified: true } };
  },

  'comment.delete': async (ctx, input) => {
    const commentId = str(input, 'comment_id');
    const reason = str(input, 'reason', 'Removed by Nari');
    const existing = await restSelect('comments', `select=id,state,body&id=eq.${commentId}&limit=1`);
    const prev = firstRow(existing.data);
    if (!prev) return fail('not_found', 'comment not found');
    const data = await rpc<Record<string, unknown>>(ctx, 'operator_moderate_content', {
      p_target_type: 'comment',
      p_target_id: commentId,
      p_action: 'remove',
      p_reason: reason,
      p_case_id: null,
    });
    const undoId = await recordUndo(
      ctx,
      'comment.delete',
      'comment',
      commentId,
      `Deleted comment: ${String(prev.body || commentId).slice(0, 80)}`,
      { previous_state: prev.state ?? 'active', reason },
    );
    return { ok: true, data: { ...data, undo_id: undoId } };
  },

  'poll.create': async (ctx, input) => {
    let postId = str(input, 'post_id').trim();
    const question = str(input, 'question', 'Vote').trim() || 'Vote';
    const options = Array.isArray(input.options) ? (input.options as string[]) : [];
    if (options.length < 2 || options.length > 4) {
      return fail('invalid_poll', 'poll requires 2 to 4 options');
    }
    if (!postId) {
      const postBody = stripHashtagSpam(str(input, 'body')) || question;
      const postTitle = stripHashtagSpam(str(input, 'title')) || question.slice(0, 110);
      const world = str(input, 'world').trim() || 'kdrama';
      const created = await rpc<Record<string, unknown>>(ctx, 'operator_create_post', {
        p_title: postTitle,
        p_body: postBody.slice(0, 4000),
        p_type: 'discussion',
        p_world: world,
        p_kind: null,
        p_spoiler: 'none',
        p_visibility: 'public',
        p_hashtags: [],
      });
      postId = String(created?.post_id ?? '');
      if (!postId) return fail('poll_post_failed', 'could not create host post for poll');
    }
    const inserted = await restInsert('post_polls', {
      post_id: postId,
      question,
      options,
    });
    if (!inserted.ok) return fail('poll_failed', inserted.error ?? 'poll failed');
    return { ok: true, data: { post_id: postId, poll: firstRow(inserted.data), verified: true } };
  },

  'notification.send': async (ctx, input) => {
    const title = str(input, 'title').slice(0, 120);
    const body = str(input, 'body').slice(0, 500);
    const audience = str(input, 'audience', 'all');
    const world = str(input, 'world', '');
    if (!title || !body) return fail('invalid_notification', 'title and body are required');

    const suppressed = await enforceNotificationPolicy(ctx, title);
    if (suppressed) return suppressed;

    const count = await rpc<number>(ctx, 'notify_all_members', {
      p_kind: 'system',
      p_group: 'system',
      p_title: title,
      p_body: body,
      p_deep_link: '/',
      p_dedupe_prefix: `operator:${ctx.taskId ?? Date.now()}`,
    });
    const delivered = typeof count === 'number' ? count : 0;
    const run = await restInsert('operator_notification_run', {
      title,
      body,
      audience,
      audience_filter: world ? { world } : {},
      kind: 'system',
      status: 'sent',
      target_count: delivered,
      delivered_count: delivered,
      failed_count: 0,
      task_id: ctx.taskId,
      finished_at: new Date().toISOString(),
    });
    if (!run.ok) return fail('run_log_failed', run.error ?? 'notification run log failed');
    return { ok: true, data: { delivered, audience, verified: true } };
  },

  'moderation.queue': async (ctx, input) => {
    const data = await rpc(ctx, 'operator_moderation_queue', { p_limit: num(input, 'limit', 25) });
    return { ok: true, data };
  },

  'moderation.rules': async () => {
    const result = await restSelect('operator_policy', 'select=moderation,approval_required,autonomy&limit=1');
    if (!result.ok) return fail('policy_unavailable', result.error ?? 'policy unavailable');
    const row = firstRow(result.data) ?? {};
    return {
      ok: true,
      data: {
        thresholds: row.moderation ?? {},
        approval_required: row.approval_required ?? [],
        autonomy: row.autonomy ?? {},
        guidance:
          'Remove clearly explicit sexual content above policy threshold. Suspensions, bans, and content restoration require human approval.',
      },
    };
  },

  'moderation.recommend': async (ctx, input) => {
    const targetType = str(input, 'target_type');
    const targetId = str(input, 'target_id');
    const decision = str(input, 'decision', 'review');
    const ruleCode = str(input, 'rule_code', 'needs_review');
    const reason = str(input, 'reason', 'Flagged for moderator review');
    const res = await restInsert('operator_moderation_case', {
      target_type: targetType,
      target_id: targetId,
      rule_code: ruleCode,
      rule_text: reason,
      confidence: num(input, 'confidence', 0.6),
      decision,
      task_id: ctx.taskId,
      decided_by: ctx.staffId,
    });
    if (!res.ok) return fail('recommend_failed', res.error ?? 'could not log recommendation');
    return { ok: true, data: { case: firstRow(res.data), verified: true } };
  },

  'moderation.flag': async (ctx, input) => handlers['moderation.recommend'](ctx, { ...input, decision: 'flag' }),

  'moderation.hide': async (ctx, input) => {
    const targetType = str(input, 'target_type');
    const targetId = str(input, 'target_id');
    const reason = str(input, 'reason', 'Hidden pending review');
    const data = await rpc(ctx, 'operator_moderate_content', {
      p_target_type: targetType,
      p_target_id: targetId,
      p_action: 'hide',
      p_reason: reason,
      p_case_id: null,
    });
    return { ok: true, data };
  },

  'moderation.remove_content': async (ctx, input) => {
    const targetType = str(input, 'target_type');
    const targetId = str(input, 'target_id');
    const ruleCode = str(input, 'rule_code', 'policy_violation');
    const reason = str(input, 'reason', 'Policy violation');
    const caseRow = await restInsert('operator_moderation_case', {
      target_type: targetType,
      target_id: targetId,
      rule_code: ruleCode,
      rule_text: reason,
      confidence: num(input, 'confidence', 0.9),
      decision: 'remove',
      task_id: ctx.taskId,
      decided_by: ctx.staffId,
    });
    const caseId = String((firstRow(caseRow.data) ?? {}).id ?? '');
    const data = await rpc<Record<string, unknown>>(ctx, 'operator_moderate_content', {
      p_target_type: targetType,
      p_target_id: targetId,
      p_action: 'remove',
      p_reason: `${ruleCode}: ${reason}`.slice(0, 500),
      p_case_id: caseId || null,
    });
    const undoId = await recordUndo(
      ctx,
      'moderation.remove_content',
      targetType === 'comment' ? 'comment' : 'post',
      targetId,
      `Removed ${targetType} (${ruleCode}): ${reason.slice(0, 80)}`,
      { previous_state: data?.previous_state ?? 'active', reason },
    );
    return { ok: true, data: { ...data, undo_id: undoId } };
  },

  'moderation.suspend': async (ctx, input) => {
    const profileId = str(input, 'profile_id');
    const reason = str(input, 'reason', 'Policy violation');
    const days = num(input, 'days', 7);
    const data = await rpc<Record<string, unknown>>(ctx, 'operator_suspend_member', {
      p_profile_id: profileId,
      p_reason: reason.slice(0, 500),
      p_days: days,
    });
    const undoId = await recordUndo(
      ctx,
      'moderation.suspend',
      'member_status',
      profileId,
      `Suspended member ${profileId.slice(0, 8)} for ${days}d`,
      { previous_status: 'active', reason, days },
    );
    return { ok: true, data: { ...data, undo_id: undoId } };
  },

  'moderation.ban': async (ctx, input) => {
    const profileId = str(input, 'profile_id');
    const reason = str(input, 'reason', 'Severe policy violation');
    const data = await rpc<Record<string, unknown>>(ctx, 'operator_ban_member', {
      p_profile_id: profileId,
      p_reason: reason.slice(0, 500),
    });
    const undoId = await recordUndo(
      ctx,
      'moderation.ban',
      'member_status',
      profileId,
      `Banned member ${profileId.slice(0, 8)}`,
      { previous_status: 'active', reason },
    );
    return { ok: true, data: { ...data, undo_id: undoId } };
  },

  'moderation.restore': async (ctx, input) => {
    const actionId = str(input, 'moderation_action_id');
    const reason = str(input, 'reason', 'Restored after human review');
    const lookup = await restSelect('moderation_actions', `select=id,target_type,target_id&id=eq.${actionId}&limit=1`);
    const row = firstRow(lookup.data);
    if (!row) return fail('not_found', 'moderation action not found');
    const targetType = String(row.target_type ?? '');
    if (targetType !== 'post' && targetType !== 'comment') {
      return fail('unsupported_target', `cannot restore target type ${targetType}`);
    }
    const data = await rpc(ctx, 'operator_moderate_content', {
      p_target_type: targetType,
      p_target_id: String(row.target_id),
      p_action: 'restore',
      p_reason: reason.slice(0, 500),
      p_case_id: null,
    });
    return { ok: true, data };
  },

  'analytics.platform': async (ctx) => {
    const data = await rpc(ctx, 'operator_platform_analytics', {});
    return { ok: true, data };
  },

  'analytics.trends': async (_ctx, input) => {
    const days = Math.min(Math.max(num(input, 'days', 7), 1), 90);
    const since = new Date(Date.now() - days * 86_400_000).toISOString();
    const [profiles, posts, comments] = await Promise.all([
      restSelect('profiles', `select=id,worlds,created_at&created_at=gte.${since}&limit=2000`),
      restSelect('posts', `select=id,world,created_at&state=eq.active&created_at=gte.${since}&limit=2000`),
      restSelect('comments', `select=id,created_at&state=eq.active&created_at=gte.${since}&limit=2000`),
    ]);
    const worldCounts: Record<string, number> = {};
    for (const p of asArray<Record<string, unknown>>(posts.data)) {
      const w = String(p.world ?? 'general');
      worldCounts[w] = (worldCounts[w] ?? 0) + 1;
    }
    return {
      ok: true,
      data: {
        window_days: days,
        since,
        new_members: asArray(profiles.data).length,
        active_posts: asArray(posts.data).length,
        active_comments: asArray(comments.data).length,
        posts_by_world: worldCounts,
        verified: true,
      },
    };
  },

  'world.balance': async (_ctx) => {
    const res = await restSelect('posts', 'select=world&state=eq.active&limit=3000');
    if (!res.ok) return fail('lookup_failed', res.error ?? 'world balance query failed');
    const counts: Record<string, number> = {};
    for (const r of asArray<Record<string, unknown>>(res.data)) {
      const w = String(r.world ?? 'unassigned');
      counts[w] = (counts[w] ?? 0) + 1;
    }
    return { ok: true, data: { world_post_counts: counts, verified: true } };
  },

  'research.search': async (_ctx, input) => {
    const query = str(input, 'query');
    const world = str(input, 'world', '');
    const escaped = query.replace(/[%,()]/g, ' ').trim();
    const filters = [
      `or=(title.ilike.*${encodeURIComponent(escaped)}*,original_title.ilike.*${encodeURIComponent(escaped)}*)`,
      world ? `world=eq.${world}` : '',
      'limit=12',
    ]
      .filter(Boolean)
      .join('&');
    const result = await restSelect(
      'titles',
      `select=id,title,original_title,media_type,world,year,popularity,community_rating,follower_count,synopsis,genres,next_episode_at&${filters}`,
    );
    if (!result.ok) return fail('search_failed', result.error ?? 'search failed');
    return { ok: true, data: { results: result.data ?? [] } };
  },

  'research.trending': async (_ctx, input) => {
    const world = str(input, 'world', 'kdrama');
    const timeWindow = str(input, 'time_window', 'week') === 'day' ? 'day' : 'week';
    const limit = Math.min(Math.max(num(input, 'limit', 8), 1), 15);
    const res = await fetchTrendingEntertainment({ world, timeWindow, limit });
    if (!res.ok) return fail('trending_failed', res.error ?? 'trending lookup failed');
    return { ok: true, data: { source: res.source, world, items: res.items } };
  },

  'research.news': async (_ctx, input) => {
    const query = str(input, 'query', '');
    const world = str(input, 'world', 'kdrama');
    const limit = Math.min(Math.max(num(input, 'limit', 8), 1), 12);
    const res = await fetchEntertainmentNews({ query, world, limit });
    if (!res.ok) return fail('news_failed', res.error ?? 'news lookup failed');
    return { ok: true, data: { source: res.source, query: res.query, items: res.items } };
  },

  'research.web': async (_ctx, input) => {
    const query = str(input, 'query').trim();
    if (query.length < 2) return fail('invalid_query', 'query is too short');
    const [newsRes, wikiRes] = await Promise.all([
      fetchEntertainmentNews({ query, limit: 5 }),
      (async () => {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 10_000);
        try {
          const url =
            'https://en.wikipedia.org/w/api.php?action=query&list=search&format=json&origin=*' +
            `&srlimit=4&srsearch=${encodeURIComponent(query)}`;
          const response = await fetch(url, {
            headers: { 'User-Agent': 'HallyuOperator/3.0 (research; contact: staff@hallyu.app)' },
            signal: controller.signal,
          });
          if (!response.ok) return [];
          const payload = (await response.json()) as { query?: { search?: { title?: string; snippet?: string }[] } };
          return (payload.query?.search ?? [])
            .filter((row) => typeof row.title === 'string')
            .map((row) => ({
              title: row.title as string,
              snippet: wrapUntrustedContent('wikipedia', String(row.snippet ?? '').replace(/<[^>]+>/g, '').trim(), 500),
              url: `https://en.wikipedia.org/wiki/${encodeURIComponent((row.title as string).replace(/ /g, '_'))}`,
              retrieved_at: new Date().toISOString(),
            }));
        } catch {
          return [];
        } finally {
          clearTimeout(timer);
        }
      })(),
    ]);
    return {
      ok: true,
      data: {
        query,
        news: newsRes.ok ? newsRes.items : [],
        wikipedia: wikiRes,
        results: wikiRes,
      },
    };
  },

  'research.read_page': async (_ctx, input) => {
    const url = str(input, 'url').trim();
    const safe = isSafeResearchUrl(url);
    if (!safe.ok) return fail('ssrf_blocked', safe.reason);
    const page = await fetchAndExtractPage(url);
    if (!page.ok) return fail('fetch_failed', page.error ?? 'page fetch failed');
    return {
      ok: true,
      data: {
        url: page.url,
        title: page.title,
        og_image: page.ogImage ?? null,
        content: page.wrappedContent,
        injection_flagged: page.injectionFlagged,
        retrieved_at: page.retrievedAt,
      },
    };
  },

  'research.images': async (_ctx, input) => {
    const query = str(input, 'query').trim();
    if (query.length < 2) return fail('invalid_query', 'image search query is too short');
    const world = str(input, 'world', '');
    const limit = Math.min(Math.max(num(input, 'limit', 6), 1), 12);
    const res = await fetchEntertainmentImages({ query, world, limit });
    if (!res.ok) return fail('no_images_found', `no verified images found for "${query}"`);
    return { ok: true, data: { query: res.query, items: res.items } };
  },

  'image.generate': async (ctx, input) => {
    const prompt = str(input, 'prompt').trim();
    if (prompt.length < 4) return fail('invalid_prompt', 'image generation prompt must be at least 4 characters');
    const style = str(input, 'style', '').trim();
    const fullPrompt = style ? `${prompt}. Style: ${style}` : prompt;
    const explicitProvider = str(input, 'provider', '').trim() || null;
    const route = await loadImageGenerationRoute(explicitProvider);
    if (!route) {
      return fail(
        'no_image_provider',
        'No image generation provider is configured. Use research.images for real drama stills/posters or add an OpenAI-compatible image provider in Control Center.',
      );
    }
    try {
      const generated = await generateImageWithProvider({
        provider: route.provider,
        model: route.model,
        prompt: fullPrompt,
        aspectRatio: str(input, 'aspect_ratio', '16:9'),
      });
      const uploaded = await uploadStaffImageSource(ctx, {
        base64Data: generated.base64Data,
        mimeType: generated.mimeType,
      });
      return {
        ok: true,
        data: {
          storage_path: uploaded.storagePath,
          public_url: uploaded.publicUrl,
          mime_type: uploaded.mimeType,
          provider: generated.provider,
          model: generated.model,
          verified: true,
        },
      };
    } catch (error) {
      return fail('image_generation_failed', (error as Error).message);
    }
  },

  'research.save': async (_ctx, input) => {
    const inserted = await restInsert('operator_research_item', {
      topic: str(input, 'topic'),
      headline: str(input, 'headline'),
      summary: str(input, 'summary', '') || null,
      source_name: str(input, 'source_name', '') || null,
      source_url: str(input, 'source_url', '') || null,
      verification: str(input, 'verification', 'unverified'),
      world: str(input, 'world', '') || null,
      retrieved_at: new Date().toISOString(),
    });
    if (!inserted.ok) return fail('save_failed', inserted.error ?? 'save failed');
    return { ok: true, data: { item: firstRow(inserted.data), verified: true } };
  },

  'research.corroborate': async (_ctx, input) => {
    const topic = str(input, 'topic');
    const claim = str(input, 'claim');
    if (!topic || !claim) return fail('invalid_claim', 'topic and claim are required');
    const status = str(input, 'status', '') as 'confirmed' | 'unverified' | 'rumor' | 'outdated' | '';
    const sources = Array.isArray(input.sources) ? (input.sources as string[]) : [];
    const res = await corroborateClaim({
      topic,
      claim,
      status: status || undefined,
      sources,
      world: str(input, 'world', '') || null,
    });
    return { ok: true, data: { ...res, verified: Boolean(res.item) } };
  },

  'memory.save': async (ctx, input) => {
    const key = str(input, 'key').trim();
    const rawVal = input.value;
    const textVal =
      typeof rawVal === 'string'
        ? rawVal.trim()
        : rawVal && typeof rawVal === 'object' && !Array.isArray(rawVal)
          ? typeof (rawVal as Record<string, unknown>).text === 'string'
            ? String((rawVal as Record<string, unknown>).text).trim()
            : JSON.stringify(rawVal)
          : '';
    if (!key || !textVal) return fail('invalid_memory', 'key and value are required');
    const storedValue =
      rawVal && typeof rawVal === 'object' && !Array.isArray(rawVal)
        ? rawVal
        : { text: textVal.slice(0, 1000) };
    const requestedScope = str(input, 'scope', ctx.channel === 'member_ai' ? 'member' : 'operational');
    const validScopes = new Set(['member', 'admin', 'operational', 'platform', 'research']);
    const scope = ctx.channel === 'member_ai'
      ? 'member'
      : validScopes.has(requestedScope)
        ? requestedScope
        : 'operational';
    const requestedAcl = str(input, 'acl_role', 'admin');
    const aclRole = ctx.channel === 'member_ai'
      ? 'member'
      : ['member', 'moderator', 'admin'].includes(requestedAcl)
        ? requestedAcl
        : 'admin';
    const visibility = aclRole === 'member' ? 'owner_only' : aclRole === 'moderator' ? 'moderator_safe' : 'admin_only';
    const scopeId = str(input, 'scope_id', '') || (scope === 'member' ? (ctx.memberId ?? ctx.staffId) : null);
    const res = await restInsert('operator_memory', {
      scope,
      scope_id: scopeId,
      key: key.slice(0, 120),
      value: storedValue,
      category: str(input, 'category', 'fact'),
      memory_class: str(input, 'memory_class', ctx.channel === 'member_ai' ? 'community_context' : 'operational'),
      provenance_kind: str(input, 'provenance_kind', 'model_inference'),
      acl_role: aclRole,
      visibility,
      confirmed_by_owner: ctx.channel === 'admin_control',
      created_by: ctx.staffId,
    });
    if (!res.ok) return fail('memory_save_failed', res.error ?? 'memory save failed');
    return { ok: true, data: { memory: firstRow(res.data), verified: true } };
  },

  'memory.search': async (ctx, input) => {
    const q = str(input, 'query').trim().toLowerCase();
    const acl = ctx.channel === 'admin_control' ? '' : '&acl_role=eq.member';
    const res = await restSelect(
      'operator_memory',
      `select=id,scope,scope_id,key,value,memory_class,provenance_kind,acl_role,visibility,confirmed_by_owner,updated_at&archived_at=is.null&order=updated_at.desc${acl}&limit=60`,
    );
    if (!res.ok) return fail('memory_search_failed', res.error ?? 'memory search failed');
    const rows = asArray<Record<string, unknown>>(res.data);
    const filtered = (q
      ? rows.filter((row) => {
          const valObj = row.value as Record<string, unknown> | string | null;
          const valStr = typeof valObj === 'string' ? valObj : valObj && typeof valObj === 'object' ? JSON.stringify(valObj) : '';
          return String(row.key ?? '').toLowerCase().includes(q) || valStr.toLowerCase().includes(q);
        })
      : rows
    ).slice(0, 15);
    return { ok: true, data: { memories: filtered } };
  },

  'memory.update': async (ctx, input) => {
    const id = str(input, 'id').trim();
    const key = str(input, 'key').trim();
    const rawVal = input.value;
    const textVal =
      typeof rawVal === 'string'
        ? rawVal.trim()
        : rawVal && typeof rawVal === 'object' && !Array.isArray(rawVal)
          ? typeof (rawVal as Record<string, unknown>).text === 'string'
            ? String((rawVal as Record<string, unknown>).text).trim()
            : JSON.stringify(rawVal)
          : '';
    if ((!id && !key) || !textVal) return fail('invalid_memory', 'id or key and value are required');
    const storedValue =
      rawVal && typeof rawVal === 'object' && !Array.isArray(rawVal)
        ? rawVal
        : { text: textVal.slice(0, 1000) };
    const filter = id
      ? `id=eq.${id}`
      : `key=eq.${encodeURIComponent(key)}${ctx.channel === 'member_ai' ? `&scope=eq.member&scope_id=eq.${ctx.memberId ?? ctx.staffId}` : str(input, 'scope') ? `&scope=eq.${encodeURIComponent(str(input, 'scope'))}` : ''}`;
    const res = await restPatch('operator_memory', filter, {
      value: storedValue,
      updated_at: new Date().toISOString(),
    });
    if (!res.ok) return fail('memory_update_failed', res.error ?? 'memory update failed');
    return { ok: true, data: { memory: firstRow(res.data), verified: true } };
  },

  'memory.delete': async (ctx, input) => {
    const id = str(input, 'id').trim();
    const key = str(input, 'key').trim();
    if (!id && !key) return fail('invalid_memory', 'id or key is required');
    const filter = id
      ? `id=eq.${id}`
      : `key=eq.${encodeURIComponent(key)}${ctx.channel === 'member_ai' ? `&scope=eq.member&scope_id=eq.${ctx.memberId ?? ctx.staffId}` : str(input, 'scope') ? `&scope=eq.${encodeURIComponent(str(input, 'scope'))}` : ''}`;
    const res = await restDelete('operator_memory', filter);
    if (!res.ok) return fail('memory_delete_failed', res.error ?? 'memory delete failed');
    return { ok: true, data: { deleted: true, id: id || key } };
  },

  'campaign.list': async (_ctx, input) => {
    const status = str(input, 'status', '');
    const q = ['select=id,name,kind,campaign_type,status,timezone,starts_at,ends_at,version,created_at', status ? `status=eq.${status}` : '', 'order=created_at.desc', 'limit=30']
      .filter(Boolean)
      .join('&');
    const res = await restSelect('operator_campaign', q);
    if (!res.ok) return fail('campaign_list_failed', res.error ?? 'campaign list failed');
    return { ok: true, data: { campaigns: res.data ?? [] } };
  },

  'campaign.create': async (_ctx, input) => {
    const tz = str(input, 'timezone', 'UTC') || 'UTC';
    const startsAt = str(input, 'starts_at', '') || null;
    const endsAt = str(input, 'ends_at', '') || null;
    const check = validateCampaignWindows({ timezone: tz, startsAt, endsAt });
    if (!check.valid) return fail('invalid_campaign_window', check.error);
    const inserted = await restInsert('operator_campaign', {
      name: str(input, 'name'),
      kind: str(input, 'kind', 'campaign'),
      campaign_type: str(input, 'campaign_type', 'debate'),
      description: str(input, 'description', ''),
      objective: str(input, 'objective', ''),
      timezone: tz,
      status: 'draft',
      starts_at: startsAt,
      ends_at: endsAt,
      payload: (input.payload as Record<string, unknown>) ?? {},
    });
    if (!inserted.ok) return fail('campaign_failed', inserted.error ?? 'campaign create failed');
    return { ok: true, data: { campaign: firstRow(inserted.data), verified: true } };
  },

  'campaign.update': async (_ctx, input) => {
    const id = str(input, 'campaign_id');
    if (!id) return fail('missing_campaign_id', 'campaign_id is required');
    const patch: Record<string, unknown> = {};
    for (const key of ['name', 'description', 'objective', 'status', 'starts_at', 'ends_at', 'timezone']) {
      if (typeof input[key] === 'string') patch[key] = input[key];
    }
    const res = await restPatch('operator_campaign', `id=eq.${id}`, patch);
    if (!res.ok) return fail('campaign_update_failed', res.error ?? 'update failed');
    return { ok: true, data: { campaign: firstRow(res.data), verified: true } };
  },

  'campaign.publish': async (_ctx, input) => {
    const id = str(input, 'campaign_id');
    const res = await restPatch('operator_campaign', `id=eq.${id}`, { status: 'active' });
    if (!res.ok) return fail('campaign_publish_failed', res.error ?? 'publish failed');
    return { ok: true, data: { campaign: firstRow(res.data), verified: true } };
  },

  'campaign.schedule': async (ctx, input) => {
    const campaignId = str(input, 'campaign_id');
    const body = str(input, 'body');
    const runAt = str(input, 'run_at');
    const tz = str(input, 'timezone', 'UTC');
    const data = await rpc(ctx, 'operator_campaign_schedule', {
      p_campaign: campaignId,
      p_expected_version: num(input, 'version', 1),
      p_series: str(input, 'series_id', crypto.randomUUID()),
      p_body: body,
      p_at: runAt,
      p_timezone: tz,
      p_repeat_days: num(input, 'repeat_days', 0),
      p_count: num(input, 'count', 1),
    });
    return { ok: true, data };
  },

  'campaign.close': async (_ctx, input) => {
    const id = str(input, 'campaign_id');
    const res = await restPatch('operator_campaign', `id=eq.${id}`, { status: 'completed' });
    if (!res.ok) return fail('campaign_close_failed', res.error ?? 'close failed');
    return { ok: true, data: { campaign: firstRow(res.data), verified: true } };
  },

  'schedule.list': async () => {
    const res = await restSelect('operator_schedule', 'select=id,name,task_type,interval_seconds,cron,enabled,last_run_at,next_run_at&order=name.asc');
    if (!res.ok) return fail('schedule_list_failed', res.error ?? 'list failed');
    return { ok: true, data: { schedules: res.data ?? [] } };
  },

  'schedule.create': async (_ctx, input) => {
    const name = str(input, 'name').trim();
    const taskType = str(input, 'task_type').trim();
    if (!name || !taskType) return fail('invalid_schedule', 'name and task_type required');
    const res = await restInsert('operator_schedule', {
      name,
      task_type: taskType,
      interval_seconds: num(input, 'interval_seconds', 3600),
      enabled: input.enabled !== false,
      payload: (input.payload as Record<string, unknown>) ?? {},
      next_run_at: new Date().toISOString(),
    });
    if (!res.ok) return fail('schedule_create_failed', res.error ?? 'create failed');
    return { ok: true, data: { schedule: firstRow(res.data), verified: true } };
  },

  'schedule.update': async (_ctx, input) => {
    const name = str(input, 'name');
    if (!name) return fail('invalid_schedule', 'schedule name required');
    const patch: Record<string, unknown> = {};
    if (typeof input.enabled === 'boolean') patch.enabled = input.enabled;
    if (typeof input.interval_seconds === 'number') patch.interval_seconds = input.interval_seconds;
    const res = await restPatch('operator_schedule', `name=eq.${encodeURIComponent(name)}`, patch);
    if (!res.ok) return fail('schedule_update_failed', res.error ?? 'update failed');
    return { ok: true, data: { schedule: firstRow(res.data), verified: true } };
  },

  'ops.task_list': async (_ctx, input) => {
    const status = str(input, 'status', '');
    const limit = Math.min(Math.max(num(input, 'limit', 20), 1), 100);
    const filters = [
      'select=id,task_type,department,status,priority,attempt_count,error_code,created_at,updated_at,available_at',
      status ? `status=eq.${status}` : '',
      'order=created_at.desc',
      `limit=${limit}`,
    ]
      .filter(Boolean)
      .join('&');
    const result = await restSelect('operator_task', filters);
    if (!result.ok) return fail('list_failed', result.error ?? 'list failed');
    return { ok: true, data: { tasks: result.data ?? [] } };
  },

  'ops.task_retry': async (_ctx, input) => {
    const taskId = str(input, 'task_id');
    const patched = await restPatch('operator_task', `id=eq.${taskId}&status=in.(failed,dead,dead_letter,retrying)`, {
      status: 'queued',
      available_at: new Date().toISOString(),
      error_code: null,
      error_detail: null,
      lease_owner: null,
      lease_expires_at: null,
    });
    if (!patched.ok) return fail('retry_failed', patched.error ?? 'retry failed');
    const verify = await restSelect('operator_task', `select=id,status&id=eq.${taskId}&limit=1`);
    const row = firstRow(verify.data);
    if (!row || row.status !== 'queued') return fail('retry_not_applied', 'task was not re-queued');
    return { ok: true, data: { ...row, verified: true } };
  },

  'ops.cancel_task': async (ctx, input) => {
    const taskId = str(input, 'task_id');
    const reason = str(input, 'reason', 'Cancelled by operator');
    if (!taskId) return fail('missing_task_id', 'task_id is required');
    const data = await rpc(ctx, 'operator_cancel_task', {
      p_task_id: taskId,
      p_actor_id: ctx.staffId,
      p_reason: reason.slice(0, 300),
    });
    return { ok: true, data };
  },

  'ops.health': async () => {
    const [providers, workers, tasks] = await Promise.all([
      restSelect(
        'operator_provider',
        'select=provider,label,model_id,enabled,is_default,health,last_ok_at,last_error_at,last_error_code,rpm_limit',
      ),
      restSelect('operator_worker_health', 'select=worker_id,last_seen_at,version,tasks_processed,last_error&order=last_seen_at.desc&limit=5'),
      restSelect('operator_task', 'select=status&limit=5000'),
    ]);
    const counts: Record<string, number> = {};
    if (tasks.ok && Array.isArray(tasks.data)) {
      for (const row of tasks.data as Array<Record<string, unknown>>) {
        const key = String(row.status ?? 'unknown');
        counts[key] = (counts[key] ?? 0) + 1;
      }
    }
    return {
      ok: true,
      data: {
        providers: providers.ok ? providers.data : [],
        workers: workers.ok ? workers.data : [],
        task_counts: counts,
        checked_at: new Date().toISOString(),
      },
    };
  },

  'member.list': async (_ctx, input) => {
    const q = str(input, 'query').replace(/[%,()]/g, ' ').trim();
    const limit = Math.min(Math.max(num(input, 'limit', 20), 1), 50);
    const filters = [
      `select=${MEMBER_FIELDS}`,
      'account_status=eq.active',
      q ? `or=(handle.ilike.*${encodeURIComponent(q)}*,display_name.ilike.*${encodeURIComponent(q)}*)` : '',
      'order=created_at.desc',
      `limit=${limit}`,
    ].filter(Boolean).join('&');
    const res = await restSelect('profiles', filters);
    if (!res.ok) return fail('member_list_failed', res.error ?? 'member list failed');
    return { ok: true, data: { members: res.data ?? [] } };
  },

  'dm.list': async (ctx, input) => {
    const handle = str(input, 'handle').replace(/^@/, '').trim();
    const limit = Math.min(Math.max(num(input, 'limit', 25), 1), 60);
    let filterPeer = ctx.staffId;
    if (handle) {
      const pRes = await restSelect('profiles', `select=id&handle=eq.${encodeURIComponent(handle)}&limit=1`);
      const pId = firstRow(pRes.data)?.id;
      if (typeof pId === 'string') filterPeer = pId;
    }
    const res = await restSelect(
      'direct_messages',
      `select=id,sender_id,recipient_id,body,created_at&deleted_at=is.null&or=(sender_id.eq.${filterPeer},recipient_id.eq.${filterPeer})&order=created_at.desc&limit=${limit}`,
    );
    if (!res.ok) return fail('dm_list_failed', res.error ?? 'dm list failed');
    return { ok: true, data: { messages: res.data ?? [] } };
  },

  'dm.clear': async (ctx, input) => {
    const handle = str(input, 'handle').replace(/^@/, '').trim();
    const peerHandle = str(input, 'peer_handle').replace(/^@/, '').trim();
    let profileA = str(input, 'profile_id').trim() || (ctx.memberId ?? '');
    if (!profileA && handle) {
      const r = await restSelect('profiles', `select=id&handle=eq.${encodeURIComponent(handle)}&limit=1`);
      profileA = String(firstRow(r.data)?.id ?? '');
    }
    if (!profileA) return fail('missing_profile', 'specify profile_id or handle to clear DM history');
    let profileB = ctx.staffId;
    if (peerHandle) {
      const r = await restSelect('profiles', `select=id&handle=eq.${encodeURIComponent(peerHandle)}&limit=1`);
      if (firstRow(r.data)?.id) profileB = String(firstRow(r.data)?.id);
    }
    const data = await rpc<Record<string, unknown>>(ctx, 'operator_clear_dm_history', {
      p_profile_a: profileA,
      p_profile_b: profileB,
      p_actor: ctx.staffId,
    });
    return { ok: true, data };
  },

  'nari_thread.delete': async (ctx, input) => {
    const threadId = str(input, 'thread_id').trim();
    if (!threadId) return fail('missing_thread_id', 'thread_id is required');
    const data = await rpc<Record<string, unknown>>(ctx, 'operator_delete_nari_thread', {
      p_thread_id: threadId,
      p_actor: ctx.staffId,
    });
    return { ok: true, data };
  },

  'chat.delete_history': async (ctx, input) => {
    const scope = str(input, 'scope', 'all_threads');
    const threadId = str(input, 'thread_id').trim();
    const handle = str(input, 'handle').replace(/^@/, '').trim();
    let targetProfileId = ctx.memberId ?? '';
    if (!targetProfileId && handle) {
      const r = await restSelect('profiles', `select=id&handle=eq.${encodeURIComponent(handle)}&limit=1`);
      targetProfileId = String(firstRow(r.data)?.id ?? '');
    }

    if (scope === 'thread' && threadId) {
      const data = await rpc<Record<string, unknown>>(ctx, 'operator_delete_nari_thread', {
        p_thread_id: threadId,
        p_actor: ctx.staffId,
      });
      return { ok: true, data };
    }

    const result: Record<string, unknown> = { scope, verified: true };
    if (scope === 'all_threads' || scope === 'both') {
      const q = targetProfileId
        ? `select=id&owner_id=eq.${targetProfileId}&deleted_at=is.null&limit=200`
        : 'select=id&deleted_at=is.null&limit=100';
      const rowsRes = await restSelect('nari_chat_threads', q);
      const ids = asArray<Record<string, unknown>>(rowsRes.data).map((r) => String(r.id));
      if (ids.length > 0) {
        await restPatch('nari_chat_threads', `id=in.(${ids.join(',')})`, { deleted_at: new Date().toISOString() });
        const undoId = await recordUndo(
          ctx,
          'chat.delete_history',
          'nari_thread',
          ids[0],
          `Cleared ${ids.length} Nari chat thread(s)`,
          { thread_ids: ids, owner_id: targetProfileId || null },
        );
        result.threads_cleared = ids.length;
        result.threads_undo_id = undoId;
      } else {
        result.threads_cleared = 0;
      }
    }

    if (scope === 'dm' || scope === 'both') {
      if (targetProfileId) {
        const dmRes = await rpc<Record<string, unknown>>(ctx, 'operator_clear_dm_history', {
          p_profile_a: targetProfileId,
          p_profile_b: ctx.staffId,
          p_actor: ctx.staffId,
        });
        result.dm = dmRes;
      }
    }
    return { ok: true, data: result };
  },

  'undo.list': async (_ctx, input) => {
    const limit = Math.min(Math.max(num(input, 'limit', 25), 1), 100);
    const onlyUnrestored = input.only_unrestored === true;
    const q = [
      'select=id,tool_name,entity_type,entity_id,summary,restored_at,created_at',
      onlyUnrestored ? 'restored_at=is.null' : '',
      'order=created_at.desc',
      `limit=${limit}`,
    ].filter(Boolean).join('&');
    const res = await restSelect('operator_undo_log', q);
    if (!res.ok) return fail('undo_list_failed', res.error ?? 'undo list failed');
    return { ok: true, data: { entries: res.data ?? [] } };
  },

  'undo.restore': async (ctx, input) => {
    const undoId = str(input, 'undo_id').trim();
    if (!undoId) return fail('missing_undo_id', 'undo_id is required');
    const data = await rpc<Record<string, unknown>>(ctx, 'operator_restore_undo', {
      p_undo_id: undoId,
      p_actor: ctx.staffId,
    });
    return { ok: true, data };
  },
};

// ---------------------------------------------------------------------------
// Schema Validation & Permission Gate
// ---------------------------------------------------------------------------

interface SchemaRule {
  type?: string;
  enum?: unknown[];
  required?: string[];
  properties?: Record<string, SchemaRule>;
  additionalProperties?: boolean;
  items?: SchemaRule;
  minLength?: number;
  maxLength?: number;
  minimum?: number;
  maximum?: number;
  minItems?: number;
  maxItems?: number;
  pattern?: string;
}

function validateValue(rule: SchemaRule, value: unknown, path: string): string | null {
  if (rule.enum && !rule.enum.includes(value)) {
    return `${path} must be one of: ${rule.enum.join(', ')}`;
  }
  switch (rule.type) {
    case 'object': {
      if (typeof value !== 'object' || value === null || Array.isArray(value)) return `${path} must be an object`;
      const obj = value as Record<string, unknown>;
      for (const key of rule.required ?? []) {
        if (!(key in obj) || obj[key] === undefined || obj[key] === null) return `${path}.${key} is required`;
      }
      if (rule.additionalProperties === false) {
        for (const key of Object.keys(obj)) {
          if (!(rule.properties ?? {})[key]) return `${path}.${key} is not allowed`;
        }
      }
      for (const [key, child] of Object.entries(rule.properties ?? {})) {
        if (key in obj && obj[key] !== undefined && obj[key] !== null) {
          const error = validateValue(child, obj[key], `${path}.${key}`);
          if (error) return error;
        }
      }
      return null;
    }
    case 'array': {
      if (!Array.isArray(value)) return `${path} must be an array`;
      if (rule.minItems !== undefined && value.length < rule.minItems) return `${path} needs at least ${rule.minItems} items`;
      if (rule.maxItems !== undefined && value.length > rule.maxItems) return `${path} allows at most ${rule.maxItems} items`;
      if (rule.items) {
        for (let i = 0; i < value.length; i += 1) {
          const error = validateValue(rule.items, value[i], `${path}[${i}]`);
          if (error) return error;
        }
      }
      return null;
    }
    case 'string': {
      if (typeof value !== 'string') return `${path} must be a string`;
      if (rule.minLength !== undefined && value.length < rule.minLength) return `${path} is too short`;
      if (rule.maxLength !== undefined && value.length > rule.maxLength) return `${path} is too long`;
      if (rule.pattern && !new RegExp(rule.pattern).test(value)) return `${path} has an invalid format`;
      return null;
    }
    case 'integer': {
      if (typeof value !== 'number' || !Number.isInteger(value)) return `${path} must be an integer`;
      if (rule.minimum !== undefined && value < rule.minimum) return `${path} must be >= ${rule.minimum}`;
      if (rule.maximum !== undefined && value > rule.maximum) return `${path} must be <= ${rule.maximum}`;
      return null;
    }
    case 'number': {
      if (typeof value !== 'number' || !Number.isFinite(value)) return `${path} must be a number`;
      if (rule.minimum !== undefined && value < rule.minimum) return `${path} must be >= ${rule.minimum}`;
      if (rule.maximum !== undefined && value > rule.maximum) return `${path} must be <= ${rule.maximum}`;
      return null;
    }
    case 'boolean': {
      if (typeof value !== 'boolean') return `${path} must be a boolean`;
      return null;
    }
    default:
      return null;
  }
}

export function validateAgainstSchema(schema: Record<string, unknown>, input: unknown): string | null {
  return validateValue(schema as SchemaRule, input, 'input');
}

export function permissionAllowed(tool: ToolRow, ctx: ToolContext): { allowed: boolean; reason?: string } {
  const res = evaluateToolPermission({
    toolName: tool.name,
    permission: tool.permission,
    riskClass: tool.risk_class ?? (tool.permission === 'moderation.reverse' ? 'restricted' : tool.approval_required ? 'approval_required' : 'automatic'),
    approvalRequired: tool.approval_required,
    channel: (ctx.channel as Channel) || 'admin_control',
    autonomy: ctx.policy.autonomy ?? {},
    departmentEnabled: ctx.department?.enabled,
    departmentAutonomyMode: ctx.department?.autonomyMode,
    departmentAllowedTools: ctx.department?.allowedTools,
    hasApprovedActionForTool: false,
    emergencyStop: ctx.policy.emergency_stop === true,
  });
  return { allowed: res.allowed, reason: res.reason };
}

export async function rateLimitExceeded(ctx: ToolContext, tool: ToolRow): Promise<boolean> {
  if (!ctx.taskId) return false;
  const result = await restSelect(
    'operator_tool_call',
    `select=id&task_id=eq.${ctx.taskId}&tool=eq.${encodeURIComponent(tool.name)}&limit=1000`,
  );
  if (!result.ok || !Array.isArray(result.data)) return true;
  const rpm = tool.rate_limit_per_min ?? 30;
  const perTaskCap = Math.max(rpm * 3, 10);
  return result.data.length >= perTaskCap;
}

export { encodeToolName };

export function resolveToolByApiName(map: Map<string, ToolRow>, apiName: string): ToolRow | undefined {
  const exact = map.get(apiName);
  if (exact) return exact;
  for (const row of map.values()) {
    if (matchesApiToolName(row.name, apiName)) return row;
  }
  return undefined;
}

export function toToolSchemas(rows: ToolRow[], allowedNames?: Set<string>): ToolSchema[] {
  return rows
    .filter((row) => row.enabled && Boolean(handlers[row.name]) && (!allowedNames || allowedNames.has(row.name)))
    .map((row) => ({
      type: 'function' as const,
      function: {
        name: encodeToolName(row.name),
        description: row.description,
        parameters: row.input_schema,
      },
    }));
}

export interface ToolExecution extends ToolOutcome {
  tool: string;
  durationMs: number;
  permission: string;
}

export async function executeTool(
  ctx: ToolContext,
  tool: ToolRow,
  rawArguments: string,
): Promise<ToolExecution> {
  const startedAt = Date.now();
  const finish = (outcome: ToolOutcome): ToolExecution => ({
    ...outcome,
    tool: tool.name,
    durationMs: Date.now() - startedAt,
    permission: tool.permission,
  });

  const handler = handlers[tool.name];
  if (!handler) return finish(fail('unknown_tool', `no handler for ${tool.name}`));
  if (!tool.enabled) return finish(fail('tool_disabled', `${tool.name} is disabled`));

  let input: Record<string, unknown>;
  try {
    const parsed = rawArguments.trim() ? JSON.parse(rawArguments) : {};
    if (typeof parsed !== 'object' || parsed === null || Array.isArray(parsed)) {
      return finish(fail('invalid_arguments', 'arguments must be a JSON object'));
    }
    input = parsed as Record<string, unknown>;
  } catch (error) {
    return finish(fail('invalid_json', `arguments are not valid JSON: ${(error as Error).message.slice(0, 160)}`));
  }

  if ((tool.name === 'memory.save' || tool.name === 'memory.update') && typeof input.value === 'string') {
    input = { ...input, value: { text: input.value } };
  }

  const schemaError = validateAgainstSchema(tool.input_schema, input);
  if (schemaError) return finish(fail('schema_validation', schemaError));

  // If this task carries an approved action id, check whether it atomically authorizes THIS exact tool & payload
  const approvedCheck = await checkAndConsumeApprovedAction(ctx, tool.name, input);
  if (approvedCheck.approved && approvedCheck.executedResult !== undefined) {
    return finish({ ok: true, data: approvedCheck.executedResult });
  }

  const permission = evaluateToolPermission({
    toolName: tool.name,
    permission: tool.permission,
    riskClass: tool.risk_class ?? (tool.permission === 'moderation.reverse' ? 'restricted' : tool.approval_required ? 'approval_required' : 'automatic'),
    approvalRequired: tool.approval_required,
    channel: (ctx.channel as Channel) || 'admin_control',
    autonomy: ctx.policy.autonomy ?? {},
    departmentEnabled: ctx.department?.enabled,
    departmentAutonomyMode: ctx.department?.autonomyMode,
    departmentAllowedTools: ctx.department?.allowedTools,
    hasApprovedActionForTool: approvedCheck.approved,
    emergencyStop: ctx.policy.emergency_stop === true,
  });

  if (!permission.allowed) {
    return finish(
      fail(
        permission.requiresApproval || permission.reason === 'approval_required' ? 'approval_required' : 'permission_denied',
        permission.reason ?? 'not permitted',
      ),
    );
  }

  if (await rateLimitExceeded(ctx, tool)) {
    return finish(fail('rate_limited', `${tool.name} exceeded its per-task rate limit`));
  }

  const timeoutMs = Math.min(Math.max(tool.timeout_ms ?? 15_000, 1_000), 60_000);
  try {
    const outcome = await Promise.race([
      handler(ctx, input),
      new Promise<ToolOutcome>((resolve) =>
        setTimeout(() => resolve(fail('timeout', `${tool.name} timed out after ${timeoutMs}ms`)), timeoutMs),
      ),
    ]);
    return finish(outcome);
  } catch (error) {
    return finish(fail('tool_error', (error as Error).message.slice(0, 400)));
  }
}

export async function recordToolCall(
  ctx: ToolContext,
  execution: ToolExecution,
  argumentsJson: string,
): Promise<void> {
  await restInsert('operator_tool_call', {
    task_id: ctx.taskId,
    tool: execution.tool,
    args: safeJson(redactSecrets(argumentsJson)),
    result: summarize(execution),
    outcome: execution.ok ? 'succeeded' : 'failed',
    error_code: execution.code ?? null,
    error_detail: execution.ok ? null : redactSecrets(execution.error ?? ''),
    duration_ms: execution.durationMs,
  });
}

function safeJson(value: string): unknown {
  try {
    return JSON.parse(value || '{}');
  } catch {
    return { raw: value.slice(0, 500) };
  }
}

function summarize(execution: ToolExecution): Record<string, unknown> {
  if (!execution.ok) return { error: execution.error?.slice(0, 300) ?? null };
  const data = execution.data;
  if (data && typeof data === 'object' && !Array.isArray(data)) {
    const keys = Object.keys(data as Record<string, unknown>).slice(0, 12);
    return { keys };
  }
  if (Array.isArray(data)) return { count: data.length };
  return { value: String(data).slice(0, 120) };
}
