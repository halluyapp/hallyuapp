-- 130 — Hallyu Awards 2026: Boys Love joins as the fourth ballot world, plus Nari-hosted BL fan rooms.
--
-- Adds 5 BL categories (35 nominations, world B) to the 2026 edition without touching the 48 existing
-- categories or any votes. Nominees only: no pre-declared winners, no ratings or view counts.
-- Every nominee uses its TMDB poster (series, couples) or TMDB profile photo (actors).
-- The BL categories open the ceremony (reveal order 1-5); every existing category moves back by 5.

alter table public.award_nominees drop constraint if exists award_nominees_world_check;
alter table public.award_nominees add constraint award_nominees_world_check
  check (world is null or world in ('K','C','J','B','Global'));

do $$
declare
  ed uuid;
  annual uuid;
  close_at timestamptz := '2026-12-25 20:00:00+00';
  cat_row record;
  cat_id uuid;
begin
  select id into ed from award_editions where slug = '2026-annual' order by created_at limit 1;
  if ed is null then return; end if;
  select id into annual from award_programs where edition_id = ed and slug = 'annual-awards' limit 1;
  if annual is null then return; end if;
  if exists (select 1 from award_categories where program_id = annual and slug like 'bl-%') then return; end if;

  update award_categories set reveal_order = reveal_order + 5 where program_id = annual;

  update award_editions set tagline = 'The Official 2026 Honors · K-Drama, C-Drama, Anime, BL & Film' where id = ed;
  update award_programs set description = 'K-Drama, C-Drama, Anime, BL & Film · 53 Categories' where id = annual;

  create temporary table tmp_bl_cats (slug text, title text, scope text, kind text, tier text, sort int, reveal_order int, cap int) on commit drop;
  insert into tmp_bl_cats values
    ('bl-series-of-the-year','BL Series of the Year','BL','title','main',49,1,7),
    ('bl-best-couple','Best BL Couple','BL','other','fan',50,2,7),
    ('bl-best-actor','Best Actor in a BL Series','BL','person','performance',51,3,7),
    ('bl-best-outside-thailand','Best BL Outside Thailand','BL','title','main',52,4,7),
    ('bl-hidden-gem','Hidden Gem BL','BL','title','fan',53,5,7);

  create temporary table tmp_bl_noms (cat_slug text, sort int, ext_ref text, display_name text, subtitle text, world text, kind text, tmdb_id int, tmdb_media_type text, image_path text) on commit drop;
  insert into tmp_bl_noms values
    ('bl-series-of-the-year',0,'bl-series-of-the-year:00','Ticket to Heaven','Thai BL','B','title',278158,'tv','/2pPxVn4nK5KnJEx39xUHkYpmqXC.jpg'),
    ('bl-series-of-the-year',1,'bl-series-of-the-year:01','Payback','Thai BL','B','title',316294,'tv','/616HQHGVqEh0ZbQIRdyjIBQfqhU.jpg'),
    ('bl-series-of-the-year',2,'bl-series-of-the-year:02','Fool in Love','Thai BL','B','title',317326,'tv','/tE5gpl1mUEnyyGS0KpaOqs042Z9.jpg'),
    ('bl-series-of-the-year',3,'bl-series-of-the-year:03','Deep In','Chinese BL','B','title',303084,'tv','/aO2R6lWasqv9BsE7qpquDxE68TD.jpg'),
    ('bl-series-of-the-year',4,'bl-series-of-the-year:04','The Prosecutor''s Proposal','Korean BL','B','title',322055,'tv','/lK6DrnFecG0AsA8O5UqEYOrOArd.jpg'),
    ('bl-series-of-the-year',5,'bl-series-of-the-year:05','Peach and Me','Thai BL','B','title',326445,'tv','/af9uPoollWKPT7L4uv4mnaopXgb.jpg'),
    ('bl-series-of-the-year',6,'bl-series-of-the-year:06','Duang with You','Thai BL','B','title',284828,'tv','/rsKjW0gKur2yhu4RQPpYlGPSWp5.jpg'),
    ('bl-best-couple',0,'bl-best-couple:00','Barth & Tanrak','Ticket to Heaven','B','other',278158,'tv','/2pPxVn4nK5KnJEx39xUHkYpmqXC.jpg'),
    ('bl-best-couple',1,'bl-best-couple:01','Thee & Peach','Peach and Me','B','other',326445,'tv','/af9uPoollWKPT7L4uv4mnaopXgb.jpg'),
    ('bl-best-couple',2,'bl-best-couple:02','Sun & Jay','Payback','B','other',316294,'tv','/616HQHGVqEh0ZbQIRdyjIBQfqhU.jpg'),
    ('bl-best-couple',3,'bl-best-couple:03','Ing & Yok','Fool in Love','B','other',317326,'tv','/tE5gpl1mUEnyyGS0KpaOqs042Z9.jpg'),
    ('bl-best-couple',4,'bl-best-couple:04','Lee Chae-ha & Ju Tae-seon','The Prosecutor''s Proposal','B','other',322055,'tv','/lK6DrnFecG0AsA8O5UqEYOrOArd.jpg'),
    ('bl-best-couple',5,'bl-best-couple:05','Duang & Qin','Duang with You','B','other',284828,'tv','/rsKjW0gKur2yhu4RQPpYlGPSWp5.jpg'),
    ('bl-best-couple',6,'bl-best-couple:06','Lu Feng & Cheng Yichen','Double Helix','B','other',317056,'tv','/udcrxC8tceOSAZ41jKtLCc47j6F.jpg'),
    ('bl-best-actor',0,'bl-best-actor:00','Nattawat Jirochtikul','Ticket to Heaven','B','person',3345110,'person','/yc8KQx26NR2bDfl2DSOxl2qOoSr.jpg'),
    ('bl-best-actor',1,'bl-best-actor:01','Norawit Titicharoenrak','Ticket to Heaven','B','person',3797175,'person','/9X3EnZzFPYMMKEYIEohfpJdm412.jpg'),
    ('bl-best-actor',2,'bl-best-actor:02','Phuwin Tangsakyuen','Peach and Me','B','person',2108778,'person','/AjKE00eXwls9PS4zQSkP5VUBNRn.jpg'),
    ('bl-best-actor',3,'bl-best-actor:03','Thanakorn Wichanukhor','Payback','B','person',4589861,'person','/zFuaOHaZg0aO1PgCDBx19g85ej8.jpg'),
    ('bl-best-actor',4,'bl-best-actor:04','Artit Tangwiboonpanit','Fool in Love','B','person',3025866,'person','/huY0PhYj0h2N49G6aR8NIhtkCGE.jpg'),
    ('bl-best-actor',5,'bl-best-actor:05','Park Si-woo','The Prosecutor''s Proposal','B','person',3212250,'person','/iNM5bCfVa5d5SxQhLoOLzju6JUb.jpg'),
    ('bl-best-actor',6,'bl-best-actor:06','Ollie','Deep In','B','person',4715719,'person','/t9ZxryoobysQXtGxuHQgws73SdZ.jpg'),
    ('bl-best-outside-thailand',0,'bl-best-outside-thailand:00','Deep In','Chinese BL','B','title',303084,'tv','/aO2R6lWasqv9BsE7qpquDxE68TD.jpg'),
    ('bl-best-outside-thailand',1,'bl-best-outside-thailand:01','The Prosecutor''s Proposal','Korean BL','B','title',322055,'tv','/lK6DrnFecG0AsA8O5UqEYOrOArd.jpg'),
    ('bl-best-outside-thailand',2,'bl-best-outside-thailand:02','Fake Fact Lips','Japanese BL','B','title',315758,'tv','/4xefC9aXauLtC4z6Q2duH0oeTDn.jpg'),
    ('bl-best-outside-thailand',3,'bl-best-outside-thailand:03','My Summer of You','Japanese BL','B','title',322072,'tv','/glzXOralsCIcuWdg4AZLbIQVxGm.jpg'),
    ('bl-best-outside-thailand',4,'bl-best-outside-thailand:04','Sammy''s Children''s Day','Hong Kong BL','B','title',307624,'tv','/87poJu88dlaReAe67HD6TUec1Cr.jpg'),
    ('bl-best-outside-thailand',5,'bl-best-outside-thailand:05','Double Helix','Chinese BL','B','title',317056,'tv','/udcrxC8tceOSAZ41jKtLCc47j6F.jpg'),
    ('bl-best-outside-thailand',6,'bl-best-outside-thailand:06','Lost to You','Singaporean BL','B','title',316407,'tv','/avIb1AHYbm4NYsYGUiZeuKG2wuS.jpg'),
    ('bl-hidden-gem',0,'bl-hidden-gem:00','NOUR','Thai BL','B','title',323447,'tv','/yVS3fE0VDxDN6VkbDppzPHsmjs4.jpg'),
    ('bl-hidden-gem',1,'bl-hidden-gem:01','The Edge of Horizon','Thai BL','B','title',315083,'tv','/c6onzDcWmyPmVbVWcbFyCTZcVP0.jpg'),
    ('bl-hidden-gem',2,'bl-hidden-gem:02','Love Upon a Time','Thai BL','B','title',217838,'tv','/vOuvyL6B4P4as0A6xA2pWzK9iS.jpg'),
    ('bl-hidden-gem',3,'bl-hidden-gem:03','When Oranges Fall','Thai BL','B','title',306607,'tv','/aUSEvsPpxnXjaTY1MyPTxq7uNGy.jpg'),
    ('bl-hidden-gem',4,'bl-hidden-gem:04','Don''t Be Too Emotional','Thai BL','B','title',314936,'tv','/lS4NcIAFf3qCebxQUzFCIQyFgSY.jpg'),
    ('bl-hidden-gem',5,'bl-hidden-gem:05','Life in Smokey Blue','Japanese BL','B','title',316461,'tv','/iTA1WdsUguCjiBmvppWAPN1y7JE.jpg'),
    ('bl-hidden-gem',6,'bl-hidden-gem:06','Summertime','Korean BL','B','title',321984,'tv','/fSilsCC2dtqVx1GBzseqHkBvI5d.jpg');

  for cat_row in select * from tmp_bl_cats order by sort loop
    insert into award_categories (
      program_id, slug, title, description, scope, nominee_kind, nominee_limit,
      votes_visible, allow_vote_edit, status, opens_at, closes_at, tier, sort, reveal_order
    ) values (
      annual, cat_row.slug, cat_row.title, null, cat_row.scope, cat_row.kind::award_nominee_kind, cat_row.cap,
      true, false, 'open', now(), close_at, cat_row.tier, cat_row.sort, cat_row.reveal_order
    ) returning id into cat_id;

    insert into award_nominees (
      category_id, kind, display_name, subtitle, world, sort,
      tmdb_id, tmdb_media_type, image_path, external_ref, archived
    )
    select cat_id, n.kind::award_nominee_kind, n.display_name, n.subtitle, n.world, n.sort,
           n.tmdb_id, n.tmdb_media_type, n.image_path, n.ext_ref, false
    from tmp_bl_noms n where n.cat_slug = cat_row.slug order by n.sort;
  end loop;

  insert into award_audit_logs (actor_kind, action, subject_type, subject_id, reason)
  values ('system', 'edition.added_bl_world', 'award_edition', ed,
    'Migration 130: added the Boys Love world (5 categories, 35 nominations) to the 2026 edition');
