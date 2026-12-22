-- Speed: let Postgres inline the catalog lifecycle helpers.
-- A `SET search_path` clause stops SQL-function inlining, so every catalog RPC
-- ran these per row as full function calls (trending_titles took ~20s under load
-- and hit the statement timeout). Every reference here is schema-qualified or a
-- built-in, so dropping the SET is safe. Results are unchanged (verified 0 diffs).
drop function if exists public._t_lc(public.titles);
drop function if exists public._t_noise(public.titles);

create or replace function public.is_non_scripted_noise(p_title public.titles)
returns boolean
language sql
immutable
as $$
  select (
    coalesce(p_title.genres, '{}'::text[]) && array['Talk', 'News', 'Reality']
    or p_title.title ~* '\y(tonight show|watch what happens live|late show|daily show|good morning|jeopardy|wheel of fortune)\y'
  )
$$;

create or replace function public.catalog_lifecycle_of(p_title public.titles)
returns public.catalog_lifecycle
language sql
stable
as $$
  select case
    when p_title.catalog_unavailable_at is not null
      or p_title.catalog_missing_count >= 3 then 'unavailable'::public.catalog_lifecycle
    when p_title.status = 'canceled' then 'unavailable'::public.catalog_lifecycle
    when public.is_non_scripted_noise(p_title) then 'unavailable'::public.catalog_lifecycle
    when p_title.status = 'airing'
      and p_title.media_type = 'tv'
      and (
        (p_title.next_episode_at is not null
          and p_title.next_episode_at >= now() - interval '14 days'
          and p_title.next_episode_at <= now() + interval '45 days')
        or (p_title.last_air_date is not null
          and p_title.last_air_date >= current_date - 35)
        or (p_title.next_episode_at is null
          and p_title.last_air_date is null
          and coalesce(p_title.year, 0) >= extract(year from now())::integer - 1)
      )
      then 'airing'::public.catalog_lifecycle
    when p_title.status = 'upcoming'
      and (p_title.first_air_date is null or p_title.first_air_date <= current_date + 365)
      then 'upcoming'::public.catalog_lifecycle
    when p_title.status = 'upcoming' then 'unavailable'::public.catalog_lifecycle
    when p_title.last_air_date >= current_date - 365
      or coalesce(p_title.year, 0) >= extract(year from now())::integer - 1
      then 'recent'::public.catalog_lifecycle
    else 'classic'::public.catalog_lifecycle
  end
$$;
