// Hallyu AI Operator 2.0 — Durable Worker.
//
// Invoked by task dispatch triggers and scheduler sweeps. Claims leased tasks, checks
// cancellation at every stage, classifies into 5 specialist departments, resolves observable
// model routing, executes tools through the permissioned gateway, records step progress and
// read-back verification status, dead-letters exhausted failures, and redacts all logs.

import { adminClient } from '../_shared/supabase.ts';
import { corsHeaders, jsonResponse, errorResponse } from '../_shared/cors.ts';
import {
  formatPublicThreadPrompt,
  isDepartmentSlug,
  isValidProviderId,
  redactSecrets,
  resolveModelRoute,
  shouldDeadLetter,
  shouldReplyToComment,
  stripHashtagSpam,
  type Channel,
  type DepartmentSlug,
  type ProviderCapabilitySpec,
  type ProviderId,
  type RoutingPolicyConfig,
  type RoutingPolicyKey,
} from '../_shared/operator/contracts.ts';
import {
  assemblePublicThreadContext,
  assembleTaskContext,
  distillAndSaveMemories,
} from '../_shared/operator/context.ts';
import {
  callWithRouting,
  providerCredential,
  ProviderError,
  type ChatMessage,
} from '../_shared/operator/providers.ts';
import { buildSystemPrompt, buildTaskInstruction } from '../_shared/operator/prompt.ts';
import { asArray, asRecord, restPatch, restSelect, SUPABASE_URL } from '../_shared/operator/rest.ts';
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

const WORKER_ID = Deno.env.get('OPERATOR_WORKER_ID') ?? 'operator-worker';
const WORKER_VERSION = '2.0.0';
const MAX_TOOL_ROUNDS = 8;
const MAX_TOOL_CALLS_PER_ROUND = 4;
const WALL_CLOCK_BUDGET_MS = 105_000;

interface TaskRow {
  id: string;
  task_type: string;
  department?: string | null;
  status: string;
  priority: number;
  conversation_id: string | null;
  requester_profile_id: string | null;
  destination_type: string | null;
  destination_id: string | null;
  provider: string | null;
  model: string | null;
  input: Record<string, unknown>;
  attempt_count: number;
  max_attempts: number;
}

interface StaffRow {
  profile_id: string;
  staff_code: string;
  display_name: string;
}

async function isTaskCancelled(taskId: string): Promise<boolean> {
  const res = await restSelect('operator_task', `select=status,cancelled_at&id=eq.${taskId}&limit=1`);
  if (!res.ok || !Array.isArray(res.data) || res.data.length === 0) return false;
  const row = res.data[0] as Record<string, unknown>;
  return row.status === 'cancelled' || Boolean(row.cancelled_at);
}

async function loadProviderCatalog(): Promise<{
  catalog: ProviderCapabilitySpec[];
  providerRows: Array<Record<string, unknown>>;
}> {
  const [provRes, modRes] = await Promise.all([
    restSelect('operator_provider', 'select=provider,provider_type,label,model_id,enabled,is_default,health,priority'),
    restSelect(
      'operator_model',
      'select=provider_id,model_id,label,tier,cost_tier,enabled,is_default,supports_tools,supports_vision,supports_audio,supports_image_generation,supports_streaming,supports_json,supports_reasoning,context_window,max_output_tokens,health_status',
    ),
  ]);
  const providerRows = asArray<Record<string, unknown>>(provRes.data);
  const modelRows = asArray<Record<string, unknown>>(modRes.data);
  const provMap = new Map(providerRows.map((p) => [String(p.provider), p]));

  const catalog: ProviderCapabilitySpec[] = [];
  for (const m of modelRows) {
    const pid = String(m.provider_id ?? '');
    if (!isValidProviderId(pid)) continue;
    const prov = provMap.get(pid);
    const provEnabled = prov ? prov.enabled !== false : false;
    const provHealth = String(prov?.health ?? 'unknown');
    const modHealth = String(m.health_status ?? 'unknown');
    const effectiveHealth =
      provHealth === 'billing_error' || provHealth === 'auth_error' || provHealth === 'unavailable'
        ? provHealth
        : modHealth === 'unknown'
          ? provHealth
          : modHealth;

    catalog.push({
      provider: pid,
      providerType: (String(prov?.provider_type ?? 'openai_compatible') as ProviderCapabilitySpec['providerType']),
      model: String(m.model_id ?? ''),
      label: String(m.label ?? m.model_id ?? pid),
      supportsTools: m.supports_tools !== false,
      supportsVision: m.supports_vision === true,
      supportsAudio: m.supports_audio === true,
      supportsImageGen: m.supports_image_generation === true,
      supportsStreaming: m.supports_streaming !== false,
      supportsJson: m.supports_json !== false,
      supportsReasoning: m.supports_reasoning === true,
      contextWindow: Number(m.context_window ?? 128000),
      maxOutputTokens: Number(m.max_output_tokens ?? 4096),
      costTier: (['low', 'medium', 'premium', 'standard'].includes(String(m.cost_tier))
        ? String(m.cost_tier)
        : 'standard') as ProviderCapabilitySpec['costTier'],
      enabled: provEnabled && m.enabled !== false,
      health: effectiveHealth,
    });
  }

  for (const p of providerRows) {
    const pid = String(p.provider ?? '');
    if (!isValidProviderId(pid)) continue;
    const mid = String(p.model_id ?? '');
    if (!catalog.some((c) => c.provider === pid && c.model === mid)) {
      catalog.push({
        provider: pid,
        providerType: (String(p.provider_type ?? 'openai_compatible') as ProviderCapabilitySpec['providerType']),
        model: mid,
        label: String(p.label ?? mid),
        supportsTools: true,
        supportsVision: true,
        supportsAudio: false,
        supportsImageGen: false,
        supportsStreaming: true,
        supportsJson: true,
        supportsReasoning: true,
        contextWindow: 128000,
        maxOutputTokens: 4096,
        costTier: 'standard',
        enabled: p.enabled !== false,
        health: String(p.health ?? 'unknown'),
      });
    }
  }

  const credChecks = await Promise.all(
    Array.from(new Set(catalog.map((c) => c.provider))).map(async (p) => {
      try {
        await providerCredential(p);
        return [p, true] as const;
      } catch {
        return [p, false] as const;
      }
    }),
  );
  const usableCreds = new Map(credChecks);
  const credentialed = catalog.filter((c) => usableCreds.get(c.provider));
  return { catalog: credentialed.length > 0 ? credentialed : catalog, providerRows };
}

