-- 118 — Hallyu Awards as a live event.
--
-- * Event timeline on the edition (voting window + ceremony night).
-- * ~20 shared categories (Korean + Chinese nominees side by side, tagged K / C) replace the
--   50 mirrored categories. Old categories are archived, never deleted (they had 0 votes).
-- * Daily voting: one vote per member, per category, per day (Lagos calendar day).
-- * Percentages are visible only to members who have voted in that category; the current
--   leader's name is public to everyone.
-- * Ceremony: admins reveal categories one at a time; the winner is computed from votes.

-- ── Schema ───────────────────────────────────────────────────────────────────────────────────
alter table public.award_editions add column if not exists ceremony_at timestamptz;
alter table public.award_editions add column if not exists tagline text;
alter table public.award_editions add column if not exists ceremony_live boolean not null default false;

alter table public.award_categories add column if not exists tier text not null default 'performance';
do $$ begin
  alter table public.award_categories add constraint award_categories_tier_check
    check (tier in ('main','performance','craft','fan'));
exception when duplicate_object then null; end $$;
alter table public.award_categories add column if not exists sort integer not null default 0;
alter table public.award_categories add column if not exists reveal_order integer;
alter table public.award_categories add column if not exists revealed_at timestamptz;

alter table public.award_nominees add column if not exists world text;
do $$ begin
  alter table public.award_nominees add constraint award_nominees_world_check
    check (world is null or world in ('K','C','Global'));
exception when duplicate_object then null; end $$;
alter table public.award_nominees add column if not exists source_nominee_id uuid;

-- Daily votes.
alter table public.award_votes add column if not exists vote_day date not null
  default ((now() at time zone 'Africa/Lagos')::date);
alter table public.award_votes drop constraint if exists award_votes_category_id_voter_id_key;
create unique index if not exists award_votes_daily_unique
  on public.award_votes (category_id, voter_id, vote_day);
create index if not exists award_votes_voter on public.award_votes (voter_id, category_id);

