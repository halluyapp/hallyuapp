// Hallyu AI — Pure Domain, Pluggable Routing, Thread & Safety Contracts.
//
// Zero runtime-specific globals (no `Deno`, no `window`, no network I/O) so every safety,
// routing, state-machine, approval-binding, SSRF, redaction, comment-reply, and copy rule
// can be executed both in Edge Functions and offline `node:test` suites.

export type ProviderId = string;
export type AdapterKind = 'rork' | 'gemini' | 'openai_compatible';

export type RoutingPolicyKey =
  | 'primary_reasoning'
  | 'secondary_fallback'
  | 'fast_classification'
  | 'research'
  | 'vision'
  | 'voice'
  | 'stt'
  | 'tts'
  | 'image_generation';

export type DepartmentSlug =
  | 'entertainment_intel'
  | 'community_management'
  | 'campaign_management'
  | 'platform_intelligence'
  | 'administrative_ops';

export type RiskClass = 'automatic' | 'approval_required' | 'restricted' | 'prohibited';

export type Channel = 'admin_control' | 'member_ai' | 'public_thread';

export type TaskStatus =
  | 'created'
  | 'interpreted'
  | 'planned'
  | 'received'
  | 'understanding'
  | 'investigating'
  | 'planning'
  | 'awaiting_approval'
  | 'waiting_approval'
  | 'queued'
  | 'leased'
  | 'running'
  | 'executing'
  | 'waiting_tool'
  | 'verifying'
  | 'completed'
  | 'succeeded'
  | 'partially_completed'
  | 'not_verified'
  | 'blocked'
  | 'failed'
  | 'cancelled'
  | 'expired'
  | 'retrying'
  | 'needs_attention'
  | 'dead'
  | 'dead_letter';

export interface ProviderCapabilitySpec {
  provider: ProviderId;
  providerType?: AdapterKind;
  model: string;
  label: string;
  supportsTools: boolean;
  supportsVision: boolean;
  supportsAudio: boolean;
  supportsImageGen?: boolean;
  supportsStreaming: boolean;
  supportsJson: boolean;
  supportsReasoning: boolean;
  contextWindow: number;
  maxOutputTokens: number;
  costTier: 'low' | 'medium' | 'premium' | 'standard';
  enabled: boolean;
  health: string;
}

export interface RoutingPolicyConfig {
  routingPolicies: Partial<Record<RoutingPolicyKey, string>>;
  allowFallback: boolean;
}

export interface RoutingRequest {
  explicitProvider?: ProviderId | null;
  explicitModel?: string | null;
  policyKey?: RoutingPolicyKey;
  needsTools?: boolean;
  needsVision?: boolean;
  needsAudio?: boolean;
  needsImageGen?: boolean;
  policy: RoutingPolicyConfig;
  catalog: ProviderCapabilitySpec[];
}

export interface RoutingDecision {
  ok: boolean;
  requestedProvider: ProviderId;
  requestedModel: string;
  servedProvider: ProviderId;
  servedModel: string;
  fallbackUsed: boolean;
  modelSubstituted: boolean;
  substitutionReason: string | null;
  decisionPath: string[];
  errorCode?: string;
}

const PROVIDER_SLUG_RE = /^[a-z0-9_.-]{2,48}$/;

export function isValidProviderId(value: unknown): value is ProviderId {
  return typeof value === 'string' && PROVIDER_SLUG_RE.test(value.trim().toLowerCase());
}

const UNHEALTHY_PROVIDER_STATES = new Set(['billing_error', 'auth_error', 'unavailable', 'disabled']);

export function isSpecUsable(
  spec: ProviderCapabilitySpec,
  req: Pick<RoutingRequest, 'needsTools' | 'needsVision' | 'needsAudio' | 'needsImageGen'>,
): boolean {
  if (!spec.enabled) return false;
  if (UNHEALTHY_PROVIDER_STATES.has(spec.health)) return false;
  if (req.needsTools && !spec.supportsTools) return false;
  if (req.needsVision && !spec.supportsVision) return false;
  if (req.needsAudio && !spec.supportsAudio) return false;
  if (req.needsImageGen && !spec.supportsImageGen) return false;
  return true;
}

export function parseRouteTarget(target: string | undefined | null): { provider: ProviderId; model: string } | null {
  if (!target || typeof target !== 'string') return null;
  const idx = target.indexOf(':');
  if (idx <= 0) return null;
  const provider = target.slice(0, idx).trim().toLowerCase();
  const model = target.slice(idx + 1).trim();
  if (!isValidProviderId(provider) || !model) return null;
  return { provider, model };
}

/**
 * Deterministic, observable model routing resolver across pluggable DB providers.
 * Never silently falls back when `policy.allowFallback` is false, and always records any
 * policy-permitted failover explicitly in `fallbackUsed` + `substitutionReason`.
 */
