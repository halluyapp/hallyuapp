-- 105: Restore Multi-Provider AI (Google Gemini Direct Default + Coarena Fallback).
--
-- Re-enables `gemini` (priority 1, default) and `coarena` (priority 2, fallback) with live
-- verified models, marks broken `rork` (402 billing_error) and `apinex` (403 Cloudflare block)
-- disabled, resets stale provider failure telemetry, and updates `operator_policy` routing.

set check_function_bodies = off;

begin;

-- 1. Allow full multi-provider set in `operator_provider`.
alter table public.operator_provider
  drop constraint if exists operator_provider_name;

alter table public.operator_provider
  add constraint operator_provider_name check (
    provider in ('gemini', 'coarena', 'rork', 'apinex', 'openai', 'deepseek')
  );

alter table public.operator_provider
  drop constraint if exists operator_provider_health;

alter table public.operator_provider
  add constraint operator_provider_health check (
    health in ('healthy', 'available', 'degraded', 'rate_limited', 'auth_error', 'billing_error', 'unavailable', 'unknown', 'substituted', 'disabled')
  );

-- Clear single-default flag before upserting providers so partial unique index never conflicts.
update public.operator_provider set is_default = false where is_default = true;
update public.operator_model set is_default = false where is_default = true;

-- Disable `rork` (402 billing_error) and `apinex` (403 Cloudflare block) if present.
update public.operator_provider
   set enabled = false,
       is_default = false,
       health = 'billing_error',
       priority = 90,
       updated_at = now()
 where provider = 'rork';

update public.operator_provider
   set enabled = false,
       is_default = false,
       health = 'unavailable',
       priority = 95,
       updated_at = now()
 where provider = 'apinex';

update public.operator_model
   set enabled = false,
       is_default = false,
       health_status = 'disabled',
       updated_at = now()
 where provider_id in ('rork', 'apinex');

-- 2. Upsert Primary Provider: Google Gemini (Direct) + Fallback Provider: Coarena.
insert into public.operator_provider (
  provider, label, model_id, base_url, enabled, is_default, health, rpm_limit, notes,
  provider_type, capabilities, priority, last_error_code, last_error_detail
)
values
  (
    'gemini',
    'Google Gemini (Direct)',
    'gemini-3.5-flash-lite',
    'https://generativelanguage.googleapis.com/v1beta',
    true,
    true,
    'available',
    60,
    'Primary direct Google Gemini REST adapter using GEMINI_API_KEY & GEMINI_VOICE_API_KEY secrets.',
    'gemini',
    '{"streaming":true,"tools":true,"json":true,"vision":true,"audio":true,"reasoning":true}'::jsonb,
    1,
    null,
    null
  ),
  (
    'coarena',
    'Coarena AI',
    'gpt-6-luna',
    'https://coarena.ai/api/v1',
    true,
    false,
    'available',
    60,
    'Automatic fallback & broad 24-model pool using COARENA_API_KEY secret.',
    'openai_compatible',
    '{"streaming":true,"tools":true,"json":true,"vision":true,"audio":false,"reasoning":true}'::jsonb,
    2,
    null,
    null
  )
on conflict (provider) do update
  set label = excluded.label,
      model_id = excluded.model_id,
      base_url = excluded.base_url,
      enabled = excluded.enabled,
      is_default = excluded.is_default,
      health = excluded.health,
      rpm_limit = excluded.rpm_limit,
      notes = excluded.notes,
      provider_type = excluded.provider_type,
      capabilities = excluded.capabilities,
      priority = excluded.priority,
      last_error_code = null,
      last_error_detail = null,
      updated_at = now();

-- 3. Remove retired/quota-blocked Gemini rows if seeded earlier, then upsert live-verified Gemini & Coarena models.
delete from public.operator_model
 where provider_id = 'gemini'
   and model_id in ('gemini-2.5-flash', 'gemini-2.5-pro', 'gemini-4-hydrogen', 'gemini-4-neon');

