-- Hallyu backend — 131 notification delivery wake-up, stale lease recovery & backlog guard.
--
-- Additive, idempotent migration. Does NOT delete any notification rows or push tokens,
-- does NOT disable RLS, and does NOT hardcode any credentials.
--
-- Fixes identified during Production Readiness inspection:
--   1. `fanout_due_notifications` had no recency floor, so enabling scheduled push dispatch
--      after an outage could fan out weeks of historical rows and flood users' phones.
--   2. Rows left in `status = 'sending'` after a worker crash had no automatic lease recovery.
--   3. `hallyu-push-dispatch` had no scheduled `pg_cron` job waking `push-dispatch`.
--   4. No privacy-safe aggregate health RPC existed to inspect queue depth & token counts.

set check_function_bodies = off;

-- 1. Safe recency guard on `fanout_due_notifications` (prevents 90-day backlog floods).
create or replace function public.fanout_due_notifications(p_limit integer default 500)
returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  pending record;
  created integer := 0;
begin
  if auth.uid() is not null then
    raise exception 'notification fan-out is a service-role operation' using errcode = 'insufficient_privilege';
  end if;

  for pending in
    select n.id
    from public.notifications n
    where n.scheduled_for <= now()
      and n.scheduled_for >= now() - interval '24 hours'
      and (n.expires_at is null or n.expires_at > now())
      and not exists (select 1 from public.notification_deliveries d where d.notification_id = n.id)
    order by n.scheduled_for asc
    limit least(greatest(coalesce(p_limit, 500), 1), 5000)
  loop
    created := created + public.fanout_notification(pending.id);
  end loop;

  return created;
end;
$$;

revoke all on function public.fanout_due_notifications(integer) from public, anon, authenticated;
grant execute on function public.fanout_due_notifications(integer) to service_role;

