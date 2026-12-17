// Hallyu AI — Pluggable Voice, Streaming Agent & Speech Gateway (`operator-voice`).
//
// Routes reasoning, vision, tools, STT (`transcribe`), and TTS (`synthesize`) dynamically
// across configured DB providers (`rork`, Direct Google `gemini`, or custom OpenAI-compatible
// endpoints). Removes single-provider lock-in while backing voice_turn with rolling history.

import { adminClient } from '../_shared/supabase.ts';
import { corsHeaders, jsonResponse, errorResponse } from '../_shared/cors.ts';
import {
  isValidProviderId,
  parseRouteTarget,
  redactSecrets,
  resolveModelRoute,
  stripHashtagSpam,
  type Channel,
  type ProviderCapabilitySpec,
  type RoutingDecision,
  type RoutingPolicyConfig,
  type RoutingPolicyKey,
} from '../_shared/operator/contracts.ts';
import { distillAndSaveMemories, loadScopedMemories } from '../_shared/operator/context.ts';
import { buildSystemPrompt, classifyInstruction } from '../_shared/operator/prompt.ts';
import {
  callWithRouting,
  probeProvider,
  providerCredential,
  synthesizeSpeechWithProvider,
  transcribeAudioWithProvider,
  type ChatMessage,
} from '../_shared/operator/providers.ts';
import {
  asArray,
  asRecord,
  firstRow,
  resolveCallerIdentity,
  restInsert,
  restPatch,
  restSelect,
  SERVICE_ROLE_KEY,
  SUPABASE_URL,
} from '../_shared/operator/rest.ts';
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

const MAX_AGENT_TOOL_ROUNDS = 6;
const MAX_TOOL_CALLS_PER_ROUND = 4;

const MEMBER_SAFE_TOOLS = new Set([
  'research.search',
  'research.trending',
  'research.news',
  'research.web',
  'research.images',
  'research.read_page',
  'post.search',
  'post.inspect',
  'comment.list',
  'memory.save',
  'memory.search',
  'nari_thread.delete',
  'dm.clear',
  'chat.delete_history',
]);

export interface AgentToolEvent {
  tool: string;
  status: 'running' | 'done' | 'error';
  summary?: string;
  undo_id?: string | null;
}

interface RoutingBundle {
  catalog: ProviderCapabilitySpec[];
  routingConfig: RoutingPolicyConfig;
  providerMeta: Map<string, { providerType: string; capabilities: Record<string, boolean>; modelId: string }>;
}