end $$;

-- BL fan rooms in Communities, hosted by Nari (hallyu.ai). They are regular open rooms, not the one
-- official room per world, so the Thai and International official slots stay free.
do $$
declare
  host uuid := 'a1111111-1111-4111-8111-111111111111';
  r record;
  new_id uuid;
begin
  if not exists (select 1 from public.profiles where id = host) then return; end if;
  for r in select * from (values
    ('BL Lounge', 'international',
     'Boys Love from every world: Thai, Korean, Japanese, Chinese, Taiwanese and more. Ships, theories, OSTs and watch-alongs.',
     '#FF9AD5', 'https://image.tmdb.org/t/p/w780/AqAGgoAlvWGBVAlEvIXTvcETzVG.jpg'),
    ('Thai BL', 'thai',
     'GMMTV, GagaOOLala, WeTV and every Thai BL in between. New episodes, couples and fan edits.',
     '#F472B6', 'https://image.tmdb.org/t/p/w780/4LV2UcsHXxJXjjp8ryeP0qijrl2.jpg')
  ) as v(name, fandom, description, cover_tone, cover_url) loop
    if exists (select 1 from public.communities c where c.name = r.name and c.owner_id = host) then continue; end if;
    insert into public.communities (name, fandom, description, cover_tone, cover_url, owner_id, join_policy, is_locked, is_official, member_count)
    values (r.name, r.fandom, r.description, r.cover_tone, r.cover_url, host, 'open', false, false, 0)
    returning id into new_id;
    insert into public.community_members (community_id, user_id, role, status)
    values (new_id, host, 'moderator', 'active')
    on conflict (community_id, user_id) do update set role = 'moderator', status = 'active';
  end loop;
end $$;
