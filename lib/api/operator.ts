// Hallyu AI 2.0 Frontend Client API (`operator-admin`).
//
// Re-derives caller profile and admin/ceo role server-side on every request.
// Member-safe DMs to `@hallyu.ai` still travel through ordinary Supabase DM RPCs (`lib/api/features.ts`)
// while executive Operator Workspace & Command Centre (all 15 sections) use this typed API.

import { SUPABASE_ANON_KEY, SUPABASE_URL } from '../../constants/keys';
import { ensureBackendSessionToken } from './client';

export type OperatorChannel = 'admin_control' | 'member_ai' | 'public_thread';

export type RoutingRole = 'general' | 'reasoning' | 'speed' | 'vision' | 'fallback';

export type DepartmentSlug =
  | 'executive_ops'
  | 'community_moderation'
  | 'content_curation'
  | 'research_intelligence'
  | 'campaign_growth'
  | string;

export interface OperatorModelOption {
  provider: string;
  label: string;
  active_model: string;
  is_default: boolean;
  health: string;
  models: string[];
  model_details?: Array<{
    model_id: string;
    label: string;
    supports_tools?: boolean;
    supports_vision?: boolean;
    supports_audio?: boolean;
    supports_reasoning?: boolean;
    context_window?: number;
    max_output_tokens?: number;
  }>;
}

export interface OperatorActiveModelInfo {
  provider: string;
  label: string;
  model_id: string;
  health: string;
}

export interface OperatorProvider {
  provider: string;
  label: string;
  model_id: string;
  base_url?: string;
  provider_type?: 'rork' | 'gemini' | 'openai_compatible' | string;
  capabilities?: Record<string, boolean> | null;
  custom_headers?: Record<string, string> | null;
  has_secret?: boolean;
  enabled: boolean;
  is_default: boolean;
  priority?: number;
  health: string;
  last_ok_at: string | null;
  last_error_at: string | null;
  last_error_code: string | null;
  last_error_detail?: string | null;
  rpm_limit: number | null;
  notes?: string | null;
  updated_at?: string;
}

export interface OperatorProviderModelRow {
  provider_id: string;
  model_id: string;
  route_key: string;
  label: string;
  tier?: string;
  enabled: boolean;
  is_default?: boolean;
  supports_tools?: boolean;
  supports_vision?: boolean;
  supports_audio?: boolean;
  supports_image_generation?: boolean;
  health_status?: string;
}

export interface OperatorRoutingPolicy {
  allow_fallback?: boolean;
  routing_policies?: Record<string, string>;
  [key: string]: unknown;
}

export interface OperatorUsageRow {
  provider: string;
  model?: string | null;
  served_model?: string | null;
  outcome: string;
  input_tokens: number | null;
  output_tokens: number | null;
  total_tokens: number | null;
  latency_ms: number | null;
  substituted?: boolean;
  substitution_reason?: string | null;
  fallback_from_provider?: string | null;
  created_at: string;
}

export interface OperatorTaskStep {
  id: string;
  title: string;
  status: 'pending' | 'running' | 'completed' | 'failed' | 'blocked' | 'skipped' | 'cancelled' | string;
  tool?: string;
  detail?: string;
}

export interface OperatorTask {
  id: string;
  task_type: string;
  department?: DepartmentSlug | null;
  status: string;
  priority: number;
  attempt_count: number;
  max_attempts?: number;
  error_code: string | null;
  error_detail?: string | null;
  provider?: string | null;
  model?: string | null;
  requested_provider?: string | null;
  requested_model?: string | null;
  served_provider?: string | null;
  served_model?: string | null;
  model_substituted?: boolean;
  substitution_reason?: string | null;
  fallback_used?: boolean;
  plan?: { goal?: string; steps?: OperatorTaskStep[] } | null;
  steps?: OperatorTaskStep[] | null;
  verification_status?: string | null;
  verification_summary?: string | Record<string, unknown> | null;
  dead_lettered_at?: string | null;
  dead_letter_reason?: string | null;
  cancelled_at?: string | null;
  input?: Record<string, unknown> | null;
  output?: Record<string, unknown> | null;
  created_at: string;
  updated_at: string;
  available_at?: string;
  finished_at?: string | null;
}

