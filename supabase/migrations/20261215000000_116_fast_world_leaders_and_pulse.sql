-- Speed up world_leaders() and get_community_pulse() so anonymous PostgREST requests never hit 3s statement_timeout.
-- Previous definitions scanned and scored the entire 13-world titles table per request.

create index if not exists titles_world_pop_idx
  on public.titles (world, popularity desc nulls last)
  where catalog_unavailable_at is null;

create index if not exists titles_follower_positive_idx
  on public.titles (id)
  where catalog_unavailable_at is null and follower_count > 0;

create or replace function public.world_leaders()
 returns table(id uuid, title text, original_title text, year smallint, media_type media_type, status title_status, lifecycle catalog_lifecycle, score double precision, poster_url text, backdrop_url text, genres text[], synopsis text, next_episode_at timestamp with time zone, first_air_date date, episode_count smallint, season_count smallint, network text, world text, follower_count integer, vote_average numeric)
 language sql
 stable security definer
 set search_path to 'public', 'pg_temp'
as $function$
  with pool as (
    select t.*
    from public.worlds w
    cross join lateral (
      select t_inner.*
      from public.titles t_inner
      where t_inner.world = w.id
        and t_inner.catalog_unavailable_at is null
      order by t_inner.popularity desc nulls last
      limit 50
    ) t
    union
    select t_soc.*
    from public.titles t_soc
    where t_soc.catalog_unavailable_at is null
      and (
        t_soc.follower_count > 0
        or exists (select 1 from public.posts p where p.title_id = t_soc.id and p.state = 'active')
      )
  ),
  scored as (
    select
      t.id, t.title, t.original_title, t.year, t.media_type, t.status,
      public.catalog_lifecycle_of(t) as lifecycle,
      round(public.catalog_relevance_score(t)::numeric, 6)::double precision as score,
      t.poster_url, t.backdrop_url, t.genres, t.synopsis, t.next_episode_at,
      t.first_air_date, t.episode_count, t.season_count, t.network, t.world,
      t.follower_count, t.vote_average, t.popularity,
      w.sort_order
    from pool t
    join public.worlds w on w.id = t.world
    where t.status <> 'canceled'
  ),
  ranked as (
    select
      s.*,
      row_number() over (
        partition by s.world
        order by
          case when s.lifecycle = 'classic' then 1 else 0 end asc,
          case when s.backdrop_url is not null or s.poster_url is not null then 0 else 1 end asc,
          s.score desc,
          s.popularity desc nulls last,
          s.id asc
      ) as rn
    from scored s
    where s.lifecycle <> 'unavailable'
  )
  select
    r.id, r.title, r.original_title, r.year, r.media_type, r.status,
    r.lifecycle, r.score, r.poster_url, r.backdrop_url, r.genres, r.synopsis,
    r.next_episode_at, r.first_air_date, r.episode_count, r.season_count,
    r.network, r.world, r.follower_count, r.vote_average
  from ranked r
  where r.rn = 1
  order by r.sort_order asc, r.score desc;
$function$;

create or replace function public.get_community_pulse(p_world text default null::text, p_limit integer default 12)
 returns jsonb
 language plpgsql
 stable security definer
 set search_path to 'public', 'pg_temp'
as $function$
declare
  viewer uuid := public.current_profile_id();
  capped integer := least(greatest(coalesce(p_limit, 12), 1), 30);
