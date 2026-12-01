-- 103: Identity Link Bridge for Multi-Auth Account Recovery & Nari Chat Ownership
--
-- Supports binding multiple authenticated credentials (e.g. legacy Rork Google `usr_...`
-- subjects AND Supabase Auth UUIDs for Email/Password or Google OAuth) to the SAME
-- canonical `public.profiles` row without creating duplicate accounts or altering the
-- original `profiles.auth_sub`. Also repairs `nari_chat_threads` / `nari_chat_messages`
-- ownership checks to use `public.current_profile_id()` instead of raw `auth.uid()`.

set check_function_bodies = off;

begin;

-- ─────────────────────────────────────────────────────────────────────────────
-- 1. `public.profile_auth_links` Identity Bridge Table
-- ─────────────────────────────────────────────────────────────────────────────
create table if not exists public.profile_auth_links (
  auth_sub   text primary key,
  profile_id uuid not null references public.profiles (id) on delete cascade,
  provider   text not null default 'rork'
    check (provider in ('rork', 'supabase_email', 'supabase_google', 'recovered')),
  created_at timestamptz not null default now()
);

create index if not exists profile_auth_links_profile_id_idx
  on public.profile_auth_links (profile_id);

alter table public.profile_auth_links enable row level security;
alter table public.profile_auth_links force row level security;

drop policy if exists profile_auth_links_select_own on public.profile_auth_links;
create policy profile_auth_links_select_own
  on public.profile_auth_links
  for select
  to authenticated
  using (
    auth_sub = public.user_id()
    or public.is_admin()
  );

-- Backfill all existing profiles so every primary auth_sub is indexed in the link table.
insert into public.profile_auth_links (auth_sub, profile_id, provider)
select
  p.auth_sub,
  p.id,
  case when p.auth_sub like 'usr_%' then 'rork' else 'supabase_email' end
from public.profiles p
where p.auth_sub is not null and btrim(p.auth_sub) <> ''
on conflict (auth_sub) do nothing;

-- ─────────────────────────────────────────────────────────────────────────────
-- 2. Update `current_profile_id`, `current_account_profile_id`, `register_profile`
-- ─────────────────────────────────────────────────────────────────────────────
create or replace function public.current_profile_id()
returns uuid
language sql
stable
security definer
set search_path to 'public', 'pg_temp'
as $$
  select coalesce(
    (
      select p.id
      from public.profiles p
      where p.auth_sub = public.user_id()
        and p.account_status = 'active'
      limit 1
    ),
    (
      select p.id
      from public.profile_auth_links l
      join public.profiles p on p.id = l.profile_id
      where l.auth_sub = public.user_id()
        and p.account_status = 'active'
      limit 1
    )
  );
$$;

create or replace function public.current_account_profile_id()
returns uuid
language sql
stable
security definer
set search_path to 'public', 'pg_temp'
as $$
  select coalesce(
    (
      select p.id
      from public.profiles p
      where p.auth_sub = public.user_id()
        and p.account_status <> 'deleted'
      limit 1
    ),
    (
      select p.id
      from public.profile_auth_links l
      join public.profiles p on p.id = l.profile_id
      where l.auth_sub = public.user_id()
        and p.account_status <> 'deleted'
      limit 1
    )
  );
$$;

create or replace function public.register_profile(p_handle text, p_display_name text)
returns uuid
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $$
declare
  v_sub text := public.user_id();
  v_id uuid;
  v_name text;
begin
  if v_sub is null or btrim(v_sub) = '' then
    raise exception 'sign in required' using errcode = '28000';
  end if;

  perform pg_advisory_xact_lock(hashtextextended('hallyu:register:' || v_sub, 0));

  -- 1. Direct match on profiles.auth_sub
  select id into v_id from public.profiles where auth_sub = v_sub;
  if v_id is not null then
    insert into public.profile_auth_links (auth_sub, profile_id, provider)
    values (v_sub, v_id, case when v_sub like 'usr_%' then 'rork' else 'supabase_email' end)
    on conflict (auth_sub) do nothing;
    return v_id;
  end if;

  -- 2. Bridged match on profile_auth_links (preserves original founder/member profile across providers)
  select p.id into v_id
  from public.profile_auth_links l
  join public.profiles p on p.id = l.profile_id
  where l.auth_sub = v_sub
    and p.account_status <> 'deleted'
  limit 1;
  if v_id is not null then
    return v_id;
  end if;

  -- 3. New member provisioning
  v_id := gen_random_uuid();
  v_name := left(coalesce(nullif(btrim(p_display_name), ''), 'Member'), 40);
  insert into public.profiles (id, auth_sub, handle, display_name)
  values (
    v_id,
    v_sub,
    public.generate_handle(coalesce(nullif(btrim(p_handle), ''), 'member'), v_id),
    v_name
  )
  on conflict (auth_sub) do nothing;

  select id into v_id from public.profiles where auth_sub = v_sub;
  if v_id is null then
    raise exception 'profile provisioning did not produce an application profile' using errcode = 'P0001';
  end if;

  insert into public.profile_auth_links (auth_sub, profile_id, provider)
  values (v_sub, v_id, case when v_sub like 'usr_%' then 'rork' else 'supabase_email' end)
  on conflict (auth_sub) do nothing;

  return v_id;
end;
$$;

-- ─────────────────────────────────────────────────────────────────────────────
-- 3. Fix `nari_chat_threads` & `nari_chat_messages` RLS + owner_id default
-- ─────────────────────────────────────────────────────────────────────────────
alter table public.nari_chat_threads
  alter column owner_id set default public.current_profile_id();

drop policy if exists "nari_chat_threads_owner_all" on public.nari_chat_threads;
create policy "nari_chat_threads_owner_all"
  on public.nari_chat_threads
  for all
  to authenticated
  using (owner_id = public.current_profile_id())
  with check (owner_id = public.current_profile_id());

drop policy if exists "nari_chat_messages_owner_all" on public.nari_chat_messages;
create policy "nari_chat_messages_owner_all"
  on public.nari_chat_messages
  for all
  to authenticated
  using (
    exists (
      select 1
      from public.nari_chat_threads t
      where t.id = nari_chat_messages.thread_id
        and t.owner_id = public.current_profile_id()
    )
  )
  with check (
    exists (
      select 1
      from public.nari_chat_threads t
      where t.id = nari_chat_messages.thread_id
        and t.owner_id = public.current_profile_id()
    )
  );

commit;