export interface OperatorConversation {
  id: string;
  channel: OperatorChannel;
  member_profile_id: string | null;
  member_handle?: string | null;
  member_display_name?: string | null;
  external_thread_id: string | null;
  subject: string | null;
  status: string;
  preferred_provider?: string | null;
  preferred_model?: string | null;
  last_inbound_at: string | null;
  last_outbound_at: string | null;
  created_at: string;
}

export interface OperatorMessage {
  id: string;
  direction: string;
  author_type: string;
  author_profile_id: string | null;
  body: string;
  delivery_status: string | null;
  created_at: string;
}

export interface OperatorApproval {
  id: string;
  task_id: string | null;
  action: string;
  requested_by: string | null;
  required_role: string;
  risk_class?: string | null;
  status: string;
  payload_hash?: string | null;
  expires_at?: string | null;
  consumed_at?: string | null;
  decided_by: string | null;
  decided_at: string | null;
  note: string | null;
  payload: Record<string, unknown> | null;
  created_at: string;
}

export interface OperatorTool {
  name: string;
  description: string;
  family: string;
  permission: string;
  read_only: boolean;
  approval_required: boolean;
  risk_class?: string | null;
  rate_limit_per_min: number | null;
  timeout_ms: number;
  enabled: boolean;
}

export interface OperatorPolicy {
  autonomy: Record<string, boolean>;
  moderation: Record<string, number>;
  notifications: Record<string, number>;
  providers: Record<string, unknown>;
  approval_required: string[];
  emergency_stop?: boolean;
  updated_at?: string;
  updated_by?: string | null;
}

export interface OperatorWorker {
  worker_id: string;
  last_seen_at: string;
  version: string | null;
  tasks_processed: number | null;
  last_error: string | null;
}

export interface OperatorAnalytics {
  members_total?: number;
  members_active?: number;
  members_new_7d?: number;
  posts_total?: number;
  posts_7d?: number;
  comments_total?: number;
  comments_7d?: number;
  dms_total?: number;
  reports_open?: number;
  notifications_7d?: number;
  worlds?: Record<string, number>;
  top_posts_7d?: Record<string, unknown>[];
}

export interface OperatorDepartment {
  slug: DepartmentSlug;
  name: string;
  description: string;
  enabled: boolean;
  autonomy_mode: 'autonomous' | 'supervised' | 'paused';
  routing_role: string;
  allowed_tools: string[];
  approval_tools: string[];
  updated_at?: string;
}

export interface OperatorOverview {
  analytics: OperatorAnalytics | null;
  providers: OperatorProvider[];
  workers: OperatorWorker[];
  task_counts: Record<string, number>;
  pending_approvals: number;
  emergency_stop: boolean;
  departments: Array<{ slug: string; name: string; enabled: boolean; autonomy_mode: string }>;
  caller: { profileId: string; role: string; handle: string; displayName: string };
}

export interface OperatorModerationQueueItem {
  report_id?: string;
  target_type?: string;
  target_id?: string;
  target_excerpt?: string | null;
  target_author_id?: string | null;
  reason?: string | null;
  created_at?: string;
  [key: string]: unknown;
}

export interface OperatorModerationCase {
  id: string;
  target_type: string;
  target_id: string;
  rule_code: string;
  rule_text: string;
  confidence: number | null;
  decision: string;
  action_taken: string | null;
  appeal_status: string | null;
  created_at: string;
}

export interface OperatorResearchItem {
  id: string;
  topic: string;
  headline: string;
  summary: string | null;
  source_name: string | null;
  source_url: string | null;
  verification: string;
  corroborating_urls?: string[] | null;
  freshness_expires_at?: string | null;
  world: string | null;
  used_in_post_id: string | null;
  created_at: string;
}

export interface OperatorCampaign {
  id: string;
  name: string;
  kind: string;
  status: string;
  description?: string | null;
  objective?: string | null;
  timezone?: string | null;
  version?: number;
  starts_at: string | null;
  ends_at: string | null;
  payload: Record<string, unknown> | null;
  post_id: string | null;
  created_at: string;
}

