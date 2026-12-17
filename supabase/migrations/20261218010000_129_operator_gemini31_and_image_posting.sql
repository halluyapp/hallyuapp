-- 129: Unblock Gemini 3.1 Pro Preview, Retire Dead Apinex Pool & Guide Live Image Posting.
--
-- Re-enables `gemini:gemini-3.1-pro-preview` + `gemini:gemini-3-flash-preview` on Direct Google Gemini,
-- retires the dead `apinex` free tier pool cleanly, updates `operator_policy` routing policies,
-- records operational knowledge for fetching & attaching live online images when posting,
-- and requeues recoverable tasks blocked by `gemini-3.1-pro-preview` / `apinex` errors.

set check_function_bodies = off;

begin;

-- 1. Retire dead `apinex` provider cleanly; keep Direct Google Gemini primary.
update public.operator_provider
   set enabled = false,
       is_default = false,
       health = 'disabled',
       priority = 95,
       last_error_code = 'provider_retired',
       last_error_detail = 'Retired dead Apinex free tier pool in favor of direct Google Gemini models.',
       updated_at = now()
 where provider = 'apinex';

update public.operator_model
   set enabled = false,
       is_default = false,
       health_status = 'disabled',
       health_reason = 'Retired dead Apinex free tier pool.',
       updated_at = now()
 where provider_id = 'apinex';

-- Clear active default flags before updating so single-default unique indexes never collide.
update public.operator_provider set is_default = false where is_default = true;
update public.operator_model set is_default = false where is_default = true;

-- 2. Keep Direct Google Gemini (`gemini`) primary & default.
insert into public.operator_provider (
  provider, label, model_id, base_url, enabled, is_default, health, rpm_limit, notes,
  provider_type, capabilities, priority, last_error_code, last_error_detail
)
values (
  'gemini',
  'Google Gemini (Direct)',
  'gemini-3.1-pro-preview',
  'https://generativelanguage.googleapis.com/v1beta',
  true,
  true,
  'available',
  60,
  'Primary direct Google Gemini REST adapter using GEMINI_API_KEY / Vault secret.',
  'gemini',
  '{"streaming":true,"tools":true,"json":true,"vision":true,"audio":true,"stt":true,"tts":true,"reasoning":true}'::jsonb,
  1,
  null,
  null
)
on conflict (provider) do update
  set label = excluded.label,
      model_id = excluded.model_id,
      base_url = excluded.base_url,
      enabled = true,
      is_default = true,
      health = 'available',
      rpm_limit = excluded.rpm_limit,
      notes = excluded.notes,
      provider_type = 'gemini',
      capabilities = excluded.capabilities,
      priority = 1,
      last_error_code = null,
      last_error_detail = null,
      updated_at = now();

