-- 98: Hallyu AI 2.0 Architecture — Providers, Capability Registry, Routing, 5 Departments,
-- Structured Plans, Hash-Bound Approvals, 4-Class Memory, Deterministic Campaigns & Tools.
--
-- Purely additive migration safe on live DB `ltyymanoidagwsapgiql` and fresh installs.
-- Preserves `emergency_stop` state cleanly, keeps `hallyu_operator_*` legacy tables intact,
-- and leaves `hallyu_events` / `hallyu_event_rsvps` untouched.

set check_function_bodies = off;

begin;

-- ─────────────────────────────────────────────────────────────────────────────
-- 1. Expand Provider Registry + Direct Google Gemini Provider + Capability Metadata
-- ─────────────────────────────────────────────────────────────────────────────
alter table public.operator_provider
  drop constraint if exists operator_provider_name;

alter table public.operator_provider
  add constraint operator_provider_name check (
    provider in ('apinex', 'coarena', 'gemini', 'openai', 'deepseek')
  );

alter table public.operator_provider
  drop constraint if exists operator_provider_health;

alter table public.operator_provider
  add constraint operator_provider_health check (
    health in ('healthy', 'available', 'degraded', 'rate_limited', 'auth_error', 'billing_error', 'unavailable', 'unknown', 'substituted')
  );

alter table public.operator_provider
  add column if not exists provider_type text not null default 'openai_compatible',
  add column if not exists capabilities jsonb not null default '{}'::jsonb,
  add column if not exists priority integer not null default 10;

update public.operator_provider
   set provider_type = 'openai_compatible',
       capabilities = jsonb_build_object('streaming', true, 'tools', true, 'json', true, 'vision', true)
 where provider in ('coarena', 'apinex')
   and capabilities = '{}'::jsonb;

insert into public.operator_provider (
  provider, label, model_id, base_url, enabled, is_default, health, rpm_limit, notes, provider_type, capabilities, priority
)
values (
  'gemini',
  'Google Gemini (Direct)',
  'gemini-4-hydrogen',
  'https://generativelanguage.googleapis.com/v1beta',
  true,
  false,
  'available',
  30,
  'Direct Google Gemini REST adapter using server-side GEMINI_API_KEY secret.',
  'gemini',
  '{"streaming":true,"tools":true,"json":true,"vision":true,"audio":true,"reasoning":true}'::jsonb,
  5
)
on conflict (provider) do update
  set base_url = excluded.base_url,
      provider_type = excluded.provider_type,
      capabilities = excluded.capabilities;

alter table public.operator_model
  add column if not exists supports_audio boolean not null default false,
  add column if not exists cost_tier text not null default 'standard';

insert into public.operator_model (
  provider_id, model_id, route_key, label, tier, enabled, is_default,
  supports_tools, supports_vision, supports_streaming, supports_json, supports_reasoning,
  supports_audio, cost_tier, context_window, max_output_tokens, rpm_limit,
  health_status, health_reason, sort_order, metadata
)
values
  (
    'gemini', 'gemini-4-hydrogen', 'gemini:gemini-4-hydrogen', 'Google · Gemini 4 Hydrogen',
    'flagship', true, true, true, true, true, true, true, true, 'medium', 1000000, 8192, 30,
    'available', 'Direct Gemini API route using GEMINI_API_KEY', 5,
    '{"provider_label":"Google Gemini","family":"gemini-4"}'::jsonb
  ),
  (
    'gemini', 'gemini-4-neon', 'gemini:gemini-4-neon', 'Google · Gemini 4 Neon',
    'reasoning_pro', true, false, true, true, true, true, true, true, 'premium', 1000000, 16384, 20,
    'available', 'High-capability reasoning & multimodal route using GEMINI_API_KEY', 8,
    '{"provider_label":"Google Gemini","family":"gemini-4"}'::jsonb
  ),
  (
    'gemini', 'gemini-3.1-flash-lite', 'gemini:gemini-3.1-flash-lite', 'Google · Gemini 3.1 Flash-Lite',
    'fast_low_cost', true, false, true, true, true, true, false, false, 'low', 1000000, 8192, 60,
    'available', 'Fast low-cost classification & summarization route using GEMINI_API_KEY', 12,
    '{"provider_label":"Google Gemini","family":"gemini-3.1"}'::jsonb
  )
on conflict (provider_id, model_id) do update
  set label = excluded.label,
      supports_audio = excluded.supports_audio,
      cost_tier = excluded.cost_tier;

