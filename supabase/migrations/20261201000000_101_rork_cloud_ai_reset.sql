-- 101 — Rork Cloud AI Reset.
--
-- Phase 1: wipe every trace of the old AI system's DATA — all Nari chats, all operator
-- conversations/messages/memories/knowledge/tasks/schedules/events/tool calls/approvals/
-- research/campaigns/post drafts/moderation cases/notification runs/acceptance runs/audit/
-- voice turns/provider usage/worker health — rows only, no schema, no RLS touched.
--
-- Phase 2: remove every stored third-party API config (apinex, coarena, gemini, openai,
-- deepseek) and seed ONE provider — Rork's own AI cloud gateway — with a fresh model per
-- category of work. No external credentials live in the database any more.
--
-- Kept safe: auth users, profiles, posts, fandoms, tracker, watchlists, seasonal theme,
-- operator staff/department/constitution/policy/tool configuration, catalog data.
--
-- Re-runnable: every step is guarded.

-- ─────────────────────────────────────────────────────────────────────────────
-- Phase 1 — wipe AI data (children first; all inbound FKs are CASCADE/SET NULL)
-- ─────────────────────────────────────────────────────────────────────────────

do $$
declare
  t text;
  tables text[] := array[
    'nari_chat_messages',
    'nari_chat_threads',
    'operator_message',
    'operator_tool_call',
    'operator_event',
    'operator_voice_turn',
    'operator_voice_request',
    'operator_audit',
    'operator_provider_usage',
    'operator_notification_run',
    'operator_acceptance_run',
    'operator_post_draft',
    'operator_moderation_case',
    'operator_campaign_action',
    'operator_campaign',
    'operator_research_item',
    'operator_approval',
    'operator_schedule',
    'operator_task',
    'operator_knowledge_revision',
    'operator_knowledge',
    'operator_memory',
    'operator_conversation',
    'operator_worker_health'
  ];
begin
  -- operator_audit is append-only by trigger guard; disable its guard for this one-time
  -- wipe, then restore it exactly as it was.
  if to_regclass('public.operator_audit') is not null then
    execute 'alter table public.operator_audit disable trigger all';
  end if;
  foreach t in array tables loop
    if to_regclass(format('public.%I', t)) is not null then
      execute format('delete from public.%I', t);
    end if;
  end loop;
  if to_regclass('public.operator_audit') is not null then
    execute 'alter table public.operator_audit enable trigger all';
  end if;
end $$;

-- ─────────────────────────────────────────────────────────────────────────────
-- Phase 2 — one provider: Rork's cloud. Old API configs are removed completely.
-- ─────────────────────────────────────────────────────────────────────────────

-- The live schema may predate migration 98's columns; make every column we seed exist first.
alter table public.operator_provider
  add column if not exists provider_type text not null default 'openai_compatible',
  add column if not exists capabilities jsonb not null default '{}'::jsonb,
  add column if not exists priority integer not null default 10;

alter table public.operator_model
  add column if not exists supports_audio boolean not null default false,
  add column if not exists cost_tier text not null default 'standard';

-- Widen the provider name check to the new single-provider world, then drop the old rows
-- (operator_model cascades; staff preferred_provider nulls out).
delete from public.operator_provider;

alter table public.operator_provider
  drop constraint if exists operator_provider_name;

alter table public.operator_provider
  add constraint operator_provider_name check (provider in ('rork'));

insert into public.operator_provider (
  provider, label, model_id, base_url, enabled, is_default, health, rpm_limit, notes,
  provider_type, capabilities, priority
)
values (
  'rork', 'Rork AI Cloud', 'anthropic/claude-haiku-4.5', 'https://toolkit.rork.com/v2/vercel/v1',
  true, true, 'available', 60,
  'Rork''s managed AI gateway — OpenAI-compatible; key is project-injected, never stored here.',
  'openai_compatible',
  '{"chat":true,"tools":true,"vision":true,"audio":true,"json":true,"reasoning":true}'::jsonb,
  1
)
on conflict (provider) do update
  set label = excluded.label,
      model_id = excluded.model_id,
      base_url = excluded.base_url,
      enabled = excluded.enabled,
      is_default = excluded.is_default,
      health = excluded.health,
      provider_type = excluded.provider_type,
      capabilities = excluded.capabilities,
      priority = excluded.priority,
      updated_at = now();

-- The live health check drifted from the repo migrations; replace it with an explicit one
-- that covers every status the worker and dashboard can legitimately record.
alter table public.operator_model
  drop constraint if exists operator_model_health_check;

alter table public.operator_model
  add constraint operator_model_health_check check (
    health_status in ('available', 'healthy', 'degraded', 'rate_limited', 'auth_error', 'billing_error', 'unavailable', 'unknown', 'substituted', 'disabled')
  );