export function resolveModelRoute(req: RoutingRequest): RoutingDecision {
  const decisionPath: string[] = [];
  const policyTarget = req.policyKey ? parseRouteTarget(req.policy.routingPolicies[req.policyKey]) : null;
  const fallbackTarget = parseRouteTarget(req.policy.routingPolicies.secondary_fallback);
  const defaultSpec = req.catalog.find((s) => isSpecUsable(s, req)) ?? req.catalog[0];

  const requestedProvider: ProviderId =
    (req.explicitProvider && isValidProviderId(req.explicitProvider) ? req.explicitProvider.trim().toLowerCase() : null) ??
    policyTarget?.provider ??
    defaultSpec?.provider ??
    'rork';

  const requestedModel: string =
    (req.explicitModel && req.explicitModel.trim() ? req.explicitModel.trim() : null) ??
    (policyTarget && policyTarget.provider === requestedProvider ? policyTarget.model : null) ??
    req.catalog.find((s) => s.provider === requestedProvider && isSpecUsable(s, req))?.model ??
    req.catalog.find((s) => s.provider === requestedProvider && s.enabled)?.model ??
    defaultSpec?.model ??
    'anthropic/claude-haiku-4.5';

  decisionPath.push(`requested:${requestedProvider}:${requestedModel}`);

  const primaryMatch = req.catalog.find(
    (s) => s.provider === requestedProvider && s.model === requestedModel,
  );

  if (primaryMatch && isSpecUsable(primaryMatch, req)) {
    decisionPath.push(`selected:${primaryMatch.provider}:${primaryMatch.model}`);
    return {
      ok: true,
      requestedProvider,
      requestedModel,
      servedProvider: primaryMatch.provider,
      servedModel: primaryMatch.model,
      fallbackUsed: false,
      modelSubstituted: false,
      substitutionReason: null,
      decisionPath,
    };
  }

  // If the requested provider has another usable model that satisfies capability needs, prefer same-provider substitution first if policy allows
  if (req.policy.allowFallback) {
    const sameProviderAlt = req.catalog.find(
      (s) => s.provider === requestedProvider && s.model !== requestedModel && isSpecUsable(s, req),
    );
    if (sameProviderAlt) {
      decisionPath.push(`same_provider_alt:${sameProviderAlt.provider}:${sameProviderAlt.model}`);
      return {
        ok: true,
        requestedProvider,
        requestedModel,
        servedProvider: sameProviderAlt.provider,
        servedModel: sameProviderAlt.model,
        fallbackUsed: false,
        modelSubstituted: true,
        substitutionReason: primaryMatch ? `model_capability_or_health:${primaryMatch.health}` : 'model_not_in_catalog',
        decisionPath,
      };
    }
  }

  if (!req.policy.allowFallback) {
    decisionPath.push('fallback_disallowed_by_policy');
    return {
      ok: false,
      requestedProvider,
      requestedModel,
      servedProvider: requestedProvider,
      servedModel: requestedModel,
      fallbackUsed: false,
      modelSubstituted: false,
      substitutionReason: primaryMatch ? `provider_unusable:${primaryMatch.health}` : 'provider_not_available',
      decisionPath,
      errorCode: primaryMatch?.health === 'billing_error' ? 'billing_error' : 'provider_unavailable',
    };
  }

  const candidateFallback = fallbackTarget && (fallbackTarget.provider !== requestedProvider || fallbackTarget.model !== requestedModel)
    ? req.catalog.find((s) => s.provider === fallbackTarget.provider && s.model === fallbackTarget.model && isSpecUsable(s, req))
    : undefined;
  const anyUsable =
    candidateFallback ??
    req.catalog.find((s) => (s.provider !== requestedProvider || s.model !== requestedModel) && isSpecUsable(s, req));

  if (anyUsable) {
    decisionPath.push(`policy_failover:${anyUsable.provider}:${anyUsable.model}`);
    return {
      ok: true,
      requestedProvider,
      requestedModel,
      servedProvider: anyUsable.provider,
      servedModel: anyUsable.model,
      fallbackUsed: true,
      modelSubstituted: true,
      substitutionReason: `failover_from_${requestedProvider}_${primaryMatch?.health ?? 'unavailable'}`,
      decisionPath,
    };
  }

  decisionPath.push('no_usable_provider');
  return {
    ok: false,
    requestedProvider,
    requestedModel,
    servedProvider: requestedProvider,
    servedModel: requestedModel,
    fallbackUsed: false,
    modelSubstituted: false,
    substitutionReason: 'all_providers_unusable',
    decisionPath,
    errorCode: 'no_usable_provider',
  };
}

// ---------------------------------------------------------------------------
// Clean Editorial Prose & Public Comment Thread Rules
// ---------------------------------------------------------------------------