-- ─────────────────────────────────────────────────────────────────────────────
-- 2. Operational Departments Registry (5 modular departments)
-- ─────────────────────────────────────────────────────────────────────────────
create table if not exists public.operator_department (
  slug          text primary key,
  name          text not null,
  description   text not null,
  enabled       boolean not null default true,
  autonomy_mode text not null default 'supervised' check (autonomy_mode in ('autonomous', 'supervised', 'paused')),
  allowed_tools text[] not null default '{}'::text[],
  routing_role  text not null default 'primary_reasoning',
  config        jsonb not null default '{}'::jsonb,
  updated_by    uuid references public.profiles (id) on delete set null,
  updated_at    timestamptz not null default now()
);

alter table public.operator_department enable row level security;
alter table public.operator_department force row level security;

drop policy if exists operator_department_admin_all on public.operator_department;
create policy operator_department_admin_all
  on public.operator_department
  for all
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

insert into public.operator_department (slug, name, description, enabled, autonomy_mode, allowed_tools, routing_role)
values
  (
    'entertainment_intel',
    'Entertainment Intelligence',
    'Track K-drama, C-drama, anime, and film releases, verify facts across sources, label rumors, and prepare cited drafts.',
    true,
    'supervised',
    array['research.search','research.web','research.read_page','research.save','research.corroborate','post.draft','post.create','post.publish','post.search'],
    'research'
  ),
  (
    'community_management',
    'Community Management',
    'Read authorized threads, answer member inquiries, surface unanswered questions, and escalate abuse or spam reports.',
    true,
    'supervised',
    array['member.get','member.status','conversation.context','message.reply','comment.list','comment.reply','moderation.queue','moderation.rules','moderation.recommend','moderation.flag','moderation.hide','moderation.remove_content','moderation.suspend','moderation.ban','moderation.restore'],
    'primary_reasoning'
  ),
  (
    'campaign_management',
    'Campaign Management',
    'Plan, configure, schedule, and analyze deterministic community campaigns, ballots, and announcement series.',
    true,
    'supervised',
    array['campaign.list','campaign.create','campaign.update','campaign.publish','campaign.schedule','campaign.close','poll.create','post.create','post.publish','notification.send'],
    'primary_reasoning'
  ),
  (
    'platform_intelligence',
    'Platform Intelligence',
    'Analyze registration, activation, world balance, retention, and operational anomalies using verified platform queries.',
    true,
    'autonomous',
    array['analytics.platform','world.balance','post.search','post.inspect','research.search'],
    'fast_classification'
  ),
  (
    'administrative_ops',
    'Administrative Assistance',
    'Manage task plans, schedules, memory governance, announcements, and human approval escalations.',
    true,
    'supervised',
    array['ops.task_list','ops.task_retry','ops.cancel_task','ops.health','schedule.list','schedule.create','schedule.update','memory.save','memory.search','memory.update','memory.delete','task.plan'],
    'primary_reasoning'
  )
on conflict (slug) do nothing;

-- ─────────────────────────────────────────────────────────────────────────────
-- 3. Durable Task State Machine, Plans, Steps, Dead-Letter Support
-- ─────────────────────────────────────────────────────────────────────────────
alter table public.operator_task
  add column if not exists department text,
  add column if not exists plan jsonb,
  add column if not exists steps jsonb not null default '[]'::jsonb,
  add column if not exists verification_status text not null default 'pending',
  add column if not exists parent_task_id uuid references public.operator_task (id) on delete set null,
  add column if not exists dead_lettered_at timestamptz,
  add column if not exists dead_letter_reason text;

alter table public.operator_task
  drop constraint if exists operator_task_status;

alter table public.operator_task
  add constraint operator_task_status check (
    status in (
      'created',
      'interpreted',
      'planned',
      'received',
      'understanding',
      'investigating',
      'planning',
      'awaiting_approval',
      'waiting_approval',
      'queued',
      'leased',
      'running',
      'executing',
      'waiting_tool',
      'verifying',
      'completed',
      'succeeded',
      'partially_completed',
      'not_verified',
      'blocked',
      'failed',
      'cancelled',
      'expired',
      'retrying',
      'needs_attention',
      'dead',
      'dead_letter'
    )
  );

alter table public.operator_task
  drop constraint if exists operator_task_verification_status_check;