begin
  return jsonb_build_object(
    'communities', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'community', to_jsonb(c),
          'is_member', case
            when viewer is null then false
            else exists (
              select 1 from public.community_members cm
              where cm.community_id = c.id and cm.user_id = viewer and cm.status = 'active'
            )
          end
        )
        order by c.member_count desc, c.post_count desc, c.id asc
      )
      from (
        select c.*
        from public.communities c
        where (p_world is null or c.fandom = p_world)
        order by c.member_count desc, c.post_count desc, c.id asc
        limit 24
      ) c
    ), '[]'::jsonb),
    'most_discussed', coalesce((
      with active_posts as (
        select p.title_id, count(*)::integer as cnt
        from public.posts p
        join public.profiles pr on pr.id = p.author_id
        where p.title_id is not null
          and p.state = 'active'
          and p.visibility = 'public'
          and pr.account_status = 'active'
          and not pr.is_private
        group by p.title_id
      ),
      wl_counts as (
        select w.title_id, count(*)::integer as cnt
        from public.watchlist_items w
        where w.title_id is not null
        group by w.title_id
      ),
      cand_ids as (
        select title_id as id from active_posts
        union
        select title_id as id from wl_counts
        union
        (
          select t_top.id
          from public.titles t_top
          where t_top.catalog_unavailable_at is null
            and (p_world is null or t_top.world = p_world)
          order by t_top.follower_count desc nulls last, t_top.popularity desc nulls last
          limit capped * 3
        )
      ),
      scored as (
        select
          t,
          coalesce(ap.cnt, 0) as post_count,
          coalesce(wc.cnt, 0) as watchlist_count,
          (coalesce(ap.cnt, 0) * 12 + coalesce(wc.cnt, 0) * 5 + coalesce(t.follower_count, 0) * 3 + public.catalog_relevance_score(t)) as score
        from cand_ids ci
        join public.titles t on t.id = ci.id
        left join active_posts ap on ap.title_id = t.id
        left join wl_counts wc on wc.title_id = t.id
        where public.catalog_lifecycle_of(t) <> 'unavailable'
          and (p_world is null or t.world = p_world)
      )
      select jsonb_agg(
        jsonb_build_object(
          'title', to_jsonb(d.t),
          'post_count', d.post_count,
          'watchlist_count', d.watchlist_count
        )
        order by d.score desc, (d.t).id asc
      )
      from (
        select * from scored order by score desc, (t).id asc limit capped
      ) d
    ), '[]'::jsonb),
    'rising_tags', coalesce((
      select jsonb_agg(
        jsonb_build_object('tag', rt.tag, 'post_count', rt.post_count)
        order by rt.post_count desc, rt.tag asc
      )
      from (
        select lower(btrim(tag_raw)) as tag, count(*)::integer as post_count
        from public.posts p
        join public.profiles pr on pr.id = p.author_id,
             lateral unnest(p.hashtags) as tag_raw
        where p.state = 'active'
          and p.visibility = 'public'
          and pr.account_status = 'active'
          and not pr.is_private
          and (p_world is null or p.world = p_world)
          and length(btrim(tag_raw)) > 0
        group by lower(btrim(tag_raw))
        order by count(*) desc, lower(btrim(tag_raw)) asc
        limit capped
      ) rt
    ), '[]'::jsonb),
    'top_voices', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'id', v.id,
          'handle', v.handle,
          'display_name', v.display_name,
          'bio', v.bio,
          'avatar_path', v.avatar_path,
          'banner_url', v.banner_url,
          'verified', v.verified,
          'verification_tier', v.verification_tier,
          'is_founder', v.is_founder,
          'featured_badge_ids', v.featured_badge_ids,
          'role', v.role,
          'worlds', v.worlds,
          'favorite_genres', v.favorite_genres,
          'favorite_title_ids', v.favorite_title_ids,
          'follower_count', v.follower_count,
          'following_count', v.following_count,
          'post_count', v.post_count
        )
        order by v.follower_count desc, v.post_count desc, v.id asc
      )
      from (
        select pr.*
        from public.profiles pr
        where pr.account_status = 'active'
          and not pr.is_private
          and pr.handle not like 'verify_%'
          and (p_world is null or p_world = any(pr.worlds))
          and (viewer is null or not exists (
            select 1 from public.blocks b
            where (b.blocker_id = viewer and b.blocked_id = pr.id)
               or (b.blocker_id = pr.id and b.blocked_id = viewer)
          ))
        order by pr.follower_count desc, pr.post_count desc, pr.id asc
        limit capped
      ) v
    ), '[]'::jsonb)
  );
end;
$function$;

create or replace function public.resolve_titles_meta(p_ids uuid[])
returns table(
  id uuid,
  external_id text,
  media_type media_type,
  original_language text,
  origin_country text[],
  status title_status,
  first_air_date date,
  vote_average numeric
)
language sql
stable security definer
set search_path to 'public', 'pg_temp'
as $function$
  select
    t.id,
    t.external_id,
    t.media_type,
    t.original_language,
    t.origin_country,
    t.status,
    t.first_air_date,
    coalesce(t.community_rating, t.vote_average) as vote_average
  from public.titles t
  where t.id = any(p_ids[1:120])
    and t.catalog_unavailable_at is null;
$function$;

grant execute on function public.resolve_titles_meta(uuid[]) to anon, authenticated;

