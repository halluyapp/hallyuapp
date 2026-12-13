-- 117: Archive the retired v1 Nari operator (hallyu_operator_*).
-- The live Nari runs on operator_* tables and the operator-worker Edge Function. The v1 tables,
-- their functions and the one self-trigger have no callers, no cron jobs and no app references.
-- They are moved (not dropped) into a private schema that the API does not expose, so history is
-- kept and the change is reversible:
--   alter table legacy_archive.<name> set schema public;   alter function legacy_archive.<fn>(...) set schema public;
create schema if not exists legacy_archive;
revoke all on schema legacy_archive from public, anon, authenticated;

do $$
declare r record;
begin
  for r in select c.relname from pg_class c join pg_namespace n on n.oid = c.relnamespace
            where n.nspname = 'public' and c.relkind = 'r' and c.relname like 'hallyu\_operator\_%'
  loop
    execute format('alter table public.%I set schema legacy_archive', r.relname);
  end loop;
  for r in select p.oid::regprocedure::text sig from pg_proc p join pg_namespace n on n.oid = p.pronamespace
            where n.nspname = 'public' and p.proname like 'hallyu\_operator\_%'
  loop
    -- regprocedure::text is already a fully quoted signature, so it is not re-quoted here.
    execute 'alter function ' || r.sig || ' set schema legacy_archive';
  end loop;
end $$;
