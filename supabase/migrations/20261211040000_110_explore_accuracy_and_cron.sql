-- ═══════════════════════════════════════════════════════════════════════════════════════════════
-- 110 · EXPLORE ACCURACY & AUTOMATED CATALOG HEALTH SWEEP
--
-- Fixes stale `status = 'airing'` catalog rows (including legacy 1990s–2022 shows without a
-- confirmed current broadcast window) and schedules a daily `pg_cron` sweep so Explore's
-- "Airing Now", current-year releases, and Top 10 charts stay accurate automatically.
-- ═══════════════════════════════════════════════════════════════════════════════════════════════

create extension if not exists pg_cron with schema pg_catalog;

create or replace function public.catalog_normalize_stale_airing()
returns integer
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $$
declare
  v_updated integer := 0;
begin
  -- Demote any title marked `airing` that has no confirmed episode within [-14d, +45d]
  -- and either premiered more than a year ago or hasn't aired an episode in over 35 days.
  update public.titles
     set status = 'completed',
         updated_at = now()
   where status = 'airing'
     and not (
       next_episode_at is not null
       and next_episode_at >= now() - interval '14 days'
       and next_episode_at <= now() + interval '45 days'
     )
     and (
       year is null
       or year < extract(year from now())::int - 1
       or (last_air_date is not null and last_air_date < current_date - interval '35 days')
       or (last_air_date is null and first_air_date is not null and first_air_date < current_date - interval '90 days')
     );

  get diagnostics v_updated = row_count;
  return v_updated;
end;
$$;

revoke all on function public.catalog_normalize_stale_airing() from anon, authenticated;
grant execute on function public.catalog_normalize_stale_airing() to service_role;

-- Run immediately so existing stale rows are cleaned up right away.
select public.catalog_normalize_stale_airing();

-- Run daily at 04:15 UTC so airing badges never go stale across seasons or calendar years.
select cron.schedule(
  'hallyu-catalog-accuracy-sweep',
  '15 4 * * *',
  $$select public.catalog_normalize_stale_airing();$$
);

-- Allow guests (anon) and signed-in members to query curated catalog rails via discover_catalog
-- without opening raw SELECT privileges on public.titles (matching trending_titles).
create or replace function public.discover_catalog(
  p_world text default null,
  p_genre text default null,
  p_provider text default null,
  p_status text default null,
  p_min_rating numeric default null,
  p_min_year integer default null,
  p_sort text default 'relevance',
  p_limit integer default 30,
  p_offset integer default 0
)
returns setof public.titles
language sql
volatile
security definer
set search_path = public, pg_temp
as $$
  select t.*
  from public.titles t
  where t.catalog_unavailable_at is null
    and (p_world is null or t.world = p_world)
    and (
      p_genre is null
      or exists (
        select 1
        from unnest(t.genres) g
        where lower(g) = lower(p_genre)
      )
    )
    and (
      p_provider is null
      or lower(coalesce(t.network, '')) like '%' || lower(p_provider) || '%'
      or exists (
        select 1
        from unnest(coalesce(t.streaming_on, '{}'::text[])) sp
        where lower(sp) like '%' || lower(p_provider) || '%'
      )
    )
    and (p_status is null or t.status::text = lower(p_status))
    and (
      p_min_rating is null
      or coalesce(t.community_rating, t.vote_average, 0) >= p_min_rating
    )
    and (p_min_year is null or coalesce(t.year, 0) >= p_min_year)
  order by
    case when p_sort = 'random' then random() else 0 end asc,
    case when p_sort = 'rating' then coalesce(t.community_rating, t.vote_average, 0) else 0 end desc,
    case when p_sort = 'newest' then coalesce(t.year, 0) else 0 end desc,
    case when p_sort = 'popular' then coalesce(t.popularity, 0) else 0 end desc,
    coalesce(t.popularity, 0) desc,
    t.updated_at desc
  limit least(greatest(coalesce(p_limit, 30), 1), 60)
  offset greatest(coalesce(p_offset, 0), 0);
$$;

grant execute on function public.discover_catalog(text, text, text, text, numeric, integer, text, integer, integer) to anon, authenticated;