create or replace function public.trending_titles(
  p_world text default null::text,
  p_lifecycle catalog_lifecycle[] default null::catalog_lifecycle[],
  p_genre text default null::text,
  p_limit integer default 20,
  p_offset integer default 0
)
returns table(
  id uuid,
  title text,
  original_title text,
  year smallint,
  media_type media_type,
  status title_status,
  lifecycle catalog_lifecycle,
  score double precision,
  poster_url text,
  backdrop_url text,
  genres text[],
  synopsis text,
  next_episode_at timestamp with time zone,
  episode_count smallint,
  season_count smallint,
  network text,
  world text,
  follower_count integer,
  vote_average numeric
)
language sql
stable security definer
set search_path to 'public', 'pg_temp'
as $function$
  with follow_counts as (
    select tf.title_id, count(*)::double precision as cnt
    from public.title_follows tf
    group by tf.title_id
  ),
  post_counts as (
    select po.title_id, count(*)::double precision as cnt
    from public.posts po
    where po.state = 'active' and po.title_id is not null
    group by po.title_id
  ),
  recent_ep_counts as (
    select e.title_id, count(*)::double precision as cnt
    from public.title_episodes e
    where e.air_date >= current_date - 21
    group by e.title_id
  ),
  room_member_counts as (
    select c.drama_id as title_id, count(*)::double precision as cnt
    from public.community_members cm
    join public.communities c on c.id = cm.community_id
    where c.drama_id is not null
    group by c.drama_id
  ),
  base as (
    select
      t.*,
      public.catalog_lifecycle_of(t) as life
    from public.titles t
    where t.catalog_unavailable_at is null
      and t.catalog_missing_count < 3
      and t.status <> 'canceled'
      and (p_world is null or t.world = p_world)
      and (p_genre is null or p_genre = any(t.genres))
  ),
  scored as (
    select
      b.id, b.title, b.original_title, b.year, b.media_type, b.status,
      b.life as lifecycle,
      b.poster_url, b.backdrop_url, b.genres, b.synopsis, b.next_episode_at,
      b.episode_count, b.season_count, b.network, b.world, b.follower_count, b.vote_average,
      b.popularity,
      round((
        (case b.life
           when 'airing' then case when coalesce(b.year, 2000) >= extract(year from now())::integer - 2 then 0.24 when coalesce(b.year, 2000) >= extract(year from now())::integer - 4 then 0.18 else 0.08 end
           when 'upcoming' then 0.18
           when 'recent' then case when coalesce(b.year, 2000) >= extract(year from now())::integer - 1 then 0.20 when coalesce(b.year, 2000) >= extract(year from now())::integer - 2 then 0.14 else 0.10 end
           when 'classic' then 0.04
           else 0.0
         end)
        + (((coalesce(b.vote_count, 0)::double precision / (coalesce(b.vote_count, 0)::double precision + 80.0)) * coalesce(b.vote_average, 0)::double precision
            + (80.0 / (coalesce(b.vote_count, 0)::double precision + 80.0)) * 6.8) / 10.0) * 0.18
        + least(0.14, (ln(coalesce(b.vote_count, 0)::double precision + 1.0) / ln(4001.0)) * 0.14)
        + least(0.38, (ln(coalesce(greatest(b.popularity, 0), 0) + 1.0) / ln(301.0)) * 0.38)
        + least(0.06, coalesce(rec.cnt, 0.0) * 0.02)
        + least(0.14, (ln(coalesce(fc.cnt, 0.0) + 1.0) / ln(301.0)) * 0.14)
        + least(0.14, (ln(coalesce(pc.cnt, 0.0) + 1.0) / ln(101.0)) * 0.14)
        + least(0.06, (ln(coalesce(rm.cnt, 0.0) + 1.0) / ln(301.0)) * 0.06)
        - (case when coalesce(b.vote_count, 0) < 5 and coalesce(b.popularity, 0) < 15 then 0.18 else 0.0 end)
        - (case when b.world = 'hollywood' and b.media_type = 'tv' and 'Animation' = any(coalesce(b.genres, '{}'::text[])) then 0.22 else 0.0 end)
        - (case when b.world = 'cdrama' and 'Animation' = any(coalesce(b.genres, '{}'::text[])) then 0.18 else 0.0 end)
      )::numeric, 6)::double precision as score
    from base b
    left join follow_counts fc on fc.title_id = b.id
    left join post_counts pc on pc.title_id = b.id
    left join recent_ep_counts rec on rec.title_id = b.id
    left join room_member_counts rm on rm.title_id = b.id
    where b.life <> 'unavailable'
      and (
        case
          when p_lifecycle is null then b.life <> 'classic'
          else b.life = any(p_lifecycle)
        end
      )
  ),
  ranked as (
    select
      s.*,
      row_number() over (
        partition by s.world
        order by s.score desc, s.popularity desc nulls last, s.id asc
      ) as world_slot
    from scored s
  )
  select
    r.id, r.title, r.original_title, r.year, r.media_type, r.status,
    r.lifecycle, r.score,
    r.poster_url, r.backdrop_url, r.genres, r.synopsis, r.next_episode_at,
    r.episode_count, r.season_count, r.network, r.world, r.follower_count, r.vote_average
  from ranked r
  order by
    case when p_world is null then r.world_slot else 0 end asc,
    r.score desc,
    r.id asc
  limit least(greatest(coalesce(p_limit, 20), 1), 50)
  offset greatest(coalesce(p_offset, 0), 0);
$function$;

