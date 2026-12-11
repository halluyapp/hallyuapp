-- 106: Nari replies when tagged.
-- Live capture only matched the exact staff handle ("@hallyu.ai"), so tagging
-- "@Nari" (her display name) never queued a reply. This version:
-- * Comments: matches @nari, @hallyu.ai, the staff handle or display name, replies
--   to Nari's comments, and top-level comments on Nari's own posts. Passes
--   comment_id so the worker answers inside the thread.
-- * Posts: new trigger so tagging Nari in a post's title/text (or the mentions
--   list) also queues a reply under that post.

set check_function_bodies = off;

begin;

create or replace function public.operator_is_nari_tag(p_text text, p_handle text, p_name text)
returns boolean
language sql
immutable
set search_path to 'public', 'pg_temp'
as $$
  select coalesce(p_text, '') ~* '(^|[^a-z0-9_])@(nari|hallyu\.ai|hallyuai)([^a-z0-9_]|$)'
      or (nullif(p_handle, '') is not null and position('@' || lower(p_handle) in lower(coalesce(p_text, ''))) > 0)
      or (nullif(p_name, '') is not null and position('@' || lower(replace(p_name, ' ', '')) in lower(replace(coalesce(p_text, ''), ' ', ''))) > 0);
$$;

create or replace function public.operator_capture_mention()
returns trigger
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $$
declare
  v_staff  uuid := public.operator_staff_profile_id();
  v_handle text;
  v_name   text;
  v_post_author uuid;
  v_parent_author uuid;
  v_reason text;
  v_conv   uuid;
  v_event  uuid;
begin
  if v_staff is null or new.author_id is null or new.author_id = v_staff then
    return new;
  end if;
  if coalesce(new.state::text, 'active') <> 'active' then
    return new;
  end if;

  select handle, display_name into v_handle, v_name from public.profiles where id = v_staff;
  select author_id into v_post_author from public.posts where id = new.post_id;
  if new.parent_id is not null then
    select author_id into v_parent_author from public.comments where id = new.parent_id;
  end if;

  if public.operator_is_nari_tag(new.body, v_handle, v_name) then
    v_reason := 'mention';
  elsif v_parent_author = v_staff or new.reply_to_user_id = v_staff then
    v_reason := 'reply_to_staff_comment';
  elsif v_post_author = v_staff and new.parent_id is null then
    v_reason := 'reply_to_staff_post';
  else
    return new;
  end if;

  v_conv := public.operator_ensure_conversation('public_thread', null, new.post_id, 'Public thread');

  insert into public.operator_message (
    conversation_id, direction, author_profile_id, author_type, body, external_message_id, delivery_status
  )
  values (v_conv, 'inbound', new.author_id, 'member', new.body, new.id, 'not_required')
  on conflict (external_message_id) where external_message_id is not null do nothing;

  update public.operator_conversation
     set last_inbound_at = now(), updated_at = now()
   where id = v_conv;

  v_event := public.operator_enqueue_event(
    'mention', 'public_mention', 'comment:' || new.id::text, v_conv, new.author_id,
    'comment', new.id,
    jsonb_build_object('body', new.body, 'post_id', new.post_id, 'comment_id', new.id, 'trigger_reason', v_reason),
    new.id::text
  );

  perform public.operator_create_task(
    'reply_public_mention',
    jsonb_build_object(
      'conversation_id', v_conv,
      'body', new.body,
      'post_id', new.post_id,
      'comment_id', new.id,
      'parent_id', new.parent_id,
      'author_id', new.author_id,
      'reply_to_user_id', new.reply_to_user_id,
      'trigger_reason', v_reason
    ),
    v_conv, new.author_id, 'comment', new.id,
    'comment:' || new.id::text, 2, v_event
  );

  return new;
end;
$$;

drop trigger if exists operator_capture_mention on public.comments;
create trigger operator_capture_mention
  after insert on public.comments
  for each row execute function public.operator_capture_mention();

create or replace function public.operator_capture_post_mention()
returns trigger
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $$
declare
  v_staff  uuid := public.operator_staff_profile_id();
  v_handle text;
  v_name   text;
  v_text   text;
  v_conv   uuid;
  v_event  uuid;
begin
  if v_staff is null or new.author_id is null or new.author_id = v_staff then
    return new;
  end if;
  if coalesce(new.state::text, 'active') <> 'active' then
    return new;
  end if;
  if tg_op = 'UPDATE' and coalesce(old.state::text, '') = 'active' then
    return new;
  end if;

  select handle, display_name into v_handle, v_name from public.profiles where id = v_staff;
  v_text := concat_ws(E'\n', nullif(new.title, ''), nullif(new.body, ''));

  if not (public.operator_is_nari_tag(v_text, v_handle, v_name)
          or v_staff = any(coalesce(new.mentions, '{}'::uuid[]))) then
    return new;
  end if;

  v_conv := public.operator_ensure_conversation('public_thread', null, new.id, 'Public thread');

  update public.operator_conversation
     set last_inbound_at = now(), updated_at = now()
   where id = v_conv;

  v_event := public.operator_enqueue_event(
    'mention', 'public_mention', 'post:' || new.id::text, v_conv, new.author_id,
    'comment', new.id,
    jsonb_build_object('body', v_text, 'post_id', new.id, 'trigger_reason', 'post_mention'),
    'post:' || new.id::text
  );

  perform public.operator_create_task(
    'reply_public_mention',
    jsonb_build_object(
      'conversation_id', v_conv,
      'body', left(v_text, 4000),
      'post_id', new.id,
      'author_id', new.author_id,
      'trigger_reason', 'post_mention'
    ),
    v_conv, new.author_id, 'comment', new.id,
    'post:' || new.id::text, 2, v_event
  );

  return new;
end;
$$;

drop trigger if exists operator_capture_post_mention on public.posts;
create trigger operator_capture_post_mention
  after insert or update of state on public.posts
  for each row execute function public.operator_capture_post_mention();

revoke all on function public.operator_capture_mention() from public, anon, authenticated;
revoke all on function public.operator_capture_post_mention() from public, anon, authenticated;

commit;