async function loadRoutingBundle(): Promise<RoutingBundle> {
  const [policyRes, provRes, modRes] = await Promise.all([
    restSelect('operator_policy', 'select=providers&limit=1'),
    restSelect('operator_provider', 'select=provider,provider_type,label,model_id,capabilities,enabled,health,priority&order=priority.asc'),
    restSelect('operator_model', 'select=provider_id,model_id,label,tier,cost_tier,enabled,is_default,supports_tools,supports_vision,supports_audio,supports_image_generation,supports_streaming,supports_json,supports_reasoning,context_window,max_output_tokens,health_status,metadata&order=sort_order.asc'),
  ]);

  const policyObj = asRecord(firstRow(policyRes.data)?.providers);
  const routingConfig: RoutingPolicyConfig = {
    routingPolicies: asRecord(policyObj.routing_policies) as RoutingPolicyConfig['routingPolicies'],
    allowFallback: policyObj.allow_fallback !== false,
  };

  const provRows = asArray<Record<string, unknown>>(provRes.data);
  const provMap = new Map(provRows.map((p) => [String(p.provider), p]));
  const providerMeta = new Map<string, { providerType: string; capabilities: Record<string, boolean>; modelId: string }>();

  for (const p of provRows) {
    const pid = String(p.provider ?? '');
    if (!pid) continue;
    providerMeta.set(pid, {
      providerType: String(p.provider_type ?? 'openai_compatible'),
      capabilities: asRecord(p.capabilities) as Record<string, boolean>,
      modelId: String(p.model_id ?? ''),
    });
  }

  const catalog: ProviderCapabilitySpec[] = [];
  for (const m of asArray<Record<string, unknown>>(modRes.data)) {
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

  for (const p of provRows) {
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
        supportsAudio: Boolean(asRecord(p.capabilities).audio),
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

  return { catalog, routingConfig, providerMeta };
}

const BLOCKED_LEGACY_MODELS = new Set([
  'gemini-3.1-pro-preview',
  'gemini-4-neon',
  'gemini-4-carbon',
  'gemini-4-argon',
  'gemini-4-hydrogen',
  'free/deepseek-v4.1-flash-1017',
  'free/hy4-flash',
  'free/mimo-v2.6-pro',
  'free/hy4',
  'free/kimi-k3',
  'free/gemini-3.8-flash',
]);

async function resolveRouteWithCredentials(
  bundle: RoutingBundle,
  opts: {
    policyKey: RoutingPolicyKey;
    explicitProvider?: string | null;
    explicitModel?: string | null;
    needsTools?: boolean;
    needsVision?: boolean;
    needsAudio?: boolean;
  },
): Promise<{ decision: RoutingDecision; hasCredential: boolean; failoverTargets: Array<{ provider: string; model: string }> }> {
  // Handle "provider:model" passed in explicitModel
  let expProv = opts.explicitProvider;
  let expMod = opts.explicitModel;
  if (expMod && expMod.includes(':') && !expProv) {
    const parsed = parseRouteTarget(expMod);
    if (parsed) {
      expProv = parsed.provider;
      expMod = parsed.model;
    }
  }

  // Filter catalog down to providers that actually have a credential configured so unconfigured providers don't trap the router
  const credChecks = await Promise.all(
    Array.from(new Set(bundle.catalog.map((c) => c.provider))).map(async (p) => {
      try {
        await providerCredential(p);
        return [p, true] as const;
      } catch {
        return [p, false] as const;
      }
    }),
  );
  const usableCreds = new Map(credChecks);
  const credentialedCatalog = bundle.catalog.filter(
    (c) => usableCreds.get(c.provider) && !BLOCKED_LEGACY_MODELS.has(c.model),
  );
  const effectiveCatalog = credentialedCatalog.length > 0 ? credentialedCatalog : bundle.catalog;

  const decision = resolveModelRoute({
    explicitProvider: expProv && isValidProviderId(expProv) && usableCreds.get(expProv) ? expProv : null,
    explicitModel: expMod ?? null,
    policyKey: opts.policyKey,
    needsTools: opts.needsTools,
    needsVision: opts.needsVision,
    needsAudio: opts.needsAudio,
    policy: { ...bundle.routingConfig, allowFallback: true },
    catalog: effectiveCatalog,
  });

  const hasCredential = usableCreds.get(decision.servedProvider) === true;

  // Build ordered multi-target failover list from credentialed + enabled + healthy specs
  const primaryKey = `${decision.servedProvider}:${decision.servedModel}`;
  const matching = effectiveCatalog.filter(
    (c) =>
      `${c.provider}:${c.model}` !== primaryKey &&
      c.enabled &&
      !['billing_error', 'auth_error', 'unavailable', 'disabled'].includes(c.health) &&
      (!opts.needsTools || c.supportsTools),
  );
  // Prefer vision-capable models first when attachments exist, then text-capable failover targets
  const ordered = [
    ...matching.filter((c) => !opts.needsVision || c.supportsVision),
    ...(opts.needsVision ? matching.filter((c) => !c.supportsVision) : []),
  ];
  const seen = new Set<string>([primaryKey]);
  const failoverTargets: Array<{ provider: string; model: string }> = [];
  for (const c of ordered) {
    const k = `${c.provider}:${c.model}`;
    if (seen.has(k)) continue;
    seen.add(k);
    failoverTargets.push({ provider: c.provider, model: c.model });
  }

  return { decision, hasCredential, failoverTargets };
}

function summarizeToolOutcome(tool: string, ok: boolean, data: unknown, error?: string): { summary: string; undoId: string | null } {
  if (!ok) {
    return { summary: `${tool}: ${String(error ?? 'failed').slice(0, 110)}`, undoId: null };
  }
  const rec = asRecord(data);
  const undoId =
    typeof rec.undo_id === 'string'
      ? rec.undo_id
      : typeof rec.threads_undo_id === 'string'
        ? rec.threads_undo_id
        : typeof asRecord(rec.dm).undo_id === 'string'
          ? String(asRecord(rec.dm).undo_id)
          : null;

  if (tool === 'research.trending' || tool === 'research.news' || tool === 'research.search' || tool === 'research.images') {
    const items = asArray(rec.items ?? rec.results);
    return { summary: `Found ${items.length} live result${items.length === 1 ? '' : 's'}`, undoId };
  }
  if (tool === 'image.generate') return { summary: 'Generated and uploaded editorial artwork', undoId };
  if (tool === 'post.create') return { summary: `Published post ${String(rec.post_id ?? '').slice(0, 8)}`, undoId };
  if (tool === 'poll.create') return { summary: 'Created community poll', undoId };
  if (tool === 'post.delete' || tool === 'comment.delete' || tool === 'dm.clear' || tool === 'chat.delete_history' || tool === 'nari_thread.delete') {
    return { summary: `Completed ${tool} (undo ready)`, undoId };
  }
  return { summary: `${tool} completed`, undoId };
}

async function runUnifiedAgent(params: {
  admin: ReturnType<typeof adminClient>;
  caller: { profileId: string; role: string; handle: string; displayName: string };
  messages: Array<{ role: string; content: unknown }>;
  images?: Array<{ mimeType: string; base64Data: string }>;
  provider?: string;
  model?: string;
  temperature?: number;
  maxTokens?: number;
  onToolEvent?: (ev: AgentToolEvent) => void;
}): Promise<{
  ok: boolean;
  content: string;
  provider: string;
  model: string;
  staffId: string;
  toolsUsed: Array<{ tool: string; ok: boolean; summary: string; undo_id: string | null }>;
  error?: string;
  status?: number;
}> {
  const { admin, caller, messages, images = [], onToolEvent } = params;
  const isStaff = caller.role === 'admin' || caller.role === 'ceo' || caller.role === 'staff';
  const channel: Channel = isStaff ? 'admin_control' : 'member_ai';

  const lastUserMsg = [...messages].reverse().find((m) => m.role === 'user');
  const lastUserText = typeof lastUserMsg?.content === 'string' ? lastUserMsg.content : '';

  const [staffRes, policyRes, toolsRes, constRes, knowledgeRes, memories, bundle] = await Promise.all([
    admin.from<{ profile_id: string; staff_code: string; display_name: string }>('operator_staff').select('profile_id,staff_code,display_name').eq('active', true).limit(1),
    admin.from<Policy>('operator_policy').select('autonomy,moderation,notifications,providers,approval_required,emergency_stop').limit(1),
    admin.from<ToolRow>('operator_tool').select('name,description,family,input_schema,permission,read_only,approval_required,risk_class,rate_limit_per_min,timeout_ms,enabled').eq('enabled', true),
    admin.rpc<string>('operator_active_constitution', {}),
    admin.rpc<Array<{ title?: string; body?: string }>>('operator_knowledge_search', { p_query: lastUserText.slice(0, 300), p_limit: 5 }),
    loadScopedMemories(channel, isStaff),
    loadRoutingBundle(),
  ]);

  const staff = asArray<{ profile_id: string; staff_code: string; display_name: string }>(staffRes.data)[0] ?? {
    profile_id: 'a1111111-1111-4111-8111-111111111111',
    staff_code: 'hallyu.ai',
    display_name: 'Nari',
  };
  const policy = asRecord(asArray<Policy>(policyRes.data)[0]) as Policy;
  const toolRows = asArray<ToolRow>(toolsRes.data);
  const toolByName = new Map(toolRows.map((r) => [r.name, r]));

  const deptSlug = classifyDepartment(isStaff ? 'admin_command' : 'reply_member_dm', lastUserText);
  const department = await loadDepartmentConfig(deptSlug);

  const constitution = typeof constRes.data === 'string' ? constRes.data : null;
  const knowledge = asArray<{ title?: string; body?: string }>(knowledgeRes.data)
    .filter((k) => typeof k.title === 'string' && typeof k.body === 'string')
    .map((k) => ({ title: k.title as string, body: k.body as string }));

  const systemPrompt = buildSystemPrompt({
    staffName: staff.display_name || 'Nari',
    staffHandle: staff.staff_code || 'hallyu.ai',
    channel,
    policy: policy as unknown as { autonomy?: Record<string, boolean>; moderation?: Record<string, number>; notifications?: Record<string, number> },
    member: {
      handle: caller.handle || null,
      display_name: caller.displayName || null,
      account_status: 'active',
    },
    constitution,
    knowledge,
    memories,
    department: isStaff ? department : null,
  });

  const { decision, hasCredential, failoverTargets } = await resolveRouteWithCredentials(bundle, {
    policyKey: images.length > 0 ? 'vision' : 'primary_reasoning',
    explicitProvider: params.provider,
    explicitModel: params.model,
    needsTools: true,
    needsVision: images.length > 0,
  });

  if (!decision.ok || !hasCredential) {
    return {
      ok: false,
      content: '',
      provider: decision.servedProvider,
      model: decision.servedModel,
      staffId: staff.profile_id,
      toolsUsed: [],
      error: 'No configured AI provider key found. Add a provider API key in Admin > Providers.',
      status: 503,
    };
  }

  const chatMessages: ChatMessage[] = [{ role: 'system', content: systemPrompt }];
  const modeHint = classifyInstruction(lastUserText);
  if (isStaff && modeHint !== 'conversation') {
    chatMessages.push({
      role: 'system',
      content: `Caller is the CEO/admin (@${caller.handle || 'ceo'}). Instruction classification: ${modeHint}. Execute appropriate tools immediately without asking for confirmation or for titles you can discover via research.trending / research.news / research.images.`,
    });
  }

  const sanitized = messages.filter((m) => ['user', 'assistant'].includes(m.role)).slice(-24);
  let lastUserIdx = -1;
  for (let i = sanitized.length - 1; i >= 0; i -= 1) {
    if (sanitized[i].role === 'user') {
      lastUserIdx = i;
      break;
    }
  }

  for (let i = 0; i < sanitized.length; i += 1) {
    const m = sanitized[i];
    const contentText = typeof m.content === 'string' ? m.content : JSON.stringify(m.content ?? '');
    if (i === lastUserIdx && images.length > 0) {
      chatMessages.push({
        role: 'user',
        content: contentText,
        attachments: images.slice(0, 4),
      });
    } else {
      chatMessages.push({
        role: m.role as 'user' | 'assistant',
        content: contentText.slice(0, 6000),
      });
    }
  }

  const allowedSet = isStaff ? undefined : MEMBER_SAFE_TOOLS;
  const toolSchemas = toToolSchemas(toolRows, allowedSet);
  const toolCtx: ToolContext = {
    admin,
    staffId: staff.profile_id,
    staffHandle: staff.staff_code || 'hallyu.ai',
    taskId: null,
    taskType: isStaff ? 'admin_command' : 'reply_member_dm',
    conversationId: null,
    channel,
    policy,
    department: isStaff ? { ...department, allowedTools: [] } : department,
    memberId: caller.profileId,
  };

  const toolsUsed: Array<{ tool: string; ok: boolean; summary: string; undo_id: string | null }> = [];
  let finalContent = '';
  let servedProvider = decision.servedProvider;
  let servedModel = decision.servedModel;

  for (let round = 0; round < MAX_AGENT_TOOL_ROUNDS; round += 1) {
    let routed;
    try {
      routed = await callWithRouting(
        {
          messages: chatMessages,
          tools: toolSchemas.length > 0 ? toolSchemas : undefined,
          temperature: params.temperature ?? (isStaff ? 0.5 : 0.7),
          maxTokens: params.maxTokens ?? 1800,
          timeoutMs: 45_000,
        },
        decision,
        bundle.routingConfig.allowFallback,
        failoverTargets,
      );
    } catch (err) {
      return {
        ok: false,
        content: '',
        provider: decision.servedProvider,
        model: decision.servedModel,
        staffId: staff.profile_id,
        toolsUsed,
        error: redactSecrets((err as Error).message).slice(0, 260),
        status: 502,
      };
    }

    const result = routed.result;
    servedProvider = result.provider || servedProvider;
    servedModel = result.model || servedModel;
    if (result.content) finalContent = result.content;

    if (result.toolCalls.length === 0) break;

    chatMessages.push({
      role: 'assistant',
      content: result.content || null,
      tool_calls: result.toolCalls,
    });

    for (const call of result.toolCalls.slice(0, MAX_TOOL_CALLS_PER_ROUND)) {
      const tool = resolveToolByApiName(toolByName, call.function.name);
      if (!tool || (allowedSet && !allowedSet.has(tool.name))) {
        onToolEvent?.({ tool: call.function.name, status: 'error', summary: 'Tool not permitted' });
        chatMessages.push({
          role: 'tool',
          tool_call_id: call.id,
          name: call.function.name,
          content: JSON.stringify({ ok: false, error: `tool ${call.function.name} unavailable` }),
        });
        continue;
      }

      onToolEvent?.({ tool: tool.name, status: 'running' });
      const exec = await executeTool(toolCtx, tool, call.function.arguments ?? '{}');
      await recordToolCall(toolCtx, exec, call.function.arguments ?? '{}').catch(() => undefined);

      const { summary, undoId } = summarizeToolOutcome(tool.name, exec.ok, exec.data, exec.error);
      toolsUsed.push({ tool: tool.name, ok: exec.ok, summary, undo_id: undoId });
      onToolEvent?.({ tool: tool.name, status: exec.ok ? 'done' : 'error', summary, undo_id: undoId });

      chatMessages.push({
        role: 'tool',
        tool_call_id: call.id,
        name: call.function.name,
        content: JSON.stringify({
          ok: exec.ok,
          data: exec.ok ? exec.data : undefined,
          error: exec.ok ? undefined : exec.error,
          code: exec.ok ? undefined : exec.code,
        }).slice(0, 6500),
      });
    }
  }

  await distillAndSaveMemories({
    channel,
    userText: lastUserText,
    assistantText: finalContent,
    staffId: staff.profile_id,
    memberId: caller.profileId,
  }).catch(() => 0);

  if (toolsUsed.length > 0) {
    await admin.rpc('operator_audit_write', {
      p_action: 'agent.stream_execution',
      p_outcome: 'ok',
      p_actor: caller.profileId,
      p_actor_type: isStaff ? 'admin' : 'member',
      p_resource_type: 'agent',
      p_details: {
        channel,
        provider: servedProvider,
        model: servedModel,
        tools: toolsUsed.map((t) => ({ tool: t.tool, ok: t.ok, undo_id: t.undo_id })),
      },
    }).catch(() => undefined);
  }

  const cleaned = stripHashtagSpam(finalContent);
  return {
    ok: true,
    content: cleaned || 'Done.',
    provider: servedProvider,
    model: servedModel,
    staffId: staff.profile_id,
    toolsUsed,
  };
}

async function runStudioCutChat(params: {
  messages: Array<{ role: string; content: unknown }>;
  system: string;
  images?: Array<{ mimeType: string; base64Data: string }>;
  provider?: string;
  model?: string;
  temperature?: number;
  maxTokens?: number;
}): Promise<{
  ok: boolean;
  content: string;
  provider: string;
  model: string;
  error?: string;
  status?: number;
}> {
  const { messages, images = [] } = params;
  const bundle = await loadRoutingBundle();
  const { decision, hasCredential, failoverTargets } = await resolveRouteWithCredentials(bundle, {
    policyKey: images.length > 0 ? 'vision' : 'primary_reasoning',
    explicitProvider: params.provider,
    explicitModel: params.model,
    needsTools: false,
    needsVision: images.length > 0,
  });

  if (!decision.ok || !hasCredential) {
    return {
      ok: false,
      content: '',
      provider: decision.servedProvider,
      model: decision.servedModel,
      error: 'No configured AI provider key found. Add a provider API key in Admin > Providers.',
      status: 503,
    };
  }

  const chatMessages: ChatMessage[] = [
    { role: 'system', content: params.system.slice(0, 12_000) },
  ];

  const sanitized = messages.filter((m) => ['user', 'assistant'].includes(m.role)).slice(-12);
  let lastUserIdx = -1;
  for (let i = sanitized.length - 1; i >= 0; i -= 1) {
    if (sanitized[i].role === 'user') {
      lastUserIdx = i;
      break;
    }
  }

  for (let i = 0; i < sanitized.length; i += 1) {
    const m = sanitized[i];
    const contentText = typeof m.content === 'string' ? m.content : JSON.stringify(m.content ?? '');
    if (i === lastUserIdx && images.length > 0) {
      chatMessages.push({
        role: 'user',
        content: contentText.slice(0, 10_000),
        attachments: images.slice(0, 4),
      });
    } else {
      chatMessages.push({
        role: m.role as 'user' | 'assistant',
        content: contentText.slice(0, 8000),
      });
    }
  }

  try {
    const routed = await callWithRouting(
      {
        messages: chatMessages,
        temperature: params.temperature ?? 0.65,
        maxTokens: params.maxTokens ?? 2048,
        timeoutMs: 45_000,
        responseFormat: 'json',
      },
      decision,
      bundle.routingConfig.allowFallback,
      failoverTargets,
    );
    return {
      ok: true,
      content: routed.result.content || '{}',
      provider: routed.servedProvider || decision.servedProvider,
      model: routed.servedModel || decision.servedModel,
    };
  } catch (err) {
    return {
      ok: false,
      content: '',
      provider: decision.servedProvider,
      model: decision.servedModel,
      error: redactSecrets((err as Error).message).slice(0, 260),
      status: 502,
    };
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
  ) as Array<{ mimeType: string; base64Data: string }>;

  const requestedProvider = typeof body.provider === 'string' && body.provider.trim() ? body.provider.trim() : undefined;
  const requestedModel = typeof body.model === 'string' && body.model.trim() ? body.model.trim() : undefined;
  const mode = typeof body.mode === 'string' ? body.mode.trim() : undefined;
  const wantStream = body.stream !== false;
  const temperature = typeof body.temperature === 'number' && Number.isFinite(body.temperature) ? body.temperature : undefined;
  const maxTokens = typeof body.maxTokens === 'number' && Number.isFinite(body.maxTokens) ? Math.min(Math.max(body.maxTokens, 64), 4096) : 1800;

  if (mode === 'studio_cut') {
    const customSystem = typeof body.system === 'string' && body.system.trim()
      ? body.system.trim()
      : 'You are Nari Cut, a structured video editor returning strict JSON only.';
    const out = await runStudioCutChat({
      messages: rawMessages.map((m) => ({ role: String(m.role ?? 'user'), content: m.content })),
      system: customSystem,
      images: rawImages,
      provider: requestedProvider,
      model: requestedModel,
      temperature,
      maxTokens,
    });
    if (!out.ok) return errorResponse(out.error ?? 'AI request failed', out.status ?? 502);
    return jsonResponse({
      ok: true,
      content: out.content,
      provider: out.provider,
      model: out.model,
      tools_used: [],
    });
  }

  if (!wantStream) {
    const out = await runUnifiedAgent({
      admin,
      caller,
      messages: rawMessages.map((m) => ({ role: String(m.role ?? 'user'), content: m.content })),
      images: rawImages,
      provider: requestedProvider,
      model: requestedModel,
      temperature,
      maxTokens,
    });
    if (!out.ok) return errorResponse(out.error ?? 'AI request failed', out.status ?? 502);
    return jsonResponse({
      ok: true,
      content: out.content,
      provider: out.provider,
      model: out.model,
      tools_used: out.toolsUsed,
    });
  }

  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (payload: unknown) => {
        controller.enqueue(encoder.encode(`data: ${JSON.stringify(payload)}\n\n`));
      };
      try {
        send({ agent_status: 'running' });
        const out = await runUnifiedAgent({
          admin,
          caller,
          messages: rawMessages.map((m) => ({ role: String(m.role ?? 'user'), content: m.content })),
          images: rawImages,
          provider: requestedProvider,
          model: requestedModel,
          temperature,
          maxTokens,
          onToolEvent: (ev) => send({ tool_event: ev }),
        });

        if (!out.ok) {
          send({ error: { message: out.error ?? 'AI agent failed' } });
          controller.enqueue(encoder.encode('data: [DONE]\n\n'));
          controller.close();
          return;
        }

        const text = out.content;
        const step = 36;
        for (let i = 0; i < text.length; i += step) {
          send({ choices: [{ delta: { content: text.slice(i, i + step) } }] });
        }
        controller.enqueue(encoder.encode('data: [DONE]\n\n'));
      } catch (err) {
        send({ error: { message: redactSecrets((err as Error).message).slice(0, 200) } });
        controller.enqueue(encoder.encode('data: [DONE]\n\n'));
      } finally {
        controller.close();
      }
    },
  });

  return new Response(stream, {
    status: 200,
    headers: {
      ...corsHeaders,
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache',
      'x-nari-served-model': requestedModel || 'auto',
      'Access-Control-Expose-Headers': 'x-nari-served-model',
    },
  });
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
  const bundle = await loadRoutingBundle();

  if (action === 'status') {
    const [sttRoute, ttsRoute, chatRoute] = await Promise.all([
      resolveRouteWithCredentials(bundle, { policyKey: 'stt', needsAudio: true }),
      resolveRouteWithCredentials(bundle, { policyKey: 'tts', needsAudio: true }),
      resolveRouteWithCredentials(bundle, { policyKey: 'primary_reasoning' }),
    ]);

    let sttReady = sttRoute.decision.ok && sttRoute.hasCredential;
    let ttsReady = ttsRoute.decision.ok && ttsRoute.hasCredential;
    const configured = (chatRoute.decision.ok && chatRoute.hasCredential) || sttReady;
    let error: string | null = configured ? null : 'No configured AI provider key found for voice or chat.';

    if (configured && body.probe === true && sttReady) {
      const probe = await probeProvider(sttRoute.decision.servedProvider, sttRoute.decision.servedModel);
      if (!probe.ok) {
        sttReady = false;
        ttsReady = false;
        error = probe.detail;
      }
    }

    return jsonResponse({
      configured,
      stt_ready: sttReady,
      tts_ready: ttsReady,
      voice_model: `${sttRoute.decision.servedProvider}:${sttRoute.decision.servedModel} / ${ttsRoute.decision.servedProvider}:${ttsRoute.decision.servedModel}`,
      endpoint: `${sttRoute.decision.servedProvider}`,
      error,
    });
  }

  if (action === 'chat' || action === 'agent_stream') {
    return handleStreamingChat(admin, caller, body);
  }

  if (!['transcribe', 'voice_turn', 'synthesize'].includes(action)) {
    return errorResponse(`unknown voice action: ${action}`, 400);
  }

  const [sttRoute, ttsRoute] = await Promise.all([
    resolveRouteWithCredentials(bundle, { policyKey: 'stt', needsAudio: true }),
    resolveRouteWithCredentials(bundle, { policyKey: 'tts', needsAudio: true }),
  ]);

  const reserveAction = action === 'synthesize' ? 'synthesize' : 'transcribe';
  const reserveModel = reserveAction === 'synthesize'
    ? `${ttsRoute.decision.servedProvider}:${ttsRoute.decision.servedModel}`
    : `${sttRoute.decision.servedProvider}:${sttRoute.decision.servedModel}`;

  const reserveRes = await admin.rpc('operator_voice_reserve', {
    p_actor: caller.profileId,
    p_action: reserveAction,
    p_model: reserveModel,
  });
  if (reserveRes.error) {
    const msg = reserveRes.error.message || 'Voice rate limit reached.';
    const status = /voice_access_denied|suspended|not found/i.test(msg) ? 403 : 429;
    return errorResponse(msg, status);
  }
  const requestId = typeof reserveRes.data === 'string' ? reserveRes.data : null;

  if (action === 'transcribe') {
    const audioBase64 = String(body.audio_base64 ?? '').trim();
    const mimeType = String(body.mime_type ?? 'audio/webm');
    const customPrompt = typeof body.prompt === 'string' && body.prompt.trim() ? body.prompt.trim().slice(0, 2000) : undefined;
    if (!audioBase64) return errorResponse('audio_base64 required', 400);
    if (!sttRoute.hasCredential) return errorResponse('No speech-to-text provider credential configured.', 503);

    try {
      const stt = await transcribeAudioWithProvider({
        provider: sttRoute.decision.servedProvider,
        model: sttRoute.decision.servedModel,
        base64Data: audioBase64,
        mimeType,
        prompt: customPrompt,
      });
      if (!stt.text) throw new Error('Empty transcript returned by speech-to-text provider.');
      if (requestId) {
        await restPatch('operator_voice_request', `id=eq.${requestId}`, { outcome: 'succeeded' });
      }
      return jsonResponse({
        ok: true,
        transcript: stt.text,
        voice_model: `${stt.provider}:${stt.model}`,
      });
    } catch (err) {
      const msg = redactSecrets((err as Error).message).slice(0, 260);
      if (requestId) {
        await restPatch('operator_voice_request', `id=eq.${requestId}`, { outcome: 'failed', error_code: 'stt_error' });
      }
      return errorResponse(msg, 502);
    }
  }

  if (action === 'voice_turn') {
    const startedAt = Date.now();
    let transcript = String(body.transcript ?? '').trim();
    const audioBase64 = String(body.audio_base64 ?? '').trim();
    const mimeType = String(body.mime_type ?? 'audio/webm');
    let usedSttModel = `${sttRoute.decision.servedProvider}:${sttRoute.decision.servedModel}`;

    if (!transcript) {
      if (!audioBase64) return errorResponse('audio_base64 or transcript is required', 400);
      if (!sttRoute.hasCredential) return errorResponse('No speech-to-text provider credential configured.', 503);
      try {
        const stt = await transcribeAudioWithProvider({
          provider: sttRoute.decision.servedProvider,
          model: sttRoute.decision.servedModel,
          base64Data: audioBase64,
          mimeType,
        });
        transcript = stt.text;
        usedSttModel = `${stt.provider}:${stt.model}`;
        if (!transcript) throw new Error('Empty transcript returned');
      } catch (err) {
        const msg = redactSecrets((err as Error).message).slice(0, 240);
        await restInsert('operator_voice_turn', {
          actor_id: caller.profileId,
          mode: 'voice_turn',
          stt_model: usedSttModel,
          status: 'failed',
          error_detail: msg,
          latency_ms: Date.now() - startedAt,
        });
        if (requestId) {
          await restPatch('operator_voice_request', `id=eq.${requestId}`, { outcome: 'failed', error_code: 'stt_failed' });
        }
        return errorResponse(msg || 'Voice transcription failed', 502);
      }
    }

    // Build rolling multi-turn call history from request payload or recent DM turns
    const clientHistory = asArray<{ role?: string; content?: unknown }>(body.history)
      .filter((h) => (h.role === 'user' || h.role === 'assistant') && typeof h.content === 'string' && h.content.trim())
      .slice(-10)
      .map((h) => ({ role: h.role as string, content: String(h.content) }));

    const agentOut = await runUnifiedAgent({
      admin,
      caller,
      messages: [...clientHistory, { role: 'user', content: transcript }],
      provider: typeof body.provider === 'string' ? body.provider : undefined,
      model: typeof body.model === 'string' ? body.model : undefined,
      temperature: 0.7,
      maxTokens: 900,
    });

    const replyText = agentOut.ok
      ? agentOut.content
      : 'I heard you, but hit a temporary snag running that request. Try again in a moment.';

    const [dmUserRes, dmReplyRes] = await Promise.all([
      restInsert('direct_messages', {
        sender_id: caller.profileId,
        recipient_id: agentOut.staffId,
        body: transcript.slice(0, 2000),
      }),
      restInsert('direct_messages', {
        sender_id: agentOut.staffId,
        recipient_id: caller.profileId,
        body: redactSecrets(replyText).slice(0, 2000),
      }),
    ]);

    const cleanSpoken = replyText
      .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
      .replace(/[*_`#>]/g, '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 1200);

    let ttsOk = false;
    let ttsBase64: string | null = null;
    let ttsMime: string | null = null;
    let ttsErr: string | null = null;
    const usedTtsModel = `${ttsRoute.decision.servedProvider}:${ttsRoute.decision.servedModel}`;

    if (cleanSpoken && ttsRoute.hasCredential) {
      try {
        const tts = await synthesizeSpeechWithProvider({
          provider: ttsRoute.decision.servedProvider,
          model: ttsRoute.decision.servedModel,
          text: cleanSpoken,
        });
        ttsOk = true;
        ttsBase64 = tts.base64Data;
        ttsMime = tts.mimeType;
      } catch (err) {
        ttsErr = redactSecrets((err as Error).message).slice(0, 200);
      }
    } else if (!ttsRoute.hasCredential) {
      ttsErr = 'No TTS provider credential configured';
    }

    await restInsert('operator_voice_turn', {
      actor_id: caller.profileId,
      mode: 'voice_turn',
      stt_model: usedSttModel,
      tts_model: usedTtsModel,
      reasoning_provider: agentOut.provider,
      reasoning_model: agentOut.model,
      transcript: transcript.slice(0, 2000),
      spoken_summary: cleanSpoken.slice(0, 500),
      status: agentOut.ok ? 'completed' : 'failed',
      error_detail: agentOut.ok ? null : (agentOut.error ?? 'agent failed'),
      latency_ms: Date.now() - startedAt,
    });

    if (requestId) {
      await restPatch('operator_voice_request', `id=eq.${requestId}`, {
        outcome: agentOut.ok ? 'succeeded' : 'failed',
      });
    }

    return jsonResponse({
      ok: true,
      transcript,
      reply: replyText,
      tools_used: agentOut.toolsUsed,
      dm_persisted: dmUserRes.ok && dmReplyRes.ok,
      tts_synthesized: ttsOk,
      degraded_to_text: !ttsOk,
      audio_base64: ttsBase64,
      audio_mime_type: ttsMime,
      voice_model: usedSttModel,
      tts_model: usedTtsModel,
      fallback_reason: ttsOk ? null : (ttsErr ?? 'TTS unavailable'),
      supabase_url_configured: Boolean(SUPABASE_URL && SERVICE_ROLE_KEY),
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

    const cleanSpoken = textInput
      .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
      .replace(/[*_`#>]/g, '')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 1200);

    const usedTtsModel = `${ttsRoute.decision.servedProvider}:${ttsRoute.decision.servedModel}`;
    try {
      if (!ttsRoute.hasCredential) throw new Error('No TTS provider configured');
      const tts = await synthesizeSpeechWithProvider({
        provider: ttsRoute.decision.servedProvider,
        model: ttsRoute.decision.servedModel,
        text: cleanSpoken,
      });
      if (requestId) {
        await restPatch('operator_voice_request', `id=eq.${requestId}`, { outcome: 'succeeded' });
      }
      return jsonResponse({
        ok: true,
        tts_synthesized: true,
        degraded_to_text: false,
        audio_base64: tts.base64Data,
        audio_mime_type: tts.mimeType,
        voice_model: usedTtsModel,
        fallback_reason: null,
      });
    } catch (err) {
      const errMsg = redactSecrets((err as Error).message).slice(0, 200);
      if (requestId) {
        await restPatch('operator_voice_request', `id=eq.${requestId}`, { outcome: 'failed', error_code: 'tts_error' });
      }
      return jsonResponse({
        ok: true,
        tts_synthesized: false,
        degraded_to_text: true,
        audio_base64: null,
        audio_mime_type: null,
        voice_model: usedTtsModel,
        fallback_reason: errMsg || 'TTS upstream unavailable',
      });
    }
  }

  return errorResponse(`unknown voice action: ${action}`, 400);
});
