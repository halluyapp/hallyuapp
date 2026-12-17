-- 121: Wire Verified-Free Google Gemini + Apinex Models, Ordered Failover Policy & Dead-Letter Requeue.
--
-- Registers `apinex` (OpenAI-compatible endpoint via APINEX_API_KEY env/Vault secret) alongside
-- Direct Google `gemini` (via GEMINI_API_KEY), enables ONLY verified free non-subscription models,
-- disables paid-only / quota-blocked / subscription-only / 404 models, updates `operator_policy`
-- routing policies, and requeues recoverable `provider_unavailable` tasks.

set check_function_bodies = off;

begin;

-- 1. Ensure provider & health constraints cover `gemini` and `apinex`.
alter table public.operator_provider
  drop constraint if exists operator_provider_name;

alter table public.operator_provider
  add constraint operator_provider_name check (
    provider in ('gemini', 'apinex', 'coarena', 'rork', 'openai', 'deepseek')
  );

alter table public.operator_provider
  drop constraint if exists operator_provider_health;

alter table public.operator_provider
  add constraint operator_provider_health check (
    health in ('healthy', 'available', 'degraded', 'rate_limited', 'auth_error', 'billing_error', 'unavailable', 'unknown', 'substituted', 'disabled')
  );

-- Clear default flags cleanly before upserting so single-default unique indexes never collide.
update public.operator_provider set is_default = false where is_default = true;
update public.operator_model set is_default = false where is_default = true;

-- Disable legacy unconfigured providers (`rork`, `coarena`) cleanly.
update public.operator_provider
   set enabled = false,
       is_default = false,
       health = case when provider = 'rork' then 'billing_error' else 'unavailable' end,
       priority = 90,
       updated_at = now()
 where provider in ('rork', 'coarena');

