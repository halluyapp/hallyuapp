-- 116: Security fixes for Nari admin helpers and catalogue maintenance functions.
--
-- operator_clear_dm_history / operator_delete_nari_thread trusted a caller-supplied p_actor, so
-- anyone (even signed-out) could pass an admin's profile id and soft-delete other people's DMs or
-- Nari threads. p_actor is now honoured only for the service role (Edge Functions); everyone
-- else is identified by their own session. A caller with no profile (role NULL) also slipped
-- past the old 'v_role not in (...)' check; that is closed too. Behaviour for the app and operator-admin is unchanged.
--
-- operator_record_undo, tag_title_tropes and catalog_normalize_stale_airing are internal helpers
-- that were executable by PUBLIC; they are now service-role only. Rollback: re-grant execute.

CREATE OR REPLACE FUNCTION public.operator_clear_dm_history(p_profile_a uuid, p_profile_b uuid DEFAULT NULL::uuid, p_actor uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $fn$
declare
  v_caller uuid := case when auth.role() = 'service_role' then coalesce(p_actor, public.current_profile_id()) else public.current_profile_id() end;
  v_peer uuid := coalesce(p_profile_b, public.operator_staff_profile_id());
  v_role text;
  v_ids uuid[];
  v_undo_id uuid;
begin
  if auth.role() <> 'service_role' then
    select role::text into v_role from public.profiles where id = v_caller;
    if v_caller is distinct from p_profile_a and coalesce(v_role, '') not in ('ceo', 'admin') then
      raise exception 'forbidden' using errcode = '42501';
    end if;
  end if;

  select coalesce(array_agg(id), '{}')
    into v_ids
    from public.direct_messages
   where deleted_at is null
     and ((sender_id = p_profile_a and recipient_id = v_peer)
       or (sender_id = v_peer and recipient_id = p_profile_a));

  if coalesce(array_length(v_ids, 1), 0) = 0 then
    return jsonb_build_object('ok', true, 'cleared', 0, 'undo_id', null);
  end if;

  update public.direct_messages set deleted_at = now() where id = any(v_ids);
  v_undo_id := public.operator_record_undo(
    coalesce(v_caller, public.operator_staff_profile_id()),
    null,
    'dm.clear',
    'direct_messages',
    p_profile_a::text,
    'Cleared ' || array_length(v_ids, 1)::text || ' direct messages',
    jsonb_build_object('profile_a', p_profile_a, 'profile_b', v_peer, 'message_ids', to_jsonb(v_ids))
  );
  return jsonb_build_object('ok', true, 'cleared', array_length(v_ids, 1), 'undo_id', v_undo_id);
end;
$fn$;

CREATE OR REPLACE FUNCTION public.operator_delete_nari_thread(p_thread_id uuid, p_actor uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $fn$
declare
  v_caller uuid := case when auth.role() = 'service_role' then coalesce(p_actor, public.current_profile_id()) else public.current_profile_id() end;
  v_role text;
  v_row public.nari_chat_threads%rowtype;
  v_undo_id uuid;
begin
  select * into v_row from public.nari_chat_threads where id = p_thread_id and deleted_at is null;
  if not found then
    return jsonb_build_object('ok', false, 'error', 'thread_not_found');
  end if;
  if auth.role() <> 'service_role' then
    select role::text into v_role from public.profiles where id = v_caller;
    if v_row.owner_id is distinct from v_caller and coalesce(v_role, '') not in ('ceo', 'admin') then
      raise exception 'forbidden' using errcode = '42501';
    end if;
  end if;

  update public.nari_chat_threads set deleted_at = now() where id = p_thread_id;
  v_undo_id := public.operator_record_undo(
    v_caller, null, 'nari_thread.delete', 'nari_thread', p_thread_id::text,
    'Deleted Nari chat thread: ' || left(coalesce(v_row.title, 'Untitled'), 80),
    jsonb_build_object('owner_id', v_row.owner_id, 'title', v_row.title)
  );
  return jsonb_build_object('ok', true, 'thread_id', p_thread_id, 'undo_id', v_undo_id);
end;
$fn$;


revoke execute on function public.operator_record_undo(uuid, uuid, text, text, text, text, jsonb) from public, anon, authenticated;
grant execute on function public.operator_record_undo(uuid, uuid, text, text, text, text, jsonb) to service_role;

revoke execute on function public.operator_clear_dm_history(uuid, uuid, uuid) from public, anon;
grant execute on function public.operator_clear_dm_history(uuid, uuid, uuid) to authenticated, service_role;
revoke execute on function public.operator_delete_nari_thread(uuid, uuid) from public, anon;
grant execute on function public.operator_delete_nari_thread(uuid, uuid) to authenticated, service_role;
revoke execute on function public.operator_restore_undo(uuid, uuid) from public, anon;
grant execute on function public.operator_restore_undo(uuid, uuid) to authenticated, service_role;

revoke execute on function public.tag_title_tropes() from public, anon, authenticated;
grant execute on function public.tag_title_tropes() to service_role;
revoke execute on function public.catalog_normalize_stale_airing() from public, anon, authenticated;
grant execute on function public.catalog_normalize_stale_airing() to service_role;
-- Trigger function: never called through the API.
revoke execute on function public.nari_chat_touch_thread() from public, anon, authenticated;
