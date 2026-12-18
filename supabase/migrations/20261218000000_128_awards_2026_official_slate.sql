-- 128 — Hallyu Awards 2026: the official 48-category slate (K-Drama, C-Drama, Anime & Film).
--
-- Clears every category, nominee and vote of the 2026 edition and loads the slate fresh:
--   * 15 K-Drama & K-Movie categories (world K)
--   * 18 C-Drama & Chinese Film categories (world C)
--   * 15 Anime categories (world J, new)
-- Nominees only: no pre-declared winners, no research notes. Every nominee carries a matched photo or
-- poster (TMDB for K/C titles and people, AniList for anime series, films and characters).
-- Keeps award_category_standings() at 0.001% precision and its rule: everyone sees the leader;
-- percentages only after you vote in that category (or once results are published).

alter table public.award_nominees drop constraint if exists award_nominees_world_check;
alter table public.award_nominees add constraint award_nominees_world_check
  check (world is null or world in ('K','C','J','Global'));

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
           case when total > 0 then round(count(v.id)::numeric * 100 / total, 3) else 0 end
    from award_nominees n
    left join award_votes v on v.nominee_id = n.id and v.category_id = p_category
    where n.category_id = p_category and not n.archived
    group by n.id, n.display_name, n.sort
    order by count(v.id) desc, n.sort asc, n.display_name asc;
end;
$$;

do $$
declare
  ed uuid;
  annual uuid;
  close_at timestamptz := '2026-12-25 20:00:00+00';
  v_ceremony_at timestamptz := '2026-12-27 19:00:00+00';
  cat_row record;
  cat_id uuid;
