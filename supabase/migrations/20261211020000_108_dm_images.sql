-- 108: Photos in direct messages.
-- * send_direct_image: sends a photo (already uploaded to media/u/<sender>/dm/...) with an optional caption.
-- * list_direct_messages (2-arg, used by the app) now returns message_type and rich_content.
-- * Storage: both people in a conversation can read the photos sent in it.

create or replace function public.send_direct_image(
  p_recipient_handle text,
  p_image_path text,
  p_caption text default null,
  p_width integer default null,
  p_height integer default null
)
returns jsonb
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $$
declare
  v_uid uuid := public.current_profile_id();
  v_peer public.profiles%rowtype;
  v_msg public.direct_messages%rowtype;
  v_caption text := left(btrim(coalesce(p_caption, '')), 2000);
  v_path text := btrim(coalesce(p_image_path, ''));
begin
  if v_uid is null then
    raise exception 'authentication_required' using errcode = '42501';
  end if;
  if v_path = '' or public.storage_owner(v_path) is distinct from v_uid or v_path like '%..%' then
    raise exception 'invalid_image' using errcode = '22023';
  end if;
  if not exists (select 1 from storage.objects o where o.bucket_id = 'media' and o.name = v_path) then
    raise exception 'image_not_uploaded' using errcode = 'P0002';
  end if;

  select * into v_peer
  from public.profiles
  where lower(handle) = lower(regexp_replace(btrim(coalesce(p_recipient_handle, '')), '^@', ''))
    and account_status = 'active';
  if not found then
    raise exception 'recipient_not_found' using errcode = 'P0002';
  end if;
  if v_peer.id = v_uid then
    raise exception 'cannot_message_self' using errcode = '22023';
  end if;
  if exists (
    select 1 from public.blocks b
    where (b.blocker_id = v_uid and b.blocked_id = v_peer.id)
       or (b.blocker_id = v_peer.id and b.blocked_id = v_uid)
  ) then
    raise exception 'blocked_conversation' using errcode = '42501';
  end if;

  insert into public.direct_messages (sender_id, recipient_id, body, message_type, rich_content)
  values (
    v_uid,
    v_peer.id,
    coalesce(nullif(v_caption, ''), '📷 Photo'),
    'image',
    jsonb_build_object(
      'image_path', v_path,
      'width', p_width,
      'height', p_height,
      'caption', nullif(v_caption, '')
    )
  )
  returning * into v_msg;

  return jsonb_build_object(
    'id', v_msg.id,
    'sender_id', v_msg.sender_id,
    'recipient_id', v_msg.recipient_id,
    'body', v_msg.body,
    'message_type', v_msg.message_type,
    'rich_content', v_msg.rich_content,
    'shared_drama_id', v_msg.shared_drama_id,
    'shared_post_id', v_msg.shared_post_id,
    'read_at', v_msg.read_at,
    'created_at', v_msg.created_at
  );
end;
$$;

revoke all on function public.send_direct_image(text, text, text, integer, integer) from public, anon;
grant execute on function public.send_direct_image(text, text, text, integer, integer) to authenticated;

create or replace function public.list_direct_messages(p_peer_handle text, p_limit integer default 60)
returns jsonb
language sql
stable
security definer
set search_path to 'public', 'pg_temp'
as $$
  with peer as (
    select id
    from public.profiles
    where lower(handle) = lower(regexp_replace(btrim(coalesce(p_peer_handle, '')), '^@', ''))
    limit 1
  ),
  msgs as (
    select dm.*
    from public.direct_messages dm, peer
    where dm.deleted_at is null
      and ((dm.sender_id = public.current_profile_id() and dm.recipient_id = peer.id)
       or (dm.sender_id = peer.id and dm.recipient_id = public.current_profile_id()))
    order by dm.created_at desc
    limit least(greatest(coalesce(p_limit, 60), 1), 200)
  )
  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', m.id,
        'sender_id', m.sender_id,
        'recipient_id', m.recipient_id,
        'body', m.body,
        'message_type', m.message_type,
        'rich_content', m.rich_content,
        'shared_drama_id', m.shared_drama_id,
        'shared_post_id', m.shared_post_id,
        'read_at', m.read_at,
        'created_at', m.created_at
      )
      order by m.created_at asc
    ),
    '[]'::jsonb
  )
  from msgs m;
$$;

create index if not exists direct_messages_image_path_idx
  on public.direct_messages ((rich_content->>'image_path'))
  where message_type = 'image';

drop policy if exists media_read_dm_participant on storage.objects;
create policy media_read_dm_participant on storage.objects
  for select
  using (
    bucket_id = 'media'
    and name like 'u/%/dm/%'
    and exists (
      select 1 from public.direct_messages dm
      where dm.deleted_at is null
        and dm.message_type = 'image'
        and dm.rich_content->>'image_path' = storage.objects.name
        and (dm.sender_id = public.current_profile_id() or dm.recipient_id = public.current_profile_id())
    )
  );