insert into public.operator_model (
  provider_id, model_id, route_key, label, tier, enabled, is_default,
  supports_tools, supports_vision, supports_streaming, supports_json, supports_reasoning,
  supports_audio, cost_tier, context_window, max_output_tokens, rpm_limit,
  health_status, health_reason, sort_order, metadata
)
values
  (
    'gemini', 'gemini-3.5-flash-lite', 'gemini:gemini-3.5-flash-lite',
    'Google · Gemini 3.5 Flash Lite (Default)',
    'flagship', true, true, true, true, true, true, true, true, 'low', 1000000, 8192, 60,
    'available', 'Primary direct Gemini route via GEMINI_API_KEY', 1,
    '{"provider_label":"Google Gemini (Direct)","family":"gemini-3.5"}'::jsonb
  ),
  (
    'gemini', 'gemini-3-flash-preview', 'gemini:gemini-3-flash-preview',
    'Google · Gemini 3 Flash (Deep)',
    'reasoning_pro', true, false, true, true, true, true, true, true, 'medium', 1000000, 16384, 30,
    'available', 'Deep reasoning & multimodal via GEMINI_API_KEY', 2,
    '{"provider_label":"Google Gemini (Direct)","family":"gemini-3"}'::jsonb
  ),
  (
    'coarena', 'gpt-6-luna', 'coarena:gpt-6-luna',
    'Coarena · GPT-6 Luna (Fallback)',
    'fast_low_cost', true, false, true, true, true, true, false, false, 'low', 128000, 8192, 60,
    'available', 'Fast low-cost Coarena fallback with vision & tools', 10,
    '{"provider_label":"Coarena AI","family":"gpt-6"}'::jsonb
  ),
  (
    'coarena', 'deepseek-v4-1-flash-1017', 'coarena:deepseek-v4-1-flash-1017',
    'Coarena · DeepSeek V4.1 Flash',
    'reasoning_pro', true, false, true, true, true, true, true, false, 'low', 1000000, 16384, 60,
    'available', 'Coarena reasoning & 1M context route', 12,
    '{"provider_label":"Coarena AI","family":"deepseek"}'::jsonb
  ),
  (
    'coarena', 'gemini-3-8-flash', 'coarena:gemini-3-8-flash',
    'Coarena · Gemini 3.8 Flash',
    'flagship', true, false, true, true, true, true, true, false, 'low', 1000000, 8192, 60,
    'available', 'Gemini 3.8 Flash routed through Coarena', 14,
    '{"provider_label":"Coarena AI","family":"gemini"}'::jsonb
  ),
  (
    'coarena', 'grok-4-7', 'coarena:grok-4-7',
    'Coarena · Grok 4.7',
    'flagship', true, false, true, true, true, true, true, false, 'medium', 256000, 16384, 40,
    'available', 'xAI Grok 4.7 via Coarena', 16,
    '{"provider_label":"Coarena AI","family":"grok"}'::jsonb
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
      metadata = excluded.metadata,
      updated_at = now();

-- 4. Update Routing Policy (`gemini` primary, `coarena` automatic secondary_fallback).
update public.operator_policy
   set emergency_stop = false,
       autonomy = (coalesce(autonomy, '{}'::jsonb) - 'emergency_stop') || jsonb_build_object(
         'emergency_stop', false,
         'feature_streaming_progress', true,
         'feature_multi_department', true,
         'feature_voice_tts', true,
         'memory_write', true
       ),
       providers = jsonb_build_object(
         'routing_policies', jsonb_build_object(
           'primary_reasoning', 'gemini:gemini-3.5-flash-lite',
           'secondary_fallback', 'coarena:gpt-6-luna',
           'fast_classification', 'gemini:gemini-3.5-flash-lite',
           'research', 'gemini:gemini-3-flash-preview',
           'vision', 'gemini:gemini-3.5-flash-lite',
           'voice', 'gemini:gemini-3.5-flash-lite'
         ),
         'allow_fallback', true,
         'timeout_ms', 30000,
         'max_retries', 2,
         'daily_request_budget_gemini', 2000,
         'daily_request_budget_coarena', 2000
       ),
       updated_at = now()
 where id = true;

-- 5. Allow multi-provider Vault credential lookup if Vault secrets are ever used.
create or replace function public.operator_provider_secret(p_provider text)
returns text
language plpgsql
security definer
set search_path to 'public', 'vault', 'pg_temp'
as $$
declare
  v_secret text;
begin
  if p_provider is null or p_provider not in ('gemini', 'coarena', 'apinex', 'openai', 'deepseek') then
    return null;
  end if;

  select decrypted_secret
    into v_secret
    from vault.decrypted_secrets
   where name = 'operator_provider_' || p_provider || '_key'
   limit 1;

  return v_secret;
end;
$$;

revoke all on function public.operator_provider_secret(text) from anon, authenticated, public;
grant execute on function public.operator_provider_secret(text) to service_role;

commit;