-- Fresh model line-up: one AI per category of work, all through the Rork gateway.
insert into public.operator_model (
  provider_id, model_id, route_key, label, tier, enabled, is_default,
  supports_tools, supports_vision, supports_streaming, supports_json, supports_reasoning,
  supports_audio, cost_tier, context_window, max_output_tokens, rpm_limit,
  health_status, health_reason, sort_order, metadata
)
values
  (
    'rork', 'anthropic/claude-haiku-4.5', 'rork:anthropic/claude-haiku-4.5',
    'Rork · Claude Haiku 4.5 (chat default)',
    'fast_low_cost', true, true, true, false, true, true, false, false, 'low', 200000, 8192, 60,
    'available', 'Fast, sharp everyday chat & assistant route', 5,
    '{"provider_label":"Rork AI Cloud","family":"claude","category":"chat"}'::jsonb
  ),
  (
    'rork', 'anthropic/claude-sonnet-5.5', 'rork:anthropic/claude-sonnet-5.5',
    'Rork · Claude Sonnet 5.5 (deep writing)',
    'reasoning_pro', true, false, true, false, true, true, true, false, 'premium', 1000000, 16384, 30,
    'available', 'Deep quality writing, recaps & complex reasoning', 8,
    '{"provider_label":"Rork AI Cloud","family":"claude","category":"deep_quality"}'::jsonb
  ),
  (
    'rork', 'openai/gpt-5', 'rork:openai/gpt-5',
    'Rork · GPT-5 (research)',
    'flagship', true, false, true, false, true, true, true, false, 'medium', 400000, 16384, 30,
    'available', 'Research-heavy tasks and long-horizon planning', 10,
    '{"provider_label":"Rork AI Cloud","family":"gpt","category":"research"}'::jsonb
  ),
  (
    'rork', 'openai/gpt-5-mini', 'rork:openai/gpt-5-mini',
    'Rork · GPT-5 mini (utility)',
    'fast_low_cost', true, false, true, false, true, true, false, false, 'low', 400000, 8192, 60,
    'available', 'Moderation, tagging, boosts & quick classification', 12,
    '{"provider_label":"Rork AI Cloud","family":"gpt","category":"utility"}'::jsonb
  ),
  (
    'rork', 'google/gemini-3.8-flash', 'rork:google/gemini-3.8-flash',
    'Rork · Gemini 3.8 Flash (vision & audio)',
    'fast_low_cost', true, false, true, true, true, true, false, true, 'low', 1000000, 8192, 60,
    'available', 'Image understanding, audio & multimodal tasks', 15,
    '{"provider_label":"Rork AI Cloud","family":"gemini","category":"multimodal"}'::jsonb
  ),
  (
    'rork', 'google/gemini-3.1-pro-preview', 'rork:google/gemini-3.1-pro-preview',
    'Rork · Gemini 3.1 Pro (deep multimodal)',
    'reasoning_pro', true, false, true, true, true, true, true, true, 'premium', 1000000, 16384, 20,
    'available', 'Highest-capability multimodal reasoning', 18,
    '{"provider_label":"Rork AI Cloud","family":"gemini","category":"deep_multimodal"}'::jsonb
  )
on conflict (provider_id, model_id) do update
  set label = excluded.label,
      route_key = excluded.route_key,
      tier = excluded.tier,
      enabled = excluded.enabled,
      is_default = excluded.is_default,
      supports_tools = excluded.supports_tools,
      supports_vision = excluded.supports_vision,
      supports_streaming = excluded.supports_streaming,
      supports_json = excluded.supports_json,
      supports_reasoning = excluded.supports_reasoning,
      supports_audio = excluded.supports_audio,
      cost_tier = excluded.cost_tier,
      context_window = excluded.context_window,
      max_output_tokens = excluded.max_output_tokens,
      health_status = excluded.health_status,
      health_reason = excluded.health_reason,
      sort_order = excluded.sort_order,
      metadata = excluded.metadata;

-- Repair routing policies: any target still pointing at a removed provider is re-pointed
-- at the Rork gateway by category (old targets would parse as invalid and be ignored).
-- The live schema may not carry operator_policy.routing_policies; guard on its existence.
do $$
declare
  r record;
  target text;
  has_col boolean;
begin
  select count(*) > 0 into has_col
    from information_schema.columns
    where table_schema = 'public' and table_name = 'operator_policy' and column_name = 'routing_policies';
  if not has_col then
    raise notice 'operator_policy.routing_policies not present; skipping policy repair';
    return;
  end if;
  for r in select * from public.operator_policy
           where routing_policies is not null
  loop
    target := null;
    if r.routing_policies ? 'primary_reasoning'
       and left(r.routing_policies->>'primary_reasoning', 6) <> 'rork:' then
      target := 'rork:anthropic/claude-sonnet-5.5';
    elsif r.routing_policies ? 'primary_reasoning' then
      target := null;
    end if;
    if target is not null then
      update public.operator_policy
        set routing_policies = jsonb_set(routing_policies, '{primary_reasoning}', to_jsonb(target))
        where id = r.id;
    end if;

    if r.routing_policies ? 'fast_classification'
       and left(r.routing_policies->>'fast_classification', 6) <> 'rork:' then
      update public.operator_policy
        set routing_policies = jsonb_set(routing_policies, '{fast_classification}', to_jsonb('rork:openai/gpt-5-mini'))
        where id = r.id;
    end if;

    if r.routing_policies ? 'research'
       and left(r.routing_policies->>'research', 6) <> 'rork:' then
      update public.operator_policy
        set routing_policies = jsonb_set(routing_policies, '{research}', to_jsonb('rork:openai/gpt-5'))
        where id = r.id;
    end if;

    if r.routing_policies ? 'secondary_fallback'
       and left(r.routing_policies->>'secondary_fallback', 6) <> 'rork:' then
      update public.operator_policy
        set routing_policies = jsonb_set(routing_policies, '{secondary_fallback}', to_jsonb('rork:anthropic/claude-haiku-4.5'))
        where id = r.id;
    end if;
  end loop;
end $$;