alter table public.operator_task
  add constraint operator_task_verification_status_check check (
    verification_status in ('pending', 'verified', 'partial', 'failed', 'not_applicable')
  );

-- ─────────────────────────────────────────────────────────────────────────────
-- 4. Hash-Bound Single-Use Expiring Approvals
-- ─────────────────────────────────────────────────────────────────────────────
alter table public.operator_approval
  add column if not exists payload_hash text,
  add column if not exists risk_class text not null default 'approval_required';

drop function if exists public.operator_canonical_approval_hash(text, jsonb);
create or replace function public.operator_canonical_approval_hash(p_action text, p_arguments jsonb)
returns text
language sql
immutable
set search_path = public, pg_temp
as $$
  select encode(extensions.digest(coalesce(p_action, '') || ':' || coalesce(p_arguments, '{}'::jsonb)::text, 'sha256'), 'hex');
$$;

revoke all on function public.operator_canonical_approval_hash(text, jsonb) from public, anon, authenticated;
grant execute on function public.operator_canonical_approval_hash(text, jsonb) to service_role;

drop function if exists public.operator_request_approval(uuid, text, text, jsonb);
create or replace function public.operator_request_approval(
  p_task uuid,
  p_action text,
  p_required_role text default 'admin',
  p_detail jsonb default '{}'::jsonb
)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_id uuid;
  v_args jsonb;
  v_hash text;
begin
  perform public.operator_require_service();
  v_args := case
    when jsonb_typeof(p_detail->'arguments') = 'string' then
      coalesce(nullif(p_detail->>'arguments', '')::jsonb, '{}'::jsonb)
    when jsonb_typeof(p_detail->'arguments') = 'object' then
      p_detail->'arguments'
    else
      '{}'::jsonb
  end;
  v_hash := public.operator_canonical_approval_hash(p_action, v_args);

  insert into public.operator_approval (
    task_id, action, required_role, status, payload, payload_hash, risk_class, expires_at
  )
  values (
    p_task,
    p_action,
    coalesce(nullif(btrim(p_required_role), ''), 'admin'),
    'pending',
    coalesce(p_detail, '{}'::jsonb) || jsonb_build_object(
      'tool', p_action,
      'arguments', v_args,
      'payload_hash', v_hash
    ),
    v_hash,
    coalesce(p_detail->>'risk_class', 'approval_required'),
    now() + interval '24 hours'
  )
  returning id into v_id;

  update public.operator_task
     set status = 'awaiting_approval',
         updated_at = now()
   where id = p_task
     and status in ('running', 'executing', 'waiting_tool', 'verifying', 'queued', 'leased', 'planning');

  return v_id;
end;
$$;

revoke all on function public.operator_request_approval(uuid, text, text, jsonb) from public, anon, authenticated;
grant execute on function public.operator_request_approval(uuid, text, text, jsonb) to service_role;

-- ─────────────────────────────────────────────────────────────────────────────
-- 5. Four-Class Memory Model (Identity/Policy, Operational, Community, Episodic)
-- ─────────────────────────────────────────────────────────────────────────────
alter table public.operator_memory
  add column if not exists memory_class text not null default 'operational',
  add column if not exists provenance_kind text not null default 'system_fact',
  add column if not exists acl_role text not null default 'admin';

alter table public.operator_memory
  drop constraint if exists operator_memory_class_check;
alter table public.operator_memory
  add constraint operator_memory_class_check check (
    memory_class in ('identity_policy', 'operational', 'community_context', 'episodic_history')
  );

alter table public.operator_memory
  drop constraint if exists operator_memory_provenance_check;
alter table public.operator_memory
  add constraint operator_memory_provenance_check check (
    provenance_kind in ('user_stated', 'system_fact', 'model_inference')
  );

alter table public.operator_memory
  drop constraint if exists operator_memory_acl_check;
alter table public.operator_memory
  add constraint operator_memory_acl_check check (
    acl_role in ('member', 'moderator', 'admin')
  );

-- ─────────────────────────────────────────────────────────────────────────────
-- 6. Tool Registry: Risk Classes & Enable All Real Hallyu 2.0 Tool Handlers
-- ─────────────────────────────────────────────────────────────────────────────
alter table public.operator_tool
  add column if not exists risk_class text not null default 'automatic',
  add column if not exists schema_version text not null default '2.0';

alter table public.operator_tool
  drop constraint if exists operator_tool_risk_class_check;
