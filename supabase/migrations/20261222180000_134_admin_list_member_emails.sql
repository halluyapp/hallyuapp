-- Admin-only RPC to return member emails from auth.users for promotional /
-- announcement campaigns.
--
-- Why a separate function instead of re-enabling email inside admin_search_users?
-- Migration 62 deliberately nulled `email` inside `admin_search_users` (which is
-- callable by moderators). Keeping email export strictly behind `public.is_admin()`
-- ensures only full administrators can read member email addresses.

create or replace function public.admin_list_member_emails()
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
begin
  if not public.is_admin() then
    raise exception 'admin privilege required' using errcode = 'insufficient_privilege';
  end if;

  return coalesce((
    select jsonb_agg(
      jsonb_build_object(
        'id', u.id,
        'email', lower(btrim(u.email)),
        'handle', p.handle,
        'display_name', p.display_name,
        'created_at', u.created_at
      )
      order by u.created_at desc
    )
    from auth.users u
    left join public.profiles p on p.auth_sub = u.id::text
    where u.email is not null
      and btrim(u.email) <> ''
      and coalesce(p.account_status, 'active') <> 'deleted'
      and lower(coalesce(p.handle::text, '')) not like 'pw_adm_%'
      and lower(coalesce(p.handle::text, '')) not like 'verify_%'
      and lower(btrim(u.email)) not like '%@example.invalid'
      and lower(btrim(u.email)) not like '%@test.invalid'
      and lower(btrim(u.email)) not like '%@example.com'
      and lower(btrim(u.email)) not like 'pw.%'
      and lower(btrim(u.email)) not like 'hallyu.verify.%'
  ), '[]'::jsonb);
end;
$$;

revoke all on function public.admin_list_member_emails() from public, anon;
grant execute on function public.admin_list_member_emails() to authenticated, service_role;
