-- 97: Reconcile live Nov 16-17 Nari & Campaign schema extensions into the repository
-- Idempotent migration aligning repository migrations (00..96) with the live database schema
-- without dropping or overwriting existing production data or legacy `hallyu_operator_*` tables.

set check_function_bodies = off;

begin;

-- ─────────────────────────────────────────────────────────────────────────────
-- 1. Reconcile `operator_model` & `operator_provider` compatibility
-- ─────────────────────────────────────────────────────────────────────────────
create table if not exists public.operator_model (
  id                        uuid primary key default gen_random_uuid(),
  provider_id               text not null references public.operator_provider (provider) on delete cascade,
  model_id                  text not null,
  route_key                 text not null unique,
  label                     text not null,
  tier                      text not null default 'standard',
  enabled                   boolean not null default true,
  is_default                boolean not null default false,
  supports_tools            boolean not null default true,
  supports_vision           boolean not null default false,
  supports_streaming        boolean not null default true,
  supports_json             boolean not null default true,
  supports_reasoning        boolean not null default false,
  default_reasoning_effort  text,
  context_window            integer not null default 128000,
  max_output_tokens         integer not null default 4096,
  rpm_limit                 integer,
  health_status             text not null default 'unknown',
  health_reason             text,
  known_substitution_target text,
  last_verified_at          timestamptz,
  avg_latency_ms            integer,
  sort_order                integer not null default 100,
  metadata                  jsonb not null default '{}'::jsonb,
  created_at                timestamptz not null default now(),
  updated_at                timestamptz not null default now(),
  constraint operator_model_provider_model_unique unique (provider_id, model_id)
);

alter table public.operator_model enable row level security;
alter table public.operator_model force row level security;

drop policy if exists operator_model_admin_all on public.operator_model;
drop policy if exists operator_model_moderator_read on public.operator_model;
create policy operator_model_admin_all
  on public.operator_model
  for all
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

create policy operator_model_moderator_read
  on public.operator_model
  for select
  to authenticated
  using (public.is_moderator());

-- ─────────────────────────────────────────────────────────────────────────────
-- 2. Reconcile `operator_conversation`, `operator_task`, `operator_provider_usage`
-- ─────────────────────────────────────────────────────────────────────────────
alter table public.operator_conversation
  add column if not exists preferred_provider text references public.operator_provider (provider) on delete set null,
  add column if not exists preferred_model text,
  add column if not exists routing_mode text not null default 'manual',
  add column if not exists allow_failover boolean not null default false,
  add column if not exists voice_reply_enabled boolean not null default false;

alter table public.operator_task
  add column if not exists verification_summary jsonb not null default '{}'::jsonb,
  add column if not exists requested_provider text,
  add column if not exists requested_model text,
  add column if not exists served_provider text,
  add column if not exists served_model text,
  add column if not exists model_substituted boolean not null default false,
  add column if not exists substitution_reason text,
  add column if not exists fallback_used boolean not null default false,
  add column if not exists cancelled_by uuid references public.profiles (id) on delete set null,
  add column if not exists cancelled_at timestamptz;

alter table public.operator_provider_usage
  add column if not exists requested_model text,
  add column if not exists served_model text,
  add column if not exists substituted boolean not null default false,
  add column if not exists substitution_reason text,
  add column if not exists provider_request_id text,
  add column if not exists fallback_from_provider text,
  add column if not exists fallback_from_model text;