export interface OperatorCampaignAction {
  id: string;
  campaign_id: string;
  kind: string;
  status: string;
  run_at: string;
  body?: string | null;
  post_id?: string | null;
  error?: string | null;
}

export interface OperatorContentDraft {
  id: string;
  author_id: string;
  world: string | null;
  post_type: string;
  title: string | null;
  body: string;
  status: string;
  published_post_id: string | null;
  created_at: string;
  updated_at: string;
}

export interface OperatorSchedule {
  id?: string;
  name: string;
  label?: string | null;
  task_type: string;
  cron?: string | null;
  interval_seconds?: number | null;
  cadence_seconds?: number | null;
  timezone?: string | null;
  enabled: boolean;
  paused_reason?: string | null;
  last_run_at: string | null;
  next_run_at: string | null;
  payload?: Record<string, unknown> | null;
  input?: Record<string, unknown> | null;
  priority?: number | null;
}

export interface OperatorMemoryItem {
  id: string;
  scope: string;
  scope_id: string | null;
  key: string;
  value: string;
  category?: string | null;
  memory_class: 'identity_policy' | 'operational' | 'community_context' | 'episodic_history' | string;
  provenance_kind: string;
  acl_role: 'admin' | 'member' | 'system' | string;
  visibility: string;
  confirmed_by_owner: boolean;
  created_at: string;
  updated_at: string;
}

export interface OperatorKnowledgeItem {
  slug: string;
  title: string;
  body: string;
  source_url: string | null;
  visibility: string;
  version: number;
  is_active: boolean;
  updated_at: string;
}

export interface OperatorConstitutionVersion {
  id: string;
  version: string;
  body: string;
  is_active: boolean;
  created_at: string;
}

export interface OperatorAuditEntry {
  id: number;
  task_id: string | null;
  actor_profile_id: string | null;
  actor_type: string;
  action: string;
  outcome: string;
  resource_type: string | null;
  resource_id: string | null;
  details: Record<string, unknown> | null;
  created_at: string;
}

export interface OperatorUndoEntry {
  id: string;
  actor_profile_id: string | null;
  task_id: string | null;
  tool_name: string;
  entity_type: string;
  entity_id: string;
  summary: string;
  snapshot: Record<string, unknown>;
  restored_at: string | null;
  restored_by: string | null;
  created_at: string;
}

export interface OperatorToolCallRow {
  id: string;
  tool: string;
  args: Record<string, unknown> | null;
  result: unknown;
  outcome: string;
  error_code: string | null;
  error_detail: string | null;
  duration_ms: number | null;
  created_at: string;
}

export class OperatorApiError extends Error {
  readonly status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = 'OperatorApiError';
    this.status = status;
  }
}

async function callOperatorAdmin<T>(action: string, payload: Record<string, unknown> = {}): Promise<T> {
  if (!SUPABASE_URL || !SUPABASE_ANON_KEY) {
    throw new OperatorApiError('This build has no backend connection configured.', 0);
  }
  const token = await ensureBackendSessionToken();
  if (!token) {
    throw new OperatorApiError('Sign in with an administrator account to access Operator controls.', 401);
  }

  const response = await fetch(`${SUPABASE_URL}/functions/v1/operator-admin`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      apikey: SUPABASE_ANON_KEY,
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ action, ...payload }),
  });

  const text = await response.text().catch(() => '');
  if (!response.ok) {
    let message = text.slice(0, 300) || `Operator request failed (${response.status})`;
    try {
      const parsed = JSON.parse(text) as { error?: string };
      if (parsed.error) message = parsed.error;
    } catch {
      // preserve text snippet
    }
    throw new OperatorApiError(message, response.status);
  }

  return (text ? JSON.parse(text) : {}) as T;
}