-- 2. Upsert Primary Direct Google Gemini (`gemini`) and Free Apinex (`apinex`).
insert into public.operator_provider (
  provider, label, model_id, base_url, enabled, is_default, health, rpm_limit, notes,
  provider_type, capabilities, priority, last_error_code, last_error_detail
)
values
  (
    'gemini',
    'Google Gemini (Direct Free)',
    'gemini-3.5-flash-lite',
    'https://generativelanguage.googleapis.com/v1beta',
    true,
    true,
    'available',
    60,
    'Primary direct Google Gemini REST adapter using GEMINI_API_KEY secret (free models only).',
    'gemini',
    '{"streaming":true,"tools":true,"json":true,"vision":true,"audio":true,"stt":true,"tts":true,"reasoning":true}'::jsonb,
    1,
    null,
    null
  ),
  (
    'apinex',
    'Apinex AI (Free Tier Pool)',
    'free/glm-5.3-flash',
    'https://api.apinex.bond/v1',
    true,
    false,
    'available',
    5,
    'Free OpenAI-compatible multi-model pool using APINEX_API_KEY secret.',
    'openai_compatible',
    '{"streaming":true,"tools":true,"json":true,"vision":false,"audio":false,"reasoning":true}'::jsonb,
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

-- 3. Disable paid-only Gemini, subscription-only Apinex, quota-blocked preview, and retired 404 models.
update public.operator_model
   set enabled = false,
       is_default = false,
       health_status = 'disabled',
       health_reason = 'Disabled paid, quota-blocked, subscription-only, or retired model.',
       updated_at = now()
 where model_id in (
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
   'free/gemini-3.8-flash'
 )
 or provider_id in ('rork', 'coarena');

-- 4. Upsert verified FREE non-subscription models (`gemini` + `apinex`).
insert into public.operator_model (
  provider_id, model_id, route_key, label, tier, enabled, is_default,
  supports_tools, supports_vision, supports_streaming, supports_json, supports_reasoning,
  supports_audio, cost_tier, context_window, max_output_tokens, rpm_limit,
  health_status, health_reason, sort_order, metadata
)
values
  (
    'gemini', 'gemini-3.5-flash-lite', 'gemini:gemini-3.5-flash-lite',
    'Google · Gemini 3.5 Flash Lite (Free Default)',
    'flagship', true, true, true, true, true, true, true, true, 'low', 1000000, 8192, 60,
    'available', 'Primary free multimodal, tools & vision route via GEMINI_API_KEY', 1,
    '{"provider_label":"Google Gemini (Direct)","tier":"free"}'::jsonb
  ),
  (
    'gemini', 'gemini-2.5-flash', 'gemini:gemini-2.5-flash',
    'Google · Gemini 2.5 Flash (Free Vision & Tools)',
    'reasoning_pro', true, false, true, true, true, true, true, true, 'low', 1000000, 16384, 30,
    'available', 'Secondary free Google Gemini multimodal & reasoning route via GEMINI_API_KEY', 2,
    '{"provider_label":"Google Gemini (Direct)","tier":"free"}'::jsonb
  ),
  (
    'gemini', 'gemini-3.5-transcribe', 'gemini:gemini-3.5-transcribe',
    'Google · Gemini 3.5 Transcribe (Free STT)',
    'voice', true, false, false, false, false, false, false, true, 'low', 128000, 4096, 30,
    'available', 'Speech-to-text transcription route via GEMINI_API_KEY', 3,
    '{"provider_label":"Google Gemini (Direct)","tier":"free"}'::jsonb
  ),
  (
    'gemini', 'gemini-3.8-flash-lite-tts', 'gemini:gemini-3.8-flash-lite-tts',
    'Google · Gemini 3.8 Flash Lite TTS (Free Voice)',
    'voice', true, false, false, false, false, false, false, true, 'low', 32000, 2048, 30,
    'available', 'Text-to-speech voice synthesis route via GEMINI_API_KEY', 4,
    '{"provider_label":"Google Gemini (Direct)","tier":"free"}'::jsonb
  ),
  (
    'apinex', 'free/glm-5.3-flash', 'apinex:free/glm-5.3-flash',
    'Apinex · GLM 5.3 Flash (Free Fallback)',
    'flagship', true, false, true, false, true, true, true, false, 'low', 128000, 8192, 5,
    'available', 'Verified free GLM 5.3 Flash route via APINEX_API_KEY', 10,
    '{"provider_label":"Apinex AI","tier":"free"}'::jsonb
  ),
  (
    'apinex', 'free/qwen-3.8-max', 'apinex:free/qwen-3.8-max',
    'Apinex · Qwen 3.8 Max (Free)',
    'reasoning_pro', true, false, true, false, true, true, true, false, 'low', 128000, 8192, 5,
    'available', 'Verified free Qwen 3.8 Max route via APINEX_API_KEY', 11,
    '{"provider_label":"Apinex AI","tier":"free"}'::jsonb
  ),
  (
    'apinex', 'free/gpt-6-luna', 'apinex:free/gpt-6-luna',
    'Apinex · GPT-6 Luna (Free)',
    'fast_low_cost', true, false, true, false, true, true, false, false, 'low', 128000, 8192, 5,
    'available', 'Verified free GPT-6 Luna route via APINEX_API_KEY', 12,
    '{"provider_label":"Apinex AI","tier":"free"}'::jsonb
  ),
  (
    'apinex', 'free/deepseek-v4-pro-0813', 'apinex:free/deepseek-v4-pro-0813',
    'Apinex · DeepSeek V4 Pro (Free)',
    'reasoning_pro', true, false, true, false, true, true, true, false, 'low', 128000, 8192, 5,
    'available', 'Verified free DeepSeek V4 Pro route via APINEX_API_KEY', 13,
    '{"provider_label":"Apinex AI","tier":"free"}'::jsonb
  ),
  (
    'apinex', 'free/minimax-m3.1-flash', 'apinex:free/minimax-m3.1-flash',
    'Apinex · MiniMax M3.1 Flash (Free)',
    'fast_low_cost', true, false, true, false, true, true, false, false, 'low', 128000, 8192, 5,
    'available', 'Verified free MiniMax M3.1 Flash route via APINEX_API_KEY', 14,
    '{"provider_label":"Apinex AI","tier":"free"}'::jsonb
  )
on conflict (provider_id, model_id) do update
  set route_key = excluded.route_key,
      label = excluded.label,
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
      rpm_limit = excluded.rpm_limit,
      health_status = excluded.health_status,
      health_reason = excluded.health_reason,
      sort_order = excluded.sort_order,
      metadata = excluded.metadata,
      updated_at = now();

-- 5. Update `operator_policy` routing to free Gemini + Apinex failover.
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
           'secondary_fallback', 'apinex:free/glm-5.3-flash',
           'fast_classification', 'gemini:gemini-3.5-flash-lite',
           'research', 'gemini:gemini-2.5-flash',
           'vision', 'gemini:gemini-3.5-flash-lite',
           'voice', 'gemini:gemini-3.5-flash-lite',
           'stt', 'gemini:gemini-3.5-transcribe',
           'tts', 'gemini:gemini-3.8-flash-lite-tts'
         ),
         'allow_fallback', true,
         'timeout_ms', 45000,
         'max_retries', 2,
         'daily_request_budget_gemini', 2000,
         'daily_request_budget_apinex', 2000
       ),
       updated_at = now()
 where id = true;

-- 6. Requeue recoverable provider-failure dead-letter / failed tasks cleanly.
update public.operator_task
   set status = 'queued',
       attempt_count = 0,
       error_code = null,
       error_detail = null,
       dead_lettered_at = null,
       dead_letter_reason = null,
       scheduled_for = now(),
       updated_at = now()
 where status in ('dead_letter', 'failed')
   and error_code in ('provider_unavailable', 'no_usable_provider', 'rate_limited');

commit;