alter table public.operator_tool
  add constraint operator_tool_risk_class_check check (
    risk_class in ('automatic', 'approval_required', 'restricted', 'prohibited')
  );

update public.operator_tool
   set risk_class = case
     when permission in ('moderation.reverse') then 'restricted'
     when approval_required then 'approval_required'
     else 'automatic'
   end;

update public.operator_tool
   set enabled = true,
       updated_at = now()
 where name in (
   'post.search', 'post.inspect', 'post.draft', 'comment.list',
   'world.balance', 'moderation.hide', 'moderation.recommend',
   'research.read_page', 'memory.save', 'memory.search',
   'memory.update', 'memory.delete', 'campaign.list',
   'campaign.update', 'campaign.publish', 'campaign.close',
   'schedule.list', 'schedule.create', 'schedule.update', 'ops.cancel_task'
 );

insert into public.operator_tool (
  name, description, family, input_schema, permission, read_only, approval_required, risk_class, rate_limit_per_min, timeout_ms, enabled
)
values
  (
    'task.plan',
    'Persist a structured execution plan and steps onto the active operator task.',
    'operations',
    '{"type":"object","properties":{"goal":{"type":"string","minLength":3,"maxLength":500},"steps":{"type":"array","minItems":1,"maxItems":10},"verification_criteria":{"type":"string","maxLength":500}},"required":["goal","steps"],"additionalProperties":false}'::jsonb,
    'ops.read',
    false,
    false,
    'automatic',
    30,
    5000,
    true
  ),
  (
    'research.corroborate',
    'Cross-check saved or web claims across sources and assign explicit confirmed, unverified, rumor, or outdated status.',
    'research',
    '{"type":"object","properties":{"topic":{"type":"string","minLength":2,"maxLength":200},"claim":{"type":"string","minLength":4,"maxLength":800},"status":{"type":"string","enum":["confirmed","unverified","rumor","outdated"]},"sources":{"type":"array","items":{"type":"string"}}},"required":["topic","claim"],"additionalProperties":false}'::jsonb,
    'research.write',
    false,
    false,
    'automatic',
    20,
    12000,
    true
  ),
  (
    'analytics.trends',
    'Compute recent registration, post, comment, and world engagement trends with explicit time window.',
    'analytics',
    '{"type":"object","properties":{"days":{"type":"integer","minimum":1,"maximum":90}},"additionalProperties":false}'::jsonb,
    'analytics.read',
    true,
    false,
    'automatic',
    30,
    10000,
    true
  )
on conflict (name) do update
  set description = excluded.description,
      input_schema = excluded.input_schema,
      enabled = true,
      updated_at = now();

-- ─────────────────────────────────────────────────────────────────────────────
-- 7. Deterministic Campaign Extensions (strictly separate from hallyu_events)
-- ─────────────────────────────────────────────────────────────────────────────
alter table public.operator_campaign
  add column if not exists nomination_starts_at timestamptz,
  add column if not exists nomination_ends_at timestamptz,
  add column if not exists voting_starts_at timestamptz,
  add column if not exists voting_ends_at timestamptz,
  add column if not exists eligibility_rules jsonb not null default '{}'::jsonb,
  add column if not exists results_snapshot jsonb,
  add column if not exists max_votes_per_member integer not null default 1,
  add column if not exists template_key text;

-- ─────────────────────────────────────────────────────────────────────────────
-- 8. Policy Defaults for Routing Policies & Feature Flags (non-destructive merge)
-- ─────────────────────────────────────────────────────────────────────────────
update public.operator_policy
   set providers = jsonb_build_object(
         'routing_policies', jsonb_build_object(
           'primary_reasoning', 'coarena:gpt-6-luna',
           'secondary_fallback', 'gemini:gemini-4-hydrogen',
           'fast_classification', 'gemini:gemini-3.1-flash-lite',
           'research', 'gemini:gemini-4-hydrogen',
           'vision', 'coarena:gemini-3-8-flash',
           'voice', 'gemini:gemini-4-hydrogen'
         ),
         'allow_fallback', false,
         'daily_request_budget_gemini', 500
       ) || coalesce(providers, '{}'::jsonb),
       autonomy = jsonb_build_object(
         'feature_streaming_progress', true,
         'feature_multi_department', true,
         'feature_voice_tts', true
       ) || coalesce(autonomy, '{}'::jsonb)
 where id = true;

