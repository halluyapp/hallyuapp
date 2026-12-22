-- Free-tier storage & database hygiene: prune completed delivery logs, pg_net response logs,
-- and schedule daily media reconciliation without touching active user content or RLS.
-- Complements 20261222160000_132_cron_log_retention.sql (`cron.job_run_details`).

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    -- 1. Completed notification delivery records older than 14 days (never touches queued/sending/retrying or inbox).
    perform cron.schedule(
      'hallyu-notification-delivery-retention',
      '37 3 * * *',
      $job$delete from public.notification_deliveries where status in ('sent', 'skipped', 'invalid') and updated_at < now() - interval '14 days'$job$
    );

    -- 2. Daily SQL media reconciliation queues orphan/expired uploads (drained by media-cleanup edge function).
    perform cron.schedule(
      'hallyu-media-reconcile-daily',
      '13 4 * * *',
      $job$select public.job_reconcile_media(interval '14 days')$job$
    );
  end if;

  -- 3. Trim pg_net HTTP response payloads older than 2 days (minute-level cron jobs grow this fast).
  if exists (select 1 from pg_extension where extname = 'pg_cron')
     and exists (select 1 from pg_extension where extname = 'pg_net') then
    perform cron.schedule(
      'hallyu-pg-net-response-retention',
      '49 3 * * *',
      $job$delete from net._http_response where created < now() - interval '2 days'$job$
    );
  end if;
exception when others then
  raise notice 'Skipping retention cron registration: %', sqlerrm;
end;
$$;