export const operatorApi = {
  // 1. Overview & Health
  overview: () => callOperatorAdmin<OperatorOverview>('overview'),
  health: () =>
    callOperatorAdmin<{ providers: OperatorProvider[]; workers: OperatorWorker[]; task_counts: Record<string, number> }>(
      'health',
    ),

  // 2. Workspace / Chat / Thread Inspector
  conversations: () => callOperatorAdmin<{ conversations: OperatorConversation[] }>('conversations'),
  conversation: (conversationId: string) =>
    callOperatorAdmin<{ context: Record<string, unknown> | null; messages: OperatorMessage[]; tasks: OperatorTask[] }>(
      'conversation',
      { conversation_id: conversationId },
    ),
  threadStatus: (conversationId?: string) =>
    callOperatorAdmin<{ tasks: OperatorTask[]; pending_approvals: OperatorApproval[] }>('thread_status', {
      conversation_id: conversationId,
    }),
  sendAdminMessage: (
    body: string,
    opts?: { conversationId?: string; department?: DepartmentSlug; provider?: string; model?: string },
  ) =>
    callOperatorAdmin<{ ok: boolean; conversation_id: string; task_id: string }>('admin_message', {
      body,
      conversation_id: opts?.conversationId,
      department: opts?.department,
      provider: opts?.provider,
      model: opts?.model,
    }),

  // 3. Tasks & Dead-letter Recovery
  tasks: (status?: string, limit = 50, department?: string) =>
    callOperatorAdmin<{ tasks: OperatorTask[] }>('tasks', { status, limit, department }),
  taskDetail: (taskId: string) =>
    callOperatorAdmin<{ task: OperatorTask | null; tool_calls: OperatorToolCallRow[]; audit: OperatorAuditEntry[] }>(
      'task_detail',
      { task_id: taskId },
    ),
  retryTask: (taskId: string) => callOperatorAdmin<{ ok: boolean; task: OperatorTask }>('task_retry', { task_id: taskId }),
  recoverDeadLetter: (taskId: string) =>
    callOperatorAdmin<{ ok: boolean; task: OperatorTask }>('task_dead_letter_recover', { task_id: taskId }),
  cancelTask: (taskId: string, reason?: string) =>
    callOperatorAdmin<{ ok: boolean; result: unknown }>('task_cancel', { task_id: taskId, reason }),

  // 4. Departments
  departments: () =>
    callOperatorAdmin<{
      departments: OperatorDepartment[];
      stats: Record<string, { total: number; failed: number; active: number }>;
    }>('departments'),
  updateDepartment: (
    slug: DepartmentSlug,
    patch: { enabled?: boolean; autonomy_mode?: 'autonomous' | 'supervised' | 'paused'; routing_role?: string },
  ) => callOperatorAdmin<{ ok: boolean; department: OperatorDepartment }>('department_update', { slug, ...patch }),

  // 5. Campaigns (strictly separate from consumer `hallyu_events`)
  campaigns: () => callOperatorAdmin<{ campaigns: OperatorCampaign[]; actions: OperatorCampaignAction[] }>('campaigns'),
  saveCampaign: (input: {
    id?: string;
    expected_version?: number;
    name: string;
    kind?: string;
    description?: string;
    objective?: string;
    timezone?: string;
    starts_at?: string | null;
    ends_at?: string | null;
    status?: string;
  }) => callOperatorAdmin<{ ok: boolean; campaign: OperatorCampaign }>('campaign_save', input),
  scheduleCampaign: (input: {
    campaign_id: string;
    expected_version?: number;
    body: string;
    run_at: string;
    timezone?: string;
    repeat_days?: number;
    count?: number;
  }) => callOperatorAdmin<{ ok: boolean; result: unknown }>('campaign_schedule', input),
  cancelCampaignAction: (actionId: string) =>
    callOperatorAdmin<{ ok: boolean }>('campaign_action_cancel', { action_id: actionId }),
  launchCampaignBallot: (input: {
    campaign_id: string;
    expected_version?: number;
    question: string;
    options: string[];
    closes_at: string;
  }) => callOperatorAdmin<{ ok: boolean; result: unknown }>('campaign_ballot_launch', input),
  finishCampaign: (campaignId: string, expectedVersion: number, cancel = false) =>
    callOperatorAdmin<{ ok: boolean; result: unknown }>('campaign_finish', {
      campaign_id: campaignId,
      expected_version: expectedVersion,
      cancel,
    }),
  campaignReport: (campaignId: string) =>
    callOperatorAdmin<{ ok: boolean; report: Record<string, unknown> }>('campaign_report', { campaign_id: campaignId }),

  // 6. Content Studio
  contentList: () =>
    callOperatorAdmin<{ drafts: OperatorContentDraft[]; published: Array<Record<string, unknown>> }>('content_list'),
  saveDraft: (input: { id?: string; title?: string; body: string; world?: string; post_type?: string }) =>
    callOperatorAdmin<{ ok: boolean; draft: OperatorContentDraft }>('content_draft_save', input),
  publishDraft: (id: string) =>
    callOperatorAdmin<{ ok: boolean; post_id: string }>('content_draft_publish', { id }),
  deleteDraft: (id: string) =>
    callOperatorAdmin<{ ok: boolean }>('content_draft_delete', { id }),

  // 7. Community & Moderation
  moderation: () =>
    callOperatorAdmin<{ queue: OperatorModerationQueueItem[]; cases: OperatorModerationCase[] }>('moderation'),
  decideModeration: (input: { target_type: string; target_id: string; mod_action: 'remove' | 'hide' | 'restore'; reason?: string }) =>
    callOperatorAdmin<{ ok: boolean; result: unknown }>('moderation_decide', input),

  // 8. Automations & Research
  research: () => callOperatorAdmin<{ research: OperatorResearchItem[] }>('research'),
  runResearch: (topic: string) =>
    callOperatorAdmin<{ ok: boolean; task_id: string }>('research_run', { topic }),
  updateResearchVerification: (id: string, verification: 'verified' | 'rumor' | 'unverified' | 'disputed') =>
    callOperatorAdmin<{ ok: boolean; item: OperatorResearchItem }>('research_update_verification', { id, verification }),
  schedules: () => callOperatorAdmin<{ schedules: OperatorSchedule[] }>('schedules'),
  toggleSchedule: (name: string, enabled: boolean) =>
    callOperatorAdmin<{ ok: boolean; schedule: OperatorSchedule }>('schedule_toggle', { name, enabled }),
  saveSchedule: (input: { name: string; label?: string; task_type: string; interval_seconds?: number; timezone?: string }) =>
    callOperatorAdmin<{ ok: boolean; schedule: OperatorSchedule }>('schedule_save', input),

  // 9. Intelligence & Analytics
  intelligence: () =>
    callOperatorAdmin<{
      analytics: OperatorAnalytics | null;
      usage: OperatorUsageRow[];
      tasks: Array<Record<string, unknown>>;
      generated_at: string;
    }>('analytics_intelligence'),

  // 10. Memory & Knowledge
  memories: (memoryClass?: string) =>
    callOperatorAdmin<{ memories: OperatorMemoryItem[]; knowledge: OperatorKnowledgeItem[] }>('memory_list', {
      memory_class: memoryClass,
    }),
  upsertMemory: (input: {
    id?: string;
    scope?: string;
    key: string;
    value: string;
    memory_class?: string;
    acl_role?: 'admin' | 'member';
  }) => callOperatorAdmin<{ ok: boolean; memory: OperatorMemoryItem }>('memory_upsert', input),
  deleteMemory: (id: string) => callOperatorAdmin<{ ok: boolean }>('memory_delete', { id }),
  editKnowledge: (input: { slug: string; title: string; body: string; source_url?: string | null; visibility?: string }) =>
    callOperatorAdmin<{ ok: boolean; result: unknown }>('knowledge_edit', input),

  // 11. Providers & Models
  providers: () =>
    callOperatorAdmin<{
      providers: OperatorProvider[];
      models?: OperatorProviderModelRow[];
      recent_usage: OperatorUsageRow[];
      routing_policy?: OperatorRoutingPolicy;
    }>('providers'),
  probeProvider: (provider: string, model?: string) =>
    callOperatorAdmin<{ ok: boolean; provider: string; model: string; probe: { ok: boolean; status: number; latencyMs: number; detail?: string } }>(
      'provider_probe',
      { provider, model },
    ),
  toggleProvider: (provider: string, enabled: boolean) =>
    callOperatorAdmin<{ ok: boolean }>('provider_toggle', { provider, enabled }),
  upsertProvider: (input: {
    provider: string;
    label: string;
    provider_type: 'rork' | 'gemini' | 'openai_compatible';
    base_url: string;
    model_id: string;
    enabled?: boolean;
    priority?: number;
    capabilities?: Record<string, boolean>;
    custom_headers?: Record<string, string>;
    notes?: string;
  }) =>
    callOperatorAdmin<{ ok: boolean; provider: string; model_id: string; route_key: string }>(
      'provider_upsert',
      input as Record<string, unknown>,
    ),
  setProviderSecret: (provider: string, secret: string) =>
    callOperatorAdmin<{ ok: boolean; provider: string; configured: boolean }>('provider_set_secret', {
      provider,
      secret,
    }),
  updateProviderRouting: (input: { routing_policies?: Record<string, string>; allow_fallback?: boolean }) =>
    callOperatorAdmin<{ ok: boolean; routing_policy: OperatorRoutingPolicy }>('routing_update', input as Record<string, unknown>),
  models: () => callOperatorAdmin<{ models: OperatorModelOption[] }>('models'),
  activeModel: () => callOperatorAdmin<{ active: OperatorActiveModelInfo | null }>('active_model'),
  setActiveModel: (provider: string, model: string) =>
    callOperatorAdmin<{ ok: boolean; result: unknown }>('set_active_model', { provider, model }),

  // 12. Tools & Capabilities
  tools: () => callOperatorAdmin<{ tools: OperatorTool[] }>('tools'),
  updateTool: (
    name: string,
    patch: { enabled?: boolean; approval_required?: boolean; rate_limit_per_min?: number },
  ) => callOperatorAdmin<{ ok: boolean; tool: OperatorTool }>('tool_update', { name, ...patch }),

  // 13. Permissions, Approvals & Constitution
  approvals: () => callOperatorAdmin<{ approvals: OperatorApproval[] }>('approvals'),
  decideApproval: (approvalId: string, decision: 'approved' | 'rejected', note?: string) =>
    callOperatorAdmin<{ ok: boolean }>('approval_decide', { approval_id: approvalId, decision, note }),
  constitutions: () => callOperatorAdmin<{ versions: OperatorConstitutionVersion[] }>('constitution_list'),
  publishConstitution: (version: string, body: string) =>
    callOperatorAdmin<{ ok: boolean }>('constitution_publish', { version, body }),

  // 14. Activity Audit Logs & Reversible Undo Ledger
  audit: (opts?: { limit?: number; offset?: number; filterAction?: string }) =>
    callOperatorAdmin<{ audit: OperatorAuditEntry[] }>('audit', {
      limit: opts?.limit,
      offset: opts?.offset,
      filter_action: opts?.filterAction,
    }),
  undoList: (onlyUnrestored = false, limit = 60) =>
    callOperatorAdmin<{ entries: OperatorUndoEntry[] }>('undo_list', { only_unrestored: onlyUnrestored, limit }),
  restoreUndo: (undoId: string) =>
    callOperatorAdmin<{ ok: boolean; result: unknown }>('undo_restore', { undo_id: undoId }),
  runScheduleNow: (name: string) =>
    callOperatorAdmin<{ ok: boolean; task_id: string }>('schedule_run_now', { name }),
  deleteChatHistory: (opts: { scope?: 'thread' | 'all_threads' | 'dm' | 'both'; thread_id?: string; profile_id?: string }) =>
    callOperatorAdmin<{ ok: boolean; result: unknown }>('delete_chat_history', opts as Record<string, unknown>),

  // 15. Policy & Settings (including Emergency Stop kill switch)
  policy: () => callOperatorAdmin<{ policy: OperatorPolicy | null }>('policy'),
  updatePolicy: (patch: Partial<Pick<OperatorPolicy, 'autonomy' | 'moderation' | 'notifications' | 'providers'>>) =>
    callOperatorAdmin<{ ok: boolean }>('policy_update', patch as Record<string, unknown>),
  toggleEmergencyStop: (enabled: boolean) =>
    callOperatorAdmin<{ ok: boolean; emergency_stop: boolean }>('emergency_stop_toggle', { enabled }),
};
