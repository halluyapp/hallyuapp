-- Hallyu stabilization — 95 security & integrity hardening (additive, reversible).
--
-- Reconciled against live database `ltyymanoidagwsapgiql` (Postgres 17.11) on 2026-11-28:
--   1. Pin `search_path = public, pg_temp` on `public.operator_audit_immutable()`.
--   2. Prevent cross-author hijack on `public.posts` (`author_id` immutability trigger +
--      `posts_update_own` USING clause matching owner or moderator).
--   3. Revoke unintended `PUBLIC` and `anon` `EXECUTE` grants on internal `operator_*` helpers,
--      triggers, and authenticated-only RPCs (`list_conversations`, `list_direct_messages`,
--      `list_support_tickets`, `my_verification_status`, `send_ceo_broadcast`,
--      `send_nari_direct_message`, `operator_set_active_model`,
--      `operator_set_conversation_preferences`, `operator_get_dm_workspace_state`).
--   4. Add a surrogate UUID primary key (`id`) to `public.mutes` while preserving both partial
--      unique indexes (`mutes_user_unique`, `mutes_title_unique`).
--   5. Add missing B-tree indexes on high-traffic social, notification, and tracker foreign keys.
--
-- Rollback notes:
--   - `operator_audit_immutable()`: `alter function public.operator_audit_immutable() reset search_path;`
--   - `posts` trigger/policy: drop `posts_guard_author_immutable` trigger & function; restore prior policy.
--   - `REVOKE`/`GRANT`: re-grant prior privileges on specific signatures if needed.
--   - `mutes`: `alter table public.mutes drop constraint if exists mutes_pkey, drop column if exists id;`
--   - Indexes: `drop index if exists <index_name>;`

set check_function_bodies = off;

-- ---------------------------------------------------------------------------------------------
-- 1. Pin search_path on operator_audit_immutable()
-- ---------------------------------------------------------------------------------------------

do $$
begin
  if to_regprocedure('public.operator_audit_immutable()') is not null then
    alter function public.operator_audit_immutable() set search_path = public, pg_temp;
  end if;
end
$$;

-- ---------------------------------------------------------------------------------------------
-- 2. Harden public.posts UPDATE ownership & author_id immutability
-- ---------------------------------------------------------------------------------------------

create or replace function public.guard_post_author_immutable()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if new.author_id is distinct from old.author_id
     and auth.role() <> 'service_role'
     and not public.is_admin() then
    raise exception 'post author_id cannot be reassigned'
      using errcode = 'insufficient_privilege';
  end if;
  return new;
end;
$$;

drop trigger if exists posts_guard_author_immutable on public.posts;
create trigger posts_guard_author_immutable
  before update on public.posts
  for each row execute function public.guard_post_author_immutable();

drop policy if exists posts_update_own on public.posts;
create policy posts_update_own
  on public.posts
  for update
  to authenticated
  using (
    author_id = public.current_profile_id()
    or public.is_moderator()
  )
  with check (
    (
      author_id = public.current_profile_id()
      and state in ('active'::public.content_state, 'deleted'::public.content_state)
      and exists (
        select 1
        from public.profiles p
        where p.id = public.current_profile_id()
          and p.account_status = 'active'::public.account_status
      )
    )
    or public.is_moderator()
  );

-- ---------------------------------------------------------------------------------------------
-- 3. Revoke unintended PUBLIC & anon EXECUTE grants (service-role / trigger / authenticated)
-- ---------------------------------------------------------------------------------------------