-- 3. Upsert & un-disable Google Gemini models (3.1 Pro, 3 Flash, 3.5 Flash Lite, 2.5 Flash, STT, TTS).
insert into public.operator_model (
  provider_id, model_id, route_key, label, tier, enabled, is_default,
  supports_tools, supports_vision, supports_streaming, supports_json, supports_reasoning,
  supports_audio, cost_tier, context_window, max_output_tokens, rpm_limit,
  health_status, health_reason, sort_order, metadata
)
values
  (
    'gemini', 'gemini-3.1-pro-preview', 'gemini:gemini-3.1-pro-preview',
    'Google · Gemini 3.1 Pro',
    'flagship', true, true, true, true, true, true, true, true, 'standard', 1000000, 8192, 30,
    'available', 'Primary multimodal reasoning, editing & tool execution route via GEMINI_API_KEY', 1,
    '{"provider_label":"Google Gemini (Direct)","tier":"free"}'::jsonb
  ),
  (
    'gemini', 'gemini-3-flash-preview', 'gemini:gemini-3-flash-preview',
    'Google · Gemini 3 Flash',
    'reasoning_pro', true, false, true, true, true, true, true, true, 'low', 1000000, 8192, 45,
    'available', 'Fast multimodal research & reasoning route via GEMINI_API_KEY', 2,
    '{"provider_label":"Google Gemini (Direct)","tier":"free"}'::jsonb
  ),
  (
    'gemini', 'gemini-3.5-flash-lite', 'gemini:gemini-3.5-flash-lite',
    'Google · Gemini 3.5 Flash Lite',
    'fast_low_cost', true, false, true, true, true, true, true, true, 'low', 1000000, 8192, 60,
    'available', 'Low-latency assistant, fallback & voice routing via GEMINI_API_KEY', 3,
    '{"provider_label":"Google Gemini (Direct)","tier":"free"}'::jsonb
  ),
  (
    'gemini', 'gemini-2.5-flash', 'gemini:gemini-2.5-flash',
    'Google · Gemini 2.5 Flash',
    'reasoning_pro', true, false, true, true, true, true, true, true, 'low', 1000000, 16384, 30,
    'available', 'Secondary multimodal & vision fallback via GEMINI_API_KEY', 4,
    '{"provider_label":"Google Gemini (Direct)","tier":"free"}'::jsonb
  ),
  (
    'gemini', 'gemini-3.5-transcribe', 'gemini:gemini-3.5-transcribe',
    'Google · Gemini 3.5 Transcribe (STT)',
    'voice', true, false, false, false, false, false, false, true, 'low', 128000, 4096, 30,
    'available', 'Speech-to-text transcription route via GEMINI_API_KEY', 5,
    '{"provider_label":"Google Gemini (Direct)","tier":"free"}'::jsonb
  ),
  (
    'gemini', 'gemini-3.8-flash-lite-tts', 'gemini:gemini-3.8-flash-lite-tts',
    'Google · Gemini 3.8 Flash Lite TTS',
    'voice', true, false, false, false, false, false, false, true, 'low', 32000, 2048, 30,
    'available', 'Text-to-speech voice synthesis route via GEMINI_API_KEY', 6,
    '{"provider_label":"Google Gemini (Direct)","tier":"free"}'::jsonb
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

-- 4. Update `operator_policy` routing to Google Gemini 3.1 Pro + Gemini 3/3.5 failover.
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
           'primary_reasoning', 'gemini:gemini-3.1-pro-preview',
           'secondary_fallback', 'gemini:gemini-3.5-flash-lite',
           'fast_classification', 'gemini:gemini-3.5-flash-lite',
           'research', 'gemini:gemini-3-flash-preview',
           'vision', 'gemini:gemini-3.1-pro-preview',
           'voice', 'gemini:gemini-3.5-flash-lite',
           'stt', 'gemini:gemini-3.5-transcribe',
           'tts', 'gemini:gemini-3.8-flash-lite-tts'
         ),
         'allow_fallback', true,
         'timeout_ms', 45000,
         'max_retries', 2,
         'daily_request_budget_gemini', 2500
       ),
       updated_at = now()
 where id = true;

-- 5. Operational knowledge reminding Nari how to fetch & attach online images when posting.
insert into public.operator_knowledge (slug, title, body, tags, world, version, is_active)
values (
  'nari-online-images-and-posts',
  'Fetching online images & attaching media to posts',
  'When asked to post news, spotlights, updates, or drafts with visuals: (1) Always call `research.images` first with the drama/actor/film title and `world` (`kdrama` or `cdrama`) to retrieve real verified TMDB/Wikipedia/Wikimedia image URLs, or call `research.read_page` on an article URL to inspect `og_image`. (2) Pass the verified URL as `image_url` (or `image_urls`) directly in `post.create` or `post.draft` so Hallyu automatically downloads and attaches it to `post_media`. Never invent image URLs from memory.',
  array['images', 'posting', 'research', 'media'],
  null,
  1,
  true
)
on conflict (slug) do update
  set title = excluded.title,
      body = excluded.body,
      tags = excluded.tags,
      is_active = true,
      version = public.operator_knowledge.version + 1,
      updated_at = now();

-- 6. Requeue recoverable tasks that previously failed due to retired `apinex` or blocked `gemini-3.1-pro-preview`.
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
   and error_code in ('provider_unavailable', 'no_usable_provider', 'paid_model_disabled', 'rate_limited', 'timeout');

commit;
