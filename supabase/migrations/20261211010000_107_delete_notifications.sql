-- 107: Members can delete their own notifications (one, several, a group, or all).

create or replace function public.delete_my_notifications(
  p_ids uuid[] default null,
  p_group notification_group default null
)
returns integer
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $$
declare
  actor uuid := public.current_profile_id();
  removed integer;
begin
  if actor is null then
    raise exception 'authentication required' using errcode = 'insufficient_privilege';
  end if;

  delete from public.notifications
   where recipient_id = actor
     and (p_ids is null or cardinality(p_ids) = 0 or id = any(p_ids))
     and (p_group is null or "group" = p_group);

  get diagnostics removed = row_count;
  return removed;
end;
$$;

revoke all on function public.delete_my_notifications(uuid[], notification_group) from public, anon;
grant execute on function public.delete_my_notifications(uuid[], notification_group) to authenticated;