do $$
begin
  -- 3a. Internal operator & worker functions (service_role only)
  if to_regprocedure('public.operator_audit_write(text,text,uuid,uuid,text,text,text,jsonb)') is not null then
    revoke all on function public.operator_audit_write(text,text,uuid,uuid,text,text,text,jsonb) from public, anon, authenticated;
    grant execute on function public.operator_audit_write(text,text,uuid,uuid,text,text,text,jsonb) to service_role;
  end if;

  if to_regprocedure('public.operator_claim_task(text,integer)') is not null then
    revoke all on function public.operator_claim_task(text,integer) from public, anon, authenticated;
    grant execute on function public.operator_claim_task(text,integer) to service_role;
  end if;

  if to_regprocedure('public.operator_complete_task(uuid,jsonb)') is not null then
    revoke all on function public.operator_complete_task(uuid,jsonb) from public, anon, authenticated;
    grant execute on function public.operator_complete_task(uuid,jsonb) to service_role;
  end if;

  if to_regprocedure('public.operator_conversation_context(uuid,integer)') is not null then
    revoke all on function public.operator_conversation_context(uuid,integer) from public, anon, authenticated;
    grant execute on function public.operator_conversation_context(uuid,integer) to service_role;
  end if;

  if to_regprocedure('public.operator_create_task(text,jsonb,uuid,uuid,text,uuid,text,integer,uuid)') is not null then
    revoke all on function public.operator_create_task(text,jsonb,uuid,uuid,text,uuid,text,integer,uuid) from public, anon, authenticated;
    grant execute on function public.operator_create_task(text,jsonb,uuid,uuid,text,uuid,text,integer,uuid) to service_role;
  end if;

  if to_regprocedure('public.operator_enqueue_event(text,text,text,uuid,uuid,text,uuid,jsonb,text)') is not null then
    revoke all on function public.operator_enqueue_event(text,text,text,uuid,uuid,text,uuid,jsonb,text) from public, anon, authenticated;
    grant execute on function public.operator_enqueue_event(text,text,text,uuid,uuid,text,uuid,jsonb,text) to service_role;
  end if;

  if to_regprocedure('public.operator_ensure_conversation(text,uuid,uuid,text)') is not null then
    revoke all on function public.operator_ensure_conversation(text,uuid,uuid,text) from public, anon, authenticated;
    grant execute on function public.operator_ensure_conversation(text,uuid,uuid,text) to service_role;
  end if;

  if to_regprocedure('public.operator_fail_task(uuid,text,text,boolean)') is not null then
    revoke all on function public.operator_fail_task(uuid,text,text,boolean) from public, anon, authenticated;
    grant execute on function public.operator_fail_task(uuid,text,text,boolean) to service_role;
  end if;

  if to_regprocedure('public.operator_heartbeat(text,text,jsonb)') is not null then
    revoke all on function public.operator_heartbeat(text,text,jsonb) from public, anon, authenticated;
    grant execute on function public.operator_heartbeat(text,text,jsonb) to service_role;
  end if;

  if to_regprocedure('public.operator_heartbeat(text,text,jsonb,integer,text)') is not null then
    revoke all on function public.operator_heartbeat(text,text,jsonb,integer,text) from public, anon, authenticated;
    grant execute on function public.operator_heartbeat(text,text,jsonb,integer,text) to service_role;
  end if;

  if to_regprocedure('public.operator_record_usage(text,text,text,uuid,integer,integer,integer,numeric,integer,integer,text)') is not null then
    revoke all on function public.operator_record_usage(text,text,text,uuid,integer,integer,integer,numeric,integer,integer,text) from public, anon, authenticated;
    grant execute on function public.operator_record_usage(text,text,text,uuid,integer,integer,integer,numeric,integer,integer,text) to service_role;
  end if;

  if to_regprocedure('public.operator_recover_stale_tasks()') is not null then
    revoke all on function public.operator_recover_stale_tasks() from public, anon, authenticated;
    grant execute on function public.operator_recover_stale_tasks() to service_role;
  end if;

  if to_regprocedure('public.operator_scheduler_sweep()') is not null then
    revoke all on function public.operator_scheduler_sweep() from public, anon, authenticated;
    grant execute on function public.operator_scheduler_sweep() to service_role;
  end if;

  if to_regprocedure('public.operator_scheduler_tick()') is not null then
    revoke all on function public.operator_scheduler_tick() from public, anon, authenticated;
    grant execute on function public.operator_scheduler_tick() to service_role;
  end if;

  if to_regprocedure('public.operator_verify_worker(text)') is not null then
    revoke all on function public.operator_verify_worker(text) from public, anon, authenticated;
    grant execute on function public.operator_verify_worker(text) to service_role;
  end if;

  if to_regprocedure('public.operator_transition_task(uuid,text,text)') is not null then
    revoke all on function public.operator_transition_task(uuid,text,text) from public, anon, authenticated;
    grant execute on function public.operator_transition_task(uuid,text,text) to service_role;
  end if;

  if to_regprocedure('public.operator_is_staff(uuid)') is not null then
    revoke all on function public.operator_is_staff(uuid) from public, anon, authenticated;
    grant execute on function public.operator_is_staff(uuid) to service_role;
  end if;

  if to_regprocedure('public.operator_staff_profile_id()') is not null then
    revoke all on function public.operator_staff_profile_id() from public, anon, authenticated;
    grant execute on function public.operator_staff_profile_id() to service_role;
  end if;

  if to_regprocedure('public.operator_send_staff_message(uuid,text,uuid)') is not null then
    revoke all on function public.operator_send_staff_message(uuid,text,uuid) from public, anon, authenticated;
    grant execute on function public.operator_send_staff_message(uuid,text,uuid) to service_role;
  end if;

  -- 3b. Trigger functions (execute implicitly via table triggers; block direct RPC invocation)
  if to_regprocedure('public.operator_audit_immutable()') is not null then
    revoke all on function public.operator_audit_immutable() from public, anon, authenticated;
  end if;
  if to_regprocedure('public.operator_ballot_immutable()') is not null then
    revoke all on function public.operator_ballot_immutable() from public, anon, authenticated;
  end if;
  if to_regprocedure('public.operator_approval_snapshot()') is not null then
    revoke all on function public.operator_approval_snapshot() from public, anon, authenticated;
  end if;
  if to_regprocedure('public.operator_capture_member_dm()') is not null then
    revoke all on function public.operator_capture_member_dm() from public, anon, authenticated;
  end if;
  if to_regprocedure('public.operator_capture_mention()') is not null then
    revoke all on function public.operator_capture_mention() from public, anon, authenticated;
  end if;
  if to_regprocedure('public.operator_dispatch_task()') is not null then
    revoke all on function public.operator_dispatch_task() from public, anon, authenticated;
  end if;
  if to_regprocedure('public.guard_post_author_immutable()') is not null then
    revoke all on function public.guard_post_author_immutable() from public, anon, authenticated;
  end if;

  -- 3c. Authenticated member / staff RPCs (revoke anon & PUBLIC)
  if to_regprocedure('public.list_conversations(integer)') is not null then
    revoke all on function public.list_conversations(integer) from public, anon;
    grant execute on function public.list_conversations(integer) to authenticated, service_role;
  end if;

  if to_regprocedure('public.list_direct_messages(text,integer)') is not null then
    revoke all on function public.list_direct_messages(text,integer) from public, anon;
    grant execute on function public.list_direct_messages(text,integer) to authenticated, service_role;
  end if;

  if to_regprocedure('public.list_direct_messages(text,integer,timestamptz)') is not null then
    revoke all on function public.list_direct_messages(text,integer,timestamptz) from public, anon;
    grant execute on function public.list_direct_messages(text,integer,timestamptz) to authenticated, service_role;
  end if;

  if to_regprocedure('public.list_support_tickets(text,integer)') is not null then
    revoke all on function public.list_support_tickets(text,integer) from public, anon;
    grant execute on function public.list_support_tickets(text,integer) to authenticated, service_role;
  end if;

  if to_regprocedure('public.my_verification_status()') is not null then
    revoke all on function public.my_verification_status() from public, anon;
    grant execute on function public.my_verification_status() to authenticated, service_role;
  end if;

  if to_regprocedure('public.send_ceo_broadcast(text,text,text,text)') is not null then
    revoke all on function public.send_ceo_broadcast(text,text,text,text) from public, anon;
    grant execute on function public.send_ceo_broadcast(text,text,text,text) to authenticated, service_role;
  end if;

  if to_regprocedure('public.send_nari_direct_message(text,text,jsonb,text,uuid)') is not null then
    revoke all on function public.send_nari_direct_message(text,text,jsonb,text,uuid) from public, anon;
    grant execute on function public.send_nari_direct_message(text,text,jsonb,text,uuid) to authenticated, service_role;
  end if;

  if to_regprocedure('public.operator_set_active_model(text,text,uuid)') is not null then
    revoke all on function public.operator_set_active_model(text,text,uuid) from public, anon;
    grant execute on function public.operator_set_active_model(text,text,uuid) to authenticated, service_role;
  end if;

  if to_regprocedure('public.operator_get_dm_workspace_state()') is not null then
    revoke all on function public.operator_get_dm_workspace_state() from public, anon;
    grant execute on function public.operator_get_dm_workspace_state() to authenticated, service_role;
  end if;

  if to_regprocedure('public.operator_set_conversation_preferences(uuid,text,text,text,boolean,boolean,boolean)') is not null then
    revoke all on function public.operator_set_conversation_preferences(uuid,text,text,text,boolean,boolean,boolean) from public, anon;
    grant execute on function public.operator_set_conversation_preferences(uuid,text,text,text,boolean,boolean,boolean) to authenticated, service_role;
  end if;