-- ─────────────────────────────────────────────────────────────────────────────
-- 3. Reconcile `operator_post_draft`, `operator_memory`, `operator_knowledge_revision`
-- ─────────────────────────────────────────────────────────────────────────────
create table if not exists public.operator_post_draft (
  id                 uuid primary key default gen_random_uuid(),
  author_id          uuid not null references public.profiles (id) on delete cascade,
  created_by_task_id uuid references public.operator_task (id) on delete set null,
  conversation_id    uuid references public.operator_conversation (id) on delete set null,
  approval_id        uuid references public.operator_approval (id) on delete set null,
  published_post_id  uuid references public.posts (id) on delete set null,
  world              text,
  post_type          public.post_type not null default 'post',
  title              text,
  body               text not null,
  spoiler            public.spoiler_level not null default 'none',
  title_id           uuid references public.titles (id) on delete set null,
  hashtags           text[] not null default '{}'::text[],
  poll_question      text,
  poll_options       text[] not null default '{}'::text[],
  media_refs         jsonb not null default '[]'::jsonb,
  source_refs        jsonb not null default '[]'::jsonb,
  duplicate_warning  text,
  status             text not null default 'draft',
  reviewed_by        uuid references public.profiles (id) on delete set null,
  reviewed_at        timestamptz,
  published_at       timestamptz,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  constraint operator_post_draft_status_check check (status in ('draft', 'awaiting_approval', 'approved', 'published', 'rejected', 'archived'))
);

alter table public.operator_post_draft enable row level security;
alter table public.operator_post_draft force row level security;

drop policy if exists operator_post_draft_admin_all on public.operator_post_draft;
create policy operator_post_draft_admin_all
  on public.operator_post_draft
  for all
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

alter table public.operator_memory
  add column if not exists category text not null default 'fact',
  add column if not exists visibility text not null default 'admin_only',
  add column if not exists confirmed_by_owner boolean not null default false,
  add column if not exists provenance jsonb not null default '{}'::jsonb,
  add column if not exists archived_at timestamptz,
  add column if not exists created_by uuid references public.profiles (id) on delete set null;

alter table public.operator_knowledge
  add column if not exists visibility text not null default 'staff',
  add column if not exists source_url text;

create table if not exists public.operator_knowledge_revision (
  id           uuid primary key default gen_random_uuid(),
  knowledge_id uuid not null references public.operator_knowledge (id) on delete cascade,
  version      integer not null,
  title        text not null,
  body         text not null,
  source_url   text,
  visibility   text not null default 'staff',
  tags         text[] not null default '{}'::text[],
  is_active    boolean not null default true,
  edited_by    uuid references public.profiles (id) on delete set null,
  created_at   timestamptz not null default now()
);

alter table public.operator_knowledge_revision enable row level security;
alter table public.operator_knowledge_revision force row level security;

drop policy if exists operator_knowledge_revision_admin_read on public.operator_knowledge_revision;
create policy operator_knowledge_revision_admin_read
  on public.operator_knowledge_revision
  for select
  to authenticated
  using (public.is_admin());

-- ─────────────────────────────────────────────────────────────────────────────
-- 4. Reconcile `operator_campaign`, `operator_campaign_action`, `operator_schedule`, `operator_research_item`
-- ─────────────────────────────────────────────────────────────────────────────
alter table public.operator_campaign
  add column if not exists campaign_type text not null default 'debate',
  add column if not exists rules text,
  add column if not exists cadence text,
  add column if not exists moderation_rules text,
  add column if not exists target_surfaces text[] not null default '{feed,events}'::text[],
  add column if not exists linked_event_id uuid references public.hallyu_events (id) on delete set null,
  add column if not exists closing_post_id uuid references public.posts (id) on delete set null,
  add column if not exists summary_report text,
  add column if not exists requires_approval boolean not null default false,
  add column if not exists approved_by uuid references public.profiles (id) on delete set null,
  add column if not exists description text not null default '',
  add column if not exists objective text not null default '',
  add column if not exists timezone text not null default 'UTC',
  add column if not exists version integer not null default 1,
  add column if not exists ballot_month date;

create table if not exists public.operator_campaign_action (
  id          uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references public.operator_campaign (id) on delete cascade,
  series_id   uuid not null,
  occurrence  integer not null default 0,
  repeat_days integer not null default 0,
  body        text not null,
  timezone    text not null default 'UTC',
  run_at      timestamptz not null,
  approved_by uuid references public.profiles (id) on delete set null,
  approved_at timestamptz not null default now(),
  status      text not null default 'scheduled',
  post_id     uuid references public.posts (id) on delete set null,
  finished_at timestamptz,
  error_code  text
);