async function fetchPublicMediaAttachments(mediaPaths: string[]): Promise<Array<{ mimeType: string; base64Data: string }>> {
  const base = SUPABASE_URL.replace(/\/+$/, '');
  if (!base || mediaPaths.length === 0) return [];
  const out: Array<{ mimeType: string; base64Data: string }> = [];
  for (const path of mediaPaths.slice(0, 2)) {
    try {
      const res = await fetch(`${base}/storage/v1/object/public/media/${path.replace(/^\/+/, '')}`);
      if (!res.ok) continue;
      const mimeType = (res.headers.get('content-type') || 'image/jpeg').split(';')[0].trim();
      if (!mimeType.startsWith('image/')) continue;
      const buf = new Uint8Array(await res.arrayBuffer());
      if (buf.byteLength === 0 || buf.byteLength > 2_000_000) continue;
      let bin = '';
      for (let i = 0; i < buf.length; i += 0x8000) {
        bin += String.fromCharCode(...buf.subarray(i, i + 0x8000));
      }
      out.push({ mimeType, base64Data: btoa(bin) });
    } catch {
      // non-fatal vision hydration
    }
  }
  return out;
}

Deno.serve(async (request: Request) => {
  if (request.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (request.method !== 'POST') return errorResponse('POST only', 405);

  const admin = adminClient();

  const authHeader = request.headers.get('Authorization') ?? '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice('Bearer '.length).trim() : '';
  if (!token) return errorResponse('worker token required', 401);

  const verified = await admin.rpc<boolean>('operator_verify_worker', { p_token: token });
  if (verified.error || verified.data !== true) {
    return errorResponse('invalid worker token', 401);
  }

  let body: Record<string, unknown> = {};
  try {
    const text = await request.text();
    body = text ? (JSON.parse(text) as Record<string, unknown>) : {};
  } catch {
    body = {};
  }

  const requestedLimit = typeof body.limit === 'number' ? body.limit : 2;
  const limit = Math.min(Math.max(Math.trunc(requestedLimit), 1), 5);

  await admin.rpc('operator_heartbeat', {
    p_worker: WORKER_ID,
    p_version: WORKER_VERSION,
    p_meta: { runtime: 'edge', started_at: new Date().toISOString() },
  });
  await admin.rpc('operator_recover_stale_tasks', {});

  const claimed = await admin.rpc<TaskRow[]>('operator_claim_task', { p_worker: WORKER_ID, p_limit: limit });
  if (claimed.error) {
    await admin.rpc('operator_audit_write', {
      p_action: 'worker.claim',
      p_outcome: 'failed',
      p_actor_type: 'system',
      p_details: { error: redactSecrets(claimed.error.message) },
    });
    return errorResponse(`claim failed: ${claimed.error.message}`, 500);
  }

  const tasks = asArray<TaskRow>(claimed.data);
  if (tasks.length === 0) {
    return jsonResponse({ ok: true, worker: WORKER_ID, version: WORKER_VERSION, claimed: 0, processed: [] });
  }

  const staffResult = await admin
    .from<StaffRow>('operator_staff')
    .select('profile_id,staff_code,display_name')
    .eq('active', true)
    .limit(1);
  const staff = asArray<StaffRow>(staffResult.data)[0];
  if (!staff) {
    for (const task of tasks) {
      await admin.rpc('operator_fail_task', {
        p_task: task.id,
        p_error_code: 'staff_identity_missing',
        p_error_detail: 'no active operator_staff row',
        p_retryable: true,
      });
    }
    return errorResponse('operator staff identity missing', 500);
  }

  const [policyResult, catalogBundle, toolsResult] = await Promise.all([
    admin.from<Policy>('operator_policy').select('autonomy,moderation,notifications,providers,approval_required,emergency_stop').limit(1),
    loadProviderCatalog(),
    admin
      .from<ToolRow>('operator_tool')
      .select('name,description,family,input_schema,permission,read_only,approval_required,risk_class,rate_limit_per_min,timeout_ms,enabled')
      .eq('enabled', true),
  ]);

  const policy = asRecord(asArray<Policy>(policyResult.data)[0]) as Policy;
  const toolRows = asArray<ToolRow>(toolsResult.data);
  const toolByName = new Map(toolRows.map((row) => [row.name, row]));

  const startedAt = Date.now();
  const processed: Array<Record<string, unknown>> = [];

  for (const task of tasks) {
    if (Date.now() - startedAt > WALL_CLOCK_BUDGET_MS) break;
    const outcome = await processTask({
      admin,
      task,
      staff,
      policy,
      catalog: catalogBundle.catalog,
      toolRows,
      toolByName,
    });
    processed.push(outcome);
  }

  await admin.rpc('operator_heartbeat', {
    p_worker: WORKER_ID,
    p_version: WORKER_VERSION,
    p_meta: { runtime: 'edge', processed: processed.length, finished_at: new Date().toISOString() },
    p_processed: processed.length,
  });

  return jsonResponse({ ok: true, worker: WORKER_ID, version: WORKER_VERSION, claimed: tasks.length, processed });
});

interface ProcessArgs {
  admin: ReturnType<typeof adminClient>;
  task: TaskRow;
  staff: StaffRow;
  policy: Policy;
  catalog: ProviderCapabilitySpec[];
  toolRows: ToolRow[];
  toolByName: Map<string, ToolRow>;
}

async function processTask(args: ProcessArgs): Promise<Record<string, unknown>> {
  const { admin, task, staff, policy, catalog, toolRows, toolByName } = args;
  const input = asRecord(task.input);

  // Cancellation guard before starting work
  if (await isTaskCancelled(task.id)) {
    return { task_id: task.id, outcome: 'cancelled', reason: 'cancelled_before_execution' };
  }

  // Emergency stop holds autonomous background scheduled tasks cleanly
  const isAutonomousSchedule = ['moderation_sweep', 'entertainment_digest', 'publish_content', 'send_notification', 'research', 'reply_sweep', 'daily_pulse'].includes(task.task_type);
  if (policy.emergency_stop === true && isAutonomousSchedule) {
    await restPatch('operator_task', `id=eq.${task.id}`, {
      status: 'blocked',
      error_code: 'emergency_stop_active',
      error_detail: 'Autonomous background task paused while emergency_stop is enabled.',
      updated_at: new Date().toISOString(),
    });
    return { task_id: task.id, outcome: 'blocked', error: 'emergency_stop_active' };
  }

  if (task.task_type === 'reply_sweep') {
    try {
      return await runAutonomousReplySweep({ admin, task, staff, policy, catalog, toolRows, toolByName });
    } catch (err) {
      const msg = err instanceof Error ? `${err.name}: ${err.message}` : String(err);
      await admin
        .rpc('operator_fail_task', {
          p_task: task.id,
          p_error_code: 'engine_error',
          p_error_detail: redactSecrets(msg).slice(0, 300),
        })
        .catch(() => undefined);
      return { task_id: task.id, outcome: 'failed', error_code: 'engine_error' };
    }
  }

  const rawChannel = (
    task.conversation_id
      ? await conversationChannel(admin, task.conversation_id)
      : input.channel === 'member_ai'
        ? 'member_ai'
        : input.channel === 'public_thread' || task.task_type === 'reply_public_mention'
          ? 'public_thread'
          : 'admin_control'
  ) as Channel;
  const channel: Channel = task.task_type === 'reply_public_mention' ? 'public_thread' : rawChannel;

  let enrichedInput = { ...input };
  let threadImages: Array<{ mimeType: string; base64Data: string }> = [];
  if (task.task_type === 'reply_public_mention') {
    const postId = String(input.post_id ?? task.destination_id ?? '').trim();
    const commentId = String(input.comment_id ?? '').trim() || null;
    if (postId) {
      const threadCtx = await assemblePublicThreadContext({ postId, commentId, staffId: staff.profile_id });
      const fallbackPostBody = [
        typeof threadCtx.post?.title === 'string' ? threadCtx.post.title : '',
        String(threadCtx.post?.body ?? ''),
      ].filter(Boolean).join('\n');
      enrichedInput = {
        ...input,
        world: (threadCtx.post?.world as string | undefined) ?? input.world,
        thread_prompt: formatPublicThreadPrompt({
          postId,
          postTitle: typeof threadCtx.post?.title === 'string' ? threadCtx.post.title : null,
          postBody: String(threadCtx.post?.body ?? ''),
          postAuthorHandle: threadCtx.postAuthorHandle,
          world: typeof threadCtx.post?.world === 'string' ? threadCtx.post.world : null,
          linkedTitle: threadCtx.linkedTitle,
          comments: threadCtx.comments,
          targetCommentId: commentId,
          targetBody: String(input.body ?? threadCtx.targetComment?.body ?? fallbackPostBody),
          targetAuthorHandle: threadCtx.targetAuthorHandle,
          triggerReason: typeof input.trigger_reason === 'string' ? input.trigger_reason : (commentId ? 'mention' : 'post_mention'),
          mediaCount: threadCtx.mediaPaths.length,
        }),
      };
      if (threadCtx.mediaPaths.length > 0) {
        threadImages = await fetchPublicMediaAttachments(threadCtx.mediaPaths);
      }
    }
  }

  const instructionText = String(enrichedInput.instruction ?? enrichedInput.body ?? task.task_type ?? '');
  const deptSlug: DepartmentSlug = classifyDepartment(
    task.task_type,
    instructionText,
    task.department && isDepartmentSlug(task.department) ? task.department : null,
  );
  const department = await loadDepartmentConfig(deptSlug);

  await restPatch('operator_task', `id=eq.${task.id}`, {
    department: deptSlug,
    updated_at: new Date().toISOString(),
  });

  if (!department.enabled || department.autonomyMode === 'paused') {
    await restPatch('operator_task', `id=eq.${task.id}`, {
      status: 'blocked',
      error_code: 'department_paused',
      error_detail: `Department ${department.name} is paused or disabled.`,
      updated_at: new Date().toISOString(),
    });
    return { task_id: task.id, outcome: 'blocked', department: deptSlug, error: 'department_paused' };
  }

  const context = await assembleTaskContext({
    admin,
    conversationId: task.conversation_id,
    input: enrichedInput,
    channel,
    query: instructionText.slice(0, 400),
  });

  // Resolve observable routing policy
  const provPolicyObj = asRecord(policy.providers);
  const routingConfig: RoutingPolicyConfig = {
    routingPolicies: asRecord(provPolicyObj.routing_policies) as RoutingPolicyConfig['routingPolicies'],
    allowFallback: context.allowFailover || provPolicyObj.allow_fallback === true,
  };

  const explicitProv = isValidProviderId(task.provider)
    ? task.provider
    : isValidProviderId(context.preferredProvider)
      ? context.preferredProvider
      : undefined;
  const explicitMod = (task.model && task.model.trim()) || (context.preferredModel && context.preferredModel.trim()) || undefined;
  const policyRole: RoutingPolicyKey = channel === 'member_ai' || channel === 'public_thread'
    ? (threadImages.length > 0 ? 'vision' : 'primary_reasoning')
    : department.routingRole;

  const rawAttachments = [
    ...(Array.isArray(input.attachments)
      ? (input.attachments as Array<{ mimeType?: string; base64Data?: string }>).filter(
          (a) => a && typeof a.mimeType === 'string' && typeof a.base64Data === 'string' && a.base64Data.length > 0,
        )
      : []),
    ...threadImages,
  ];

  const routingDecision = resolveModelRoute({
    explicitProvider: explicitProv,
    explicitModel: explicitMod,
    policyKey: explicitProv ? undefined : policyRole,
    needsTools: true,
    needsVision: rawAttachments.length > 0,
    policy: routingConfig,
    catalog,
  });

  if (!routingDecision.ok) {
    const failed = await admin.rpc<string>('operator_fail_task', {
      p_task: task.id,
      p_error_code: routingDecision.errorCode ?? 'no_provider',
      p_error_detail: routingDecision.substitutionReason ?? 'No usable provider matched routing policy',
      p_retryable: false,
    });
    await markDeadLetterIfExhausted(task, false, routingDecision.errorCode ?? 'no_provider', 'No usable provider');
    return {
      task_id: task.id,
      outcome: 'failed',
      provider: routingDecision.requestedProvider,
      model: routingDecision.requestedModel,
      error: routingDecision.errorCode ?? 'no_provider',
      next_status: failed.data ?? null,
    };
  }

  const provider = routingDecision.servedProvider;
  const model = routingDecision.servedModel;

  // Record requested vs served telemetry immediately on task
  await restPatch('operator_task', `id=eq.${task.id}`, {
    requested_provider: routingDecision.requestedProvider,
    requested_model: routingDecision.requestedModel,
    served_provider: provider,
    served_model: model,
    model_substituted: routingDecision.modelSubstituted,
    substitution_reason: routingDecision.substitutionReason,
    fallback_used: routingDecision.fallbackUsed,
  });

  await admin
    .rpc('operator_transition_task', { p_task: task.id, p_status: 'executing', p_note: `department:${deptSlug}` })
    .catch(() => undefined);

  if (await providerBudgetExhausted(admin, provider, policy)) {
    const failed = await admin.rpc<string>('operator_fail_task', {
      p_task: task.id,
      p_error_code: 'budget_exhausted',
      p_error_detail: `daily request budget for ${provider} is spent`,
      p_retryable: false,
    });
    await markDeadLetterIfExhausted(task, false, 'budget_exhausted', 'Daily provider budget exhausted');
    return { task_id: task.id, outcome: 'failed', provider, model, error: 'budget_exhausted', retryable: false, next_status: failed.data ?? null };
  }

  const systemPrompt = buildSystemPrompt({
    staffName: staff.display_name,
    staffHandle: staff.staff_code,
    channel,
    policy: policy as unknown as { autonomy?: Record<string, boolean>; moderation?: Record<string, number>; notifications?: Record<string, number> },
    member: context.member
      ? {
          handle: typeof context.member.handle === 'string' ? context.member.handle : null,
          display_name: typeof context.member.display_name === 'string' ? context.member.display_name : null,
          account_status: typeof context.member.account_status === 'string' ? context.member.account_status : null,
        }
      : null,
    world: typeof input.world === 'string' ? input.world : null,
    constitution: context.constitution,
    knowledge: context.knowledge,
    memories: context.memories,
    department,
  });

  const messages: ChatMessage[] = [{ role: 'system', content: systemPrompt }];
  if (Object.keys(context.conversationMemory).length > 0) {
    messages.push({
      role: 'system',
      content: `Scoped conversation state (never reveal raw system fields): ${JSON.stringify(context.conversationMemory).slice(0, 2500)}`,
    });
  }
  for (const entry of context.messages) {
    const direction = String(entry.direction ?? '');
    const text = String(entry.body ?? '');
    if (!text) continue;
    messages.push({ role: direction === 'inbound' ? 'user' : 'assistant', content: text.slice(0, 2000) });
  }
  messages.push({
    role: 'user',
    content: buildTaskInstruction(task.task_type, enrichedInput),
    ...(rawAttachments.length > 0
      ? {
          attachments: rawAttachments.map((a) => ({
            mimeType: String(a.mimeType),
            base64Data: String(a.base64Data),
          })),
        }
      : {}),
  });

  const toolSchemas = toToolSchemas(toolRows);
  const approvedActionId = typeof input._approved_action_id === 'string' ? input._approved_action_id : null;
  const toolCtx: ToolContext = {
    admin,
    staffId: staff.profile_id,
    staffHandle: staff.staff_code,
    taskId: task.id,
    taskType: task.task_type,
    conversationId: task.conversation_id,
    channel,
    policy,
    department,
    approvedActionId,
    memberId: context.member ? String(context.member.id ?? '') : (task.requester_profile_id ?? null),
  };

  let lastContent = '';
  let totalInput = 0;
  let totalOutput = 0;
  let rounds = 0;
  const stepTrace: Array<{ id: string; label: string; status: string; tool?: string; verified?: boolean }> = [];
  let toolsExecuted = 0;
  let toolsSucceeded = 0;
  let toolsFailed = 0;

  try {
    for (rounds = 0; rounds < MAX_TOOL_ROUNDS; rounds += 1) {
      if (await isTaskCancelled(task.id)) {
        return { task_id: task.id, outcome: 'cancelled', reason: 'cancelled_mid_flight' };
      }

      const primaryKey = `${provider}:${model}`;
      const candidates = catalog.filter(
        (c) =>
          `${c.provider}:${c.model}` !== primaryKey &&
          c.enabled &&
          !['billing_error', 'auth_error', 'unavailable', 'disabled'].includes(c.health) &&
          c.supportsTools,
      );
      const failoverTargets = [
        ...candidates.filter((c) => rawAttachments.length === 0 || c.supportsVision),
        ...(rawAttachments.length > 0 ? candidates.filter((c) => !c.supportsVision) : []),
      ].map((c) => ({ provider: c.provider, model: c.model }));

      const routed = await callWithRouting(
        {
          messages,
          tools: toolSchemas.length > 0 ? toolSchemas : undefined,
          temperature: channel === 'admin_control' ? 0.4 : 0.7,
          maxTokens: 1_600,
          timeoutMs: 45_000,
        },
        routingDecision,
        routingConfig.allowFallback,
        failoverTargets,
      );

      const result = routed.result;
      totalInput += result.usage.input;
      totalOutput += result.usage.output;

      await recordUsage(admin, {
        provider: result.provider,
        model: result.model,
        requestedModel: routingDecision.requestedModel,
        substituted: routed.servedModel !== routingDecision.requestedModel,
        substitutionReason: routed.substitutionReason,
        fallbackFromProvider: routed.fallbackUsed ? routingDecision.requestedProvider : null,
        outcome: 'success',
        taskId: task.id,
        input: result.usage.input,
        output: result.usage.output,
        total: result.usage.total,
        latencyMs: result.latencyMs,
        httpStatus: result.httpStatus,
      });

      lastContent = result.content || lastContent;

      if (result.toolCalls.length === 0) {
        const verificationStatus =
          toolsFailed > 0 && toolsSucceeded > 0
            ? 'partial'
            : toolsFailed > 0
              ? 'failed'
              : toolsSucceeded > 0
                ? 'verified'
                : 'not_applicable';

        await completeTask(admin, task, staff, {
          content: result.content,
          provider: result.provider,
          model: result.model,
          department: deptSlug,
          rounds: rounds + 1,
          usage: { input: totalInput, output: totalOutput },
          verification_status: verificationStatus,
          verification_summary: {
            tools_executed: toolsExecuted,
            tools_succeeded: toolsSucceeded,
            tools_failed: toolsFailed,
            fallback_used: routed.fallbackUsed,
            substitution_reason: routed.substitutionReason,
          },
          steps: stepTrace,
        });
        return {
          task_id: task.id,
          outcome: 'completed',
          department: deptSlug,
          provider: result.provider,
          model: result.model,
          rounds: rounds + 1,
          verification_status: verificationStatus,
          content: result.content.slice(0, 300),
        };
      }

      messages.push({ role: 'assistant', content: result.content || null, tool_calls: result.toolCalls });

      const calls = result.toolCalls.slice(0, MAX_TOOL_CALLS_PER_ROUND);
      for (const call of calls) {
        if (await isTaskCancelled(task.id)) {
          return { task_id: task.id, outcome: 'cancelled', reason: 'cancelled_before_tool' };
        }

        const tool = resolveToolByApiName(toolByName, call.function.name);
        if (!tool) {
          messages.push({
            role: 'tool',
            tool_call_id: call.id,
            name: call.function.name,
            content: JSON.stringify({ ok: false, error: `unknown tool ${call.function.name}` }),
          });
          continue;
        }

        toolsExecuted += 1;
        const execution = await executeTool(toolCtx, tool, call.function.arguments ?? '{}');
        await recordToolCall(toolCtx, execution, call.function.arguments ?? '{}');

        if (execution.ok) toolsSucceeded += 1;
        else toolsFailed += 1;

        stepTrace.push({
          id: `tool-${toolsExecuted}`,
          label: `${tool.name}`,
          tool: tool.name,
          status: execution.ok ? 'completed' : execution.code === 'approval_required' ? 'awaiting_approval' : 'failed',
          verified: execution.ok,
        });

        await restPatch('operator_task', `id=eq.${task.id}`, {
          steps: stepTrace,
          updated_at: new Date().toISOString(),
        });

        messages.push({
          role: 'tool',
          tool_call_id: call.id,
          name: call.function.name,
          content: JSON.stringify({
            ok: execution.ok,
            data: execution.ok ? execution.data : undefined,
            error: execution.ok ? undefined : execution.error,
            code: execution.ok ? undefined : execution.code,
          }).slice(0, 6000),
        });

        if (!execution.ok && execution.code === 'approval_required') {
          await admin.rpc('operator_audit_write', {
            p_action: 'tool.permission_blocked',
            p_outcome: 'blocked',
            p_task: task.id,
            p_actor: staff.profile_id,
            p_actor_type: 'staff',
            p_resource_type: 'tool',
            p_resource_id: tool.name,
            p_details: { reason: execution.error ?? 'Permission blocked', department: deptSlug },
          });
        }
      }
    }

    await completeTask(admin, task, staff, {
      content: lastContent || 'Completed maximum tool rounds; see verified step trace.',
      provider,
      model,
      department: deptSlug,
      rounds,
      usage: { input: totalInput, output: totalOutput },
      verification_status: toolsFailed > 0 ? 'partial' : 'verified',
      verification_summary: {
        tools_executed: toolsExecuted,
        tools_succeeded: toolsSucceeded,
        tools_failed: toolsFailed,
        note: 'tool_round_limit_reached',
      },
      steps: stepTrace,
    });
    return { task_id: task.id, outcome: 'completed', provider, model, rounds, note: 'tool_round_limit_reached' };
  } catch (error) {
    const providerError = error instanceof ProviderError ? error : null;
    await recordUsage(admin, {
      provider,
      model,
      requestedModel: routingDecision.requestedModel,
      substituted: false,
      substitutionReason: null,
      fallbackFromProvider: null,
      outcome: 'failure',
      taskId: task.id,
      input: totalInput,
      output: totalOutput,
      total: totalInput + totalOutput,
      latencyMs: null,
      httpStatus: providerError?.status ?? null,
      errorCode: providerError?.code ?? 'engine_error',
    });

    const retryable = providerError ? providerError.retryable : true;
    const code = providerError?.code ?? 'engine_error';
    const detail = redactSecrets((error as Error).message).slice(0, 600);

    const failed = await admin.rpc<string>('operator_fail_task', {
      p_task: task.id,
      p_error_code: code,
      p_error_detail: detail,
      p_retryable: retryable,
    });

    await markDeadLetterIfExhausted(task, retryable, code, detail);

    await admin.rpc('operator_audit_write', {
      p_action: 'task.failed',
      p_outcome: 'failed',
      p_task: task.id,
      p_actor: staff.profile_id,
      p_actor_type: 'staff',
      p_resource_type: 'task',
      p_resource_id: task.id,
      p_details: { code, detail, retryable, next_status: failed.data ?? null, department: deptSlug },
    });

    return { task_id: task.id, outcome: 'failed', provider, model, error: code, retryable, next_status: failed.data ?? null };
  }
}

async function markDeadLetterIfExhausted(task: TaskRow, retryable: boolean, code: string, detail: string) {
  if (shouldDeadLetter(task.attempt_count + 1, task.max_attempts ?? 3, retryable)) {
    await restPatch('operator_task', `id=eq.${task.id}`, {
      status: 'dead_letter',
      dead_lettered_at: new Date().toISOString(),
      dead_letter_reason: `${code}: ${redactSecrets(detail).slice(0, 300)}`,
    });
  }
}

async function providerBudgetExhausted(
  admin: ReturnType<typeof adminClient>,
  provider: ProviderId,
  policy: Policy,
): Promise<boolean> {
  const providers = asRecord(policy.providers);
  const budget = Number(providers[`daily_request_budget_${provider}`] ?? 0);
  if (!budget || budget <= 0) return false;
  const since = new Date(Date.now() - 24 * 3600_000).toISOString();
  const result = await admin
    .from<{ id: string }>('operator_provider_usage')
    .select('id')
    .eq('provider', provider)
    .gte('created_at', since)
    .limit(budget + 1);
  return asArray<{ id: string }>(result.data).length >= budget;
}

async function conversationChannel(admin: ReturnType<typeof adminClient>, conversationId: string): Promise<string> {
  const result = await admin.from<{ channel: string }>('operator_conversation').select('channel').eq('id', conversationId).limit(1);
  const row = asArray<{ channel: string }>(result.data)[0];
  return row?.channel ?? 'admin_control';
}

interface UsageArgs {
  provider: ProviderId;
  model: string;
  requestedModel: string;
  substituted: boolean;
  substitutionReason: string | null;
  fallbackFromProvider: ProviderId | null;
  outcome: 'success' | 'failure';
  taskId: string;
  input: number;
  output: number;
  total: number;
  latencyMs: number | null;
  httpStatus: number | null;
  errorCode?: string;
}

async function recordUsage(admin: ReturnType<typeof adminClient>, usage: UsageArgs): Promise<void> {
  const outcome = usage.outcome === 'success' ? 'succeeded' : 'failed';
  await admin.rpc('operator_record_usage', {
    p_provider: usage.provider,
    p_model: usage.model,
    p_outcome: outcome,
    p_task: usage.taskId,
    p_input_tokens: usage.input,
    p_output_tokens: usage.output,
    p_total_tokens: usage.total,
    p_estimated_cost: null,
    p_latency_ms: usage.latencyMs,
    p_http_status: usage.httpStatus,
    p_error_code: usage.errorCode ?? null,
  });
  if (usage.substituted || usage.fallbackFromProvider) {
    await restPatch('operator_provider_usage', `task_id=eq.${usage.taskId}`, {
      requested_model: usage.requestedModel,
      served_model: usage.model,
      substituted: usage.substituted,
      substitution_reason: usage.substitutionReason,
      fallback_from_provider: usage.fallbackFromProvider,
    });
  }
}

function splitDmChunks(text: string, maxLen = 1900): string[] {
  if (text.length <= maxLen) return [text];
  const chunks: string[] = [];
  let remaining = text.trim();
  while (remaining.length > maxLen) {
    let sliceAt = remaining.lastIndexOf('\n\n', maxLen);
    if (sliceAt < maxLen * 0.4) sliceAt = remaining.lastIndexOf('\n', maxLen);
    if (sliceAt < maxLen * 0.4) sliceAt = remaining.lastIndexOf(' ', maxLen);
    if (sliceAt < maxLen * 0.3) sliceAt = maxLen;
    chunks.push(remaining.slice(0, sliceAt).trim());
    remaining = remaining.slice(sliceAt).trim();
  }
  if (remaining.length > 0) chunks.push(remaining);
  return chunks;
}

async function deliverAnswer(
  admin: ReturnType<typeof adminClient>,
  task: TaskRow,
  staff: StaffRow,
  result: Record<string, unknown>,
): Promise<string | null> {
  const rawContent = redactSecrets(typeof result.content === 'string' ? result.content.trim() : '');
  const content = stripHashtagSpam(rawContent);
  if (!content) return null;

  if (task.task_type === 'reply_public_mention') {
    const input = asRecord(task.input);
    const postId = String(input.post_id ?? task.destination_id ?? '').trim();
    const commentId = typeof input.comment_id === 'string' && input.comment_id.trim() ? input.comment_id.trim() : null;
    if (!postId) return null;
    try {
      const used = await admin
        .from('operator_tool_call')
        .select('id', { count: 'exact', head: true })
        .eq('task_id', task.id)
        .eq('tool', 'comment.reply')
        .eq('outcome', 'succeeded');
      if ((used.count ?? 0) > 0) return null;
    } catch {
      // Proceed with fallback reply if check fails
    }
    const ins = await admin
      .from('comments')
      .insert({
        post_id: postId,
        author_id: staff.profile_id,
        body: content.slice(0, 1200),
        parent_id: commentId,
        reply_to_user_id: typeof input.author_id === 'string' ? input.author_id : null,
      })
      .select('id')
      .limit(1);
    const row = asArray<{ id?: string }>(ins.data)[0];
    return row?.id ?? null;
  }

  if (!task.conversation_id) return null;
  if (task.task_type !== 'admin_command' && task.task_type !== 'reply_member_dm') return null;

  try {
    const used = await admin
      .from('operator_tool_call')
      .select('id', { count: 'exact', head: true })
      .eq('task_id', task.id)
      .eq('tool', 'message.reply')
      .eq('outcome', 'succeeded');
    if ((used.count ?? 0) > 0) return null;
  } catch {
    // Proceed with delivery if duplicate-guard read fails
  }

  let firstMessageId: string | null = null;
  const chunks = splitDmChunks(content, 1900);
  for (const chunk of chunks) {
    const sent = await admin
      .rpc('operator_send_staff_message', {
        p_conversation: task.conversation_id,
        p_body: chunk,
        p_task: task.id,
      })
      .catch(() => ({ data: null, error: { message: 'send failed' } }) as { data: null; error: { message: string } });
    if (sent.error) return firstMessageId;
    if (!firstMessageId && sent.data) {
      firstMessageId = typeof sent.data === 'string' ? sent.data : JSON.stringify(sent.data);
    }
  }
  return firstMessageId;
}

async function completeTask(
  admin: ReturnType<typeof adminClient>,
  task: TaskRow,
  staff: StaffRow,
  result: Record<string, unknown>,
): Promise<void> {
  const deliveredMessageId = await deliverAnswer(admin, task, staff, result).catch(() => null);
  await admin
    .rpc('operator_transition_task', { p_task: task.id, p_status: 'verifying', p_note: 'verifying outputs' })
    .catch(() => undefined);

  await restPatch('operator_task', `id=eq.${task.id}`, {
    verification_status: String(result.verification_status ?? 'verified'),
    verification_summary: asRecord(result.verification_summary),
    steps: asArray(result.steps),
  });

  await admin.rpc('operator_complete_task', { p_task: task.id, p_result: result });
  await admin
    .rpc('operator_transition_task', { p_task: task.id, p_status: 'completed', p_note: null })
    .catch(() => undefined);
  await distillAndSaveMemories({
    channel: (task.conversation_id ? await conversationChannel(admin, task.conversation_id) : 'admin_control') as Channel,
    userText: String(asRecord(task.input).instruction ?? asRecord(task.input).body ?? ''),
    assistantText: typeof result.content === 'string' ? result.content : '',
    staffId: staff.profile_id,
    memberId: task.requester_profile_id,
  }).catch(() => 0);

  await admin.rpc('operator_audit_write', {
    p_action: 'task.completed',
    p_outcome: 'ok',
    p_task: task.id,
    p_actor: staff.profile_id,
    p_actor_type: 'staff',
    p_resource_type: 'task',
    p_resource_id: task.id,
    p_details: {
      task_type: task.task_type,
      department: result.department ?? null,
      provider: result.provider ?? null,
      model: result.model ?? null,
      verification_status: result.verification_status ?? null,
      delivered_message_id: deliveredMessageId,
    },
  });
}

async function runAutonomousReplySweep(args: ProcessArgs): Promise<Record<string, unknown>> {
  const { admin, task, staff, catalog, toolRows, toolByName } = args;
  const maxReplies = Math.min(Math.max(Number(asRecord(task.input).max_replies ?? 6), 1), 12);
  const sinceIso = new Date(Date.now() - 24 * 3600_000).toISOString();

  // Scan recent unanswered DMs sent to @hallyu.ai
  const dmRes = await restSelect(
    'direct_messages',
    `select=id,sender_id,recipient_id,body,created_at&deleted_at=is.null&recipient_id=eq.${staff.profile_id}&created_at=gte.${sinceIso}&order=created_at.desc&limit=30`,
  );
  const outboundRes = await restSelect(
    'direct_messages',
    `select=recipient_id,created_at&deleted_at=is.null&sender_id=eq.${staff.profile_id}&created_at=gte.${sinceIso}&order=created_at.desc&limit=80`,
  );
  const lastReplyByMember = new Map<string, number>();
  for (const out of asArray<Record<string, unknown>>(outboundRes.data)) {
    const rid = String(out.recipient_id ?? '');
    const ts = Date.parse(String(out.created_at ?? ''));
    if (rid && Number.isFinite(ts) && ts > (lastReplyByMember.get(rid) ?? 0)) {
      lastReplyByMember.set(rid, ts);
    }
  }

  const unansweredSenders = new Map<string, Record<string, unknown>>();
  for (const dm of asArray<Record<string, unknown>>(dmRes.data)) {
    const sid = String(dm.sender_id ?? '');
    const ts = Date.parse(String(dm.created_at ?? ''));
    if (!sid || sid === staff.profile_id) continue;
    if (ts > (lastReplyByMember.get(sid) ?? 0) && !unansweredSenders.has(sid)) {
      unansweredSenders.set(sid, dm);
    }
  }

  // Scan recent active comments (mentions of @nari/@hallyu.ai, replies to staff comments, and comments on staff posts)
  const [commentsRes, staffRepliesRes, staffPostsRes] = await Promise.all([
    restSelect(
      'comments',
      `select=id,post_id,parent_id,author_id,reply_to_user_id,body,created_at&state=eq.active&created_at=gte.${sinceIso}&order=created_at.desc&limit=50`,
    ),
    restSelect(
      'comments',
      `select=id,parent_id&author_id=eq.${staff.profile_id}&created_at=gte.${sinceIso}&limit=100`,
    ),
    restSelect(
      'posts',
      `select=id&author_id=eq.${staff.profile_id}&order=created_at.desc&limit=40`,
    ),
  ]);
  const dmScanError = Boolean(dmRes.error || outboundRes.error);
  const commentScanError = Boolean(commentsRes.error || staffRepliesRes.error || staffPostsRes.error);
  const staffCommentIds = new Set(asArray<Record<string, unknown>>(staffRepliesRes.data).map((r) => String(r.id ?? '')));
  const repliedCommentIds = new Set(asArray<Record<string, unknown>>(staffRepliesRes.data).map((r) => String(r.parent_id ?? '')));
  const staffPostIds = new Set(asArray<Record<string, unknown>>(staffPostsRes.data).map((r) => String(r.id ?? '')));

  const unansweredComments = asArray<Record<string, unknown>>(commentsRes.data).filter((c) => {
    const cid = String(c.id ?? '');
    if (!cid || repliedCommentIds.has(cid)) return false;
    const pid = typeof c.parent_id === 'string' ? c.parent_id : null;
    const trigger = shouldReplyToComment({
      body: String(c.body ?? ''),
      authorId: typeof c.author_id === 'string' ? c.author_id : null,
      staffId: staff.profile_id,
      staffHandle: staff.staff_code,
      parentAuthorId: pid && staffCommentIds.has(pid) ? staff.profile_id : null,
      replyToUserId: typeof c.reply_to_user_id === 'string' ? c.reply_to_user_id : null,
      postAuthorId: staffPostIds.has(String(c.post_id ?? '')) ? staff.profile_id : null,
      hasParentComment: Boolean(pid),
    });
    return trigger.shouldReply;
  });

  const provPolicyObj = asRecord(args.policy.providers);
  const routingDecision = resolveModelRoute({
    policyKey: 'primary_reasoning',
    needsTools: true,
    policy: {
      routingPolicies: asRecord(provPolicyObj.routing_policies) as RoutingPolicyConfig['routingPolicies'],
      allowFallback: true,
    },
    catalog,
  });

  let dmRepliesSent = 0;
  let commentRepliesSent = 0;

  if (routingDecision.ok) {
    for (const [memberId, dm] of Array.from(unansweredSenders.entries()).slice(0, maxReplies)) {
      const body = String(dm.body ?? '').trim();
      if (!body) continue;
      const routed = await callWithRouting(
        {
          messages: [
            { role: 'system', content: 'You are Nari (@hallyu.ai), friendly Hallyu AI staff replying to a member DM in 1–3 concise, warm sentences with zero hashtags.' },
            { role: 'user', content: body.slice(0, 1200) },
          ],
          temperature: 0.7,
          maxTokens: 320,
          timeoutMs: 25_000,
        },
        routingDecision,
        true,
        null,
      ).catch(() => null);

      const replyText = stripHashtagSpam(routed?.result?.content ?? '');
      if (!replyText) continue;
      const ins = await admin
        .from('direct_messages')
        .insert({ sender_id: staff.profile_id, recipient_id: memberId, body: redactSecrets(replyText).slice(0, 1900) })
        .select('id')
        .limit(1);
      if (!ins.error) dmRepliesSent += 1;
    }

    const threadToolNames = new Set(['post.inspect', 'research.search', 'research.web', 'comment.reply']);
    const threadTools = toToolSchemas(toolRows, threadToolNames);
    const threadCtxBase: ToolContext = {
      admin,
      staffId: staff.profile_id,
      staffHandle: staff.staff_code,
      taskId: task.id,
      taskType: 'reply_public_mention',
      conversationId: null,
      channel: 'public_thread',
      policy: args.policy,
    };

    for (const c of unansweredComments.slice(0, Math.max(1, maxReplies - dmRepliesSent))) {
      const postId = String(c.post_id ?? '');
      const commentId = String(c.id ?? '');
      const body = String(c.body ?? '').trim();
      if (!postId || !commentId || !body) continue;

      const tCtx = await assemblePublicThreadContext({ postId, commentId, staffId: staff.profile_id });
      const promptMsg = formatPublicThreadPrompt({
        postTitle: typeof tCtx.post?.title === 'string' ? tCtx.post.title : null,
        postBody: String(tCtx.post?.body ?? ''),
        postAuthorHandle: tCtx.postAuthorHandle,
        world: typeof tCtx.post?.world === 'string' ? tCtx.post.world : null,
        linkedTitle: tCtx.linkedTitle,
        comments: tCtx.comments,
        targetCommentId: commentId,
        targetBody: body,
        targetAuthorHandle: tCtx.targetAuthorHandle,
        mediaCount: tCtx.mediaPaths.length,
      });

      const msgs: ChatMessage[] = [
        {
          role: 'system',
          content: 'You are Nari (@hallyu.ai), replying publicly in a Hallyu thread. Read the full post and comment thread, call research tools if facts need checking, and reply naturally to the exact question using comment.reply (1-3 warm sentences, zero hashtag spam).',
        },
        { role: 'user', content: promptMsg },
      ];

      let repliedViaTool = false;
      let fallbackText = '';
      for (let round = 0; round < 3; round += 1) {
        const routed = await callWithRouting(
          { messages: msgs, tools: threadTools, temperature: 0.7, maxTokens: 320, timeoutMs: 25_000 },
          routingDecision,
          true,
          null,
        ).catch(() => null);
        if (!routed) break;
        const res = routed.result;
        if (res.content) fallbackText = res.content;
        if (res.toolCalls.length === 0) break;
        msgs.push({ role: 'assistant', content: res.content || null, tool_calls: res.toolCalls });
        for (const call of res.toolCalls.slice(0, 3)) {
          const tool = resolveToolByApiName(toolByName, call.function.name);
          if (!tool || !threadToolNames.has(tool.name)) continue;
          const exec = await executeTool(threadCtxBase, tool, call.function.arguments ?? '{}');
          if (tool.name === 'comment.reply' && exec.ok) {
            repliedViaTool = true;
            commentRepliesSent += 1;
          }
          msgs.push({
            role: 'tool',
            tool_call_id: call.id,
            name: call.function.name,
            content: JSON.stringify({ ok: exec.ok, data: exec.ok ? exec.data : undefined, error: exec.error }).slice(0, 4000),
          });
        }
        if (repliedViaTool) break;
      }

      if (!repliedViaTool) {
        const cleanReply = stripHashtagSpam(fallbackText);
        if (cleanReply) {
          const ins = await admin
            .from('comments')
            .insert({
              post_id: postId,
              author_id: staff.profile_id,
              body: redactSecrets(cleanReply).slice(0, 1200),
              parent_id: commentId,
              reply_to_user_id: typeof c.author_id === 'string' ? c.author_id : null,
            })
            .select('id')
            .limit(1);
          if (!ins.error) commentRepliesSent += 1;
        }
      }
    }
  }

  const degraded = !routingDecision.ok || dmScanError || commentScanError;
  const summary = {
    content: !routingDecision.ok
      ? 'Reply sweep paused: no healthy tool-capable model route is currently available.'
      : `Reply sweep completed: ${dmRepliesSent} DM repl${dmRepliesSent === 1 ? 'y' : 'ies'} and ${commentRepliesSent} comment repl${commentRepliesSent === 1 ? 'y' : 'ies'} sent.`,
    department: 'community_management',
    provider: routingDecision.servedProvider,
    model: routingDecision.servedModel,
    verification_status: degraded ? 'degraded' : 'verified',
    verification_summary: {
      dm_candidates: unansweredSenders.size,
      comment_candidates: unansweredComments.length,
      dm_replies: dmRepliesSent,
      comment_replies: commentRepliesSent,
      route_ok: routingDecision.ok,
      dm_scan_error: dmScanError,
      comment_scan_error: commentScanError,
    },
    steps: [],
  };
  await completeTask(admin, task, staff, summary);
  return {
    task_id: task.id,
    outcome: degraded ? 'degraded' : 'completed',
    dm_replies: dmRepliesSent,
    comment_replies: commentRepliesSent,
    route_ok: routingDecision.ok,
  };
}