create or replace function public.browse_titles(
  p_genre text default null::text,
  p_provider text default null::text,
  p_world text default null::text,
  p_sort text default 'relevance'::text,
  p_limit integer default 24,
  p_offset integer default 0
)
returns setof titles
language sql
stable security definer
set search_path to 'public', 'pg_temp'
as $function$
  with follow_counts as (
    select tf.title_id, count(*)::double precision as cnt
    from public.title_follows tf
    where p_sort not in ('popular', 'top', 'new')
    group by tf.title_id
  ),
  post_counts as (
    select po.title_id, count(*)::double precision as cnt
    from public.posts po
    where po.state = 'active' and po.title_id is not null
      and p_sort not in ('popular', 'top', 'new')
    group by po.title_id
  ),
  recent_ep_counts as (
    select e.title_id, count(*)::double precision as cnt
    from public.title_episodes e
    where e.air_date >= current_date - 21
      and p_sort not in ('popular', 'top', 'new')
    group by e.title_id
  ),
  room_member_counts as (
    select c.drama_id as title_id, count(*)::double precision as cnt
    from public.community_members cm
    join public.communities c on c.id = cm.community_id
    where c.drama_id is not null
      and p_sort not in ('popular', 'top', 'new')
    group by c.drama_id
  ),
  filtered as (
    select
      t,
      public.catalog_lifecycle_of(t) as life
    from public.titles t
    where t.catalog_unavailable_at is null
      and t.catalog_missing_count < 3
      and t.status <> 'canceled'
      and (p_world is null or t.world = p_world)
      and (p_genre is null
           or exists (select 1 from unnest(t.genres) g where lower(btrim(g)) = lower(btrim(p_genre))))
      and (p_provider is null
           or exists (select 1 from unnest(t.streaming_on) s where lower(btrim(s)) = lower(btrim(p_provider))))
  )
  select (f.t).*
  from filtered f
  left join follow_counts fc on fc.title_id = (f.t).id and p_sort not in ('popular', 'top', 'new')
  left join post_counts pc on pc.title_id = (f.t).id and p_sort not in ('popular', 'top', 'new')
  left join recent_ep_counts rec on rec.title_id = (f.t).id and p_sort not in ('popular', 'top', 'new')
  left join room_member_counts rm on rm.title_id = (f.t).id and p_sort not in ('popular', 'top', 'new')
  where f.life <> 'unavailable'
  order by
    case p_sort
      when 'popular' then coalesce((f.t).popularity, 0)::double precision
      when 'top' then coalesce((f.t).vote_average, 0)::double precision
      when 'new' then (f.t).year::double precision
      else (
        (case f.life
           when 'airing' then case when coalesce((f.t).year, 2000) >= extract(year from now())::integer - 2 then 0.24 when coalesce((f.t).year, 2000) >= extract(year from now())::integer - 4 then 0.18 else 0.08 end
           when 'upcoming' then 0.18
           when 'recent' then case when coalesce((f.t).year, 2000) >= extract(year from now())::integer - 1 then 0.20 when coalesce((f.t).year, 2000) >= extract(year from now())::integer - 2 then 0.14 else 0.10 end
           when 'classic' then 0.04
           else 0.0
         end)
        + (((coalesce((f.t).vote_count, 0)::double precision / (coalesce((f.t).vote_count, 0)::double precision + 80.0)) * coalesce((f.t).vote_average, 0)::double precision
            + (80.0 / (coalesce((f.t).vote_count, 0)::double precision + 80.0)) * 6.8) / 10.0) * 0.18
        + least(0.14, (ln(coalesce((f.t).vote_count, 0)::double precision + 1.0) / ln(4001.0)) * 0.14)
        + least(0.38, (ln(coalesce(greatest((f.t).popularity, 0), 0) + 1.0) / ln(301.0)) * 0.38)
        + least(0.06, coalesce(rec.cnt, 0.0) * 0.02)
        + least(0.14, (ln(coalesce(fc.cnt, 0.0) + 1.0) / ln(301.0)) * 0.14)
        + least(0.14, (ln(coalesce(pc.cnt, 0.0) + 1.0) / ln(101.0)) * 0.14)
        + least(0.06, (ln(coalesce(rm.cnt, 0.0) + 1.0) / ln(301.0)) * 0.06)
        - (case when coalesce((f.t).vote_count, 0) < 5 and coalesce((f.t).popularity, 0) < 15 then 0.18 else 0.0 end)
        - (case when (f.t).world = 'hollywood' and (f.t).media_type = 'tv' and 'Animation' = any(coalesce((f.t).genres, '{}'::text[])) then 0.22 else 0.0 end)
        - (case when (f.t).world = 'cdrama' and 'Animation' = any(coalesce((f.t).genres, '{}'::text[])) then 0.18 else 0.0 end)
      )
    end desc nulls last,
    (f.t).id asc
  limit least(greatest(coalesce(p_limit, 24), 1), 60)
  offset greatest(coalesce(p_offset, 0), 0);
$function$;