end
$$;

-- ---------------------------------------------------------------------------------------------
-- 4. Surrogate UUID primary key on public.mutes (preserves partial user & title unique keys)
-- ---------------------------------------------------------------------------------------------

alter table public.mutes
  add column if not exists id uuid not null default gen_random_uuid();

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conrelid = 'public.mutes'::regclass
      and contype = 'p'
  ) then
    alter table public.mutes add constraint mutes_pkey primary key (id);
  end if;
end
$$;

-- ---------------------------------------------------------------------------------------------
-- 5. Hot-path foreign-key indexes for social reads, notifications, trackers, and account cleanup
-- ---------------------------------------------------------------------------------------------

create index if not exists comments_reply_to_user_id_idx on public.comments (reply_to_user_id) where reply_to_user_id is not null;
create index if not exists communities_drama_id_idx on public.communities (drama_id) where drama_id is not null;
create index if not exists communities_owner_id_idx on public.communities (owner_id) where owner_id is not null;
create index if not exists direct_messages_sender_id_idx on public.direct_messages (sender_id);
create index if not exists direct_messages_shared_post_id_idx on public.direct_messages (shared_post_id) where shared_post_id is not null;
create index if not exists notifications_post_id_idx on public.notifications (post_id) where post_id is not null;
create index if not exists notifications_comment_id_idx on public.notifications (comment_id) where comment_id is not null;
create index if not exists notifications_title_id_idx on public.notifications (title_id) where title_id is not null;
create index if not exists notifications_community_id_idx on public.notifications (community_id) where community_id is not null;
create index if not exists notifications_collection_id_idx on public.notifications (collection_id) where collection_id is not null;
create index if not exists watchlist_items_title_id_idx on public.watchlist_items (title_id);
create index if not exists track_entries_title_id_idx on public.track_entries (title_id);
create index if not exists shelf_items_book_id_idx on public.shelf_items (book_id);
create index if not exists reading_logs_book_id_idx on public.reading_logs (book_id);
create index if not exists title_ratings_user_id_idx on public.title_ratings (user_id);
create index if not exists post_poll_votes_user_id_idx on public.post_poll_votes (user_id);
create index if not exists posts_secondary_title_id_idx on public.posts (secondary_title_id) where secondary_title_id is not null;
create index if not exists mutes_muted_user_id_idx on public.mutes (muted_user_id) where muted_user_id is not null;
create index if not exists mutes_muted_title_id_idx on public.mutes (muted_title_id) where muted_title_id is not null;
create index if not exists media_uploads_post_id_idx on public.media_uploads (post_id) where post_id is not null;
create index if not exists media_uploads_post_media_id_idx on public.media_uploads (post_media_id) where post_media_id is not null;