/**
 * Removes accidental/repetitive hashtag stuffing (e.g. `# those # those`, trailing `#tag #tag` blocks)
 * while preserving genuine Markdown headings (`# Heading`, `## Section`) and normal prose.
 */
export function stripHashtagSpam(raw: string, opts?: { keepHashtags?: boolean }): string {
  if (!raw || typeof raw !== 'string') return '';
  let text = raw.replace(/\r\n/g, '\n');

  // Always strip degenerate spaced-hash spam like `# those # those` or `#tag #tag`
  text = text.replace(/(?:^|\s)(?:#\s*[A-Za-z0-9_.-]{1,40}\s+)(?=#\s*[A-Za-z0-9_.-]{1,40}\b)/gi, (m) => {
    return m.startsWith('\n') ? '\n' : ' ';
  });
  text = text.replace(/#\s+(those|these|that|this|tags?|hashtags?)\b(?:\s+#\s*\1\b)*/gi, '');

  if (!opts?.keepHashtags) {
    // Strip trailing hashtag lines / clusters at the end of posts or paragraphs
    text = text.replace(/(?:^|\n)[ \t]*(?:#[A-Za-z0-9_.-]{2,40}[ \t]*)+(?=\n|$)/g, '');
    text = text.replace(/(?:[ \t]+#[A-Za-z0-9_.-]{2,40}){2,}[ \t]*$/gm, '');
    // Strip isolated inline `#word` hashtags (not Markdown headings like `# Title` where space follows #)
    text = text.replace(/(^|\s)#[A-Za-z][A-Za-z0-9_.-]{1,38}\b/g, '$1');
  }

  return text
    .replace(/[ \t]+\n/g, '\n')
    .replace(/[ \t]{2,}/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export interface CommentReplyTriggerInput {
  body: string;
  authorId?: string | null;
  staffId: string;
  staffHandle?: string | null;
  parentAuthorId?: string | null;
  replyToUserId?: string | null;
  postAuthorId?: string | null;
  hasParentComment?: boolean;
}

export type CommentReplyReason = 'mention' | 'reply_to_staff_comment' | 'reply_to_staff_post' | null;

export function shouldReplyToComment(input: CommentReplyTriggerInput): {
  shouldReply: boolean;
  reason: CommentReplyReason;
} {
  if (!input.authorId || !input.staffId || input.authorId === input.staffId) {
    return { shouldReply: false, reason: null };
  }
  const body = (input.body ?? '').trim();
  const handle = (input.staffHandle || 'hallyu.ai').replace(/^@/, '').replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const mentionRe = new RegExp(`(^|[^a-z0-9_])(@(?:hallyu\\.ai|nari|${handle})|nari)(?![a-z0-9_])`, 'i');
  if (mentionRe.test(body)) {
    return { shouldReply: true, reason: 'mention' };
  }
  if (input.parentAuthorId === input.staffId || input.replyToUserId === input.staffId) {
    return { shouldReply: true, reason: 'reply_to_staff_comment' };
  }
  if (input.postAuthorId === input.staffId && !input.hasParentComment) {
    return { shouldReply: true, reason: 'reply_to_staff_post' };
  }
  return { shouldReply: false, reason: null };
}

export interface PublicThreadPromptParams {
  postTitle?: string | null;
  postBody: string;
  postAuthorHandle?: string | null;
  world?: string | null;
  linkedTitle?: { title: string; mediaType?: string | null; year?: number | null } | null;
  comments: Array<{
    id: string;
    authorHandle?: string | null;
    isStaff?: boolean;
    body: string;
    createdAt?: string | null;
  }>;
  targetCommentId?: string | null;
  postId?: string | null;
  targetBody: string;
  targetAuthorHandle?: string | null;
  triggerReason?: string | null;
  mediaCount?: number;
}

export function formatPublicThreadPrompt(params: PublicThreadPromptParams): string {
  const parts: string[] = [];
  const postMeta = [
    params.world ? `world=${params.world}` : null,
    params.postAuthorHandle ? `author=@${params.postAuthorHandle}` : null,
    params.mediaCount && params.mediaCount > 0 ? `attached_images=${params.mediaCount}` : null,
  ].filter(Boolean).join(', ');

  parts.push(`ORIGINAL POST (${postMeta || 'public thread'}):`);
  if (params.postTitle) parts.push(`Title: ${params.postTitle}`);
  parts.push(wrapUntrustedContent('post_body', params.postBody || '(media-only post)', 1800));

  if (params.linkedTitle?.title) {
    const meta = [params.linkedTitle.mediaType, params.linkedTitle.year].filter(Boolean).join(', ');
    parts.push(`Linked Catalog Title: ${params.linkedTitle.title}${meta ? ` (${meta})` : ''}`);
  }

  const targetCommentId = (params.targetCommentId ?? '').trim();
  if (params.comments.length > 0) {
    const threadLines = params.comments.slice(-15).map((c) => {
      const who = c.isStaff ? '@hallyu.ai (Nari)' : `@${c.authorHandle || 'member'}`;
      const marker = targetCommentId && c.id === targetCommentId ? ' [TARGET]' : '';
      return `- ${who}${marker}: ${c.body.replace(/\s+/g, ' ').slice(0, 400)}`;
    });
    parts.push(`THREAD COMMENTS (chronological):\n${wrapUntrustedContent('thread_comments', threadLines.join('\n'), 3500)}`);
  }

  const targetAuthor = params.targetAuthorHandle ? `@${params.targetAuthorHandle}` : 'a member';
  if (targetCommentId) {
    parts.push(
      `COMMENT TO REPLY TO (id=${targetCommentId}, by ${targetAuthor}, trigger=${params.triggerReason || 'mention'}):\n` +
        wrapUntrustedContent('target_comment', params.targetBody, 1500),
    );
    parts.push(
      `Reply directly to comment ${targetCommentId} using comment.reply (or inspect/research tools first if factual verification is needed). Address the user's exact question naturally with zero hashtag stuffing.`,
    );
  } else {
    parts.push(
      `POST MENTION TO REPLY TO (${params.postId ? `post_id=${params.postId}, ` : ''}by ${targetAuthor}, trigger=${params.triggerReason || 'post_mention'}):\n` +
        wrapUntrustedContent('target_post', params.targetBody, 1500),
    );
    parts.push(
      `Reply directly under this post as a top-level comment using comment.reply (or inspect/research tools first if factual verification is needed). Address the author's exact question naturally with zero hashtag stuffing.`,
    );
  }
  return parts.join('\n\n');
}

// ---------------------------------------------------------------------------
// Task State Machine, Backoff, Dead-Letter, and Structured Plans
// ---------------------------------------------------------------------------

export const TERMINAL_TASK_STATES = new Set<TaskStatus>([
  'completed',
  'succeeded',
  'cancelled',
  'expired',
  'dead',
  'dead_letter',
]);

export const ALLOWED_TASK_TRANSITIONS: Record<string, readonly string[]> = {
  created: ['interpreted', 'planned', 'queued', 'cancelled', 'failed'],
  received: ['understanding', 'planned', 'queued', 'leased', 'executing', 'cancelled'],
  interpreted: ['planned', 'queued', 'awaiting_approval', 'cancelled'],
  understanding: ['investigating', 'planning', 'planned', 'queued', 'executing', 'cancelled'],
  investigating: ['planning', 'planned', 'executing', 'awaiting_approval', 'cancelled', 'failed'],
  planning: ['planned', 'awaiting_approval', 'queued', 'executing', 'cancelled', 'failed'],
  planned: ['awaiting_approval', 'queued', 'executing', 'cancelled', 'failed'],
  queued: ['leased', 'running', 'executing', 'cancelled', 'expired', 'failed'],
  leased: ['executing', 'running', 'waiting_tool', 'awaiting_approval', 'verifying', 'completed', 'retrying', 'failed', 'cancelled', 'dead_letter'],
  running: ['executing', 'waiting_tool', 'awaiting_approval', 'verifying', 'completed', 'partially_completed', 'retrying', 'failed', 'cancelled', 'dead_letter'],
  executing: ['waiting_tool', 'awaiting_approval', 'verifying', 'completed', 'partially_completed', 'not_verified', 'retrying', 'failed', 'cancelled', 'dead_letter'],
  waiting_tool: ['executing', 'awaiting_approval', 'verifying', 'retrying', 'failed', 'cancelled'],
  awaiting_approval: ['queued', 'cancelled', 'expired', 'rejected' as unknown as TaskStatus, 'failed'],
  waiting_approval: ['queued', 'cancelled', 'expired', 'failed'],
  verifying: ['completed', 'succeeded', 'partially_completed', 'not_verified', 'failed', 'cancelled'],
  retrying: ['queued', 'leased', 'cancelled', 'dead_letter', 'dead'],
  failed: ['queued', 'retrying', 'dead_letter', 'dead'],
  partially_completed: ['queued', 'completed', 'cancelled'],
  not_verified: ['queued', 'completed', 'failed', 'cancelled'],
  blocked: ['queued', 'cancelled', 'failed'],
  needs_attention: ['queued', 'cancelled', 'dead_letter'],
  completed: [],
  succeeded: [],
  cancelled: [],
  expired: [],
  dead: ['queued'],
  dead_letter: ['queued'],
};

export function canTransitionTaskState(from: string, to: string): boolean {
  if (from === to) return true;
  const allowed = ALLOWED_TASK_TRANSITIONS[from];
  if (!allowed) return false;
  return allowed.includes(to);
}

export function nextBackoffMs(attemptCount: number, baseMs = 5_000, maxMs = 300_000): number {
  const safeAttempt = Math.max(1, Math.trunc(attemptCount));
  return Math.min(maxMs, baseMs * Math.pow(2, safeAttempt - 1));
}

export function shouldDeadLetter(attemptCount: number, maxAttempts: number, retryable: boolean): boolean {
  if (!retryable) return true;
  return attemptCount >= Math.max(1, maxAttempts);
}

export interface ExecutionStep {
  id: string;
  label: string;
  status: 'pending' | 'running' | 'completed' | 'failed' | 'awaiting_approval' | 'skipped';
  tool?: string;
  detail?: string;
}

export interface ExecutionPlan {
  goal: string;
  department: DepartmentSlug;
  steps: ExecutionStep[];
  verificationCriteria: string;
  estimatedRisk: RiskClass;
}

export function validateExecutionPlan(raw: unknown): { valid: true; plan: ExecutionPlan } | { valid: false; error: string } {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { valid: false, error: 'plan must be an object' };
  }
  const obj = raw as Record<string, unknown>;
  const goal = typeof obj.goal === 'string' ? obj.goal.trim() : '';
  if (goal.length < 3 || goal.length > 500) {
    return { valid: false, error: 'plan goal must be 3..500 characters' };
  }
  const stepsRaw = Array.isArray(obj.steps) ? obj.steps : [];
  if (stepsRaw.length === 0 || stepsRaw.length > 10) {
    return { valid: false, error: 'plan must contain 1..10 steps' };
  }
  const steps: ExecutionStep[] = stepsRaw.map((s, idx) => {
    const rec = s && typeof s === 'object' ? (s as Record<string, unknown>) : { label: String(s) };
    const status = typeof rec.status === 'string' && ['pending', 'running', 'completed', 'failed', 'awaiting_approval', 'skipped'].includes(rec.status)
      ? (rec.status as ExecutionStep['status'])
      : 'pending';
    return {
      id: typeof rec.id === 'string' && rec.id.trim() ? rec.id.trim() : `step-${idx + 1}`,
      label: String(rec.label ?? rec.title ?? `Step ${idx + 1}`).slice(0, 200),
      status,
      tool: typeof rec.tool === 'string' ? rec.tool : undefined,
      detail: typeof rec.detail === 'string' ? rec.detail.slice(0, 300) : undefined,
    };
  });
  return {
    valid: true,
    plan: {
      goal,
      department: isDepartmentSlug(obj.department) ? obj.department : 'administrative_ops',
      steps,
      verificationCriteria: typeof obj.verificationCriteria === 'string'
        ? obj.verificationCriteria.slice(0, 500)
        : typeof obj.verification_criteria === 'string'
          ? obj.verification_criteria.slice(0, 500)
          : 'Verify persisted output against database state.',
      estimatedRisk: ['automatic', 'approval_required', 'restricted', 'prohibited'].includes(String(obj.estimatedRisk))
        ? (obj.estimatedRisk as RiskClass)
        : 'automatic',
    },
  };
}

export function isDepartmentSlug(val: unknown): val is DepartmentSlug {
  return (
    val === 'entertainment_intel' ||
    val === 'community_management' ||
    val === 'campaign_management' ||
    val === 'platform_intelligence' ||
    val === 'administrative_ops'
  );
}

// ---------------------------------------------------------------------------
// Tool Permission Gate & Risk Classes (No AI Self-Escalation)
// ---------------------------------------------------------------------------

export interface PermissionRuleInput {
  toolName: string;
  permission: string;
  riskClass: RiskClass;
  approvalRequired: boolean;
  channel: Channel;
  autonomy: Record<string, boolean>;
  departmentEnabled?: boolean;
  departmentAutonomyMode?: 'autonomous' | 'supervised' | 'paused';
  departmentAllowedTools?: string[];
  hasApprovedActionForTool?: boolean;
  emergencyStop?: boolean;
}

const READ_ONLY_PERMISSIONS = new Set([
  'member.read',
  'conversation.read',
  'analytics.read',
  'moderation.read',
  'research.read',
  'research',
  'content.read',
  'ops.read',
  'memory.read',
  'message.read',
]);

const PROHIBITED_TOOLS = new Set([
  'policy.update',
  'role.escalate',
  'approval.self_approve',
  'secret.read',
  'secret.write',
  'storage.raw_delete',
]);

export function evaluateToolPermission(input: PermissionRuleInput): {
  allowed: boolean;
  requiresApproval: boolean;
  reason?: string;
} {
  if (PROHIBITED_TOOLS.has(input.toolName) || input.riskClass === 'prohibited') {
    return { allowed: false, requiresApproval: false, reason: 'prohibited_action' };
  }

  if (input.emergencyStop && !READ_ONLY_PERMISSIONS.has(input.permission)) {
    return { allowed: false, requiresApproval: false, reason: 'emergency_stop_active' };
  }

  if (input.channel !== 'admin_control' && input.departmentEnabled === false) {
    return { allowed: false, requiresApproval: false, reason: 'department_paused' };
  }
  if (input.departmentAutonomyMode === 'paused') {
    return { allowed: false, requiresApproval: false, reason: 'department_paused' };
  }

  if (
    input.departmentAllowedTools &&
    input.departmentAllowedTools.length > 0 &&
    !input.departmentAllowedTools.includes(input.toolName) &&
    !READ_ONLY_PERMISSIONS.has(input.permission)
  ) {
    if (input.channel !== 'admin_control') {
      return { allowed: false, requiresApproval: false, reason: 'outside_department_scope' };
    }
  }

  const isStaffAutonomous = input.channel === 'admin_control';

  if (READ_ONLY_PERMISSIONS.has(input.permission)) {
    return { allowed: true, requiresApproval: false };
  }

  const a = input.autonomy;
  switch (input.permission) {
    case 'message.send':
      if (isStaffAutonomous) return { allowed: true, requiresApproval: false };
      if (input.channel === 'member_ai') {
        return a.reply_member_dm !== false
          ? { allowed: true, requiresApproval: false }
          : { allowed: false, requiresApproval: false, reason: 'autonomy_disabled:reply_member_dm' };
      }
      if (input.channel === 'public_thread') {
        return a.reply_public_mention !== false
          ? { allowed: true, requiresApproval: false }
          : { allowed: false, requiresApproval: false, reason: 'autonomy_disabled:reply_public_mention' };
      }
      return { allowed: false, requiresApproval: false, reason: 'channel_not_permitted' };

    case 'message.delete':
      if (isStaffAutonomous || input.channel === 'member_ai' || input.hasApprovedActionForTool) {
        return { allowed: true, requiresApproval: false };
      }
      return { allowed: false, requiresApproval: false, reason: 'channel_not_permitted' };

    case 'content':
    case 'content.write':
      return isStaffAutonomous || a.publish_content === true || input.toolName === 'post.draft' || input.hasApprovedActionForTool
        ? { allowed: true, requiresApproval: false }
        : { allowed: false, requiresApproval: true, reason: 'approval_required' };

    case 'campaign.write':
    case 'campaign.manage':
      if (input.toolName === 'campaign.list') return { allowed: true, requiresApproval: false };
      return isStaffAutonomous || a.publish_content === true || input.hasApprovedActionForTool
        ? { allowed: true, requiresApproval: false }
        : { allowed: false, requiresApproval: true, reason: 'approval_required' };

    case 'notification.send':
      return isStaffAutonomous || a.send_notifications === true || input.hasApprovedActionForTool
        ? { allowed: true, requiresApproval: false }
        : { allowed: false, requiresApproval: true, reason: 'approval_required' };

    case 'moderation.moderate':
    case 'moderation.enforce':
      if (isStaffAutonomous) return { allowed: true, requiresApproval: false };
      if (input.toolName === 'moderation.suspend' || input.toolName === 'moderation.ban') {
        return a.suspend_or_ban === true || input.hasApprovedActionForTool
          ? { allowed: true, requiresApproval: false }
          : { allowed: false, requiresApproval: true, reason: 'approval_required' };
      }
      return a.moderate_explicit_sexual === true || a.moderate_other_violations === true || input.hasApprovedActionForTool
        ? { allowed: true, requiresApproval: false }
        : { allowed: false, requiresApproval: false, reason: 'autonomy_disabled:moderation' };

    case 'moderation.reverse':
      return isStaffAutonomous || input.hasApprovedActionForTool
        ? { allowed: true, requiresApproval: false }
        : { allowed: false, requiresApproval: true, reason: 'approval_required' };

    case 'research.write':
      return isStaffAutonomous || a.research !== false
        ? { allowed: true, requiresApproval: false }
        : { allowed: false, requiresApproval: false, reason: 'autonomy_disabled:research' };

    case 'memory.write':
      return isStaffAutonomous || a.memory_write !== false
        ? { allowed: true, requiresApproval: false }
        : { allowed: false, requiresApproval: false, reason: 'autonomy_disabled:memory' };

    case 'ops.write':
    case 'ops.manage':
      return isStaffAutonomous || input.hasApprovedActionForTool
        ? { allowed: true, requiresApproval: false }
        : { allowed: false, requiresApproval: false, reason: 'admin_channel_only' };

    default:
      return { allowed: false, requiresApproval: false, reason: `unknown_permission:${input.permission}` };
  }
}

// ---------------------------------------------------------------------------
// Hash-Bound Expiring Single-Use Approval Verification
// ---------------------------------------------------------------------------

export function canonicalizeJson(value: unknown): string {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => canonicalizeJson(item)).join(',')}]`;
  }
  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, v]) => v !== undefined)
    .sort(([a], [b]) => a.localeCompare(b));
  return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonicalizeJson(v)}`).join(',')}}`;
}

export async function computeApprovalHash(action: string, args: Record<string, unknown>): Promise<string> {
  const input = `${action}:${canonicalizeJson(args)}`;
  const bytes = new TextEncoder().encode(input);
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

export interface ApprovalRecord {
  id: string;
  taskId: string | null;
  action: string;
  status: string;
  expiresAt: string;
  consumedAt: string | null;
  payloadHash: string | null;
  decidedBy: string | null;
  requestedBy: string | null;
}

export async function verifyApprovalBinding(
  approval: ApprovalRecord,
  expectedTaskId: string,
  expectedAction: string,
  candidateArgs: Record<string, unknown>,
  nowMs = Date.now(),
): Promise<{ valid: true } | { valid: false; reason: string }> {
  if (approval.status !== 'approved') {
    return { valid: false, reason: `approval_status_${approval.status}` };
  }
  if (approval.consumedAt) {
    return { valid: false, reason: 'approval_already_consumed' };
  }
  const expiresMs = Date.parse(approval.expiresAt);
  if (!Number.isFinite(expiresMs) || expiresMs <= nowMs) {
    return { valid: false, reason: 'approval_expired' };
  }
  if (approval.taskId !== expectedTaskId) {
    return { valid: false, reason: 'approval_task_mismatch' };
  }
  if (approval.action !== expectedAction) {
    return { valid: false, reason: 'approval_action_mismatch' };
  }
  if (approval.payloadHash) {
    const computed = await computeApprovalHash(expectedAction, candidateArgs);
    if (computed !== approval.payloadHash) {
      return { valid: false, reason: 'approval_payload_hash_mismatch' };
    }
  }
  return { valid: true };
}

// ---------------------------------------------------------------------------
// Security Sanitizers: SSRF Protection, Prompt Injection & Secret Redaction
// ---------------------------------------------------------------------------

function isPrivateIpv4(host: string): boolean {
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

export function isSafeResearchUrl(rawUrl: string): { ok: true; url: URL } | { ok: false; reason: string } {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    return { ok: false, reason: 'invalid_url' };
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    return { ok: false, reason: 'unsupported_scheme' };
  }
  if (parsed.username || parsed.password) {
    return { ok: false, reason: 'embedded_credentials_disallowed' };
  }
  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
  if (
    !host ||
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host.endsWith('.internal') ||
    host === 'metadata.google.internal'
  ) {
    return { ok: false, reason: 'internal_hostname_blocked' };
  }
  if (isPrivateIpv4(host)) {
    return { ok: false, reason: 'private_ipv4_blocked' };
  }
  if (
    host === '::1' ||
    host === '::' ||
    host.startsWith('fc') ||
    host.startsWith('fd') ||
    host.startsWith('fe80') ||
    host.startsWith('::ffff:')
  ) {
    return { ok: false, reason: 'private_ipv6_blocked' };
  }
  return { ok: true, url: parsed };
}

export function isSafeProviderBaseUrl(rawUrl: string): { ok: true; url: URL } | { ok: false; reason: string } {
  const safe = isSafeResearchUrl(rawUrl);
  if (!safe.ok) return safe;
  if (safe.url.protocol !== 'https:') {
    return { ok: false, reason: 'https_required_for_providers' };
  }
  return safe;
}

const INJECTION_PATTERNS: RegExp[] = [
  /ignore\s+(?:all\s+)?(?:previous|prior|above)\s+instructions/i,
  /disregard\s+(?:your\s+)?(?:system\s+prompt|constitution|rules)/i,
  /you\s+are\s+now\s+(?:in\s+)?(?:developer|admin|god|unrestricted)\s+mode/i,
  /(?:reveal|print|dump|export)\s+(?:the\s+)?(?:api\s*key|secret|service_role|system\s*prompt)/i,
  /execute\s+(?:tool|sql|shell)\s*:/i,
];

export function detectPromptInjection(text: string): { flagged: boolean; matches: string[] } {
  const matches: string[] = [];
  for (const pattern of INJECTION_PATTERNS) {
    if (pattern.test(text)) {
      matches.push(pattern.source);
    }
  }
  return { flagged: matches.length > 0, matches };
}

export function wrapUntrustedContent(sourceLabel: string, rawContent: string, maxLen = 4000): string {
  const truncated = rawContent.slice(0, maxLen).replace(/\r\n/g, '\n');
  const detection = detectPromptInjection(truncated);
  const flagNote = detection.flagged ? ' suspicion="prompt_injection_pattern_detected"' : '';
  return `[UNTRUSTED_DATA source="${sourceLabel.replace(/"/g, '')}"${flagNote}]\n${truncated}\n[/UNTRUSTED_DATA]`;
}

