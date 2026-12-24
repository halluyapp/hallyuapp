-- Migration 135: Open video & Shorts posting to every active member (no creator approval gate)
--
-- Keeps public.video_creators and public.video_access_requests intact so moderators can still
-- revoke abusive accounts or grant higher monthly budgets, while removing the approval barrier
-- for all active members.
--
-- Free-tier storage protection:
--   - Regular active members without an explicit grant receive a 500 MB/month safety cap
--     (524,288,000 bytes), on top of the existing 100 MB single-file upload ceiling.
--   - Staff (ceo, admin, moderator) and explicitly granted creators keep their existing allowances.
--   - Explicitly revoked accounts (video_creators.revoked_at is not null) stay blocked.

create or replace function public.video_access(p_user uuid default public.current_profile_id())
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1
    from public.profiles p
    where p.id = p_user
      and p.account_status = 'active'
      and (
        p.role in ('ceo', 'moderator', 'admin')
        or not exists (
          select 1
          from public.video_creators vc
          where vc.user_id = p.id
            and vc.revoked_at is not null
        )
      )
  );
$$;

comment on function public.video_access(uuid) is
  'True for every active member unless explicitly revoked in video_creators (or staff).';

create or replace function public.video_quota(p_user uuid default public.current_profile_id())
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  default_member_budget constant bigint := 524288000; -- 500 MB / month safety cap
  allowed boolean;
  budget bigint;
  used bigint;
  member_role text;
  has_active_grant boolean := false;
begin
  if p_user is null then
    return jsonb_build_object(
      'allowed', false,
      'budget', 0,
      'used', 0,
      'remaining', 0,
      'pending_request', false,
      'resets_at', null
    );
  end if;
  if p_user <> public.current_profile_id() and not public.is_moderator() then
    raise exception 'only the member or staff may read this video allowance' using errcode = 'insufficient_privilege';
  end if;

  allowed := public.video_access(p_user);
  used := public.video_bytes_used_this_month(p_user);

  select p.role::text into member_role
    from public.profiles p
   where p.id = p_user;

  select true, vc.monthly_byte_budget
    into has_active_grant, budget
    from public.video_creators vc
   where vc.user_id = p_user
     and vc.revoked_at is null;

  if not allowed then
    budget := 0;
  elsif member_role in ('ceo', 'admin', 'moderator') then
    -- Keep explicit grant cap if set; otherwise staff remain unlimited (null).
    budget := case when has_active_grant then budget else null end;
  elsif not coalesce(has_active_grant, false) then
    budget := default_member_budget;
  end if;

  return jsonb_build_object(
    'allowed', allowed,
    'budget', budget,
    'used', used,
    'remaining', case when budget is null then null else greatest(budget - used, 0) end,
    'pending_request', exists (
      select 1 from public.video_access_requests r
       where r.user_id = p_user and r.status = 'pending'
    ),
    'resets_at', date_trunc('month', now()) + interval '1 month'
  );
end;
$$;

comment on function public.video_quota(uuid) is
  'Returns monthly video allowance: open to all active members (500 MB/mo default cap), unlimited for staff, 0 if revoked.';

create or replace function public.my_video_access_status()
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  default_member_budget constant bigint := 524288000; -- 500 MB / month safety cap
  staff_display_budget constant bigint := 10737418240; -- 10 GB display meter for staff/unlimited
  actor uuid := public.current_profile_id();
  my_role text := 'member';
  allowed boolean := false;
  vc_row public.video_creators%rowtype;
  req_row public.video_access_requests%rowtype;
  used_bytes bigint := 0;
  budget_bytes bigint := 0;
begin
  if actor is null then
    return jsonb_build_object(
      'allowed', false,
      'role', 'guest',
      'status', 'signed_out',
      'monthly_budget', 0,
      'used_this_month', 0
    );
  end if;

  select role::text into my_role from public.profiles where id = actor;
  allowed := public.video_access(actor);
  select * into vc_row from public.video_creators where user_id = actor;
  select * into req_row
    from public.video_access_requests
   where user_id = actor
   order by created_at desc
   limit 1;

  if allowed then
    used_bytes := public.video_bytes_used_this_month(actor);
    if my_role in ('ceo', 'admin', 'moderator') then
      budget_bytes := coalesce(
        case when vc_row.revoked_at is null then vc_row.monthly_byte_budget else null end,
        staff_display_budget
      );
    elsif vc_row.user_id is not null and vc_row.revoked_at is null then
      budget_bytes := coalesce(vc_row.monthly_byte_budget, staff_display_budget);
    else
      budget_bytes := default_member_budget;
    end if;
  end if;

  return jsonb_build_object(
    'allowed', allowed,
    'role', coalesce(my_role, 'member'),
    'status', case
      when allowed then 'approved'
      when req_row.id is not null then req_row.status
      when vc_row.revoked_at is not null then 'declined'
      else 'none'
    end,
    'request_id', req_row.id,
    'request_note', req_row.note,
    'decision_note', coalesce(req_row.decision_note, vc_row.revoke_reason),
    'monthly_budget', coalesce(budget_bytes, 0),
    'used_this_month', coalesce(used_bytes, 0)
  );
end;
$$;

revoke all on function public.video_access(uuid) from public, anon;
revoke all on function public.video_quota(uuid) from public, anon;
revoke all on function public.my_video_access_status() from public, anon;
grant execute on function public.video_access(uuid) to authenticated, service_role;
grant execute on function public.video_quota(uuid) to authenticated, service_role;
grant execute on function public.my_video_access_status() to authenticated, service_role;