begin
  select id into ed from award_editions where slug = '2026-annual' order by created_at limit 1;
  if ed is null then
    select id into ed from award_editions where status <> 'archived' order by year desc, created_at asc limit 1;
  end if;
  if ed is null then return; end if;

  select id into annual from award_programs where edition_id = ed and slug = 'annual-awards' limit 1;
  if annual is null then
    select id into annual from award_programs where edition_id = ed order by sort asc limit 1;
  end if;
  if annual is null then return; end if;

  -- Clear the old slate completely (categories cascade to nominees, votes, results, recognitions).
  delete from award_results r using award_categories c, award_programs p
   where r.category_id = c.id and c.program_id = p.id and p.edition_id = ed;
  delete from award_categories c using award_programs p
   where c.program_id = p.id and p.edition_id = ed;

  update award_editions set
    title = 'Hallyu Awards 2026',
    tagline = 'The Official 2026 Honors · K-Drama, C-Drama, Anime & Film',
    status = 'open',
    closes_at = close_at,
    ceremony_at = v_ceremony_at,
    ceremony_live = false
  where id = ed;

  update award_programs set enabled = (id = annual) where edition_id = ed and family <> 'monthly';
  update award_programs set
    title = 'Hallyu Awards 2026',
    description = 'K-Drama, C-Drama, Anime & Film · 48 Categories'
  where id = annual;

  create temporary table tmp_cats (slug text, title text, scope text, kind text, tier text, sort int, reveal_order int, cap int) on commit drop;
  insert into tmp_cats values
    ('k-grand-prize', 'Grand Prize (Daesang)', 'K-Drama', 'title', 'main', 1, 46, 7),
    ('k-best-drama', 'Best Drama', 'K-Drama', 'title', 'main', 2, 47, 7),
    ('k-best-actor', 'Best Actor', 'K-Drama', 'person', 'performance', 3, 31, 7),
    ('k-best-actress', 'Best Actress', 'K-Drama', 'person', 'performance', 4, 32, 7),
    ('k-best-supporting-actor', 'Best Supporting Actor', 'K-Drama', 'person', 'performance', 5, 33, 7),
    ('k-best-supporting-actress', 'Best Supporting Actress', 'K-Drama', 'person', 'performance', 6, 34, 7),
    ('k-best-new-actor', 'Best New Actor', 'K-Drama', 'person', 'performance', 7, 35, 7),
    ('k-best-new-actress', 'Best New Actress', 'K-Drama', 'person', 'performance', 8, 36, 7),
    ('k-best-director', 'Best Director', 'K-Drama', 'production', 'craft', 9, 20, 7),
    ('k-best-screenplay', 'Best Screenplay', 'K-Drama', 'production', 'craft', 10, 21, 7),
    ('k-best-technical', 'Best Technical Achievement', 'K-Drama', 'production', 'craft', 11, 22, 7),
    ('k-popularity-male', 'Popularity Award — Male', 'K-Drama', 'person', 'fan', 12, 8, 7),
    ('k-popularity-female', 'Popularity Award — Female', 'K-Drama', 'person', 'fan', 13, 9, 7),
    ('k-hidden-gem', 'Hidden Gem Award', 'K-Drama', 'title', 'fan', 14, 10, 7),
    ('k-movie', 'K-Movie of the Year', 'K-Movie', 'title', 'main', 15, 48, 10),
    ('c-grand-prize', 'Grand Prize (Grand Prix)', 'C-Drama', 'title', 'main', 16, 43, 7),
    ('c-best-series', 'Best TV Series', 'C-Drama', 'title', 'main', 17, 44, 7),
    ('c-best-actor', 'Best Actor in a Leading Role', 'C-Drama', 'person', 'performance', 18, 25, 7),
    ('c-best-actress', 'Best Actress in a Leading Role', 'C-Drama', 'person', 'performance', 19, 26, 7),
    ('c-best-supporting-actor', 'Best Actor in a Supporting Role', 'C-Drama', 'person', 'performance', 20, 27, 7),
    ('c-best-supporting-actress', 'Best Actress in a Supporting Role', 'C-Drama', 'person', 'performance', 21, 28, 7),
    ('c-best-director', 'Best Director', 'C-Drama', 'production', 'craft', 22, 14, 7),
    ('c-best-screenplay-original', 'Best Screenplay — Original', 'C-Drama', 'production', 'craft', 23, 15, 7),
    ('c-best-screenplay-adapted', 'Best Screenplay — Adapted', 'C-Drama', 'production', 'craft', 24, 16, 7),
    ('c-best-cinematography', 'Best Cinematography', 'C-Drama', 'production', 'craft', 25, 17, 7),
    ('c-best-art-direction', 'Best Art Direction', 'C-Drama', 'production', 'craft', 26, 18, 7),
    ('c-popularity-male', 'Popularity Award — Male', 'C-Drama', 'person', 'fan', 27, 5, 7),
    ('c-popularity-female', 'Popularity Award — Female', 'C-Drama', 'person', 'fan', 28, 6, 7),
    ('c-hidden-gem', 'Best Hidden Gem Drama', 'C-Drama', 'title', 'fan', 29, 7, 7),
    ('c-best-film', 'Best Film', 'C-Movie', 'title', 'main', 30, 45, 10),
    ('c-best-actor-movie', 'Best Actor (Film)', 'C-Movie', 'person', 'performance', 31, 29, 10),
    ('c-best-actress-movie', 'Best Actress (Film)', 'C-Movie', 'person', 'performance', 32, 30, 10),
    ('c-best-director-movie', 'Best Director (Film)', 'C-Movie', 'production', 'craft', 33, 19, 10),
    ('a-anime-of-the-year', 'Anime of the Year', 'Anime', 'title', 'main', 34, 37, 7),
    ('a-best-action', 'Best Action', 'Anime', 'title', 'main', 35, 38, 7),
    ('a-best-drama-fantasy', 'Best Drama / Fantasy', 'Anime', 'title', 'main', 36, 39, 7),
    ('a-best-new-series', 'Best New Series', 'Anime', 'title', 'main', 37, 40, 7),
    ('a-best-continuing', 'Best Continuing Series', 'Anime', 'title', 'main', 38, 41, 7),
    ('a-best-romance', 'Best Romance', 'Anime', 'title', 'fan', 39, 1, 6),
    ('a-best-comedy', 'Best Comedy / Slice of Life', 'Anime', 'title', 'fan', 40, 2, 7),
    ('a-best-main-character', 'Best Main Character', 'Anime', 'character', 'performance', 41, 23, 7),
    ('a-best-supporting-character', 'Best Supporting Character', 'Anime', 'character', 'performance', 42, 24, 7),
    ('a-best-director', 'Best Director', 'Anime', 'production', 'craft', 43, 11, 7),
    ('a-best-animation', 'Best Animation', 'Anime', 'production', 'craft', 44, 12, 7),
    ('a-best-opening', 'Best Opening', 'Anime', 'soundtrack', 'craft', 45, 13, 7),
    ('a-hidden-gem', 'Hidden Gem Anime', 'Anime', 'title', 'fan', 46, 3, 7),
    ('a-best-film', 'Best Anime Film', 'Anime', 'title', 'main', 47, 42, 10),
    ('a-hidden-gem-film', 'Hidden Gem Anime Film', 'Anime', 'title', 'fan', 48, 4, 9);

  create temporary table tmp_noms (cat_slug text, sort int, ext_ref text, display_name text, subtitle text, world text, kind text, tmdb_id int, tmdb_media_type text, image_path text) on commit drop;
  insert into tmp_noms values
    ('k-grand-prize', 0, 'k-grand-prize:00', 'Agent Kim Reactivated', 'K-Drama', 'K', 'title', 296206, 'tv', '/mxa7YxVln3Rwnd2Va82PoclTznj.jpg'),
    ('k-grand-prize', 1, 'k-grand-prize:01', 'You and Everything Else', 'K-Drama', 'K', 'title', 224414, 'tv', '/bFHooGj9D87pMp7xQK8VhSAfUo8.jpg'),
    ('k-grand-prize', 2, 'k-grand-prize:02', 'Our Unwritten Seoul', 'K-Drama', 'K', 'title', 261980, 'tv', '/4wnCkk4HmIzBuyyFGpcGxPKsyjI.jpg'),
    ('k-grand-prize', 3, 'k-grand-prize:03', '100 Days of Deception', 'K-Drama', 'K', 'title', 293607, 'tv', '/b1g5Swp1QsRwrx0AoHUkZvdam1m.jpg'),
    ('k-grand-prize', 4, 'k-grand-prize:04', 'Tantara', 'K-Drama', 'K', 'title', 256726, 'tv', '/63basY5kmrmqYRsgV2K6WToZdnl.jpg'),
    ('k-grand-prize', 5, 'k-grand-prize:05', 'Teach You a Lesson', 'K-Drama', 'K', 'title', 276161, 'tv', '/fMECSPrTmRClSViMsXFYmiYIcWP.jpg'),
    ('k-grand-prize', 6, 'k-grand-prize:06', 'We Are All Trying Here', 'K-Drama', 'K', 'title', 289424, 'tv', '/fLPtgjQ1zQHAyE2EgeWKu4gRsmx.jpg'),
    ('k-best-drama', 0, 'k-best-drama:00', '100 Days of Deception', 'K-Drama', 'K', 'title', 293607, 'tv', '/b1g5Swp1QsRwrx0AoHUkZvdam1m.jpg'),
    ('k-best-drama', 1, 'k-best-drama:01', 'Agent Kim Reactivated', 'K-Drama', 'K', 'title', 296206, 'tv', '/mxa7YxVln3Rwnd2Va82PoclTznj.jpg'),
    ('k-best-drama', 2, 'k-best-drama:02', 'You and Everything Else', 'K-Drama', 'K', 'title', 224414, 'tv', '/bFHooGj9D87pMp7xQK8VhSAfUo8.jpg'),
    ('k-best-drama', 3, 'k-best-drama:03', 'Our Unwritten Seoul', 'K-Drama', 'K', 'title', 261980, 'tv', '/4wnCkk4HmIzBuyyFGpcGxPKsyjI.jpg'),
    ('k-best-drama', 4, 'k-best-drama:04', 'We Are All Trying Here', 'K-Drama', 'K', 'title', 289424, 'tv', '/fLPtgjQ1zQHAyE2EgeWKu4gRsmx.jpg'),
    ('k-best-drama', 5, 'k-best-drama:05', 'Teach You a Lesson', 'K-Drama', 'K', 'title', 276161, 'tv', '/fMECSPrTmRClSViMsXFYmiYIcWP.jpg'),
    ('k-best-drama', 6, 'k-best-drama:06', 'Tantara', 'K-Drama', 'K', 'title', 256726, 'tv', '/63basY5kmrmqYRsgV2K6WToZdnl.jpg'),
    ('k-best-actor', 0, 'k-best-actor:00', 'So Ji-sub', 'Agent Kim Reactivated', 'K', 'person', 932821, 'person', '/bj8YIJd7kXnIoemM0GDqelon3kX.jpg'),
    ('k-best-actor', 1, 'k-best-actor:01', 'Park Jin-young', '100 Days of Deception', 'K', 'person', 1473841, 'person', '/e2U4M1vkwvFjwj834ttERQva61E.jpg'),
    ('k-best-actor', 2, 'k-best-actor:02', 'Koo Kyo-hwan', 'We Are All Trying Here', 'K', 'person', 1096458, 'person', '/aFwCpSKPGFqoiTStY6ljXnD5CwH.jpg'),
    ('k-best-actor', 3, 'k-best-actor:03', 'Kim Moo-yeol', 'Teach You a Lesson', 'K', 'person', 84788, 'person', '/wLuVca9icDLjUkOG84IlEmfP52b.jpg'),
    ('k-best-actor', 4, 'k-best-actor:04', 'Kim Seon-ho', 'Can This Love Be Translated?', 'K', 'person', 1863349, 'person', '/alng9fwgzTN1roULyQPKEtKSmk3.jpg'),
    ('k-best-actor', 5, 'k-best-actor:05', 'Gong Yoo', 'Tantara', 'K', 'person', 150903, 'person', '/ocGoFb6TrK3uWGXt4WnuibUG1vD.jpg'),
    ('k-best-actor', 6, 'k-best-actor:06', 'Byeon Woo-seok', 'Perfect Crown', 'K', 'person', 2117890, 'person', '/iACGQCFJZUMsy4ywEzNiPokXFB9.jpg'),
    ('k-best-actress', 0, 'k-best-actress:00', 'Kim You-jung', '100 Days of Deception', 'K', 'person', 140335, 'person', '/9MoDiFTclTYZcTRWjgAXzI1UL0z.jpg'),
    ('k-best-actress', 1, 'k-best-actress:01', 'Kim Go-eun', 'You and Everything Else', 'K', 'person', 1067849, 'person', '/p7wuD6eX0YcZ5LXWhx0XjvEYZKz.jpg'),
    ('k-best-actress', 2, 'k-best-actress:02', 'Park Bo-young', 'Our Unwritten Seoul', 'K', 'person', 83036, 'person', '/oMJyJZOpRzQ83MSL4G3fUjbhLWx.jpg'),
    ('k-best-actress', 3, 'k-best-actress:03', 'Kim Ji-won', 'Doctor X: Mafia in White', 'K', 'person', 582130, 'person', '/s9RWmg01tHjripYkeIicV78vo6x.jpg'),
    ('k-best-actress', 4, 'k-best-actress:04', 'Song Hye-kyo', 'Tantara', 'K', 'person', 74421, 'person', '/tlAX3f82Mf5h0rznpVBVK7nD2om.jpg'),
    ('k-best-actress', 5, 'k-best-actress:05', 'IU', 'Perfect Crown', 'K', 'person', 1252318, 'person', '/uNhKOO9lIAFXF11LM6gjCrX2CJz.jpg'),
    ('k-best-actress', 6, 'k-best-actress:06', 'Shin Hye-sun', 'The Art of Sarah', 'K', 'person', 1523579, 'person', '/cuCFjBn3SpWyhIfBy9TupzvTrmp.jpg'),
    ('k-best-supporting-actor', 0, 'k-best-supporting-actor:00', 'Choi Dae-hoon', 'Agent Kim Reactivated', 'K', 'person', 1500616, 'person', '/wf4EN9a9LjKydlwBVjhJ6Z1vj72.jpg'),
    ('k-best-supporting-actor', 1, 'k-best-supporting-actor:01', 'Lee Sung-min', 'Teach You a Lesson', 'K', 'person', 141548, 'person', '/p71yyyIQmHbrOZHU2lphMvjlVIk.jpg'),
    ('k-best-supporting-actor', 2, 'k-best-supporting-actor:02', 'Oh Jung-se', 'We Are All Trying Here', 'K', 'person', 998412, 'person', '/oIqRAdI5e777odhOJl6e4Jc9ADj.jpg'),
    ('k-best-supporting-actor', 3, 'k-best-supporting-actor:03', 'Yoon Kyung-ho', 'Agent Kim Reactivated', 'K', 'person', 560081, 'person', '/217cVZqyvJypi4OR1uvxoaJxvLm.jpg'),
    ('k-best-supporting-actor', 4, 'k-best-supporting-actor:04', 'Lee Jun-ho', 'Typhoon Family', 'K', 'person', 1320503, 'person', '/DJYwG0eWdCoxvqWhLsnJNKQlMR.jpg'),
    ('k-best-supporting-actor', 5, 'k-best-supporting-actor:05', 'Ji Sung', 'The Judge Returns', 'K', 'person', 132180, 'person', '/6RBiKyGLczeCrgnu1tfw5URRvEg.jpg'),
    ('k-best-supporting-actor', 6, 'k-best-supporting-actor:06', 'Heo Nam-jun', 'My Royal Nemesis', 'K', 'person', 4286509, 'person', '/17NPgo2g3X6kjLaz9nx2qKFH9.jpg'),
    ('k-best-supporting-actress', 0, 'k-best-supporting-actress:00', 'Kim Hyun-joo', '100 Days of Deception', 'K', 'person', 232599, 'person', '/AeYZSlVauG1BMJdzfyaw3u5jcyA.jpg'),
    ('k-best-supporting-actress', 1, 'k-best-supporting-actress:01', 'Park Ji-hyun', 'You and Everything Else', 'K', 'person', 1988598, 'person', '/A3sGA6JjvkQbIvTjxhdukpIi8jC.jpg'),
    ('k-best-supporting-actress', 2, 'k-best-supporting-actress:02', 'Go Youn-jung', 'We Are All Trying Here', 'K', 'person', 2791233, 'person', '/1AlwvzW8dUvJXreVvzyTXsa6FOh.jpg'),
    ('k-best-supporting-actress', 3, 'k-best-supporting-actress:03', 'Lim Ji-yeon', 'My Royal Nemesis', 'K', 'person', 1329984, 'person', '/gAwwi5fBxCKLnrP9bjOQFtMUs6j.jpg'),
    ('k-best-supporting-actress', 4, 'k-best-supporting-actress:04', 'Jin Ki-joo', 'Teach You a Lesson', 'K', 'person', 1564175, 'person', '/xwhR8nrFKxalOjmADxJPTouxE0g.jpg'),
    ('k-best-supporting-actress', 5, 'k-best-supporting-actress:05', 'Lim Yoon-a', 'Bon Appétit, Your Majesty', 'K', 'person', 1252045, 'person', '/JzAuAv17bWkLxVtfi9YJvQJhZl.jpg'),
    ('k-best-supporting-actress', 6, 'k-best-supporting-actress:06', 'Ha Yoon-kyung', 'Undercover Miss Hong', 'K', 'person', 1579819, 'person', '/855aD0tnj8rOJRdVfeu26eXdFO3.jpg'),
    ('k-best-new-actor', 0, 'k-best-new-actor:00', 'Lee Chae-min', 'Bon Appétit, Your Majesty', 'K', 'person', 1674542, 'person', '/yQGS5oyhglwF8zHlGQkN52zMK5K.jpg'),
    ('k-best-new-actor', 1, 'k-best-new-actor:01', 'Jung Joon-won', 'Resident Playbook', 'K', 'person', 1706709, 'person', '/iuVXuY4kyP3IP14aivYGMqZv0gF.jpg'),
    ('k-best-new-actor', 2, 'k-best-new-actor:02', 'Hong Min-ki', 'Beloved Thief', 'K', 'person', 3116034, 'person', '/dzVsNHfyq0iBEYVRIJqHKx466yA.jpg'),
    ('k-best-new-actor', 3, 'k-best-new-actor:03', 'Kim Jin-wook', 'Low Life', 'K', 'person', 231462, 'tv', '/tbVdNCgVDlKx2lenrz0juDyNkX1.jpg'),
    ('k-best-new-actor', 4, 'k-best-new-actor:04', 'Lee Jun-young', 'Love in Disguise', 'K', 'person', 1904058, 'person', '/zH8kiGox6n3FD82MKEhUq79X6gj.jpg'),
    ('k-best-new-actor', 5, 'k-best-new-actor:05', 'Bae Na-ra', 'Weak Hero Class 2', 'K', 'person', 4185856, 'person', '/naGmBR3zAx7u8htEvu4RML6ODi8.jpg'),
    ('k-best-new-actor', 6, 'k-best-new-actor:06', 'Pyo Ji-hoon', 'Teach You a Lesson', 'K', 'person', 1878886, 'person', '/rg2fuaF8yRmKBgyGWdpvEmtCBmU.jpg'),
    ('k-best-new-actress', 0, 'k-best-new-actress:00', 'Seol In-ah', 'Love in Disguise', 'K', 'person', 1761412, 'person', '/nfHLot4nBfqWQKwcXykeol4Owjb.jpg'),
    ('k-best-new-actress', 1, 'k-best-new-actress:01', 'Bang Hyo-rin', 'Aema', 'K', 'person', 3357934, 'person', '/yAhsRxan8krwEhIl2BqmGpXy5OT.jpg'),
    ('k-best-new-actress', 2, 'k-best-new-actress:02', 'Cynthia', 'Resident Playbook', 'K', 'person', 2896274, 'person', '/aKiKj3ol9Ay0e2VxF7TjkPtqbaC.jpg'),
    ('k-best-new-actress', 3, 'k-best-new-actress:03', 'Jeon So-young', 'Honour', 'K', 'person', 4903385, 'person', '/b66oPHkDcqdVaXgYR8yf291sfjU.jpg'),
    ('k-best-new-actress', 4, 'k-best-new-actress:04', 'Choi Ji-soo', 'Undercover Miss Hong', 'K', 'person', 2680554, 'person', '/voJfnGprlMOKjxFVJOVokULwmAr.jpg'),
    ('k-best-new-actress', 5, 'k-best-new-actress:05', 'Kim Min', 'Low Life', 'K', 'person', 4653799, 'person', '/oTnGhDaWHZY68qjD8g1uOIfqJ5R.jpg'),
    ('k-best-new-actress', 6, 'k-best-new-actress:06', 'Park Ji-hyun', 'You and Everything Else', 'K', 'person', 1988598, 'person', '/A3sGA6JjvkQbIvTjxhdukpIi8jC.jpg'),
    ('k-best-director', 0, 'k-best-director:00', 'Lee Sung-young', 'Agent Kim Reactivated', 'K', 'production', 125706, 'person', '/iyhP97U7gFwLcYwdW52mwj3Y4UR.jpg'),
    ('k-best-director', 1, 'k-best-director:01', 'Yoo In-sik', '100 Days of Deception', 'K', 'production', 1920791, 'person', '/6zbLpK1wRWySvpNx0KimiH1KNN6.jpg'),
    ('k-best-director', 2, 'k-best-director:02', 'Park Shin-woo', 'Our Unwritten Seoul', 'K', 'production', 2685737, 'person', '/HhpH2LnpaP6K9TSknqLtlBquhX.jpg'),
    ('k-best-director', 3, 'k-best-director:03', 'Cha Yeong-hun', 'We Are All Trying Here', 'K', 'production', 2406306, 'person', '/jg0EkyAS9RGPAa272TudECUpwIN.jpg'),
    ('k-best-director', 4, 'k-best-director:04', 'Lee Yoon-jung', 'Tantara', 'K', 'production', 1803427, 'person', '/vumqxz41XZKv2OkkVJLe1wY6e3M.jpg'),
    ('k-best-director', 5, 'k-best-director:05', 'Hong Jong-chan', 'Teach You a Lesson', 'K', 'production', 1856374, 'person', '/uOFfEaWRxrlWcefcmZP1tBv15Mh.jpg'),
    ('k-best-director', 6, 'k-best-director:06', 'Cho Young-min', 'You and Everything Else', 'K', 'production', 2813795, 'person', '/yvAPr5GIKrkYP1SfS0DpkxsBQ1y.jpg'),
    ('k-best-screenplay', 0, 'k-best-screenplay:00', '100 Days of Deception', 'K-Drama', 'K', 'production', 293607, 'tv', '/b1g5Swp1QsRwrx0AoHUkZvdam1m.jpg'),
    ('k-best-screenplay', 1, 'k-best-screenplay:01', 'You and Everything Else', 'K-Drama', 'K', 'production', 224414, 'tv', '/bFHooGj9D87pMp7xQK8VhSAfUo8.jpg'),
    ('k-best-screenplay', 2, 'k-best-screenplay:02', 'We Are All Trying Here', 'K-Drama', 'K', 'production', 289424, 'tv', '/fLPtgjQ1zQHAyE2EgeWKu4gRsmx.jpg'),
    ('k-best-screenplay', 3, 'k-best-screenplay:03', 'Teach You a Lesson', 'K-Drama', 'K', 'production', 276161, 'tv', '/fMECSPrTmRClSViMsXFYmiYIcWP.jpg'),
    ('k-best-screenplay', 4, 'k-best-screenplay:04', 'Love in Disguise', 'K-Drama', 'K', 'production', 303745, 'tv', '/c9DEtqCDZBPL9i06WmbDrcndrBy.jpg'),
    ('k-best-screenplay', 5, 'k-best-screenplay:05', 'Our Unwritten Seoul', 'K-Drama', 'K', 'production', 261980, 'tv', '/4wnCkk4HmIzBuyyFGpcGxPKsyjI.jpg'),
    ('k-best-screenplay', 6, 'k-best-screenplay:06', 'The Dream Life of Mr. Kim', 'K-Drama', 'K', 'production', 275592, 'tv', '/bcaYFdxzsCnaNlVtHNhwiBubYXf.jpg'),
    ('k-best-technical', 0, 'k-best-technical:00', 'Agent Kim Reactivated', 'Action & Stunts', 'K', 'production', 296206, 'tv', '/mxa7YxVln3Rwnd2Va82PoclTznj.jpg'),
    ('k-best-technical', 1, 'k-best-technical:01', 'Tantara', 'Music & Art Direction', 'K', 'production', 256726, 'tv', '/63basY5kmrmqYRsgV2K6WToZdnl.jpg'),
    ('k-best-technical', 2, 'k-best-technical:02', '100 Days of Deception', 'Costume & Set Design', 'K', 'production', 293607, 'tv', '/b1g5Swp1QsRwrx0AoHUkZvdam1m.jpg'),
    ('k-best-technical', 3, 'k-best-technical:03', 'Doctor X: Mafia in White', 'Cinematography', 'K', 'production', 293610, 'tv', '/nDDVzQfv95PGwj9nV2fJvUrkcvU.jpg'),
    ('k-best-technical', 4, 'k-best-technical:04', 'The Second Signal', 'Editing & Sound', 'K', 'production', 345097, 'tv', '/e4ebqeorNO81sEpiEokix7Rnq7x.jpg'),
    ('k-best-technical', 5, 'k-best-technical:05', 'Low Life', 'Visual Effects', 'K', 'production', 231462, 'tv', '/tbVdNCgVDlKx2lenrz0juDyNkX1.jpg'),
    ('k-best-technical', 6, 'k-best-technical:06', 'Made in Korea', 'Cinematography', 'K', 'production', 246473, 'tv', '/2yEXTvaCPUe9In5MZJBLFwiq0NL.jpg'),
    ('k-popularity-male', 0, 'k-popularity-male:00', 'So Ji-sub', 'Agent Kim Reactivated', 'K', 'person', 932821, 'person', '/bj8YIJd7kXnIoemM0GDqelon3kX.jpg'),
    ('k-popularity-male', 1, 'k-popularity-male:01', 'Gong Yoo', 'Tantara', 'K', 'person', 150903, 'person', '/ocGoFb6TrK3uWGXt4WnuibUG1vD.jpg'),
    ('k-popularity-male', 2, 'k-popularity-male:02', 'Byeon Woo-seok', 'Perfect Crown', 'K', 'person', 2117890, 'person', '/iACGQCFJZUMsy4ywEzNiPokXFB9.jpg'),
    ('k-popularity-male', 3, 'k-popularity-male:03', 'Kim Seon-ho', 'Can This Love Be Translated?', 'K', 'person', 1863349, 'person', '/alng9fwgzTN1roULyQPKEtKSmk3.jpg'),
    ('k-popularity-male', 4, 'k-popularity-male:04', 'Park Jin-young', '100 Days of Deception', 'K', 'person', 1473841, 'person', '/e2U4M1vkwvFjwj834ttERQva61E.jpg'),
    ('k-popularity-male', 5, 'k-popularity-male:05', 'Lee Jun-ho', 'Typhoon Family', 'K', 'person', 1320503, 'person', '/DJYwG0eWdCoxvqWhLsnJNKQlMR.jpg'),
    ('k-popularity-male', 6, 'k-popularity-male:06', 'Cha Eun-woo', 'The WONDERfools', 'K', 'person', 1604826, 'person', '/kZUO2s2ZsBRYZ8acu0wMzlGHpRS.jpg'),
    ('k-popularity-female', 0, 'k-popularity-female:00', 'Kim You-jung', '100 Days of Deception', 'K', 'person', 140335, 'person', '/9MoDiFTclTYZcTRWjgAXzI1UL0z.jpg'),
    ('k-popularity-female', 1, 'k-popularity-female:01', 'IU', 'Perfect Crown', 'K', 'person', 1252318, 'person', '/uNhKOO9lIAFXF11LM6gjCrX2CJz.jpg'),
    ('k-popularity-female', 2, 'k-popularity-female:02', 'Song Hye-kyo', 'Tantara', 'K', 'person', 74421, 'person', '/tlAX3f82Mf5h0rznpVBVK7nD2om.jpg'),
    ('k-popularity-female', 3, 'k-popularity-female:03', 'Seol In-ah', 'Love in Disguise', 'K', 'person', 1761412, 'person', '/nfHLot4nBfqWQKwcXykeol4Owjb.jpg'),
    ('k-popularity-female', 4, 'k-popularity-female:04', 'Park Bo-young', 'Our Unwritten Seoul', 'K', 'person', 83036, 'person', '/oMJyJZOpRzQ83MSL4G3fUjbhLWx.jpg'),
    ('k-popularity-female', 5, 'k-popularity-female:05', 'Kim Go-eun', 'You and Everything Else', 'K', 'person', 1067849, 'person', '/p7wuD6eX0YcZ5LXWhx0XjvEYZKz.jpg'),
    ('k-popularity-female', 6, 'k-popularity-female:06', 'Park Shin-hye', 'Undercover Miss Hong', 'K', 'person', 1156197, 'person', '/5wyerOQUW0Ej7Xs8eqfwdoJgV7E.jpg'),
    ('k-hidden-gem', 0, 'k-hidden-gem:00', 'The Scarecrow', 'K-Drama', 'K', 'title', 292121, 'tv', '/4buHiyaXkkzIdFDu66GOhvXEqbK.jpg'),
    ('k-hidden-gem', 1, 'k-hidden-gem:01', 'Reborn Rookie', 'K-Drama', 'K', 'title', 299365, 'tv', '/kPHv37XVpyWCsae3gtHujw1wPyW.jpg'),
    ('k-hidden-gem', 2, 'k-hidden-gem:02', 'The Ordinary Jackpot', 'K-Drama', 'K', 'title', 294636, 'tv', '/3jLoiPorNssIfLlEuw8Om7ujca6.jpg'),
    ('k-hidden-gem', 3, 'k-hidden-gem:03', 'In Your Radiant Season', 'K-Drama', 'K', 'title', 233833, 'tv', '/35UAIEtQQsjVl38GVPvbqc00pcJ.jpg'),
    ('k-hidden-gem', 4, 'k-hidden-gem:04', 'The Legend of Kitchen Soldier', 'K-Drama', 'K', 'title', 295509, 'tv', '/nmYgPJiZebWUtL6D72D0Qp9ce0H.jpg'),
    ('k-hidden-gem', 5, 'k-hidden-gem:05', 'Gold Land', 'K-Drama', 'K', 'title', 278113, 'tv', '/qhbwTTeSnIGctR4CEmHc9RQBwtT.jpg'),
    ('k-hidden-gem', 6, 'k-hidden-gem:06', 'Fifties Professional', 'K-Drama', 'K', 'title', 297712, 'tv', '/lPG0WrpcKKl3QegDBvYf0vW9mbl.jpg'),
    ('k-movie', 0, 'k-movie:00', 'The King''s Warden', 'K-Movie', 'K', 'title', 1321179, 'movie', '/3CnVA1jAA64Q3qNVAW8DekCu19b.jpg'),
    ('k-movie', 1, 'k-movie:01', 'Hope', 'K-Movie', 'K', 'title', 1058424, 'movie', '/6VY1ZKgpsc8CfGsQcCGiYEgHdH0.jpg'),
    ('k-movie', 2, 'k-movie:02', 'Possible Love', 'K-Movie', 'K', 'title', 1483525, 'movie', '/dLz9yHeLw4x4sD0WTSNi7HuK2ke.jpg'),
    ('k-movie', 3, 'k-movie:03', 'Colony', 'K-Movie', 'K', 'title', 1375646, 'movie', '/enz3WLx5QU1FUyhXZld04QWIc6N.jpg'),
    ('k-movie', 4, 'k-movie:04', 'Salmokji: Whispering Water', 'K-Movie', 'K', 'title', 1461254, 'movie', '/bOl0rJ86WWxVYlQlGttHhHuYiPQ.jpg'),
    ('k-movie', 5, 'k-movie:05', 'Once We Were Us', 'K-Movie', 'K', 'title', 1264805, 'movie', '/ivBI8FRQPIKzoZAryZK93xriOT.jpg'),
    ('k-movie', 6, 'k-movie:06', 'Humint', 'K-Movie', 'K', 'title', 1268127, 'movie', '/82bX2GK4PhaJQtfkTnfmd2P7erG.jpg'),
    ('k-movie', 7, 'k-movie:07', 'The Assassin(s)', 'K-Movie', 'K', 'title', 1418428, 'movie', '/vxLkqJHsFmrnOg78KoTvwxXDTKo.jpg'),
    ('k-movie', 8, 'k-movie:08', 'Project Y', 'K-Movie', 'K', 'title', 1401542, 'movie', '/5KbWvXsXqwA1UDDtdodAt4wEi2c.jpg'),
    ('k-movie', 9, 'k-movie:09', 'Tazza: The Song of Beelzebub', 'K-Movie', 'K', 'title', 1394740, 'movie', '/nmVCk33Heit7ePc2tqJijyy444f.jpg'),
    ('c-grand-prize', 0, 'c-grand-prize:00', 'Swords into Plowshares', 'C-Drama', 'C', 'title', 279446, 'tv', '/eXxUEedwMQVQ2XimUK1MyBtDyla.jpg'),
    ('c-grand-prize', 1, 'c-grand-prize:01', 'Silent Honor', 'C-Drama', 'C', 'title', 281538, 'tv', '/m8zXBh8xtG2E5welZKEHXpvpG4n.jpg'),
    ('c-grand-prize', 2, 'c-grand-prize:02', 'Born to Be Alive', 'C-Drama', 'C', 'title', 282558, 'tv', '/8WMTHOMwSd6LZIAto8DXSmGLOvF.jpg'),
    ('c-grand-prize', 3, 'c-grand-prize:03', 'Pursuit of Jade', 'C-Drama', 'C', 'title', 279388, 'tv', '/g2CSCJuWm7IcpuRjxySQvZcJYnp.jpg'),
    ('c-grand-prize', 4, 'c-grand-prize:04', 'This Thriving Land', 'C-Drama', 'C', 'title', 272485, 'tv', '/svQ4AsJLwFxlNw9hRWo8Bi2UvJG.jpg'),
    ('c-grand-prize', 5, 'c-grand-prize:05', 'Against the Current', 'C-Drama', 'C', 'title', 282326, 'tv', '/euBlF64efQmsl2y54LeNmLQPNob.jpg'),
    ('c-grand-prize', 6, 'c-grand-prize:06', 'Where the Mask Ends', 'C-Drama', 'C', 'title', 300146, 'tv', '/lneFeeibBiJu7NpPlD3XUUb1pgI.jpg'),
    ('c-best-series', 0, 'c-best-series:00', 'Born to Be Alive', 'C-Drama', 'C', 'title', 282558, 'tv', '/8WMTHOMwSd6LZIAto8DXSmGLOvF.jpg'),
    ('c-best-series', 1, 'c-best-series:01', 'Swords into Plowshares', 'C-Drama', 'C', 'title', 279446, 'tv', '/eXxUEedwMQVQ2XimUK1MyBtDyla.jpg'),
    ('c-best-series', 2, 'c-best-series:02', 'Silent Honor', 'C-Drama', 'C', 'title', 281538, 'tv', '/m8zXBh8xtG2E5welZKEHXpvpG4n.jpg'),
    ('c-best-series', 3, 'c-best-series:03', 'This Thriving Land', 'C-Drama', 'C', 'title', 272485, 'tv', '/svQ4AsJLwFxlNw9hRWo8Bi2UvJG.jpg'),
    ('c-best-series', 4, 'c-best-series:04', 'Pursuit of Jade', 'C-Drama', 'C', 'title', 279388, 'tv', '/g2CSCJuWm7IcpuRjxySQvZcJYnp.jpg'),
    ('c-best-series', 5, 'c-best-series:05', 'Against the Current', 'C-Drama', 'C', 'title', 282326, 'tv', '/euBlF64efQmsl2y54LeNmLQPNob.jpg'),
    ('c-best-series', 6, 'c-best-series:06', 'The Early Spring', 'C-Drama', 'C', 'title', 299952, 'tv', '/lGFngmJWMO4HTPcI0sUGKBAFqMe.jpg'),
    ('c-best-actor', 0, 'c-best-actor:00', 'Yu Hewei', 'Silent Honor', 'C', 'person', 1344903, 'person', '/rtHbXVr0NUWYkV1vqCCdhgyyNXG.jpg'),
    ('c-best-actor', 1, 'c-best-actor:01', 'Bai Yu', 'Swords into Plowshares', 'C', 'person', 1698814, 'person', '/9CWqaJKh4IlJZ60SwqkOMXNAroL.jpg'),
    ('c-best-actor', 2, 'c-best-actor:02', 'Hu Ge', 'Born to Be Alive', 'C', 'person', 1106514, 'person', '/4JJTsyrM9lc25oxKviuOWC84PyP.jpg'),
    ('c-best-actor', 3, 'c-best-actor:03', 'Zhang Linghe', 'Pursuit of Jade', 'C', 'person', 3091887, 'person', '/aLJgImwImy1lfOCZTOBkh4T0xt5.jpg'),
    ('c-best-actor', 4, 'c-best-actor:04', 'Jing Boran', 'The Early Spring', 'C', 'person', 1094210, 'person', '/vsXA4vbmlYDUmAAUuLBYQUUcMcF.jpg'),
    ('c-best-actor', 5, 'c-best-actor:05', 'Chen Xingxu', 'Love Between Lines', 'C', 'person', 2243681, 'person', '/coASvXYBdg4xTrW7W46ZQmfkwxk.jpg'),
    ('c-best-actor', 6, 'c-best-actor:06', 'Chen Feiyu', 'Love Story in the 1970s', 'C', 'person', 2165598, 'person', '/1sLStiZfOOi2Yo3ACjy4q24s7nz.jpg'),
    ('c-best-actress', 0, 'c-best-actress:00', 'Yang Zi', 'Born to Be Alive', 'C', 'person', 1696482, 'person', '/rix91XOQ3xiNSLoWHXFnuklRxgi.jpg'),
    ('c-best-actress', 1, 'c-best-actress:01', 'Song Jia', 'When the Mountains Are Full of Flowers', 'C', 'person', 96614, 'person', '/hCQK1SXOEwzMvEzBhQM8J9rvuhc.jpg'),
    ('c-best-actress', 2, 'c-best-actress:02', 'Tian Xiwei', 'Pursuit of Jade', 'C', 'person', 2430198, 'person', '/8k0wgguw0sYfZjG6hw7ntQnYrOn.jpg'),
    ('c-best-actress', 3, 'c-best-actress:03', 'Tian Xiwei', 'Where the Mask Ends', 'C', 'person', 2430198, 'person', '/8k0wgguw0sYfZjG6hw7ntQnYrOn.jpg'),
    ('c-best-actress', 4, 'c-best-actress:04', 'Tan Songyun', 'Against the Current', 'C', 'person', 1614218, 'person', '/zn5f0GMBFHFo9DepX6ieokszRsv.jpg'),
    ('c-best-actress', 5, 'c-best-actress:05', 'Sun Qian', 'The Early Spring', 'C', 'person', 2084573, 'person', '/3W570R5S7hcjKb1gLLRMVc7liJH.jpg'),
    ('c-best-actress', 6, 'c-best-actress:06', 'Sun Qian', 'Love Story in the 1970s', 'C', 'person', 2084573, 'person', '/3W570R5S7hcjKb1gLLRMVc7liJH.jpg'),
    ('c-best-supporting-actor', 0, 'c-best-supporting-actor:00', 'Dong Yong', 'Swords into Plowshares', 'C', 'person', 52899, 'person', '/f5iYGoPA3wZ2APo6nwvGLWAAtqG.jpg'),
    ('c-best-supporting-actor', 1, 'c-best-supporting-actor:01', 'Zhu Yawen', 'Swords into Plowshares', 'C', 'person', 1376105, 'person', '/ihNzfo88inSx0TFzOgEyIiszXTD.jpg'),
    ('c-best-supporting-actor', 2, 'c-best-supporting-actor:02', 'Vision Wei', 'Silent Honor', 'C', 'person', 1397014, 'person', '/a9mNwy1tQID1xjj5UuhFp7cnOeE.jpg'),
    ('c-best-supporting-actor', 3, 'c-best-supporting-actor:03', 'Li Guangjie', 'Born to Be Alive', 'C', 'person', 565344, 'person', '/snTfuCkX8Q1GHJJwB3UHQJt7KZs.jpg'),
    ('c-best-supporting-actor', 4, 'c-best-supporting-actor:04', 'Ni Dahong', 'This Thriving Land', 'C', 'person', 17382, 'person', '/h2UAHwxwy6NlryoRBgwIIlhvnWp.jpg'),
    ('c-best-supporting-actor', 5, 'c-best-supporting-actor:05', 'Deng Kai', 'Pursuit of Jade', 'C', 'person', 3152643, 'person', '/r1ESFkBjkn5t2feJCZAHFRjTbjY.jpg'),
    ('c-best-supporting-actor', 6, 'c-best-supporting-actor:06', 'Chen Chuang', 'Against the Current', 'C', 'person', 554266, 'person', '/kZrrGc0oBBRNN4fAHUJ2X1dYmhX.jpg'),
    ('c-best-supporting-actress', 0, 'c-best-supporting-actress:00', 'Chi Peng', 'This Thriving Land', 'C', 'person', 148093, 'person', '/jfHwSFSLCNAeCKGAUnCAawkP412.jpg'),
    ('c-best-supporting-actress', 1, 'c-best-supporting-actress:01', 'Mei Ting', 'Born to Be Alive', 'C', 'person', 131343, 'person', '/90RGl03U4aRAHmpUuDMsal3NzSi.jpg'),
    ('c-best-supporting-actress', 2, 'c-best-supporting-actress:02', 'Zhou Yutong', 'Swords into Plowshares', 'C', 'person', 1782333, 'person', '/anylalvMOzuctoNu2Wn36ZoyW6G.jpg'),
    ('c-best-supporting-actress', 3, 'c-best-supporting-actress:03', 'Zeng Li', 'Silent Honor', 'C', 'person', 2308991, 'person', '/zE2j5wq5X8R6ymkj6CHhbNOHUpg.jpg'),
    ('c-best-supporting-actress', 4, 'c-best-supporting-actress:04', 'Kong Xue''er', 'Pursuit of Jade', 'C', 'person', 2676399, 'person', '/hNwUFUMgs5nGmmagCCqXA4TZGJB.jpg'),
    ('c-best-supporting-actress', 5, 'c-best-supporting-actress:05', 'Ke Lan', 'Against the Current', 'C', 'person', 1912829, 'person', '/pVFb1z7OqafpXOauuckOsatzARE.jpg'),
    ('c-best-supporting-actress', 6, 'c-best-supporting-actress:06', 'Yang Yutong', 'Where the Mask Ends', 'C', 'person', 3445470, 'person', '/5gGixj3RSBEzpB7cFXwSVq7FBam.jpg'),
    ('c-best-director', 0, 'c-best-director:00', 'Li Xue', 'Born to Be Alive', 'C', 'production', 1805546, 'person', '/i6RfpcyQD47BsxuW04xfmqKZRVM.jpg'),
    ('c-best-director', 1, 'c-best-director:01', 'Yang Lei', 'Swords into Plowshares', 'C', 'production', 1855783, 'person', '/gkUD5ttKWZhfJPfea0WIOlHmwQD.jpg'),
    ('c-best-director', 2, 'c-best-director:02', 'Yang Yazhou', 'Silent Honor', 'C', 'production', 1265187, 'person', '/m8zXBh8xtG2E5welZKEHXpvpG4n.jpg'),
    ('c-best-director', 3, 'c-best-director:03', 'Zeng Qingjie', 'Pursuit of Jade', 'C', 'production', 2234681, 'person', '/yBZMu2fUYNvLR1OX12JCUJqPoxw.jpg'),
    ('c-best-director', 4, 'c-best-director:04', 'Liu Jiacheng', 'This Thriving Land', 'C', 'production', 2272429, 'person', '/tef1fuvyVGuqIRkFlLgmEgalZSU.jpg'),
    ('c-best-director', 5, 'c-best-director:05', 'Huang Yingxiang', 'Against the Current', 'C', 'production', 4394301, 'person', '/5ry36AmN53kZzDiyQflvS8iLNYf.jpg'),
    ('c-best-director', 6, 'c-best-director:06', 'Chicheng Chian', 'The Early Spring', 'C', 'production', 4091166, 'person', '/7brKWVqY1zhxSd5XrOdZRKllGMa.jpg'),
    ('c-best-screenplay-original', 0, 'c-best-screenplay-original:00', 'Swords into Plowshares', 'Written by Dong Zhe', 'C', 'production', 279446, 'tv', '/eXxUEedwMQVQ2XimUK1MyBtDyla.jpg'),
    ('c-best-screenplay-original', 1, 'c-best-screenplay-original:01', 'Born to Be Alive', 'C-Drama', 'C', 'production', 282558, 'tv', '/8WMTHOMwSd6LZIAto8DXSmGLOvF.jpg'),
    ('c-best-screenplay-original', 2, 'c-best-screenplay-original:02', 'Silent Honor', 'C-Drama', 'C', 'production', 281538, 'tv', '/m8zXBh8xtG2E5welZKEHXpvpG4n.jpg'),
    ('c-best-screenplay-original', 3, 'c-best-screenplay-original:03', 'Pursuit of Jade', 'C-Drama', 'C', 'production', 279388, 'tv', '/g2CSCJuWm7IcpuRjxySQvZcJYnp.jpg'),
    ('c-best-screenplay-original', 4, 'c-best-screenplay-original:04', 'Against the Current', 'C-Drama', 'C', 'production', 282326, 'tv', '/euBlF64efQmsl2y54LeNmLQPNob.jpg'),
    ('c-best-screenplay-original', 5, 'c-best-screenplay-original:05', 'Love Between Lines', 'C-Drama', 'C', 'production', 279136, 'tv', '/3jlaQYWWZgmLQMIsQ7uZid99Mlo.jpg'),
    ('c-best-screenplay-original', 6, 'c-best-screenplay-original:06', 'The Early Spring', 'C-Drama', 'C', 'production', 299952, 'tv', '/lGFngmJWMO4HTPcI0sUGKBAFqMe.jpg'),
    ('c-best-screenplay-adapted', 0, 'c-best-screenplay-adapted:00', 'This Thriving Land', 'Written by Wang He', 'C', 'production', 272485, 'tv', '/svQ4AsJLwFxlNw9hRWo8Bi2UvJG.jpg'),
    ('c-best-screenplay-adapted', 1, 'c-best-screenplay-adapted:01', 'Where the Mask Ends', 'C-Drama', 'C', 'production', 300146, 'tv', '/lneFeeibBiJu7NpPlD3XUUb1pgI.jpg'),
    ('c-best-screenplay-adapted', 2, 'c-best-screenplay-adapted:02', 'Love Story in the 1970s', 'C-Drama', 'C', 'production', 287760, 'tv', '/oHJEOqCThfhyLthWV9NldZketwU.jpg'),
    ('c-best-screenplay-adapted', 3, 'c-best-screenplay-adapted:03', 'How Dare You!?', 'C-Drama', 'C', 'production', 280632, 'tv', '/fZdsMwqzOPu6UroxZD78yA1zqKR.jpg'),
    ('c-best-screenplay-adapted', 4, 'c-best-screenplay-adapted:04', 'Low IQ Crime', 'C-Drama', 'C', 'production', 272432, 'tv', '/3t7xGceBAsSzWMuDdUpa6xS0x7p.jpg'),
    ('c-best-screenplay-adapted', 5, 'c-best-screenplay-adapted:05', 'Veil of Shadows', 'C-Drama', 'C', 'production', 278275, 'tv', '/y5d81ViUlIBXxeEKsDAayxvEdAv.jpg'),
    ('c-best-screenplay-adapted', 6, 'c-best-screenplay-adapted:06', 'No Pain No Gain', 'C-Drama', 'C', 'production', 278882, 'tv', '/1oSfM5DhWYCeD7giWWJhPyr9k86.jpg'),
    ('c-best-cinematography', 0, 'c-best-cinematography:00', 'The Narcotic Operation', 'C-Drama', 'C', 'production', 292575, 'tv', '/rYUslUWtcetgFbGUamGTiGsbmZ0.jpg'),
    ('c-best-cinematography', 1, 'c-best-cinematography:01', 'Swords into Plowshares', 'C-Drama', 'C', 'production', 279446, 'tv', '/eXxUEedwMQVQ2XimUK1MyBtDyla.jpg'),
    ('c-best-cinematography', 2, 'c-best-cinematography:02', 'Born to Be Alive', 'C-Drama', 'C', 'production', 282558, 'tv', '/8WMTHOMwSd6LZIAto8DXSmGLOvF.jpg'),
    ('c-best-cinematography', 3, 'c-best-cinematography:03', 'Pursuit of Jade', 'C-Drama', 'C', 'production', 279388, 'tv', '/g2CSCJuWm7IcpuRjxySQvZcJYnp.jpg'),
    ('c-best-cinematography', 4, 'c-best-cinematography:04', 'Against the Current', 'C-Drama', 'C', 'production', 282326, 'tv', '/euBlF64efQmsl2y54LeNmLQPNob.jpg'),
    ('c-best-cinematography', 5, 'c-best-cinematography:05', 'Veil of Shadows', 'C-Drama', 'C', 'production', 278275, 'tv', '/y5d81ViUlIBXxeEKsDAayxvEdAv.jpg'),
    ('c-best-cinematography', 6, 'c-best-cinematography:06', 'Where the Mask Ends', 'C-Drama', 'C', 'production', 300146, 'tv', '/lneFeeibBiJu7NpPlD3XUUb1pgI.jpg'),
    ('c-best-art-direction', 0, 'c-best-art-direction:00', 'A Love Never Lost', 'C-Drama', 'C', 'production', 206219, 'tv', '/tQxyDvhFbCzrfi2y2eQutd255yj.jpg'),
    ('c-best-art-direction', 1, 'c-best-art-direction:01', 'Swords into Plowshares', 'C-Drama', 'C', 'production', 279446, 'tv', '/eXxUEedwMQVQ2XimUK1MyBtDyla.jpg'),
    ('c-best-art-direction', 2, 'c-best-art-direction:02', 'Pursuit of Jade', 'C-Drama', 'C', 'production', 279388, 'tv', '/g2CSCJuWm7IcpuRjxySQvZcJYnp.jpg'),
    ('c-best-art-direction', 3, 'c-best-art-direction:03', 'Born to Be Alive', 'C-Drama', 'C', 'production', 282558, 'tv', '/8WMTHOMwSd6LZIAto8DXSmGLOvF.jpg'),
    ('c-best-art-direction', 4, 'c-best-art-direction:04', 'Against the Current', 'C-Drama', 'C', 'production', 282326, 'tv', '/euBlF64efQmsl2y54LeNmLQPNob.jpg'),
    ('c-best-art-direction', 5, 'c-best-art-direction:05', 'Where the Mask Ends', 'C-Drama', 'C', 'production', 300146, 'tv', '/lneFeeibBiJu7NpPlD3XUUb1pgI.jpg'),
    ('c-best-art-direction', 6, 'c-best-art-direction:06', 'How Dare You!?', 'C-Drama', 'C', 'production', 280632, 'tv', '/fZdsMwqzOPu6UroxZD78yA1zqKR.jpg'),
    ('c-popularity-male', 0, 'c-popularity-male:00', 'Zhang Linghe', 'Pursuit of Jade', 'C', 'person', 3091887, 'person', '/aLJgImwImy1lfOCZTOBkh4T0xt5.jpg'),
    ('c-popularity-male', 1, 'c-popularity-male:01', 'Bai Yu', 'Swords into Plowshares', 'C', 'person', 1698814, 'person', '/9CWqaJKh4IlJZ60SwqkOMXNAroL.jpg'),
    ('c-popularity-male', 2, 'c-popularity-male:02', 'Yu Hewei', 'Silent Honor', 'C', 'person', 1344903, 'person', '/rtHbXVr0NUWYkV1vqCCdhgyyNXG.jpg'),
    ('c-popularity-male', 3, 'c-popularity-male:03', 'Hu Ge', 'Born to Be Alive', 'C', 'person', 1106514, 'person', '/4JJTsyrM9lc25oxKviuOWC84PyP.jpg'),
    ('c-popularity-male', 4, 'c-popularity-male:04', 'Jing Boran', 'The Early Spring', 'C', 'person', 1094210, 'person', '/vsXA4vbmlYDUmAAUuLBYQUUcMcF.jpg'),
    ('c-popularity-male', 5, 'c-popularity-male:05', 'Chen Xingxu', 'Love Between Lines', 'C', 'person', 2243681, 'person', '/coASvXYBdg4xTrW7W46ZQmfkwxk.jpg'),
    ('c-popularity-male', 6, 'c-popularity-male:06', 'Cheng Lei', 'How Dare You!?', 'C', 'person', 3093089, 'person', '/lPCcaPjZkd1LVzIf9ZYRB82u9Z0.jpg'),
    ('c-popularity-female', 0, 'c-popularity-female:00', 'Tian Xiwei', 'Pursuit of Jade · Where the Mask Ends · Low IQ Crime', 'C', 'person', 2430198, 'person', '/8k0wgguw0sYfZjG6hw7ntQnYrOn.jpg'),
    ('c-popularity-female', 1, 'c-popularity-female:01', 'Yang Zi', 'Born to Be Alive', 'C', 'person', 1696482, 'person', '/rix91XOQ3xiNSLoWHXFnuklRxgi.jpg'),
    ('c-popularity-female', 2, 'c-popularity-female:02', 'Song Jia', 'When the Mountains Are Full of Flowers', 'C', 'person', 96614, 'person', '/hCQK1SXOEwzMvEzBhQM8J9rvuhc.jpg'),
    ('c-popularity-female', 3, 'c-popularity-female:03', 'Tan Songyun', 'Against the Current', 'C', 'person', 1614218, 'person', '/zn5f0GMBFHFo9DepX6ieokszRsv.jpg'),
    ('c-popularity-female', 4, 'c-popularity-female:04', 'Sun Qian', 'The Early Spring · Love Story in the 1970s', 'C', 'person', 2084573, 'person', '/3W570R5S7hcjKb1gLLRMVc7liJH.jpg'),
    ('c-popularity-female', 5, 'c-popularity-female:05', 'Lu Yuxiao', 'Love Between Lines', 'C', 'person', 3503861, 'person', '/eBJiOAiqCpWBaLv2PzbcgTNGnVq.jpg'),
    ('c-popularity-female', 6, 'c-popularity-female:06', 'Wang Churan', 'How Dare You!?', 'C', 'person', 2271369, 'person', '/trE6PMD0vgcuvEMog7gRpnWr8TQ.jpg'),
    ('c-hidden-gem', 0, 'c-hidden-gem:00', 'Low IQ Crime', 'C-Drama', 'C', 'title', 272432, 'tv', '/3t7xGceBAsSzWMuDdUpa6xS0x7p.jpg'),
    ('c-hidden-gem', 1, 'c-hidden-gem:01', 'No Pain No Gain', 'C-Drama', 'C', 'title', 278882, 'tv', '/1oSfM5DhWYCeD7giWWJhPyr9k86.jpg'),
    ('c-hidden-gem', 2, 'c-hidden-gem:02', 'Silent Tides', 'C-Drama', 'C', 'title', 286126, 'tv', '/wcxKUos6s1xwgR1c66wAbdfA5BC.jpg'),
    ('c-hidden-gem', 3, 'c-hidden-gem:03', 'A Small Town Remedy', 'C-Drama', 'C', 'title', 285625, 'tv', '/yXlDXC1dPDoVAGWOk0Pb25zggqE.jpg'),
    ('c-hidden-gem', 4, 'c-hidden-gem:04', 'Full Steam Ahead', 'C-Drama', 'C', 'title', null, null, null),
    ('c-hidden-gem', 5, 'c-hidden-gem:05', 'Love Between Lines', 'C-Drama', 'C', 'title', 279136, 'tv', '/3jlaQYWWZgmLQMIsQ7uZid99Mlo.jpg'),
    ('c-hidden-gem', 6, 'c-hidden-gem:06', 'Veil of Shadows', 'C-Drama', 'C', 'title', 278275, 'tv', '/y5d81ViUlIBXxeEKsDAayxvEdAv.jpg'),
    ('c-best-film', 0, 'c-best-film:00', 'Pegasus 3', 'Chinese Film', 'C', 'title', 1462229, 'movie', '/7lA564Na4uofXpfqRUnVQdSa2bg.jpg'),
    ('c-best-film', 1, 'c-best-film:01', 'Once Upon a Time in the Middle East', 'Chinese Film', 'C', 'title', 1391021, 'movie', '/uS5RSCYHw9DJFZ0mMLJaPnuKNjA.jpg'),
    ('c-best-film', 2, 'c-best-film:02', 'Kung Fu Soccer', 'Chinese Film', 'C', 'title', 1491920, 'movie', '/6QgJQrClh9ej357yzLWgCxrjAmJ.jpg'),
    ('c-best-film', 3, 'c-best-film:03', 'All Wishes Come True!', 'Chinese Film', 'C', 'title', 1633056, 'movie', '/wJ9FLxq3Q6D4ve8TUepYsr0PL3p.jpg'),
    ('c-best-film', 4, 'c-best-film:04', 'Dear You', 'Chinese Film', 'C', 'title', 1671548, 'movie', '/rjmhzdVS3Ia535pFawju857e2Na.jpg'),
    ('c-best-film', 5, 'c-best-film:05', 'Blades of the Guardians', 'Chinese Film', 'C', 'title', 1305781, 'movie', '/AbunjMKX4P1sDNlKfhYrWkIoRD9.jpg'),
    ('c-best-film', 6, 'c-best-film:06', 'Scare Out', 'Chinese Film', 'C', 'title', 1447971, 'movie', '/egsAHuXOji708Wp7qx8Nm2aGyOw.jpg'),
    ('c-best-film', 7, 'c-best-film:07', 'Boonie Bears: The Hidden Protector', 'Chinese Film', 'C', 'title', 1607088, 'movie', '/n5NCHODZocVB3uZuK5CQS14tnBa.jpg'),
    ('c-best-film', 8, 'c-best-film:08', 'Traces of Justice', 'Chinese Film', 'C', 'title', 1439171, 'movie', '/u0uZxCR0hs7PFVFuvRmOjpxEK0S.jpg'),
    ('c-best-film', 9, 'c-best-film:09', 'V', 'Chinese Film', 'C', 'title', 1567937, 'movie', '/gT72HFCF4PBjMbNeqWpWToMkcAn.jpg'),
    ('c-best-actor-movie', 0, 'c-best-actor-movie:00', 'Shen Teng', 'Pegasus 3', 'C', 'person', 1519026, 'person', '/h9l1fHqty8EdCqDWNWjO5tp48xZ.jpg'),
    ('c-best-actor-movie', 1, 'c-best-actor-movie:01', 'Jiang Qiming', 'Once Upon a Time in the Middle East', 'C', 'person', 3863054, 'person', '/6OWIhJwjwiMWKBHcUTn7pglXEFx.jpg'),
    ('c-best-actor-movie', 2, 'c-best-actor-movie:02', 'Zhang Yixing', 'Kung Fu Soccer', 'C', 'person', 1532511, 'person', '/wU8ZL6AIWlTHVPat2rfMDOImRMA.jpg'),
    ('c-best-actor-movie', 3, 'c-best-actor-movie:03', 'Wang Yantong', 'Dear You', 'C', 'person', 6190971, 'person', '/vwtSygwLFmFQuRb1euUfh8Gx7tZ.jpg'),
    ('c-best-actor-movie', 4, 'c-best-actor-movie:04', 'Wu Jing', 'Blades of the Guardians', 'C', 'person', 78871, 'person', '/s7DOAkkBII5JuS7CcjaifGnJZlG.jpg'),
    ('c-best-actor-movie', 5, 'c-best-actor-movie:05', 'Jackson Yee', 'Scare Out', 'C', 'person', 2223265, 'person', '/jbsqJKOzY8M5RisSX5A6tRm1H4O.jpg'),
    ('c-best-actor-movie', 6, 'c-best-actor-movie:06', 'Zhang Yi', 'Traces of Justice', 'C', 'person', 146098, 'person', '/l34U9AP3AegNzvogW2rYs0H5DOG.jpg'),
    ('c-best-actor-movie', 7, 'c-best-actor-movie:07', 'Zhu Yilong', 'V', 'C', 'person', 1743471, 'person', '/6Xh8cVq1hHvKZjuN56d6LWnqFEi.jpg'),
    ('c-best-actor-movie', 8, 'c-best-actor-movie:08', 'Chen Hao', 'All Wishes Come True!', 'C', 'person', 2368848, 'person', '/eBZJW1NCBFDh3U3xImf0vCCnDpy.jpg'),
    ('c-best-actor-movie', 9, 'c-best-actor-movie:09', 'Ryan Zheng Kai', 'Vanishing Point', 'C', 'person', 1279598, 'person', '/wHUCaZAe8KkpXs6sXmPUr9B6C82.jpg'),
    ('c-best-actress-movie', 0, 'c-best-actress-movie:00', 'Li Sitong', 'Dear You', 'C', 'person', 6202868, 'person', '/1T166hgyTUmroRzVaBDc6zXTtAj.jpg'),
    ('c-best-actress-movie', 1, 'c-best-actress-movie:01', 'Pegasus 3', 'Lead Actress', 'C', 'person', 1462229, 'movie', '/7lA564Na4uofXpfqRUnVQdSa2bg.jpg'),
    ('c-best-actress-movie', 2, 'c-best-actress-movie:02', 'Zhang Xiwei', 'Once Upon a Time in the Middle East', 'C', 'person', 3230522, 'person', '/dVUef87Q5Gc0X8yEcGPU9PchwP9.jpg'),
    ('c-best-actress-movie', 3, 'c-best-actress-movie:03', 'Zhang Xiaofei', 'Kung Fu Soccer', 'C', 'person', 1993057, 'person', '/9PNUlzUS7bn5p6OsRnkSCzUI1FV.jpg'),
    ('c-best-actress-movie', 4, 'c-best-actress-movie:04', 'All Wishes Come True!', 'Lead Actress', 'C', 'person', 1633056, 'movie', '/wJ9FLxq3Q6D4ve8TUepYsr0PL3p.jpg'),
    ('c-best-actress-movie', 5, 'c-best-actress-movie:05', 'Chen Lijun', 'Blades of the Guardians', 'C', 'person', 4662225, 'person', '/wD9Y9ZXtaUI8ISJW3Q1YgJy3Gkk.jpg'),
    ('c-best-actress-movie', 6, 'c-best-actress-movie:06', 'Song Jia', 'Scare Out', 'C', 'person', 96614, 'person', '/hCQK1SXOEwzMvEzBhQM8J9rvuhc.jpg'),
    ('c-best-actress-movie', 7, 'c-best-actress-movie:07', 'Ma Li', 'Traces of Justice', 'C', 'person', 1519027, 'person', '/qyZrvxKCUHMXTyrqXSi78X2Sgu8.jpg'),
    ('c-best-actress-movie', 8, 'c-best-actress-movie:08', 'Michelle Wai Si-nga', 'V', 'C', 'person', 1005911, 'person', '/hsQOe3LU8g2Ck53AS8Gqi2fSlVI.jpg'),
    ('c-best-actress-movie', 9, 'c-best-actress-movie:09', 'Liu Haocun', 'Vanishing Point', 'C', 'person', 2682877, 'person', '/glcRdoV5329rX4mfoEBJDbFTdNw.jpg'),
    ('c-best-director-movie', 0, 'c-best-director-movie:00', 'Han Han', 'Pegasus 3', 'C', 'production', 1326036, 'person', '/uAYoUdcgLedCQASTsQ34joMeD9y.jpg'),
    ('c-best-director-movie', 1, 'c-best-director-movie:01', 'Wen Muye', 'Once Upon a Time in the Middle East', 'C', 'production', 1958907, 'person', '/8iot35qIoFNZYwmCiQ0FZV178Zi.jpg'),
    ('c-best-director-movie', 2, 'c-best-director-movie:02', 'Stephen Chow', 'Kung Fu Soccer', 'C', 'production', 57607, 'person', '/vCCyAspvQDFmOB2SJj0X7Wr2gil.jpg'),
    ('c-best-director-movie', 3, 'c-best-director-movie:03', 'Lan Hongchun', 'Dear You', 'C', 'production', 2174298, 'person', '/tJBdzKO8aTKtyYsmtZFX1t0dnPK.jpg'),
    ('c-best-director-movie', 4, 'c-best-director-movie:04', 'Yuen Woo-ping', 'Blades of the Guardians', 'C', 'production', 18899, 'person', '/ZUNnqF9qAp6QnYBtTwxHXihpro.jpg'),
    ('c-best-director-movie', 5, 'c-best-director-movie:05', 'Zhang Yimou', 'Scare Out', 'C', 'production', 607, 'person', '/kxFHPOMBMdWkY5INxX9ZSfQXoGg.jpg'),
    ('c-best-director-movie', 6, 'c-best-director-movie:06', 'Chen Sicheng', 'Traces of Justice', 'C', 'production', 1065761, 'person', '/5mY1OUuxxBFQeyj7HeiDcoyID1N.jpg'),
    ('c-best-director-movie', 7, 'c-best-director-movie:07', 'Han Yan', 'V', 'C', 'production', 1068848, 'person', '/b6qm5JUOtPeEJHquIZlkvZGaDfQ.jpg'),
    ('c-best-director-movie', 8, 'c-best-director-movie:08', 'Mu Zhengyang', 'All Wishes Come True!', 'C', 'production', 6000152, 'person', '/to2UgoAHkpyyEiqNjj99dX3ogfU.jpg'),
    ('c-best-director-movie', 9, 'c-best-director-movie:09', 'Huida Lin', 'Boonie Bears: The Hidden Protector', 'C', 'production', 2239433, 'person', '/bIeTDeCVeWcHkYaTueD9XtIRJmR.jpg'),
    ('a-anime-of-the-year', 0, 'a-anime-of-the-year:00', 'Frieren: Beyond Journey''s End Season 2', 'Anime Series', 'J', 'title', null, null, 'https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx182255-butzrqd4I0aC.jpg'),
    ('a-anime-of-the-year', 1, 'a-anime-of-the-year:01', 'Jujutsu Kaisen Season 3: The Culling Game Part 1', 'Anime Series', 'J', 'title', null, null, 'https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx172463-LnXqHzt74SJL.jpg'),
    ('a-anime-of-the-year', 2, 'a-anime-of-the-year:02', 'Re:ZERO Season 4', 'Anime Series', 'J', 'title', null, null, 'https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx189046-yaHWtS5FII46.jpg'),
    ('a-anime-of-the-year', 3, 'a-anime-of-the-year:03', 'Oshi no Ko Season 3', 'Anime Series', 'J', 'title', null, null, 'https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx182587-fsU8LOjmd7oj.jpg'),
    ('a-anime-of-the-year', 4, 'a-anime-of-the-year:04', 'Witch Hat Atelier', 'Anime Series', 'J', 'title', null, null, 'https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx147105-rwOX8qyUy8gV.jpg'),
    ('a-anime-of-the-year', 5, 'a-anime-of-the-year:05', 'Steel Ball Run: JoJo''s Bizarre Adventure', 'Anime Series', 'J', 'title', null, null, 'https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx190327-riJNCFL7w9y4.jpg'),
    ('a-anime-of-the-year', 6, 'a-anime-of-the-year:06', 'Black Clover Season 2', 'Anime Series', 'J', 'title', null, null, 'https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx195604-tSZcfKbVqSEG.jpg'),
    ('a-best-action', 0, 'a-best-action:00', 'Jujutsu Kaisen Season 3: The Culling Game Part 1', 'Anime Series', 'J', 'title', null, null, 'https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx172463-LnXqHzt74SJL.jpg'),
    ('a-best-action', 1, 'a-best-action:01', 'Bleach: Thousand-Year Blood War - The Calamity', 'Anime Series', 'J', 'title', null, null, 'https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx185874-aU3e6tBT6wwA.jpg'),
    ('a-best-action', 2, 'a-best-action:02', 'Black Clover Season 2', 'Anime Series', 'J', 'title', null, null, 'https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx195604-tSZcfKbVqSEG.jpg'),
    ('a-best-action', 3, 'a-best-action:03', 'Hell''s Paradise Season 2', 'Anime Series', 'J', 'title', null, null, 'https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx166613-uHB8q3D4qbon.jpg'),
    ('a-best-action', 4, 'a-best-action:04', 'Fire Force Season 3 Part 2', 'Anime Series', 'J', 'title', null, null, 'https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx179062-pbzYE1miZq61.png'),
    ('a-best-action', 5, 'a-best-action:05', 'Dorohedoro Season 2', 'Anime Series', 'J', 'title', null, null, 'https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx173172-404XnuOS0DhR.jpg'),
    ('a-best-action', 6, 'a-best-action:06', 'One Piece: Elbaf Arc', 'Anime Series', 'J', 'title', null, null, 'https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx21-ELSYx3yMPcKM.jpg'),
    ('a-best-drama-fantasy', 0, 'a-best-drama-fantasy:00', 'Frieren: Beyond Journey''s End Season 2', 'Anime Series', 'J', 'title', null, null, 'https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx182255-butzrqd4I0aC.jpg'),
    ('a-best-drama-fantasy', 1, 'a-best-drama-fantasy:01', 'Re:ZERO Season 4', 'Anime Series', 'J', 'title', null, null, 'https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx189046-yaHWtS5FII46.jpg'),
    ('a-best-drama-fantasy', 2, 'a-best-drama-fantasy:02', 'Witch Hat Atelier', 'Anime Series', 'J', 'title', null, null, 'https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx147105-rwOX8qyUy8gV.jpg'),
    ('a-best-drama-fantasy', 3, 'a-best-drama-fantasy:03', 'The Apothecary Diaries Season 3', 'Anime Series', 'J', 'title', null, null, 'https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx195516-MJpUZlOberqH.jpg'),
    ('a-best-drama-fantasy', 4, 'a-best-drama-fantasy:04', 'Mushoku Tensei Season 3', 'Anime Series', 'J', 'title', null, null, 'https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx178789-hNXjKFzUq7mk.jpg'),
    ('a-best-drama-fantasy', 5, 'a-best-drama-fantasy:05', 'Daemons of the Shadow Realm', 'Anime Series', 'J', 'title', null, null, 'https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx195600-moI0UFArtOme.jpg'),
    ('a-best-drama-fantasy', 6, 'a-best-drama-fantasy:06', 'Lord of Mysteries Specials', 'Anime Series', 'J', 'title', null, null, 'https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx199448-BuqzEdkuPSEm.png'),
    ('a-best-new-series', 0, 'a-best-new-series:00', 'Witch Hat Atelier', 'Anime Series', 'J', 'title', null, null, 'https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx147105-rwOX8qyUy8gV.jpg'),
    ('a-best-new-series', 1, 'a-best-new-series:01', 'Daemons of the Shadow Realm', 'Anime Series', 'J', 'title', null, null, 'https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx195600-moI0UFArtOme.jpg'),
    ('a-best-new-series', 2, 'a-best-new-series:02', 'Sentenced to Be a Hero', 'Anime Series', 'J', 'title', null, null, 'https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx167152-O1pm6DWwifBD.jpg'),
    ('a-best-new-series', 3, 'a-best-new-series:03', 'Journal with Witch', 'Anime Series', 'J', 'title', null, null, 'https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx177385-TBpvkGdF28R7.png'),
    ('a-best-new-series', 4, 'a-best-new-series:04', 'Snowball Earth', 'Anime Series', 'J', 'title', null, null, 'https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx196144-UqVOcMjThkqa.jpg'),
    ('a-best-new-series', 5, 'a-best-new-series:05', 'Kill Blue', 'Anime Series', 'J', 'title', null, null, 'https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx198113-NRa47idWSlnx.jpg'),
    ('a-best-new-series', 6, 'a-best-new-series:06', 'The Darwin Incident', 'Anime Series', 'J', 'title', null, null, 'https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx177679-BgsgE0fQk3qN.jpg'),
    ('a-best-continuing', 0, 'a-best-continuing:00', 'One Piece: Elbaf Arc', 'Anime Series', 'J', 'title', null, null, 'https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx21-ELSYx3yMPcKM.jpg'),
    ('a-best-continuing', 1, 'a-best-continuing:01', 'Frieren: Beyond Journey''s End Season 2', 'Anime Series', 'J', 'title', null, null, 'https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx182255-butzrqd4I0aC.jpg'),
    ('a-best-continuing', 2, 'a-best-continuing:02', 'Jujutsu Kaisen Season 3: The Culling Game Part 1', 'Anime Series', 'J', 'title', null, null, 'https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx172463-LnXqHzt74SJL.jpg'),
    ('a-best-continuing', 3, 'a-best-continuing:03', 'Re:ZERO Season 4', 'Anime Series', 'J', 'title', null, null, 'https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx189046-yaHWtS5FII46.jpg'),
    ('a-best-continuing', 4, 'a-best-continuing:04', 'Oshi no Ko Season 3', 'Anime Series', 'J', 'title', null, null, 'https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx182587-fsU8LOjmd7oj.jpg'),
    ('a-best-continuing', 5, 'a-best-continuing:05', 'The Apothecary Diaries Season 3', 'Anime Series', 'J', 'title', null, null, 'https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx195516-MJpUZlOberqH.jpg'),
    ('a-best-continuing', 6, 'a-best-continuing:06', 'Black Clover Season 2', 'Anime Series', 'J', 'title', null, null, 'https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx195604-tSZcfKbVqSEG.jpg'),
    ('a-best-romance', 0, 'a-best-romance:00', 'Oshi no Ko Season 3', 'Anime Series', 'J', 'title', null, null, 'https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx182587-fsU8LOjmd7oj.jpg'),
    ('a-best-romance', 1, 'a-best-romance:01', 'The Fragrant Flower Blooms With Dignity', 'Anime Series', 'J', 'title', null, null, 'https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx181444-Ut9DDUZdfHwg.jpg'),
    ('a-best-romance', 2, 'a-best-romance:02', 'You and I Are Polar Opposites', 'Anime Series', 'J', 'title', null, null, 'https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx184951-s8Lg2muPBhdX.jpg'),
    ('a-best-romance', 3, 'a-best-romance:03', 'Firefly Wedding', 'Anime Series', 'J', 'title', null, null, 'https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx205909-DM0fAzNQulod.jpg'),
    ('a-best-romance', 4, 'a-best-romance:04', 'Medalist Season 2', 'Anime Series', 'J', 'title', null, null, 'https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx189275-eHsK0lNnFfXH.jpg'),
    ('a-best-romance', 5, 'a-best-romance:05', 'The Vermilion Mask', 'Anime Series', 'J', 'title', null, null, 'https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx195571-fvj7u5GI7BRT.jpg'),
    ('a-best-comedy', 0, 'a-best-comedy:00', 'Spy x Family Season 3', 'Anime Series', 'J', 'title', null, null, 'https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx177937-Tzgg6rAdhCoH.jpg'),
    ('a-best-comedy', 1, 'a-best-comedy:01', 'Dandadan Season 2', 'Anime Series', 'J', 'title', null, null, 'https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx185660-uB8RUMBGovGr.jpg'),
    ('a-best-comedy', 2, 'a-best-comedy:02', 'Smoking Behind the Supermarket With You', 'Anime Series', 'J', 'title', null, null, 'https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx196187-0dgFi2CPp3xn.jpg'),
    ('a-best-comedy', 3, 'a-best-comedy:03', 'Easygoing Territory Defense by the Optimistic Lord', 'Anime Series', 'J', 'title', null, null, 'https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx191205-ALhucRyrwOW1.jpg'),
    ('a-best-comedy', 4, 'a-best-comedy:04', 'Jack-of-All-Trades, Party of None', 'Anime Series', 'J', 'title', null, null, 'https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx187264-wjwbVdnynbbu.jpg'),
    ('a-best-comedy', 5, 'a-best-comedy:05', '''Tis Time for Torture, Princess Season 2', 'Anime Series', 'J', 'title', null, null, 'https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx176370-hz2H4TUeyGgt.png'),
    ('a-best-comedy', 6, 'a-best-comedy:06', 'Kunon the Sorcerer Can See', 'Anime Series', 'J', 'title', null, null, 'https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx186333-32qDHxLkndpg.png'),
    ('a-best-main-character', 0, 'a-best-main-character:00', 'Frieren', 'Frieren: Beyond Journey''s End Season 2', 'J', 'character', null, null, 'https://s4.anilist.co/file/anilistcdn/character/large/b176754-PCnpqIOkjhFk.png'),
    ('a-best-main-character', 1, 'a-best-main-character:01', 'Yuji Itadori', 'Jujutsu Kaisen Season 3', 'J', 'character', null, null, 'https://s4.anilist.co/file/anilistcdn/character/large/b127212-FVm2tD0erQ5B.png'),
    ('a-best-main-character', 2, 'a-best-main-character:02', 'Subaru Natsuki', 'Re:ZERO Season 4', 'J', 'character', null, null, 'https://s4.anilist.co/file/anilistcdn/character/large/b88573-F8yMTK9GhnTA.png'),
    ('a-best-main-character', 3, 'a-best-main-character:03', 'Aqua & Ruby', 'Oshi no Ko Season 3', 'J', 'character', null, null, 'https://s4.anilist.co/file/anilistcdn/character/large/b183885-HOmw8CqcJdv3.jpg'),
    ('a-best-main-character', 4, 'a-best-main-character:04', 'Coco', 'Witch Hat Atelier', 'J', 'character', null, null, 'https://s4.anilist.co/file/anilistcdn/character/large/b129840-B2CVE0TIcKpT.png'),
    ('a-best-main-character', 5, 'a-best-main-character:05', 'Maomao', 'The Apothecary Diaries Season 3', 'J', 'character', null, null, 'https://s4.anilist.co/file/anilistcdn/character/large/b126824-MqsCncTO1qpv.png'),
    ('a-best-main-character', 6, 'a-best-main-character:06', 'Asta', 'Black Clover Season 2', 'J', 'character', null, null, 'https://s4.anilist.co/file/anilistcdn/character/large/b123285-tKijiuQErDS0.png'),
    ('a-best-supporting-character', 0, 'a-best-supporting-character:00', 'Megumi Fushiguro & Yuta Okkotsu', 'Jujutsu Kaisen Season 3', 'J', 'character', null, null, 'https://s4.anilist.co/file/anilistcdn/character/large/b126635-L0y3I92JSUkN.png'),
    ('a-best-supporting-character', 1, 'a-best-supporting-character:01', 'Fern & Stark', 'Frieren: Beyond Journey''s End Season 2', 'J', 'character', null, null, 'https://s4.anilist.co/file/anilistcdn/character/large/b183965-uGFohBjlFoTp.png'),
    ('a-best-supporting-character', 2, 'a-best-supporting-character:02', 'Rem & Emilia', 'Re:ZERO Season 4', 'J', 'character', null, null, 'https://s4.anilist.co/file/anilistcdn/character/large/b88575-Ayu8UPDA8NS6.png'),
    ('a-best-supporting-character', 3, 'a-best-supporting-character:03', 'Kana Arima', 'Oshi no Ko Season 3', 'J', 'character', null, null, 'https://s4.anilist.co/file/anilistcdn/character/large/b188783-77orwP7vNuNg.png'),
    ('a-best-supporting-character', 4, 'a-best-supporting-character:04', 'Qifrey', 'Witch Hat Atelier', 'J', 'character', null, null, 'https://s4.anilist.co/file/anilistcdn/character/large/b129841-brgGFuOv1h0n.png'),
    ('a-best-supporting-character', 5, 'a-best-supporting-character:05', 'Jinshi', 'The Apothecary Diaries Season 3', 'J', 'character', null, null, 'https://s4.anilist.co/file/anilistcdn/character/large/b127278-0qCQciTkPOMS.jpg'),
    ('a-best-supporting-character', 6, 'a-best-supporting-character:06', 'Yuno', 'Black Clover Season 2', 'J', 'character', null, null, 'https://s4.anilist.co/file/anilistcdn/character/large/b123284-w6kIFYnTclMd.png'),
    ('a-best-director', 0, 'a-best-director:00', 'Tomoya Kitagawa', 'Frieren: Beyond Journey''s End Season 2', 'J', 'production', null, null, 'https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx182255-butzrqd4I0aC.jpg'),
    ('a-best-director', 1, 'a-best-director:01', 'Shōta Goshozono', 'Jujutsu Kaisen Season 3: The Culling Game Part 1', 'J', 'production', null, null, 'https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx172463-LnXqHzt74SJL.jpg'),
    ('a-best-director', 2, 'a-best-director:02', 'Masahiro Shinohara', 'Re:ZERO Season 4', 'J', 'production', null, null, 'https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx189046-yaHWtS5FII46.jpg'),
    ('a-best-director', 3, 'a-best-director:03', 'Ayumu Watanabe', 'Witch Hat Atelier', 'J', 'production', null, null, 'https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx147105-rwOX8qyUy8gV.jpg'),
    ('a-best-director', 4, 'a-best-director:04', 'Toshiyuki Katō', 'Steel Ball Run: JoJo''s Bizarre Adventure', 'J', 'production', null, null, 'https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx190327-riJNCFL7w9y4.jpg'),
    ('a-best-director', 5, 'a-best-director:05', 'Daisuke Hiramaki', 'Oshi no Ko Season 3', 'J', 'production', null, null, 'https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx182587-fsU8LOjmd7oj.jpg'),
    ('a-best-director', 6, 'a-best-director:06', 'Ayataka Tanemura', 'Black Clover Season 2', 'J', 'production', null, null, 'https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx195604-tSZcfKbVqSEG.jpg'),
    ('a-best-animation', 0, 'a-best-animation:00', 'Jujutsu Kaisen Season 3: The Culling Game Part 1', 'Anime Series', 'J', 'production', null, null, 'https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx172463-LnXqHzt74SJL.jpg'),
    ('a-best-animation', 1, 'a-best-animation:01', 'Frieren: Beyond Journey''s End Season 2', 'Anime Series', 'J', 'production', null, null, 'https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx182255-butzrqd4I0aC.jpg'),
    ('a-best-animation', 2, 'a-best-animation:02', 'Witch Hat Atelier', 'Anime Series', 'J', 'production', null, null, 'https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx147105-rwOX8qyUy8gV.jpg'),
    ('a-best-animation', 3, 'a-best-animation:03', 'Steel Ball Run: JoJo''s Bizarre Adventure', 'Anime Series', 'J', 'production', null, null, 'https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx190327-riJNCFL7w9y4.jpg'),
    ('a-best-animation', 4, 'a-best-animation:04', 'Bleach: Thousand-Year Blood War - The Calamity', 'Anime Series', 'J', 'production', null, null, 'https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx185874-aU3e6tBT6wwA.jpg'),
    ('a-best-animation', 5, 'a-best-animation:05', 'Black Clover Season 2', 'Anime Series', 'J', 'production', null, null, 'https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx195604-tSZcfKbVqSEG.jpg'),
    ('a-best-animation', 6, 'a-best-animation:06', 'Re:ZERO Season 4', 'Anime Series', 'J', 'production', null, null, 'https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx189046-yaHWtS5FII46.jpg'),
    ('a-best-opening', 0, 'a-best-opening:00', 'Jujutsu Kaisen Season 3: The Culling Game Part 1', 'Opening theme', 'J', 'soundtrack', null, null, 'https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx172463-LnXqHzt74SJL.jpg'),
    ('a-best-opening', 1, 'a-best-opening:01', 'Frieren: Beyond Journey''s End Season 2', 'Opening theme', 'J', 'soundtrack', null, null, 'https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx182255-butzrqd4I0aC.jpg'),
    ('a-best-opening', 2, 'a-best-opening:02', 'Re:ZERO Season 4', 'Opening theme', 'J', 'soundtrack', null, null, 'https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx189046-yaHWtS5FII46.jpg'),
    ('a-best-opening', 3, 'a-best-opening:03', 'Oshi no Ko Season 3', 'Opening theme', 'J', 'soundtrack', null, null, 'https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx182587-fsU8LOjmd7oj.jpg'),
    ('a-best-opening', 4, 'a-best-opening:04', 'Witch Hat Atelier', 'Opening theme', 'J', 'soundtrack', null, null, 'https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx147105-rwOX8qyUy8gV.jpg'),
    ('a-best-opening', 5, 'a-best-opening:05', 'Black Clover Season 2', 'Opening theme', 'J', 'soundtrack', null, null, 'https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx195604-tSZcfKbVqSEG.jpg'),
    ('a-best-opening', 6, 'a-best-opening:06', 'Steel Ball Run: JoJo''s Bizarre Adventure', 'Opening theme', 'J', 'soundtrack', null, null, 'https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx190327-riJNCFL7w9y4.jpg'),
    ('a-hidden-gem', 0, 'a-hidden-gem:00', 'Journal with Witch', 'Anime Series', 'J', 'title', null, null, 'https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx177385-TBpvkGdF28R7.png'),
    ('a-hidden-gem', 1, 'a-hidden-gem:01', 'Daemons of the Shadow Realm', 'Anime Series', 'J', 'title', null, null, 'https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx195600-moI0UFArtOme.jpg'),
    ('a-hidden-gem', 2, 'a-hidden-gem:02', 'Sentenced to Be a Hero', 'Anime Series', 'J', 'title', null, null, 'https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx167152-O1pm6DWwifBD.jpg'),
    ('a-hidden-gem', 3, 'a-hidden-gem:03', 'Nippon Sangoku', 'Anime Series', 'J', 'title', null, null, 'https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx206914-SHKX08LarRzB.jpg'),
    ('a-hidden-gem', 4, 'a-hidden-gem:04', 'The Darwin Incident', 'Anime Series', 'J', 'title', null, null, 'https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx177679-BgsgE0fQk3qN.jpg'),
    ('a-hidden-gem', 5, 'a-hidden-gem:05', 'Snowball Earth', 'Anime Series', 'J', 'title', null, null, 'https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx196144-UqVOcMjThkqa.jpg'),
    ('a-hidden-gem', 6, 'a-hidden-gem:06', 'Scenes from Awajima', 'Anime Series', 'J', 'title', null, null, 'https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx177501-BwdlSMEXGZWz.png'),
    ('a-best-film', 0, 'a-best-film:00', 'Scarlet', 'Anime Film', 'J', 'title', null, null, 'https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx185773-N7dLeWyB14VA.png'),
    ('a-best-film', 1, 'a-best-film:01', 'Demon Slayer: Infinity Castle', 'Anime Film', 'J', 'title', null, null, 'https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx178788-zm3gtpB9TpRt.jpg'),
    ('a-best-film', 2, 'a-best-film:02', 'Chainsaw Man: Reze Arc', 'Anime Film', 'J', 'title', null, null, 'https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx171627-ZN9D7P46yHnw.png'),
    ('a-best-film', 3, 'a-best-film:03', 'The Legend of Hei 2', 'Anime Film', 'J', 'title', null, null, 'https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx166475-wkJyPnAqIA9G.jpg'),
    ('a-best-film', 4, 'a-best-film:04', '100 Meters', 'Anime Film', 'J', 'title', null, null, 'https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx177687-T4SrtVjrmW01.png'),
    ('a-best-film', 5, 'a-best-film:05', 'Mononoke the Movie: Chapter II - The Ashes of Rage', 'Anime Film', 'J', 'title', null, null, 'https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx179852-tPwGOkCxA8em.jpg'),
    ('a-best-film', 6, 'a-best-film:06', 'The Rose of Versailles', 'Anime Film', 'J', 'title', null, null, 'https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx154392-I35rrWRu9KlY.jpg'),
    ('a-best-film', 7, 'a-best-film:07', 'Chiikawa Movie', 'Anime Film', 'J', 'title', null, null, 'https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx202717-kHDn7BRiP9CR.jpg'),
    ('a-best-film', 8, 'a-best-film:08', 'Jujutsu Kaisen: Hidden Inventory / Premature Death - The Movie', 'Anime Film', 'J', 'title', null, null, 'https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx192809-wRlqABGsx2Qs.jpg'),
    ('a-best-film', 9, 'a-best-film:09', 'KPop Demon Hunters', 'Anime Film', 'J', 'title', 803796, 'movie', '/zT7Lhw3BhJbMkRqm9Zlx2YGMsY0.jpg'),
    ('a-hidden-gem-film', 0, 'a-hidden-gem-film:00', '100 Meters', 'Anime Film', 'J', 'title', null, null, 'https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx177687-T4SrtVjrmW01.png'),
    ('a-hidden-gem-film', 1, 'a-hidden-gem-film:01', 'Mononoke the Movie: Chapter II - The Ashes of Rage', 'Anime Film', 'J', 'title', null, null, 'https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx179852-tPwGOkCxA8em.jpg'),
    ('a-hidden-gem-film', 2, 'a-hidden-gem-film:02', 'Scarlet', 'Anime Film', 'J', 'title', null, null, 'https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx185773-N7dLeWyB14VA.png'),
    ('a-hidden-gem-film', 3, 'a-hidden-gem-film:03', 'The Legend of Hei 2', 'Anime Film', 'J', 'title', null, null, 'https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx166475-wkJyPnAqIA9G.jpg'),
    ('a-hidden-gem-film', 4, 'a-hidden-gem-film:04', 'Peleliu: Guernica of Paradise', 'Anime Film', 'J', 'title', null, null, 'https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx132776-uZLvjGAa4qup.jpg'),
    ('a-hidden-gem-film', 5, 'a-hidden-gem-film:05', 'Detective Conan: One-eyed Flashback', 'Anime Film', 'J', 'title', null, null, 'https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx185212-ejyh60F81l8n.jpg'),
    ('a-hidden-gem-film', 6, 'a-hidden-gem-film:06', 'The Colors Within', 'Anime Film', 'J', 'title', null, null, 'https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx158166-TZxLtPvXEVUQ.jpg'),
    ('a-hidden-gem-film', 7, 'a-hidden-gem-film:07', 'The Rose of Versailles', 'Anime Film', 'J', 'title', null, null, 'https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx154392-I35rrWRu9KlY.jpg'),
    ('a-hidden-gem-film', 8, 'a-hidden-gem-film:08', 'Chiikawa Movie', 'Anime Film', 'J', 'title', null, null, 'https://s4.anilist.co/file/anilistcdn/media/anime/cover/large/bx202717-kHDn7BRiP9CR.jpg');

  for cat_row in select * from tmp_cats order by sort loop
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
    from tmp_noms n where n.cat_slug = cat_row.slug order by n.sort;
  end loop;

  insert into award_audit_logs (actor_kind, action, subject_type, subject_id, reason)
  values ('system', 'edition.loaded_official_2026_slate', 'award_edition', ed,
    'Migration 128: cleared the 2026 edition and loaded the official 48-category K-Drama, C-Drama, Anime & Film slate (355 nominations)');
end $$;