-- 2. Recover deliveries stuck in 'sending' after a worker crash, without spamming old backlog.
create or replace function public.recover_stale_notification_deliveries(
  p_stale_after interval default interval '5 minutes',
  p_max_age interval default interval '6 hours'
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_requeued integer := 0;
  v_skipped integer := 0;
begin
  if auth.uid() is not null then
    raise exception 'notification recovery is a service-role operation' using errcode = 'insufficient_privilege';
  end if;

  update public.notification_deliveries d
     set status = 'skipped',
         last_error = coalesce(d.last_error, 'expired before retry window'),
         updated_at = now()
   where d.status = 'sending'
     and d.updated_at < now() - p_stale_after
     and d.created_at < now() - p_max_age;
  get diagnostics v_skipped = row_count;

  update public.notification_deliveries d
     set status = 'queued',
         last_error = coalesce(d.last_error, 'recovered stale sending lease'),
         next_attempt_at = now(),
         updated_at = now()
   where d.status = 'sending'
     and d.updated_at < now() - p_stale_after
     and d.created_at >= now() - p_max_age;
  get diagnostics v_requeued = row_count;

  return jsonb_build_object(
    'requeued', v_requeued,
    'skipped', v_skipped,
    'at', now()
  );
end;
$$;

revoke all on function public.recover_stale_notification_deliveries(interval, interval) from public, anon, authenticated;
grant execute on function public.recover_stale_notification_deliveries(interval, interval) to service_role;

-- 3. Safely mark unattempted ancient queued rows (>24h old) as skipped so enabling cron
--    after a long downtime never blasts historical notifications to devices.
create or replace function public.skip_stale_queued_notifications(
  p_max_age interval default interval '24 hours'
)
returns integer
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_skipped integer := 0;
begin
  if auth.uid() is not null then
    raise exception 'notification backlog guard is a service-role operation' using errcode = 'insufficient_privilege';
  end if;

  update public.notification_deliveries d
     set status = 'skipped',
         last_error = 'skipped historical backlog older than max age',
         updated_at = now()
   where d.status = 'queued'
     and d.attempt = 0
     and d.created_at < now() - p_max_age;
  get diagnostics v_skipped = row_count;

  return v_skipped;
end;
$$;

revoke all on function public.skip_stale_queued_notifications(interval) from public, anon, authenticated;
grant execute on function public.skip_stale_queued_notifications(interval) to service_role;

-- 4. Privacy-safe aggregate health RPC (zero tokens, zero user IDs, zero message bodies).
create or replace function public.notification_delivery_health()
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_by_status jsonb;
  v_active_tokens jsonb;
  v_oldest_queued_seconds integer;
  v_stale_sending integer;
begin
  if auth.uid() is not null and not public.is_admin() then
    raise exception 'admin or service role required' using errcode = 'insufficient_privilege';
  end if;

  select coalesce(jsonb_object_agg(status::text, cnt), '{}'::jsonb)
    into v_by_status
    from (
      select status, count(*)::integer as cnt
      from public.notification_deliveries
      group by status
    ) s;

  select coalesce(jsonb_object_agg(platform::text, cnt), '{}'::jsonb)
    into v_active_tokens
    from (
      select platform, count(*)::integer as cnt
      from public.push_tokens
      where disabled_at is null
      group by platform
    ) t;

  select floor(extract(epoch from (now() - min(next_attempt_at))))::integer
    into v_oldest_queued_seconds
    from public.notification_deliveries
   where status = 'queued'
     and next_attempt_at <= now();

  select count(*)::integer
    into v_stale_sending
    from public.notification_deliveries
   where status = 'sending'
     and updated_at < now() - interval '5 minutes';

  return jsonb_build_object(
    'deliveries_by_status', v_by_status,
    'active_tokens_by_platform', v_active_tokens,
    'oldest_due_queued_seconds', coalesce(v_oldest_queued_seconds, 0),
    'stale_sending_count', coalesce(v_stale_sending, 0),
    'checked_at', now()
  );
end;
$$;

revoke all on function public.notification_delivery_health() from public, anon, authenticated;
grant execute on function public.notification_delivery_health() to service_role;

-- 5. Scheduled HTTP dispatcher (service_role only, reads Vault secret, skips empty ticks).
create or replace function public.dispatch_due_notifications_http(
  p_batch_limit integer default 50
)
returns jsonb
language plpgsql
security definer
set search_path = public, vault, net, pg_temp
as $$
declare
  v_recovery jsonb;
  v_backlog_skipped integer := 0;
  v_has_due boolean := false;
  v_url text;
  v_service_key text;
  v_batch integer := least(greatest(coalesce(p_batch_limit, 50), 1), 100);
begin
  v_recovery := public.recover_stale_notification_deliveries();
  v_backlog_skipped := public.skip_stale_queued_notifications(interval '24 hours');

  select exists (
    select 1
    from public.notification_deliveries d
    join public.push_tokens t on t.id = d.push_token_id
    where d.status in ('queued', 'failed')
      and d.attempt < 5
      and d.next_attempt_at <= now()
      and t.disabled_at is null
  ) or exists (
    select 1
    from public.notifications n
    where n.scheduled_for <= now()
      and n.scheduled_for >= now() - interval '24 hours'
      and (n.expires_at is null or n.expires_at > now())
      and not exists (select 1 from public.notification_deliveries d where d.notification_id = n.id)
  ) into v_has_due;

  if not v_has_due then
    return jsonb_build_object(
      'dispatched', false,
      'reason', 'queue_empty',
      'recovery', v_recovery,
      'backlog_skipped', v_backlog_skipped
    );
  end if;

  select decrypted_secret into v_url
  from vault.decrypted_secrets
  where name in ('hallyu_project_url', 'supabase_url')
  limit 1;

  select decrypted_secret into v_service_key
  from vault.decrypted_secrets
  where name in ('hallyu_service_role_key', 'service_role_key', 'supabase_service_role_key')
  limit 1;

  if v_service_key is null or length(btrim(v_service_key)) = 0 then
    return jsonb_build_object(
      'dispatched', false,
      'reason', 'missing_vault_service_role_key',
      'recovery', v_recovery,
      'backlog_skipped', v_backlog_skipped
    );
  end if;

  v_url := rtrim(coalesce(nullif(btrim(v_url), ''), 'https://ltyymanoidagwsapgiql.supabase.co'), '/')
    || '/functions/v1/push-dispatch';

  begin
    perform net.http_post(
      url := v_url,
      body := jsonb_build_object('limit', v_batch, 'max_attempts', 5),
      headers := jsonb_build_object(
        'Content-Type', 'application/json',
        'Authorization', 'Bearer ' || v_service_key
      ),
      timeout_milliseconds := 10000
    );
    return jsonb_build_object(
      'dispatched', true,
      'batch_limit', v_batch,
      'recovery', v_recovery,
      'backlog_skipped', v_backlog_skipped
    );
  exception when others then
    return jsonb_build_object(
      'dispatched', false,
      'reason', 'http_post_failed',
      'error', left(sqlerrm, 200),
      'recovery', v_recovery,
      'backlog_skipped', v_backlog_skipped
    );
  end;
end;
$$;

revoke all on function public.dispatch_due_notifications_http(integer) from public, anon, authenticated;
grant execute on function public.dispatch_due_notifications_http(integer) to service_role;

-- 6. Idempotent pg_cron registration (runs only when pg_cron + pg_net are installed).
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron')
     and exists (select 1 from pg_extension where extname = 'pg_net') then
    perform cron.schedule(
      'hallyu-push-dispatch',
      '* * * * *',
      $job$select public.dispatch_due_notifications_http(50);$job$
    );
  end if;
exception when others then
  raise notice 'Skipping hallyu-push-dispatch cron registration: %', sqlerrm;
end;
$$;

reset check_function_bodies;