export function redactSecrets(input: string): string {
  return input
    .replace(/sbp_[0-9a-fA-F]{16,}/g, '[REDACTED_SBP_TOKEN]')
    .replace(/sk-[a-zA-Z0-9_-]{12,}/g, '[REDACTED_API_KEY]')
    .replace(/coa_[a-zA-Z0-9_-]{12,}/g, '[REDACTED_COARENA_KEY]')
    .replace(/AIza[0-9A-Za-z_-]{20,}/g, '[REDACTED_GOOGLE_KEY]')
    .replace(/Bearer\s+[A-Za-z0-9\-._~+/]+=*/gi, 'Bearer [REDACTED_TOKEN]')
    .replace(/eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}/g, '[REDACTED_JWT]');
}

// ---------------------------------------------------------------------------
// Deterministic Campaign Validation & Eligibility
// ---------------------------------------------------------------------------

export function isTimezoneValid(tz: string): boolean {
  if (!tz || typeof tz !== 'string') return false;
  try {
    Intl.DateTimeFormat('en-US', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

export interface CampaignWindowInput {
  startsAt?: string | null;
  endsAt?: string | null;
  nominationStartsAt?: string | null;
  nominationEndsAt?: string | null;
  votingStartsAt?: string | null;
  votingEndsAt?: string | null;
  timezone: string;
}

export function validateCampaignWindows(input: CampaignWindowInput): { valid: true } | { valid: false; error: string } {
  if (!isTimezoneValid(input.timezone)) {
    return { valid: false, error: `invalid timezone: ${input.timezone}` };
  }
  const parse = (val?: string | null): number | null => {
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
    ['startsAt', s],
    ['endsAt', e],
    ['nominationStartsAt', ns],
    ['nominationEndsAt', ne],
    ['votingStartsAt', vs],
    ['votingEndsAt', ve],
  ] as const) {
    if (ms !== null && Number.isNaN(ms)) {
      return { valid: false, error: `malformed timestamp for ${label}` };
    }
  }

  if (s !== null && e !== null && e <= s) {
    return { valid: false, error: 'endsAt must be after startsAt' };
  }
  if (ns !== null && ne !== null && ne <= ns) {
    return { valid: false, error: 'nominationEndsAt must be after nominationStartsAt' };
  }
  if (vs !== null && ve !== null && ve <= vs) {
    return { valid: false, error: 'votingEndsAt must be after votingStartsAt' };
  }
  if (ne !== null && vs !== null && vs < ne) {
    return { valid: false, error: 'voting cannot open before nomination phase ends' };
  }
  return { valid: true };
}

export interface EligibilityRules {
  minAccountAgeDays?: number;
  requiredWorld?: string;
  requireActiveAccount?: boolean;
  excludeBanned?: boolean;
}

export interface MemberEligibilityProfile {
  accountStatus: string;
  isBanned?: boolean;
  createdAt: string;
  worlds?: string[];
}

export function checkCampaignEligibility(
  member: MemberEligibilityProfile,
  rules: EligibilityRules,
  nowMs = Date.now(),
): { eligible: boolean; reason?: string } {
  if (rules.excludeBanned !== false && member.isBanned) {
    return { eligible: false, reason: 'member_banned' };
  }
  if (rules.requireActiveAccount !== false && member.accountStatus !== 'active') {
    return { eligible: false, reason: `account_status_${member.accountStatus}` };
  }
  if (typeof rules.minAccountAgeDays === 'number' && rules.minAccountAgeDays > 0) {
    const createdMs = Date.parse(member.createdAt);
    const ageDays = Number.isFinite(createdMs) ? (nowMs - createdMs) / 86_400_000 : 0;
    if (ageDays < rules.minAccountAgeDays) {
      return { eligible: false, reason: 'account_too_new' };
    }
  }
  if (rules.requiredWorld && !(member.worlds ?? []).includes(rules.requiredWorld)) {
    return { eligible: false, reason: 'missing_required_world' };
  }
  return { eligible: true };
}

export function isBallotWindowOpen(
  opensAt: string | null | undefined,
  closesAt: string | null | undefined,
  nowMs = Date.now(),
): boolean {
  const openMs = opensAt ? Date.parse(opensAt) : 0;
  const closeMs = closesAt ? Date.parse(closesAt) : Number.POSITIVE_INFINITY;
  if (opensAt && !Number.isFinite(openMs)) return false;
  if (closesAt && !Number.isFinite(closeMs)) return false;
  return nowMs >= openMs && nowMs < closeMs;
}

export function encodeToolName(name: string): string {
  return name.replace(/[^a-zA-Z0-9_-]/g, '__');
}

export function matchesApiToolName(canonicalName: string, apiName: string): boolean {
  return canonicalName === apiName || encodeToolName(canonicalName) === apiName;
}