alter table public.operator_campaign_action enable row level security;
alter table public.operator_campaign_action force row level security;

drop policy if exists campaign_action_admin_read on public.operator_campaign_action;
create policy campaign_action_admin_read
  on public.operator_campaign_action
  for select
  to authenticated
  using (public.is_admin());

alter table public.operator_schedule
  add column if not exists label text,
  add column if not exists description text,
  add column if not exists timezone text not null default 'UTC',
  add column if not exists schedule_kind text not null default 'interval',
  add column if not exists cron_hint text,
  add column if not exists max_runs integer,
  add column if not exists run_count integer not null default 0,
  add column if not exists paused_reason text,
  add column if not exists created_by uuid references public.profiles (id) on delete set null,
  add column if not exists last_status text;

alter table public.operator_research_item
  add column if not exists event_at timestamptz,
  add column if not exists uncertainty text,
  add column if not exists retrieved_at timestamptz not null default now();

-- ─────────────────────────────────────────────────────────────────────────────
-- 5. Reconcile `operator_approval`, `operator_voice_request`, `operator_voice_turn`, `operator_acceptance_run`
-- ─────────────────────────────────────────────────────────────────────────────
alter table public.operator_approval
  add column if not exists expires_at timestamptz not null default (now() + interval '24 hours'),
  add column if not exists consumed_at timestamptz;

create table if not exists public.operator_voice_request (
  id         uuid primary key default gen_random_uuid(),
  actor_id   uuid not null references public.profiles (id) on delete cascade,
  action     text not null,
  model      text not null,
  outcome    text not null default 'pending',
  usage      jsonb,
  error_code text,
  created_at timestamptz not null default now()
);

alter table public.operator_voice_request enable row level security;
alter table public.operator_voice_request force row level security;

drop policy if exists operator_voice_request_admin_read on public.operator_voice_request;
create policy operator_voice_request_admin_read
  on public.operator_voice_request
  for select
  to authenticated
  using (public.is_admin());

create table if not exists public.operator_voice_turn (
  id                       uuid primary key default gen_random_uuid(),
  conversation_id          uuid references public.operator_conversation (id) on delete set null,
  actor_id                 uuid references public.profiles (id) on delete set null,
  task_id                  uuid references public.operator_task (id) on delete set null,
  mode                     text not null default 'dm_voice',
  stt_model                text,
  tts_model                text,
  reasoning_provider       text,
  reasoning_model          text,
  input_duration_ms        integer,
  transcript               text,
  spoken_summary           text,
  audio_storage_path       text,
  reply_audio_storage_path text,
  status                   text not null default 'received',
  error_detail             text,
  latency_ms               integer,
  created_at               timestamptz not null default now()
);

alter table public.operator_voice_turn enable row level security;
alter table public.operator_voice_turn force row level security;

drop policy if exists operator_voice_turn_admin_all on public.operator_voice_turn;
create policy operator_voice_turn_admin_all
  on public.operator_voice_turn
  for all
  to authenticated
  using (public.is_admin())
  with check (public.is_admin());

create table if not exists public.operator_acceptance_run (
  id               uuid primary key default gen_random_uuid(),
  state            text not null default 'running' check (state in ('running', 'finished', 'failed')),
  fixture_user_ids uuid[] not null default '{}'::uuid[],
  created_at       timestamptz not null default now(),
  finished_at      timestamptz
);

alter table public.operator_acceptance_run enable row level security;
alter table public.operator_acceptance_run force row level security;

drop policy if exists operator_acceptance_run_admin_read on public.operator_acceptance_run;
create policy operator_acceptance_run_admin_read
  on public.operator_acceptance_run
  for select
  to authenticated
  using (public.is_admin());

commit;
