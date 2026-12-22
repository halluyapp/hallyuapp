-- Keep pg_cron's run log small. Three every-minute jobs were writing ~4,300 rows a day and the
-- log had grown to 110k rows (22 MB, the largest table in the database on the free tier).
select cron.schedule(
  'hallyu-cron-log-retention',
  '23 3 * * *',
  $$delete from cron.job_run_details where end_time < now() - interval '3 days'$$
);