-- ── Voting ───────────────────────────────────────────────────────────────────────────────────
create or replace function public.award_cast_vote(p_category uuid, p_nominee uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_day date := (now() at time zone 'Africa/Lagos')::date;
  c record;
  existing uuid;
  total_mine integer;
begin
  if v_uid is null then
    raise exception 'authentication_required' using errcode = '42501';
  end if;
  select * into c from award_categories where id = p_category;
  if not found then raise exception 'category_not_found' using errcode = 'P0002'; end if;
  if c.status <> 'open' then raise exception 'voting_not_open' using errcode = 'P0001'; end if;
  if c.opens_at is not null and now() < c.opens_at then raise exception 'voting_not_open' using errcode = 'P0001'; end if;
  if c.closes_at is not null and now() >= c.closes_at then raise exception 'voting_closed' using errcode = 'P0001'; end if;
  if not exists (select 1 from award_nominees n where n.id = p_nominee and n.category_id = p_category and not n.archived) then
    raise exception 'nominee_not_in_category' using errcode = 'P0002';
  end if;

  select nominee_id into existing from award_votes
   where category_id = p_category and voter_id = v_uid and vote_day = v_day;
  if found then
    if existing = p_nominee then
      return jsonb_build_object('ok', true, 'changed', false, 'nominee_id', p_nominee, 'already_today', true);
    end if;
    raise exception 'vote_already_cast_today' using errcode = '23505';
  end if;

  insert into award_votes (category_id, nominee_id, voter_id, vote_day)
  values (p_category, p_nominee, v_uid, v_day);
  select count(*) into total_mine from award_votes where category_id = p_category and voter_id = v_uid;
  return jsonb_build_object('ok', true, 'changed', true, 'nominee_id', p_nominee, 'my_votes', total_mine);
end;
$$;
revoke all on function public.award_cast_vote(uuid, uuid) from public, anon;
grant execute on function public.award_cast_vote(uuid, uuid) to authenticated;

-- Full standings with percentages: only for members who voted here, admins, or after reveal.
drop function if exists public.award_category_standings(uuid);
create or replace function public.award_category_standings(p_category uuid)
returns table (nominee_id uuid, display_name text, votes bigint, pct numeric)
language plpgsql
security definer
set search_path = public
as $$
declare
  c record;
  total bigint;
begin
  select * into c from award_categories where id = p_category;
  if not found then raise exception 'category_not_found' using errcode = 'P0002'; end if;
  if not public.is_admin()
     and c.status <> 'published'
     and not exists (select 1 from award_votes v where v.category_id = p_category and v.voter_id = auth.uid()) then
    raise exception 'vote_to_see_results' using errcode = '42501';
  end if;
  select count(*) into total from award_votes where category_id = p_category;
  return query
    select n.id, n.display_name, count(v.id)::bigint,
           case when total > 0 then round(count(v.id)::numeric * 100 / total, 1) else 0 end
    from award_nominees n
    left join award_votes v on v.nominee_id = n.id and v.category_id = p_category
    where n.category_id = p_category and not n.archived
    group by n.id, n.display_name, n.sort
    order by count(v.id) desc, n.sort asc, n.display_name asc;
end;
$$;
revoke all on function public.award_category_standings(uuid) from public, anon;
grant execute on function public.award_category_standings(uuid) to authenticated;

-- Public leader board: who is leading in each category of an edition (names only, no numbers).
create or replace function public.award_leaders(p_edition uuid)
returns table (category_id uuid, nominee_id uuid, display_name text, has_votes boolean)
language sql
security definer
set search_path = public
stable
as $$
  with counts as (
    select v.category_id, v.nominee_id, count(*) as cnt
    from award_votes v
    join award_categories c on c.id = v.category_id
    join award_programs p on p.id = c.program_id
    where p.edition_id = p_edition and c.status <> 'archived'
    group by v.category_id, v.nominee_id
  ), ranked as (
    select counts.*, row_number() over (partition by category_id order by cnt desc, nominee_id) rn
    from counts
  )
  select r.category_id, r.nominee_id, n.display_name, true
  from ranked r join award_nominees n on n.id = r.nominee_id
  where r.rn = 1;
$$;
revoke all on function public.award_leaders(uuid) from public;
grant execute on function public.award_leaders(uuid) to anon, authenticated;

-- Live turnout numbers for the event header (counts only, no per-nominee data).
create or replace function public.award_turnout(p_edition uuid)
returns jsonb
language sql
security definer
set search_path = public
stable
as $$
  select jsonb_build_object(
    'votes', (select count(*) from award_votes v join award_categories c on c.id = v.category_id
              join award_programs p on p.id = c.program_id where p.edition_id = p_edition),
    'voters', (select count(distinct v.voter_id) from award_votes v join award_categories c on c.id = v.category_id
              join award_programs p on p.id = c.program_id where p.edition_id = p_edition)
  );
$$;
revoke all on function public.award_turnout(uuid) from public;
grant execute on function public.award_turnout(uuid) to anon, authenticated;

-- ── Ceremony controls ───────────────────────────────────────────────────────────────────────
create or replace function public.award_admin_close_voting(p_edition uuid, p_reason text default null)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare n integer;
begin
  if not public.is_admin() then raise exception 'admin_required' using errcode = '42501'; end if;
  update award_categories c set status = 'closed'
   from award_programs p
   where p.id = c.program_id and p.edition_id = p_edition and c.status in ('open','scheduled');
  get diagnostics n = row_count;
  update award_editions set status = 'closed' where id = p_edition and status in ('open','scheduled','closing_soon');
  insert into award_audit_logs (actor_id, actor_kind, action, subject_type, subject_id, after, reason)
  values (auth.uid(), 'admin', 'edition.voting_closed', 'award_edition', p_edition, jsonb_build_object('categories', n), p_reason);
  return jsonb_build_object('ok', true, 'closed', n);
end;
$$;
revoke all on function public.award_admin_close_voting(uuid, text) from public, anon;
grant execute on function public.award_admin_close_voting(uuid, text) to authenticated;

create or replace function public.award_admin_set_ceremony_live(p_edition uuid, p_live boolean)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.is_admin() then raise exception 'admin_required' using errcode = '42501'; end if;
  update award_editions set ceremony_live = p_live where id = p_edition;
  insert into award_audit_logs (actor_id, actor_kind, action, subject_type, subject_id, after)
  values (auth.uid(), 'admin', 'edition.ceremony_live', 'award_edition', p_edition, jsonb_build_object('live', p_live));
  return jsonb_build_object('ok', true, 'live', p_live);
end;
$$;
revoke all on function public.award_admin_set_ceremony_live(uuid, boolean) from public, anon;
grant execute on function public.award_admin_set_ceremony_live(uuid, boolean) to authenticated;

-- Reveal one category: the winner and two runners-up come straight from the vote rows.
create or replace function public.award_admin_reveal(p_category uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  c record;
  w uuid; r1 uuid; r2 uuid;
  top_cnt bigint; second_cnt bigint;
  tie text := null;
  res jsonb;
begin
  if not public.is_admin() then raise exception 'admin_required' using errcode = '42501'; end if;
  select * into c from award_categories where id = p_category;
  if not found then raise exception 'category_not_found' using errcode = 'P0002'; end if;
  if c.status = 'published' then raise exception 'already_revealed' using errcode = '23505'; end if;
  if c.status in ('open','scheduled') then
    update award_categories set status = 'closed' where id = p_category;
  end if;

  select nominee_id into w from (
    select n.id nominee_id, count(v.id) cnt, n.sort from award_nominees n
    left join award_votes v on v.nominee_id = n.id
    where n.category_id = p_category and not n.archived
    group by n.id, n.sort order by count(v.id) desc, n.sort asc limit 1 offset 0) t;
  select nominee_id into r1 from (
    select n.id nominee_id from award_nominees n left join award_votes v on v.nominee_id = n.id
    where n.category_id = p_category and not n.archived
    group by n.id, n.sort order by count(v.id) desc, n.sort asc limit 1 offset 1) t;
  select nominee_id into r2 from (
    select n.id nominee_id from award_nominees n left join award_votes v on v.nominee_id = n.id
    where n.category_id = p_category and not n.archived
    group by n.id, n.sort order by count(v.id) desc, n.sort asc limit 1 offset 2) t;
  if w is null then raise exception 'no_nominees' using errcode = 'P0002'; end if;

  select count(*) into top_cnt from award_votes where nominee_id = w;
  if r1 is not null then
    select count(*) into second_cnt from award_votes where nominee_id = r1;
    if second_cnt = top_cnt then tie := 'Tie on votes; broken by official nominee order.'; end if;
  end if;

  res := public.award_admin_publish_result(p_category, w, r1, r2, tie, true);
  update award_categories set revealed_at = now() where id = p_category;
  return res || jsonb_build_object('winner', w);
end;
$$;
revoke all on function public.award_admin_reveal(uuid) from public, anon;
grant execute on function public.award_admin_reveal(uuid) to authenticated;

-- ── Restructure the 2026 edition into ~20 shared categories ──────────────────────────────────
do $$
declare
  ed uuid;
  annual uuid;
  fans uuid;
  spec record;
  new_cat uuid;
  src text;
  i integer;
  close_at timestamptz := '2026-12-25 20:00:00+00';
begin
  select id into ed from award_editions where slug is not null order by created_at limit 1;
  if ed is null then return; end if;
  -- Already restructured? Then do nothing.
  if exists (select 1 from award_categories c join award_programs p on p.id = c.program_id
             where p.edition_id = ed and c.slug = 'drama-of-the-year') then
    return;
  end if;
  select id into annual from award_programs where edition_id = ed and slug = 'annual-awards';
  select id into fans from award_programs where edition_id = ed and slug = 'fans-choice';
  if annual is null then return; end if;
  if fans is null then fans := annual; end if;

  update award_editions set
    title = 'Hallyu Awards 2026',
    tagline = 'The Global Drama Honors · Voted by fans',
    status = 'open',
    opens_at = least(coalesce(opens_at, now()), now()),
    closes_at = close_at,
    ceremony_at = '2026-12-27 19:00:00+00'
  where id = ed;

  update award_programs set title = 'The Hallyu Awards', description = 'Korean and Chinese dramas, side by side.' where id = annual;
  update award_programs set title = 'Fans'' Choice', description = 'Decided only by fan votes.' where id = fans and fans <> annual;
  update award_programs set enabled = false where edition_id = ed and family = 'monthly';

  for spec in select * from (values
    -- slug, title, tier, kind, sort, reveal_order, cap, program, description, sources
    ('drama-of-the-year','Drama of the Year','main','title',1,20,12,'annual','The one drama that owned 2026.',
      array['k-drama-of-the-year','c-drama-of-the-year','global-drama-of-the-year-finalist']),
    ('actor-of-the-year','Actor of the Year','main','person',2,19,12,'annual','The leading man of the year.',
      array['korean-actor-of-the-year','c-actor-of-the-year']),
    ('actress-of-the-year','Actress of the Year','main','person',3,18,12,'annual','The leading lady of the year.',
      array['korean-actress-of-the-year','c-actress-of-the-year']),
    ('fans-choice-grand-prize','Fans'' Choice Grand Prize','main','title',4,17,12,'fans','The drama fans could not stop talking about.',
      array['global-fans-choice']),
    ('best-supporting-actor','Best Supporting Actor','performance','person',10,10,12,'annual','He stole every scene he was in.',
      array['korean-supporting-actor','c-supporting-actor']),
    ('best-supporting-actress','Best Supporting Actress','performance','person',11,11,12,'annual','She stole every scene she was in.',
      array['korean-supporting-actress','c-supporting-actress']),
    ('best-newcomer','Best Newcomer','performance','person',12,9,12,'annual','The breakout face of 2026.',
      array['korean-newcomer','c-newcomer']),
    ('best-villain','Best Villain','performance','character',13,12,12,'annual','The one we loved to hate.',
      array['korean-antagonist-villain','c-antagonist-villain']),
    ('best-couple','Best Couple & Chemistry','performance','person',14,13,12,'annual','The pair that made us scream at our screens.',
      array['korean-tv-actor-collaboration','c-tv-actor-collaboration']),
    ('best-friendship','Best Friendship & Bromance','performance','character',15,8,12,'annual','Ride-or-die friends on screen.',
      array['korean-bromance-friendship','c-bromance-friendship']),
    ('character-of-the-year','Character of the Year','performance','character',16,14,12,'annual','The character who lives in our heads.',
      array['korean-character-of-the-year-male','korean-character-of-the-year-female','c-character-of-the-year-male','c-character-of-the-year-female']),
    ('best-ensemble','Best Ensemble Cast','performance','title',17,15,12,'annual','The cast that worked as one.',
      array['korean-ensemble-cast','c-ensemble-cast']),
    ('best-young-star','Best Young Star','performance','character',18,7,12,'annual','Young talent who carried big moments.',
      array['korean-child-young-character','c-child-young-character']),
    ('best-ost','Best OST','craft','soundtrack',30,6,12,'annual','The song that played on repeat.',
      array['korean-original-song','korean-theme-song','korean-ost-album','c-original-song','c-theme-song','c-ost-album']),
    ('best-director','Best Director','craft','production',31,16,10,'annual','The vision behind the screen.',
      array['korean-drama-directing','c-drama-directing']),
    ('best-writing','Best Writing','craft','production',32,5,10,'annual','The story that hooked us from episode one.',
      array['korean-drama-writing','c-drama-writing']),
    ('best-cinematography','Best Cinematography','craft','title',33,4,10,'annual','Every frame a wallpaper.',
      array['korean-cinematography','c-cinematography']),
    ('best-visuals','Best Visuals & Production Design','craft','title',34,3,10,'annual','Sets, costumes and effects that built a world.',
      array['korean-production-design','korean-art-direction','korean-visual-effects','c-production-design','c-art-direction','c-visual-effects']),
    ('best-music-sound','Best Music & Sound','craft','soundtrack',35,2,10,'annual','Scores and sound that gave us chills.',
      array['korean-music-and-sound','c-music-and-sound']),
    ('most-hyped-trailer','Most Hyped Trailer','fan','title',40,1,10,'fans','The trailer that broke the internet.',
      array['korean-trailer-title-promotional-visuals','c-trailer-title-promotional-visuals'])
  ) as t(slug, title, tier, kind, sort, reveal_order, cap, prog, description, sources)
  loop
    insert into award_categories (program_id, slug, title, description, scope, nominee_kind, nominee_limit,
      votes_visible, allow_vote_edit, status, opens_at, closes_at, tier, sort, reveal_order)
    values (case when spec.prog = 'fans' then fans else annual end, spec.slug, spec.title, spec.description,
      'Korean & Chinese dramas', spec.kind::award_nominee_kind, greatest(spec.cap, 1),
      true, false, 'open', now(), close_at, spec.tier, spec.sort, spec.reveal_order)
    returning id into new_cat;

    -- Interleave sources by their own order so Korean and Chinese nominees alternate, dedupe names, cap.
    insert into award_nominees (category_id, kind, display_name, subtitle, editorial, tmdb_id, tmdb_media_type,
      image_path, sort, external_ref, world, source_nominee_id)
    select new_cat, x.kind, x.display_name, x.subtitle, x.editorial, x.tmdb_id, x.tmdb_media_type,
           x.image_path, row_number() over (order by x.rk, x.src_idx) - 1, null, x.w_world, x.id
    from (
      select distinct on (lower(n.display_name)) n.*, s.idx as src_idx,
             row_number() over (partition by s.idx order by n.sort, n.display_name) as rk,
             case when c.slug like 'korean-%' or c.slug like 'k-%' then 'K'
                  when c.slug like 'c-%' then 'C' else 'Global' end as w_world
      from unnest(spec.sources) with ordinality as s(slug, idx)
      join award_categories c on c.slug = s.slug and c.program_id in (annual, fans)
      join award_nominees n on n.category_id = c.id and not n.archived
      order by lower(n.display_name), (n.image_path is null), s.idx
    ) x
    order by x.rk, x.src_idx
    limit spec.cap;
  end loop;

  -- Retire the 50 mirrored categories (kept for history; they had no votes).
  update award_categories c set status = 'archived'
   from award_programs p
   where p.id = c.program_id and p.edition_id = ed
     and c.slug not in ('drama-of-the-year','actor-of-the-year','actress-of-the-year','fans-choice-grand-prize',
       'best-supporting-actor','best-supporting-actress','best-newcomer','best-villain','best-couple','best-friendship',
       'character-of-the-year','best-ensemble','best-young-star','best-ost','best-director','best-writing',
       'best-cinematography','best-visuals','best-music-sound','most-hyped-trailer');

  insert into award_audit_logs (actor_kind, action, subject_type, subject_id, reason)
  values ('system', 'edition.restructured', 'award_edition', ed, 'Migration 118: 50 mirrored categories → 20 shared event categories');
end $$;
