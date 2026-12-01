-- Migration 96: Phase 7 RLS Policy Consolidation & Leftover Storage Policy Removal
-- Additive/reversible stabilization hardening preserving 100% identical logical OR authorization
-- while eliminating per-row multiple-permissive-policy evaluations and removing the un-dropped
-- Migration 17 `media_read_public_prefix` policy that bypassed `media_read_authorized` block/status checks.
--
-- Data check:
--   Zero data modification. Does NOT touch any table rows, storage objects, `schema_migrations`,
--   or `hallyu_operator_*` legacy tables.
--
-- Rollback notes:
--   Re-create the separate split policies on `public.{collections,operator_conversation,operator_message,profiles,reports,video_access_requests,video_creators}`
--   and `media_read_public_prefix` on `storage.objects` if rollback is ever required.

begin;

-- 1. Storage: remove leftover Migration 17 `media_read_public_prefix` superseded by `media_read_authorized`
-- (Migration 48 intended to replace it; `media_read_authorized` already grants `catalog/%` and active
-- non-blocked `profiles.avatar_path` reads while enforcing `blocks` and `account_status = 'active'`).
drop policy if exists media_read_public_prefix on storage.objects;

-- 2. `public.collections` (SELECT, authenticated): combine owner/mod/public + followed OR rules
drop policy if exists collections_select_followed on public.collections;
drop policy if exists collections_select_visible on public.collections;
create policy collections_select_visible
  on public.collections
  for select
  to authenticated
  using (
    owner_id = public.current_profile_id()
    or public.is_moderator()
    or (
      visibility = 'public'::public.visibility
      and public.can_view_author_content(owner_id, public.current_profile_id())
    )
    or (
      public.can_view_author_content(owner_id, public.current_profile_id())
      and exists (
        select 1
        from public.collection_follows f
        where f.collection_id = collections.id
          and f.user_id = public.current_profile_id()
      )
    )
  );

-- 3. `public.profiles` (UPDATE, authenticated): combine self active update + moderator update
drop policy if exists profiles_moderate on public.profiles;
drop policy if exists profiles_update_self on public.profiles;
create policy profiles_update_self
  on public.profiles
  for update
  to authenticated
  using (
    (id = public.current_profile_id() and account_status = 'active'::public.account_status)
    or public.is_moderator()
  )
  with check (
    (id = public.current_profile_id() and account_status = 'active'::public.account_status)
    or public.is_moderator()
  );

-- 4. `public.reports` (SELECT & UPDATE, authenticated): combine reporter + moderator rules identically
drop policy if exists reports_moderator_select on public.reports;
drop policy if exists reports_reporter_select on public.reports;
drop policy if exists reports_select_authorized on public.reports;
create policy reports_select_authorized
  on public.reports
  for select
  to authenticated
  using (
    reporter_id = public.current_profile_id()
    or public.is_moderator()
  );

drop policy if exists reports_moderator_update on public.reports;
drop policy if exists reports_reporter_update on public.reports;
drop policy if exists reports_update_authorized on public.reports;
create policy reports_update_authorized
  on public.reports
  for update
  to authenticated
  using (
    reporter_id = public.current_profile_id()
    or public.is_moderator()
  )
  with check (
    (reporter_id = public.current_profile_id() and status = 'open'::public.report_status)
    or public.is_moderator()
  );

-- 5. `public.video_access_requests` & `public.video_creators` (SELECT, authenticated)
drop policy if exists video_access_requests_select_moderator on public.video_access_requests;
drop policy if exists video_access_requests_select_self on public.video_access_requests;
drop policy if exists video_access_requests_select_authorized on public.video_access_requests;
create policy video_access_requests_select_authorized
  on public.video_access_requests
  for select
  to authenticated
  using (
    user_id = public.current_profile_id()
    or public.is_moderator()
  );

drop policy if exists video_creators_select_moderator on public.video_creators;
drop policy if exists video_creators_select_self on public.video_creators;
drop policy if exists video_creators_select_authorized on public.video_creators;
create policy video_creators_select_authorized
  on public.video_creators
  for select
  to authenticated
  using (
    user_id = public.current_profile_id()
    or public.is_moderator()
  );

-- 6. `public.operator_conversation` & `public.operator_message` (SELECT, authenticated)
-- Pure policy-OR consolidation preserving exact admin OR conversation-owner semantics.
do $$
begin
  if to_regclass('public.operator_conversation') is not null then
    drop policy if exists operator_conversation_admin_read on public.operator_conversation;
    drop policy if exists operator_conversation_member_read on public.operator_conversation;
    drop policy if exists operator_conversation_select_authorized on public.operator_conversation;
    create policy operator_conversation_select_authorized
      on public.operator_conversation
      for select
      to authenticated
      using (
        public.is_admin()
        or member_profile_id = public.current_profile_id()
      );
  end if;

  if to_regclass('public.operator_message') is not null then
    drop policy if exists operator_message_admin_read on public.operator_message;
    drop policy if exists operator_message_member_read on public.operator_message;
    drop policy if exists operator_message_select_authorized on public.operator_message;
    create policy operator_message_select_authorized
      on public.operator_message
      for select
      to authenticated
      using (
        public.is_admin()
        or exists (
          select 1
          from public.operator_conversation c
          where c.id = operator_message.conversation_id
            and c.member_profile_id = public.current_profile_id()
        )
      );
  end if;
end
$$;

commit;