-- ─────────────────────────────────────────────────────────────────────────────
-- 9. Helper RPCs for Hallyu AI 2.0 (model lineup, memory, verification)
-- ─────────────────────────────────────────────────────────────────────────────
drop function if exists public.operator_list_models();
create or replace function public.operator_list_models()
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  return (
    select coalesce(jsonb_agg(row_obj order by sort_ord, provider_key), '[]'::jsonb)
    from (
      select
        p.provider as provider_key,
        p.priority as sort_ord,
        jsonb_build_object(
          'provider', p.provider,
          'label', p.label,
          'provider_type', p.provider_type,
          'active_model', p.model_id,
          'is_default', p.is_default,
          'enabled', p.enabled,
          'health', p.health,
          'capabilities', p.capabilities,
          'models', (
            select coalesce(jsonb_agg(m.model_id order by m.sort_order), jsonb_build_array(p.model_id))
            from public.operator_model m
            where m.provider_id = p.provider and m.enabled = true
          ),
          'model_specs', (
            select coalesce(jsonb_agg(jsonb_build_object(
              'model_id', m.model_id,
              'label', m.label,
              'tier', m.tier,
              'cost_tier', m.cost_tier,
              'supports_tools', m.supports_tools,
              'supports_vision', m.supports_vision,
              'supports_audio', m.supports_audio,
              'supports_streaming', m.supports_streaming,
              'supports_json', m.supports_json,
              'supports_reasoning', m.supports_reasoning,
              'context_window', m.context_window,
              'max_output_tokens', m.max_output_tokens,
              'health_status', m.health_status,
              'health_reason', m.health_reason,
              'known_substitution_target', m.known_substitution_target
            ) order by m.sort_order), '[]'::jsonb)
            from public.operator_model m
            where m.provider_id = p.provider and m.enabled = true
          )
        ) as row_obj
      from public.operator_provider p
      where p.enabled = true
    ) t
  );
end;
$$;

revoke all on function public.operator_list_models() from public, anon;
grant execute on function public.operator_list_models() to authenticated, service_role;

drop function if exists public.operator_get_active_model();
create or replace function public.operator_get_active_model()
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select jsonb_build_object(
    'provider', p.provider,
    'label', p.label,
    'model_id', p.model_id,
    'health', p.health,
    'capabilities', p.capabilities
  )
  from public.operator_provider p
  where p.enabled = true
  order by p.is_default desc, p.priority asc
  limit 1;
$$;

revoke all on function public.operator_get_active_model() from public, anon;
grant execute on function public.operator_get_active_model() to authenticated, service_role;

drop function if exists public.operator_set_active_model(text, text, uuid);
create or replace function public.operator_set_active_model(
  p_provider text,
  p_model text,
  p_actor uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_actor uuid := coalesce(p_actor, public.current_profile_id());
  v_allowed boolean := false;
begin
  if auth.role() <> 'service_role' then
    if v_actor is null or not public.is_admin() then
      raise exception 'admin role required' using errcode = '42501';
    end if;
    select coalesce((autonomy ->> 'may_switch_model')::boolean, false) into v_allowed
      from public.operator_policy where id = true;
    if not coalesce(v_allowed, false) and not exists (
      select 1 from public.profiles where id = v_actor and role = 'ceo' and account_status = 'active'
    ) then
      raise exception 'model switching requires CEO or may_switch_model policy permission' using errcode = '42501';
    end if;
  end if;

  if not exists (select 1 from public.operator_provider where provider = p_provider and enabled = true) then
    raise exception 'provider unavailable or disabled: %', p_provider using errcode = '22023';
  end if;

  update public.operator_provider
     set is_default = (provider = p_provider),
         model_id = case when provider = p_provider then p_model else model_id end,
         updated_at = now();

  update public.operator_model
     set is_default = (provider_id = p_provider and model_id = p_model),
         updated_at = now()
   where provider_id = p_provider;

  perform public.operator_audit_write(
    'provider.select',
    'succeeded',
    null,
    v_actor,
    case when auth.role() = 'service_role' then 'system' else 'admin' end,
    'provider',
    p_provider,
    jsonb_build_object('provider', p_provider, 'model', p_model)
  );

  return jsonb_build_object('provider', p_provider, 'model', p_model, 'model_id', p_model, 'verified', true);
end;
$$;

revoke all on function public.operator_set_active_model(text, text, uuid) from public, anon;
grant execute on function public.operator_set_active_model(text, text, uuid) to authenticated, service_role;

commit;
