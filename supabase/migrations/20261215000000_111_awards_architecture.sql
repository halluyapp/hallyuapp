-- 111 — Hallyu Awards: permanent multi-world awards architecture.
--
-- Builds the empty, admin-configurable structures only: editions -> programs -> categories ->
-- nominees, plus votes, results, recognitions, announcements, share assets and audit logs.
-- NO real nominees, categories, titles, vote totals or winners are seeded here (spec §2).
-- Campaign times are stored in UTC and displayed in Africa/Lagos (spec §7).
--
-- Idempotent: plain CREATE TYPE / CREATE TABLE IF NOT EXISTS / CREATE OR REPLACE FUNCTION so a
-- re-run only ever hits the "already exists" states scripts/ci/apply-migrations.mjs tolerates.

create type public.award_edition_status as enum ('draft','scheduled','open','closing_soon','closed','verifying','published','archived');
create type public.award_program_family as enum ('monthly','annual','fans_choice');
create type public.award_category_status as enum ('draft','scheduled','open','closed','verifying','published','archived');
create type public.award_nominee_kind as enum ('title','person','character','production','soundtrack','other');

create table if not exists public.award_editions (
  id          uuid primary key default gen_random_uuid(),
  slug        text not null unique,
  title       text not null,
  year        integer not null check (year between 1990 and 2200),
  status      award_edition_status not null default 'draft',
  opens_at    timestamptz,
  closes_at   timestamptz,
  timezone    text not null default 'Africa/Lagos',
  created_by  uuid,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create table if not exists public.award_programs (
  id           uuid primary key default gen_random_uuid(),
  edition_id   uuid not null references public.award_editions(id) on delete cascade,
  family       award_program_family not null,
  slug         text not null,
  title        text not null,
  world_scope  text,
  description  text,
  sort         integer not null default 0,
  enabled      boolean not null default true,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  unique (edition_id, slug)
);

create table if not exists public.award_categories (
  id               uuid primary key default gen_random_uuid(),
  program_id       uuid not null references public.award_programs(id) on delete cascade,
  slug             text not null,
  title            text not null,
  description      text,
  scope            text,
  nominee_kind     award_nominee_kind not null default 'title',
  nominee_limit    integer not null default 7 check (nominee_limit between 1 and 100),
  votes_visible    boolean not null default true,
  allow_vote_edit  boolean not null default false,
  tie_rule         text not null default 'shared' check (tie_rule in ('shared','jury','random')),
  status           award_category_status not null default 'draft',
  opens_at         timestamptz,
  closes_at        timestamptz,
  share_cards      text[] not null default array['campaign','category','winner'],
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  unique (program_id, slug)
);

create table if not exists public.award_nominees (
  id               uuid primary key default gen_random_uuid(),
  category_id      uuid not null references public.award_categories(id) on delete cascade,
  kind             award_nominee_kind not null default 'title',
  display_name     text not null,
  subtitle         text,
  editorial        text,
  tmdb_id          integer,
  tmdb_media_type  text check (tmdb_media_type in ('tv','movie','person')),
  image_path       text,
  sort             integer not null default 0,
  external_ref     text,
  archived         boolean not null default false,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now()
);
create unique index if not exists award_nominees_category_external_ref
  on public.award_nominees (category_id, external_ref) where external_ref is not null;
create index if not exists award_nominees_category_sort on public.award_nominees (category_id, sort);

-- One valid vote per member per category. Edits update the same row (only when the category
-- allows it); server-side RPCs are the only writers (no client can touch totals).
create table if not exists public.award_votes (
  id           uuid primary key default gen_random_uuid(),
  category_id  uuid not null references public.award_categories(id) on delete cascade,
  nominee_id   uuid not null references public.award_nominees(id) on delete cascade,
  voter_id     uuid not null,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now(),
  unique (category_id, voter_id)
);
create index if not exists award_votes_nominee on public.award_votes (nominee_id);
create index if not exists award_votes_category on public.award_votes (category_id);

create table if not exists public.award_results (
  id                  uuid primary key default gen_random_uuid(),
  category_id         uuid not null unique references public.award_categories(id) on delete cascade,
  winner_nominee_id   uuid not null references public.award_nominees(id),
  runner_up_1_id      uuid references public.award_nominees(id),
  runner_up_2_id      uuid references public.award_nominees(id),
  total_votes         integer not null default 0,
  final_counts        jsonb not null default '{}'::jsonb,
  tie_note            text,
  verified_by         uuid,
  published_by        uuid,
  published_at        timestamptz,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now()
);

-- Structured, permanent winner recognition (spec §10.3) — not baked into one image.
create table if not exists public.award_recognitions (
  id                  uuid primary key default gen_random_uuid(),
  result_id           uuid not null references public.award_results(id) on delete cascade,
  edition_id          uuid not null references public.award_editions(id) on delete cascade,
  category_id         uuid not null references public.award_categories(id) on delete cascade,
  winner_nominee_id   uuid not null references public.award_nominees(id) on delete cascade,
  kind                text not null default 'winner' check (kind in ('winner','runner_up_1','runner_up_2')),
  emblem              text not null default 'hallyu-awards-winner',
  metadata            jsonb not null default '{}'::jsonb,
  created_at          timestamptz not null default now(),
  unique (result_id, kind)
);

create table if not exists public.award_announcements (
  id           uuid primary key default gen_random_uuid(),
  edition_id   uuid references public.award_editions(id) on delete cascade,
  category_id  uuid references public.award_categories(id) on delete cascade,
  type         text not null check (type in ('campaign','deadline','extension','results','winner','custom')),
  title        text not null,
  body         text not null,
  status       text not null default 'draft' check (status in ('draft','approved','sent')),
  created_by   uuid,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);

create table if not exists public.award_share_assets (
  id           uuid primary key default gen_random_uuid(),
  subject_type text not null check (subject_type in ('campaign','program','category','nominee','result')),
  subject_id   uuid not null,
  template     text not null,
  variant      text not null check (variant in ('portrait','square')),
  url          text,
  qr_url       text,
  status       text not null default 'draft' check (status in ('draft','preview','published','failed')),
  created_by   uuid,
  created_at   timestamptz not null default now()
);

create table if not exists public.award_audit_logs (
  id            uuid primary key default gen_random_uuid(),
  actor_id      uuid,
  actor_kind    text not null default 'admin' check (actor_kind in ('admin','ai','system')),
  action        text not null,
  subject_type  text,
  subject_id    uuid,
  before        jsonb,
  after         jsonb,
  reason        text,
  created_at    timestamptz not null default now()
);
create index if not exists award_audit_created on public.award_audit_logs (created_at desc);

create or replace function public.awards_touch_updated_at() returns trigger
language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists award_editions_touch on public.award_editions;
create trigger award_editions_touch before update on public.award_editions
  for each row execute function public.awards_touch_updated_at();
drop trigger if exists award_programs_touch on public.award_programs;
create trigger award_programs_touch before update on public.award_programs
  for each row execute function public.awards_touch_updated_at();
drop trigger if exists award_categories_touch on public.award_categories;
create trigger award_categories_touch before update on public.award_categories
  for each row execute function public.awards_touch_updated_at();
drop trigger if exists award_nominees_touch on public.award_nominees;
create trigger award_nominees_touch before update on public.award_nominees
  for each row execute function public.awards_touch_updated_at();
drop trigger if exists award_votes_touch on public.award_votes;
create trigger award_votes_touch before update on public.award_votes
  for each row execute function public.awards_touch_updated_at();
drop trigger if exists award_results_touch on public.award_results;
create trigger award_results_touch before update on public.award_results
  for each row execute function public.awards_touch_updated_at();
drop trigger if exists award_announcements_touch on public.award_announcements;
create trigger award_announcements_touch before update on public.award_announcements
  for each row execute function public.awards_touch_updated_at();

-- ── Row level security ────────────────────────────────────────────────────────────────────────
alter table public.award_editions enable row level security;
alter table public.award_programs enable row level security;
alter table public.award_categories enable row level security;
alter table public.award_nominees enable row level security;
alter table public.award_votes enable row level security;
alter table public.award_results enable row level security;
alter table public.award_recognitions enable row level security;
alter table public.award_announcements enable row level security;
alter table public.award_share_assets enable row level security;
alter table public.award_audit_logs enable row level security;

-- Public may read everything except drafts and raw votes/audit; admins manage everything.
drop policy if exists award_editions_read on public.award_editions;
create policy award_editions_read on public.award_editions for select
  to anon, authenticated using (status <> 'draft' or public.is_admin());
drop policy if exists award_editions_admin on public.award_editions;
create policy award_editions_admin on public.award_editions for all
  to authenticated using (public.is_admin()) with check (public.is_admin());

drop policy if exists award_programs_read on public.award_programs;
create policy award_programs_read on public.award_programs for select
  to anon, authenticated using (
    enabled and exists (
      select 1 from public.award_editions e
      where e.id = award_programs.edition_id and e.status <> 'draft'
    ) or public.is_admin()
  );
drop policy if exists award_programs_admin on public.award_programs;
create policy award_programs_admin on public.award_programs for all
  to authenticated using (public.is_admin()) with check (public.is_admin());

drop policy if exists award_categories_read on public.award_categories;
create policy award_categories_read on public.award_categories for select
  to anon, authenticated using (status <> 'draft' or public.is_admin());
drop policy if exists award_categories_admin on public.award_categories;
create policy award_categories_admin on public.award_categories for all
  to authenticated using (public.is_admin()) with check (public.is_admin());

drop policy if exists award_nominees_read on public.award_nominees;
create policy award_nominees_read on public.award_nominees for select
  to anon, authenticated using (
    not archived and exists (
      select 1 from public.award_categories c
      where c.id = award_nominees.category_id and c.status <> 'draft'
    ) or public.is_admin()
  );
drop policy if exists award_nominees_admin on public.award_nominees;
create policy award_nominees_admin on public.award_nominees for all
  to authenticated using (public.is_admin()) with check (public.is_admin());

-- Votes: members read only their own row; nobody writes directly — RPCs are the only path.
drop policy if exists award_votes_own_read on public.award_votes;
create policy award_votes_own_read on public.award_votes for select
  to authenticated using (voter_id = auth.uid());
drop policy if exists award_votes_own_delete on public.award_votes;
create policy award_votes_own_delete on public.award_votes for delete
  to authenticated using (voter_id = auth.uid() and exists (
    select 1 from public.award_categories c
    where c.id = award_votes.category_id and c.status = 'open' and c.allow_vote_edit
  ));

drop policy if exists award_results_read on public.award_results;
create policy award_results_read on public.award_results for select
  to anon, authenticated using (
    exists (select 1 from public.award_categories c where c.id = award_results.category_id and c.status = 'published')
    or public.is_admin()
  );
drop policy if exists award_results_admin on public.award_results;
create policy award_results_admin on public.award_results for all
  to authenticated using (public.is_admin()) with check (public.is_admin());

drop policy if exists award_recognitions_read on public.award_recognitions;
create policy award_recognitions_read on public.award_recognitions for select
  to anon, authenticated using (true);
drop policy if exists award_recognitions_admin on public.award_recognitions;
create policy award_recognitions_admin on public.award_recognitions for all
  to authenticated using (public.is_admin()) with check (public.is_admin());

drop policy if exists award_announcements_read on public.award_announcements;
create policy award_announcements_read on public.award_announcements for select
  to anon, authenticated using (status = 'sent' or public.is_admin());
drop policy if exists award_announcements_admin on public.award_announcements;
create policy award_announcements_admin on public.award_announcements for all
  to authenticated using (public.is_admin()) with check (public.is_admin());

drop policy if exists award_share_assets_read on public.award_share_assets;
create policy award_share_assets_read on public.award_share_assets for select
  to anon, authenticated using (status = 'published' or public.is_admin());
drop policy if exists award_share_assets_admin on public.award_share_assets;
create policy award_share_assets_admin on public.award_share_assets for all
  to authenticated using (public.is_admin()) with check (public.is_admin());

drop policy if exists award_audit_admin_read on public.award_audit_logs;
create policy award_audit_admin_read on public.award_audit_logs for select
  to authenticated using (public.is_admin());

-- ── Voting RPCs (server-side rule enforcement, spec §9.2) ─────────────────────────────────────
create or replace function public.award_cast_vote(p_category uuid, p_nominee uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  c record;
  existing uuid;
begin
  if v_uid is null then
    raise exception 'authentication_required' using errcode = '42501';
  end if;

  select * into c from award_categories where id = p_category;
  if not found then
    raise exception 'category_not_found' using errcode = 'P0002';
  end if;
  if c.status <> 'open' then
    raise exception 'voting_not_open' using errcode = 'P0001';
  end if;
  if c.opens_at is not null and now() < c.opens_at then
    raise exception 'voting_not_open' using errcode = 'P0001';
  end if;
  if c.closes_at is not null and now() >= c.closes_at then
    raise exception 'voting_closed' using errcode = 'P0001';
  end if;
  if not exists (select 1 from award_nominees n where n.id = p_nominee and n.category_id = p_category and not n.archived) then
    raise exception 'nominee_not_in_category' using errcode = 'P0002';
  end if;

  select nominee_id into existing from award_votes where category_id = p_category and voter_id = v_uid;
  if found then
    if not c.allow_vote_edit then
      if existing = p_nominee then
        return jsonb_build_object('ok', true, 'changed', false, 'nominee_id', p_nominee);
      end if;
      raise exception 'vote_already_cast' using errcode = '23505';
    end if;
    update award_votes set nominee_id = p_nominee where category_id = p_category and voter_id = v_uid;
    return jsonb_build_object('ok', true, 'changed', true, 'nominee_id', p_nominee);
  end if;

  insert into award_votes (category_id, nominee_id, voter_id)
  values (p_category, p_nominee, v_uid);
  return jsonb_build_object('ok', true, 'changed', true, 'nominee_id', p_nominee);
end;
$$;
revoke all on function public.award_cast_vote(uuid, uuid) from public, anon;
grant execute on function public.award_cast_vote(uuid, uuid) to authenticated;

-- Live standings: derived from valid vote rows, only when the category shows results.
create or replace function public.award_category_standings(p_category uuid)
returns table (nominee_id uuid, display_name text, votes bigint, pct numeric)
language plpgsql
security definer
set search_path = public
as $$
declare
  c record;
  total bigint;
begin
  select * into c from award_categories where id = p_category;
  if not found then
    raise exception 'category_not_found' using errcode = 'P0002';
  end if;
  if not c.votes_visible and not public.is_admin() then
    raise exception 'results_not_visible' using errcode = '42501';
  end if;

  select count(*) into total from award_votes where category_id = p_category;
  return query
    select n.id, n.display_name, count(v.id)::bigint,
           case when total > 0 then round(count(v.id)::numeric * 100 / total, 1) else 0 end
    from award_nominees n
    left join award_votes v on v.nominee_id = n.id and v.category_id = p_category
    where n.category_id = p_category and not n.archived
    group by n.id, n.display_name
    order by count(v.id) desc, n.sort asc, n.display_name asc;
end;
$$;
revoke all on function public.award_category_standings(uuid) from public, anon;
grant execute on function public.award_category_standings(uuid) to anon, authenticated;

-- ── Admin campaign controls (audited, spec §7/§9.5/§13.5) ────────────────────────────────────
create or replace function public.award_admin_set_status(p_category uuid, p_status text, p_reason text default null)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  c record;
  before jsonb;
begin
  if not public.is_admin() then raise exception 'admin_required' using errcode = '42501'; end if;
  select * into c from award_categories where id = p_category;
  if not found then raise exception 'category_not_found' using errcode = 'P0002'; end if;
  if p_status not in ('draft','scheduled','open','closed','verifying','published','archived') then
    raise exception 'invalid_status' using errcode = '22023';
  end if;
  -- A published result can never be silently reopened by an ordinary status edit (spec §7).
  if c.status = 'published' and p_status <> 'published' and p_status <> 'archived' then
    raise exception 'published_result_locked' using errcode = '55000';
  end if;
  before := to_jsonb(c);
  update award_categories set status = p_status::award_category_status where id = p_category;
  insert into award_audit_logs (actor_id, actor_kind, action, subject_type, subject_id, before, after, reason)
  values (auth.uid(), 'admin', 'category.status', 'award_category', p_category, before,
          jsonb_build_object('status', p_status), p_reason);
  return jsonb_build_object('ok', true, 'status', p_status);
end;
$$;
revoke all on function public.award_admin_set_status(uuid, text, text) from public, anon, authenticated;
grant execute on function public.award_admin_set_status(uuid, text, text) to authenticated;

create or replace function public.award_admin_extend_deadline(p_category uuid, p_new_closes_at timestamptz, p_reason text default null)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  c record;
begin
  if not public.is_admin() then raise exception 'admin_required' using errcode = '42501'; end if;
  select * into c from award_categories where id = p_category;
  if not found then raise exception 'category_not_found' using errcode = 'P0002'; end if;
  if c.status not in ('scheduled','open','closed') then
    raise exception 'deadline_edit_not_allowed_in_status' using errcode = '55000';
  end if;
  if p_new_closes_at <= now() then
    raise exception 'deadline_must_be_future' using errcode = '22023';
  end if;
  update award_categories set closes_at = p_new_closes_at where id = p_category;
  insert into award_audit_logs (actor_id, actor_kind, action, subject_type, subject_id, before, after, reason)
  values (auth.uid(), 'admin', 'category.deadline_extended', 'award_category', p_category,
          jsonb_build_object('closes_at', c.closes_at),
          jsonb_build_object('closes_at', p_new_closes_at), p_reason);
  return jsonb_build_object('ok', true, 'closes_at', p_new_closes_at);
end;
$$;
revoke all on function public.award_admin_extend_deadline(uuid, timestamptz, text) from public, anon, authenticated;
grant execute on function public.award_admin_extend_deadline(uuid, timestamptz, text) to authenticated;

-- Freeze totals and publish an official result + structured recognition (spec §9.5/§10.2).
create or replace function public.award_admin_publish_result(
  p_category uuid, p_winner uuid, p_ru1 uuid default null, p_ru2 uuid default null,
  p_tie_note text default null, p_force boolean default false
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  c record;
  r record;
  total integer;
  counts jsonb;
  edition uuid;
begin
  if not public.is_admin() then raise exception 'admin_required' using errcode = '42501'; end if;
  select * into c from award_categories where id = p_category;
  if not found then raise exception 'category_not_found' using errcode = 'P0002'; end if;
  if c.status in ('draft','scheduled','open') then
    raise exception 'category_not_closed' using errcode = '55000';
  end if;
  if exists (select 1 from award_results where category_id = p_category) and not p_force then
    raise exception 'result_already_published' using errcode = '23505';
  end if;
  if not exists (select 1 from award_nominees where id = p_winner and category_id = p_category) then
    raise exception 'winner_not_in_category' using errcode = 'P0002';
  end if;

  select count(*) into total from award_votes where category_id = p_category;
  select coalesce(jsonb_object_agg(nominee_id, cnt), '{}'::jsonb) into counts from (
    select nominee_id, count(*)::int as cnt from award_votes where category_id = p_category group by nominee_id
 ) t;
  select p.edition_id into edition from award_programs p where p.id = c.program_id;

  insert into award_results (category_id, winner_nominee_id, runner_up_1_id, runner_up_2_id,
                             total_votes, final_counts, tie_note, verified_by, published_by, published_at)
  values (p_category, p_winner, p_ru1, p_ru2, total, counts, p_tie_note, auth.uid(), auth.uid(), now())
  on conflict (category_id) do update
    set winner_nominee_id = excluded.winner_nominee_id,
        runner_up_1_id = excluded.runner_up_1_id,
        runner_up_2_id = excluded.runner_up_2_id,
        total_votes = excluded.total_votes,
        final_counts = excluded.final_counts,
        tie_note = excluded.tie_note,
        verified_by = excluded.verified_by,
        published_by = excluded.published_by,
        published_at = now()
  returning id into r;

  delete from award_recognitions where result_id = r.id;
  insert into award_recognitions (result_id, edition_id, category_id, winner_nominee_id, kind)
  values (r.id, edition, p_category, p_winner, 'winner');
  if p_ru1 is not null then
    insert into award_recognitions (result_id, edition_id, category_id, winner_nominee_id, kind)
    values (r.id, edition, p_category, p_ru1, 'runner_up_1');
  end if;
  if p_ru2 is not null then
    insert into award_recognitions (result_id, edition_id, category_id, winner_nominee_id, kind)
    values (r.id, edition, p_category, p_ru2, 'runner_up_2');
  end if;

  update award_categories set status = 'published' where id = p_category;
  insert into award_audit_logs (actor_id, actor_kind, action, subject_type, subject_id, before, after, reason)
  values (auth.uid(), 'admin', 'result.published', 'award_category', p_category,
          jsonb_build_object('status', c.status),
          jsonb_build_object('winner', p_winner, 'total_votes', total), p_tie_note);
  return jsonb_build_object('ok', true, 'result_id', r.id, 'total_votes', total);
end;
$$;
revoke all on function public.award_admin_publish_result(uuid, uuid, uuid, uuid, text, boolean) from public, anon, authenticated;
grant execute on function public.award_admin_publish_result(uuid, uuid, uuid, uuid, text, boolean) to authenticated;

-- Admin read helpers used by the dashboard and the AI Operator's scoped awards tools.
create or replace function public.award_admin_overview()
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  out jsonb;
begin
  if not public.is_admin() then raise exception 'admin_required' using errcode = '42501'; end if;
  select jsonb_build_object(
    'editions', (select count(*) from award_editions),
    'open_categories', (select count(*) from award_categories where status = 'open'),
    'pending_verification', (select count(*) from award_categories where status in ('closed','verifying')),
    'published_results', (select count(*) from award_results where published_at is not null),
    'total_votes', (select count(*) from award_votes),
    'upcoming_deadlines', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'category_id', id, 'title', title, 'closes_at', closes_at) order by closes_at), '[]'::jsonb)
      from award_categories
      where status in ('scheduled','open') and closes_at is not null and closes_at < now() + interval '7 days'
    ),
    'recent_actions', (
      select coalesce(jsonb_agg(jsonb_build_object(
        'action', action, 'subject_type', subject_type, 'created_at', created_at) order by created_at desc), '[]'::jsonb)
      from (select action, subject_type, created_at from award_audit_logs order by created_at desc limit 10) t
    )
  ) into out;
  return out;
end;
$$;
revoke all on function public.award_admin_overview() from public, anon, authenticated;
grant execute on function public.award_admin_overview() to authenticated;
