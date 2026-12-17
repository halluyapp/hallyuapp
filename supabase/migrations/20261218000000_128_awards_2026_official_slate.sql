-- 128 — Hallyu Awards 2026 official 33-category slate + 0.001% standings precision.
--
-- Reconciles the 2026 edition with the exact 33-category slate:
--   * 15 K-Drama, Hidden Gem & K-Movie categories (world = K)
--   * 18 C-Drama & C-Movie categories (world = C)
--   * Zero winners pre-declared; all nominees fairly open for fan voting.
--   * Preserves existing votes safely and archives retired legacy categories.
--   * Upgrades award_category_standings() percentage precision to 0.001% (3 decimal places).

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
  nom record;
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

  update award_editions set
    title = 'Hallyu Awards 2026',
    tagline = 'The Official 2026 Honors · K-Drama, C-Drama & Film',
    status = 'open',
    closes_at = close_at,
    ceremony_at = v_ceremony_at
  where id = ed;

  update award_programs set
    enabled = true,
    title = 'Hallyu Awards 2026',
    description = 'Official K-Drama, C-Drama & Cinema Honors · 33 Categories'
  where id = annual;

  create temporary table tmp_official_cats (
    slug text, title text, tier text, kind text, sort int, reveal_order int, cap int, scope text, description text
  ) on commit drop;

  insert into tmp_official_cats values
    ('k-grand-prize-daesang', 'Grand Prize (Daesang)', 'main', 'title', 1, 33, 7, 'K-Drama', 'The highest Korean television honor of 2026.'),
    ('k-best-drama', 'Best Drama', 'main', 'title', 2, 31, 7, 'K-Drama', 'Best Korean television series of 2026.'),
    ('k-best-actor', 'Best Actor', 'performance', 'person', 3, 29, 7, 'K-Drama', 'Best leading actor performance in a 2026 K-Drama.'),
    ('k-best-actress', 'Best Actress', 'performance', 'person', 4, 27, 7, 'K-Drama', 'Best leading actress performance in a 2026 K-Drama.'),
    ('k-best-supporting-actor', 'Best Supporting Actor', 'performance', 'person', 5, 21, 7, 'K-Drama', 'Standout male supporting role in 2026 K-Drama.'),
    ('k-best-supporting-actress', 'Best Supporting Actress', 'performance', 'person', 6, 19, 7, 'K-Drama', 'Standout female supporting role in 2026 K-Drama.'),
    ('k-best-new-actor', 'Best New Actor', 'performance', 'person', 7, 17, 7, 'K-Drama', 'Breakout male rookie performance of 2026.'),
    ('k-best-new-actress', 'Best New Actress', 'performance', 'person', 8, 15, 7, 'K-Drama', 'Breakout female rookie performance of 2026.'),
    ('k-best-director', 'Best Director', 'craft', 'production', 9, 13, 7, 'K-Drama', 'Direction shaping the year''s defining K-Dramas.'),
    ('k-best-screenplay', 'Best Screenplay', 'craft', 'production', 10, 11, 7, 'K-Drama', 'Best Korean drama script and story structure.'),
    ('k-best-technical-achievement', 'Best Technical Achievement', 'craft', 'production', 11, 9, 7, 'K-Drama', 'Excellence across action, music, costume, VFX & cinematography.'),
    ('k-popularity-male', 'Popularity Award - Male', 'fan', 'person', 12, 7, 7, 'K-Drama', 'Fan-voted most popular male K-Drama star of 2026.'),
    ('k-popularity-female', 'Popularity Award - Female', 'fan', 'person', 13, 5, 7, 'K-Drama', 'Fan-voted most popular female K-Drama star of 2026.'),
    ('k-hidden-gem', 'Hidden Gem Awards 2026', 'fan', 'title', 14, 3, 7, 'K-Drama', 'Cult favorites and standout Korean series worth discovering.'),
    ('k-movie-awards', 'K-Movie Awards 2026', 'main', 'title', 15, 25, 10, 'K-Movie', 'Best Korean feature films of 2026.'),
    ('c-grand-prize', 'Grand Prize (Grand Prix)', 'main', 'title', 21, 32, 7, 'C-Drama', 'The highest Chinese drama honor of 2026.'),
    ('c-best-tv-series', 'Best TV Series (China)', 'main', 'title', 22, 30, 7, 'C-Drama', 'Best Chinese television series of 2026.'),
    ('c-best-actor', 'Best Actor in a Leading Role (C-Drama)', 'performance', 'person', 23, 28, 7, 'C-Drama', 'Best leading actor performance in a 2026 C-Drama.'),
    ('c-best-actress', 'Best Actress in a Leading Role (C-Drama)', 'performance', 'person', 24, 26, 7, 'C-Drama', 'Best leading actress performance in a 2026 C-Drama.'),
    ('c-best-supporting-actor', 'Best Actor in a Supporting Role (C-Drama)', 'performance', 'person', 25, 20, 7, 'C-Drama', 'Standout male supporting role in 2026 C-Drama.'),
    ('c-best-supporting-actress', 'Best Actress in a Supporting Role (C-Drama)', 'performance', 'person', 26, 18, 7, 'C-Drama', 'Standout female supporting role in 2026 C-Drama.'),
    ('c-best-director', 'Best Director (C-Drama)', 'craft', 'production', 27, 16, 7, 'C-Drama', 'Direction behind the standout Chinese dramas of 2026.'),
    ('c-best-screenplay-original', 'Best Screenplay — Original', 'craft', 'production', 28, 14, 7, 'C-Drama', 'Best original C-Drama teleplay of 2026.'),
    ('c-best-screenplay-adapted', 'Best Screenplay — Adapted', 'craft', 'production', 29, 12, 7, 'C-Drama', 'Best adapted C-Drama teleplay of 2026.'),
    ('c-best-cinematography', 'Best Cinematography', 'craft', 'production', 30, 10, 7, 'C-Drama', 'Visual storytelling & camera craft in 2026 C-Drama.'),
    ('c-best-art-direction', 'Best Art Direction', 'craft', 'production', 31, 8, 7, 'C-Drama', 'Production design, sets & world-building.'),
    ('c-popularity-male', 'Popularity Award (Fan Vote) — Male', 'fan', 'person', 32, 6, 7, 'C-Drama', 'Fan-voted most popular male C-Drama star of 2026.'),
    ('c-popularity-female', 'Popularity Award (Fan Vote) — Female', 'fan', 'person', 33, 4, 7, 'C-Drama', 'Fan-voted most popular female C-Drama star of 2026.'),
    ('c-hidden-gem', 'Best Hidden Gem Drama (C-Drama)', 'fan', 'title', 34, 2, 7, 'C-Drama', 'Underseen and beloved Chinese drama gems of 2026.'),
    ('c-best-film', 'Best Film (China)', 'main', 'title', 35, 24, 10, 'C-Movie', 'Best Chinese feature films of 2026.'),
    ('c-best-actor-movie', 'Best Actor (Movie - China)', 'performance', 'person', 36, 23, 10, 'C-Movie', 'Best leading actor performance in a 2026 Chinese film.'),
    ('c-best-actress-movie', 'Best Actress (Movie - China)', 'performance', 'person', 37, 22, 10, 'C-Movie', 'Best leading actress performance in a 2026 Chinese film.'),
    ('c-best-director-movie', 'Best Director (Movie - China)', 'craft', 'production', 38, 1, 10, 'C-Movie', 'Direction shaping the year''s Chinese feature films.');

  create temporary table tmp_official_noms (
    cat_slug text, sort int, ext_ref text, display_name text, subtitle text, world text, kind text, tmdb_id int, tmdb_media_type text, image_path text
  ) on commit drop;

  insert into tmp_official_noms values
    ('k-grand-prize-daesang', 0, 'k-grand-prize-daesang:00', 'Agent Kim Reactivated', '2026 K-Drama', 'K', 'title', 296206, 'tv', '/mxa7YxVln3Rwnd2Va82PoclTznj.jpg'),
    ('k-grand-prize-daesang', 1, 'k-grand-prize-daesang:01', 'You and Everything Else', '2026 K-Drama', 'K', 'title', 224414, 'tv', '/bFHooGj9D87pMp7xQK8VhSAfUo8.jpg'),
    ('k-grand-prize-daesang', 2, 'k-grand-prize-daesang:02', 'Our Unwritten Seoul', '2026 K-Drama', 'K', 'title', 261980, 'tv', '/4wnCkk4HmIzBuyyFGpcGxPKsyjI.jpg'),
    ('k-grand-prize-daesang', 3, 'k-grand-prize-daesang:03', '100 Days of Deception', '2026 K-Drama', 'K', 'title', 293607, 'tv', '/b1g5Swp1QsRwrx0AoHUkZvdam1m.jpg'),
    ('k-grand-prize-daesang', 4, 'k-grand-prize-daesang:04', 'Tantara', '2026 K-Drama', 'K', 'title', 256726, 'tv', '/63basY5kmrmqYRsgV2K6WToZdnl.jpg'),
    ('k-grand-prize-daesang', 5, 'k-grand-prize-daesang:05', 'Teach You a Lesson', '2026 K-Drama', 'K', 'title', 276161, 'tv', '/fMECSPrTmRClSViMsXFYmiYIcWP.jpg'),
    ('k-grand-prize-daesang', 6, 'k-grand-prize-daesang:06', 'We Are All Trying Here', '2026 K-Drama', 'K', 'title', 289424, 'tv', '/fLPtgjQ1zQHAyE2EgeWKu4gRsmx.jpg'),
    ('k-best-drama', 0, 'k-best-drama:00', '100 Days of Deception', 'tvN · 2026', 'K', 'title', 293607, 'tv', '/b1g5Swp1QsRwrx0AoHUkZvdam1m.jpg'),
    ('k-best-drama', 1, 'k-best-drama:01', 'Agent Kim Reactivated', 'SBS · 2026', 'K', 'title', 296206, 'tv', '/mxa7YxVln3Rwnd2Va82PoclTznj.jpg'),
    ('k-best-drama', 2, 'k-best-drama:02', 'You and Everything Else', 'Netflix · 2026', 'K', 'title', 224414, 'tv', '/bFHooGj9D87pMp7xQK8VhSAfUo8.jpg'),
    ('k-best-drama', 3, 'k-best-drama:03', 'Our Unwritten Seoul', 'tvN · 2026', 'K', 'title', 261980, 'tv', '/4wnCkk4HmIzBuyyFGpcGxPKsyjI.jpg'),
    ('k-best-drama', 4, 'k-best-drama:04', 'We Are All Trying Here', 'JTBC · 2026', 'K', 'title', 289424, 'tv', '/fLPtgjQ1zQHAyE2EgeWKu4gRsmx.jpg'),
    ('k-best-drama', 5, 'k-best-drama:05', 'Teach You a Lesson', 'Netflix · 2026', 'K', 'title', 276161, 'tv', '/fMECSPrTmRClSViMsXFYmiYIcWP.jpg'),
    ('k-best-drama', 6, 'k-best-drama:06', 'Tantara', 'Netflix · 2026', 'K', 'title', 256726, 'tv', '/63basY5kmrmqYRsgV2K6WToZdnl.jpg'),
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
    ('k-best-supporting-actress', 3, 'k-best-supporting-actress:03', 'Lim Ji-yeon', 'My Royal Nemesis', 'K', 'person', 2617545, 'person', '/enVYwzEdTd7fKSZSX7DzyFUoacP.jpg'),
    ('k-best-supporting-actress', 4, 'k-best-supporting-actress:04', 'Jin Ki-joo', 'Teach You a Lesson', 'K', 'person', 1564175, 'person', '/xwhR8nrFKxalOjmADxJPTouxE0g.jpg'),
    ('k-best-supporting-actress', 5, 'k-best-supporting-actress:05', 'Lim Yoon-a', 'Bon Appétit, Your Majesty', 'K', 'person', 1252045, 'person', '/JzAuAv17bWkLxVtfi9YJvQJhZl.jpg'),
    ('k-best-supporting-actress', 6, 'k-best-supporting-actress:06', 'Ha Yoon-kyung', 'Undercover Miss Hong', 'K', 'person', 1579819, 'person', '/855aD0tnj8rOJRdVfeu26eXdFO3.jpg'),
    ('k-best-new-actor', 0, 'k-best-new-actor:00', 'Lee Chae-min', 'Bon Appétit, Your Majesty', 'K', 'person', 4394055, 'person', '/aRub8oThq3Ox7NokO5gAU3zjHah.jpg'),
    ('k-best-new-actor', 1, 'k-best-new-actor:01', 'Jung Joon-won', 'Resident Playbook', 'K', 'person', 1706709, 'person', '/iuVXuY4kyP3IP14aivYGMqZv0gF.jpg'),
    ('k-best-new-actor', 2, 'k-best-new-actor:02', 'Hong Min-ki', 'Beloved Thief', 'K', 'person', 3116034, 'person', '/dzVsNHfyq0iBEYVRIJqHKx466yA.jpg'),
    ('k-best-new-actor', 3, 'k-best-new-actor:03', 'Kim Jin-wook', 'Low Life', 'K', 'person', 4153438, 'person', '/k1nd6Yi0zq2CU3rey5urqVCUXbj.jpg'),
    ('k-best-new-actor', 4, 'k-best-new-actor:04', 'Lee Jun-young', 'Love in Disguise', 'K', 'person', 1904058, 'person', '/zH8kiGox6n3FD82MKEhUq79X6gj.jpg'),
    ('k-best-new-actor', 5, 'k-best-new-actor:05', 'Bae Na-ra', 'Weak Hero Class 2', 'K', 'person', 4185856, 'person', '/naGmBR3zAx7u8htEvu4RML6ODi8.jpg'),
    ('k-best-new-actor', 6, 'k-best-new-actor:06', 'Pyo Ji-hoon', 'Teach You a Lesson', 'K', 'person', 1878886, 'person', '/rg2fuaF8yRmKBgyGWdpvEmtCBmU.jpg'),
    ('k-best-new-actress', 0, 'k-best-new-actress:00', 'Seol In-ah', 'Love in Disguise', 'K', 'person', 1761412, 'person', '/nfHLot4nBfqWQKwcXykeol4Owjb.jpg'),
    ('k-best-new-actress', 1, 'k-best-new-actress:01', 'Bang Hyo-rin', 'Aema', 'K', 'person', 3357934, 'person', '/yAhsRxan8krwEhIl2BqmGpXy5OT.jpg'),
    ('k-best-new-actress', 2, 'k-best-new-actress:02', 'Cynthia', 'Resident Playbook', 'K', 'person', 2896274, 'person', '/aKiKj3ol9Ay0e2VxF7TjkPtqbaC.jpg'),
    ('k-best-new-actress', 3, 'k-best-new-actress:03', 'Jeon So-young', 'Honour', 'K', 'person', 4903385, 'person', '/b66oPHkDcqdVaXgYR8yf291sfjU.jpg'),
    ('k-best-new-actress', 4, 'k-best-new-actress:04', 'Choi Ji-soo', 'Undercover Miss Hong', 'K', 'person', 2680554, 'person', '/voJfnGprlMOKjxFVJOVokULwmAr.jpg'),
    ('k-best-new-actress', 5, 'k-best-new-actress:05', 'Kim Min', 'Low Life', 'K', 'person', 3643841, 'person', '/yroLxyelxGjmw0c6igUCNekaEW0.jpg'),
    ('k-best-new-actress', 6, 'k-best-new-actress:06', 'Park Ji-hyun', 'You and Everything Else', 'K', 'person', 1988598, 'person', '/A3sGA6JjvkQbIvTjxhdukpIi8jC.jpg'),
    ('k-best-director', 0, 'k-best-director:00', 'Director of Agent Kim Reactivated', 'Agent Kim Reactivated', 'K', 'production', 125706, 'person', '/iyhP97U7gFwLcYwdW52mwj3Y4UR.jpg'),
    ('k-best-director', 1, 'k-best-director:01', 'Director of 100 Days of Deception', '100 Days of Deception', 'K', 'production', 1920791, 'person', '/6zbLpK1wRWySvpNx0KimiH1KNN6.jpg'),
    ('k-best-director', 2, 'k-best-director:02', 'Park Shin Woo', 'Our Unwritten Seoul', 'K', 'production', 2685737, 'person', '/HhpH2LnpaP6K9TSknqLtlBquhX.jpg'),
    ('k-best-director', 3, 'k-best-director:03', 'Director of We Are All Trying Here', 'We Are All Trying Here', 'K', 'production', 2406306, 'person', '/jg0EkyAS9RGPAa272TudECUpwIN.jpg'),
    ('k-best-director', 4, 'k-best-director:04', 'Director of Tantara', 'Tantara', 'K', 'production', 1803427, 'person', '/vumqxz41XZKv2OkkVJLe1wY6e3M.jpg'),
    ('k-best-director', 5, 'k-best-director:05', 'Director of Teach You a Lesson', 'Teach You a Lesson', 'K', 'production', 1856374, 'person', '/uOFfEaWRxrlWcefcmZP1tBv15Mh.jpg'),
    ('k-best-director', 6, 'k-best-director:06', 'Director of You and Everything Else', 'You and Everything Else', 'K', 'production', 2813795, 'person', '/yvAPr5GIKrkYP1SfS0DpkxsBQ1y.jpg'),
    ('k-best-screenplay', 0, 'k-best-screenplay:00', '100 Days of Deception', 'Best Screenplay', 'K', 'production', 293607, 'tv', '/b1g5Swp1QsRwrx0AoHUkZvdam1m.jpg'),
    ('k-best-screenplay', 1, 'k-best-screenplay:01', 'You and Everything Else', 'Best Screenplay', 'K', 'production', 224414, 'tv', '/bFHooGj9D87pMp7xQK8VhSAfUo8.jpg'),
    ('k-best-screenplay', 2, 'k-best-screenplay:02', 'We Are All Trying Here', 'Best Screenplay', 'K', 'production', 289424, 'tv', '/fLPtgjQ1zQHAyE2EgeWKu4gRsmx.jpg'),
    ('k-best-screenplay', 3, 'k-best-screenplay:03', 'Teach You a Lesson', 'Best Screenplay', 'K', 'production', 276161, 'tv', '/fMECSPrTmRClSViMsXFYmiYIcWP.jpg'),
    ('k-best-screenplay', 4, 'k-best-screenplay:04', 'Love in Disguise', 'Best Screenplay', 'K', 'production', 303745, 'tv', '/c9DEtqCDZBPL9i06WmbDrcndrBy.jpg'),
    ('k-best-screenplay', 5, 'k-best-screenplay:05', 'Our Unwritten Seoul', 'Best Screenplay', 'K', 'production', 261980, 'tv', '/4wnCkk4HmIzBuyyFGpcGxPKsyjI.jpg'),
    ('k-best-screenplay', 6, 'k-best-screenplay:06', 'The Dream Life of Mr. Kim', 'Best Screenplay', 'K', 'production', 275592, 'tv', '/bcaYFdxzsCnaNlVtHNhwiBubYXf.jpg'),
    ('k-best-technical-achievement', 0, 'k-best-technical-achievement:00', 'Agent Kim Reactivated', 'Action / Stunt', 'K', 'production', 296206, 'tv', '/mxa7YxVln3Rwnd2Va82PoclTznj.jpg'),
    ('k-best-technical-achievement', 1, 'k-best-technical-achievement:01', 'Tantara', 'Music / Art Direction', 'K', 'production', 256726, 'tv', '/63basY5kmrmqYRsgV2K6WToZdnl.jpg'),
    ('k-best-technical-achievement', 2, 'k-best-technical-achievement:02', '100 Days of Deception', 'Costume / Set Design', 'K', 'production', 293607, 'tv', '/b1g5Swp1QsRwrx0AoHUkZvdam1m.jpg'),
    ('k-best-technical-achievement', 3, 'k-best-technical-achievement:03', 'Doctor X: Mafia in White', 'Cinematography', 'K', 'production', 293610, 'tv', '/nDDVzQfv95PGwj9nV2fJvUrkcvU.jpg'),
    ('k-best-technical-achievement', 4, 'k-best-technical-achievement:04', 'The Second Signal', 'Editing / Sound', 'K', 'production', 345097, 'tv', '/e4ebqeorNO81sEpiEokix7Rnq7x.jpg'),
    ('k-best-technical-achievement', 5, 'k-best-technical-achievement:05', 'Low Life', 'VFX', 'K', 'production', 231462, 'tv', '/tbVdNCgVDlKx2lenrz0juDyNkX1.jpg'),
    ('k-best-technical-achievement', 6, 'k-best-technical-achievement:06', 'Made in Korea', 'Cinematography', 'K', 'production', 246473, 'tv', '/2yEXTvaCPUe9In5MZJBLFwiq0NL.jpg'),
    ('k-popularity-male', 0, 'k-popularity-male:00', 'So Ji-sub', 'Agent Kim Reactivated', 'K', 'person', 932821, 'person', '/bj8YIJd7kXnIoemM0GDqelon3kX.jpg'),
    ('k-popularity-male', 1, 'k-popularity-male:01', 'Gong Yoo', 'Tantara', 'K', 'person', 150903, 'person', '/ocGoFb6TrK3uWGXt4WnuibUG1vD.jpg'),
    ('k-popularity-male', 2, 'k-popularity-male:02', 'Byeon Woo-seok', 'Perfect Crown', 'K', 'person', 2117890, 'person', '/iACGQCFJZUMsy4ywEzNiPokXFB9.jpg'),
    ('k-popularity-male', 3, 'k-popularity-male:03', 'Kim Seon-ho', 'Can This Love Be Translated?', 'K', 'person', 1863349, 'person', '/alng9fwgzTN1roULyQPKEtKSmk3.jpg'),
    ('k-popularity-male', 4, 'k-popularity-male:04', 'Park Jin-young', '100 Days of Deception', 'K', 'person', 1473841, 'person', '/e2U4M1vkwvFjwj834ttERQva61E.jpg'),
    ('k-popularity-male', 5, 'k-popularity-male:05', 'Lee Jun-ho', 'Typhoon Family', 'K', 'person', 1320503, 'person', '/DJYwG0eWdCoxvqWhLsnJNKQlMR.jpg'),
    ('k-popularity-male', 6, 'k-popularity-male:06', 'Cha Eun-woo', 'The WONDERfools', 'K', 'person', 1613836, 'person', '/sWf7wAG4upRgIkWuDfNvUog1UHc.jpg'),
    ('k-popularity-female', 0, 'k-popularity-female:00', 'Kim You-jung', '100 Days of Deception', 'K', 'person', 140335, 'person', '/9MoDiFTclTYZcTRWjgAXzI1UL0z.jpg'),
    ('k-popularity-female', 1, 'k-popularity-female:01', 'IU', 'Perfect Crown', 'K', 'person', 1252318, 'person', '/uNhKOO9lIAFXF11LM6gjCrX2CJz.jpg'),
    ('k-popularity-female', 2, 'k-popularity-female:02', 'Song Hye-kyo', 'Tantara', 'K', 'person', 74421, 'person', '/tlAX3f82Mf5h0rznpVBVK7nD2om.jpg'),
    ('k-popularity-female', 3, 'k-popularity-female:03', 'Seol In-ah', 'Love in Disguise', 'K', 'person', 1761412, 'person', '/nfHLot4nBfqWQKwcXykeol4Owjb.jpg'),
    ('k-popularity-female', 4, 'k-popularity-female:04', 'Park Bo-young', 'Our Unwritten Seoul', 'K', 'person', 83036, 'person', '/oMJyJZOpRzQ83MSL4G3fUjbhLWx.jpg'),
    ('k-popularity-female', 5, 'k-popularity-female:05', 'Kim Go-eun', 'You and Everything Else', 'K', 'person', 1067849, 'person', '/p7wuD6eX0YcZ5LXWhx0XjvEYZKz.jpg'),
    ('k-popularity-female', 6, 'k-popularity-female:06', 'Park Shin-hye', 'Undercover Miss Hong', 'K', 'person', 1156197, 'person', '/5wyerOQUW0Ej7Xs8eqfwdoJgV7E.jpg'),
    ('k-hidden-gem', 0, 'k-hidden-gem:00', 'The Scarecrow', 'Hidden Gem · 2026', 'K', 'title', 292121, 'tv', '/4buHiyaXkkzIdFDu66GOhvXEqbK.jpg'),
    ('k-hidden-gem', 1, 'k-hidden-gem:01', 'Reborn Rookie', 'Hidden Gem · 2026', 'K', 'title', 299365, 'tv', '/kPHv37XVpyWCsae3gtHujw1wPyW.jpg'),
    ('k-hidden-gem', 2, 'k-hidden-gem:02', 'The Ordinary Jackpot', 'Hidden Gem · 2026', 'K', 'title', 294636, 'tv', '/3jLoiPorNssIfLlEuw8Om7ujca6.jpg'),
    ('k-hidden-gem', 3, 'k-hidden-gem:03', 'In Your Radiant Season', 'Hidden Gem · 2026', 'K', 'title', 233833, 'tv', '/35UAIEtQQsjVl38GVPvbqc00pcJ.jpg'),
    ('k-hidden-gem', 4, 'k-hidden-gem:04', 'The Legend of Kitchen Soldier', 'Hidden Gem · 2026', 'K', 'title', 295509, 'tv', '/nmYgPJiZebWUtL6D72D0Qp9ce0H.jpg'),
    ('k-hidden-gem', 5, 'k-hidden-gem:05', 'Gold Land', 'Hidden Gem · 2026', 'K', 'title', 278113, 'tv', '/qhbwTTeSnIGctR4CEmHc9RQBwtT.jpg'),
    ('k-hidden-gem', 6, 'k-hidden-gem:06', 'Fifties Professional', 'Hidden Gem · 2026', 'K', 'title', 297712, 'tv', '/lPG0WrpcKKl3QegDBvYf0vW9mbl.jpg'),
    ('k-movie-awards', 0, 'k-movie-awards:00', 'The King''s Warden', '2026 Korean Film', 'K', 'title', 1321179, 'movie', '/3CnVA1jAA64Q3qNVAW8DekCu19b.jpg'),
    ('k-movie-awards', 1, 'k-movie-awards:01', 'Hope', '2026 Korean Film', 'K', 'title', 1058424, 'movie', '/6VY1ZKgpsc8CfGsQcCGiYEgHdH0.jpg'),
    ('k-movie-awards', 2, 'k-movie-awards:02', 'Possible Love', '2026 Korean Film', 'K', 'title', 1483525, 'movie', '/dLz9yHeLw4x4sD0WTSNi7HuK2ke.jpg'),
    ('k-movie-awards', 3, 'k-movie-awards:03', 'Colony', '2026 Korean Film', 'K', 'title', 1375646, 'movie', '/enz3WLx5QU1FUyhXZld04QWIc6N.jpg'),
    ('k-movie-awards', 4, 'k-movie-awards:04', 'Salmokji: Whispering Water', '2026 Korean Film', 'K', 'title', 1461254, 'movie', '/bOl0rJ86WWxVYlQlGttHhHuYiPQ.jpg'),
    ('k-movie-awards', 5, 'k-movie-awards:05', 'Once We Were Us', '2026 Korean Film', 'K', 'title', 1264805, 'movie', '/ivBI8FRQPIKzoZAryZK93xriOT.jpg'),
    ('k-movie-awards', 6, 'k-movie-awards:06', 'Humint', '2026 Korean Film', 'K', 'title', 1268127, 'movie', '/82bX2GK4PhaJQtfkTnfmd2P7erG.jpg'),
    ('k-movie-awards', 7, 'k-movie-awards:07', 'The Assassin(s)', '2026 Korean Film', 'K', 'title', 1418428, 'movie', '/vxLkqJHsFmrnOg78KoTvwxXDTKo.jpg'),
    ('k-movie-awards', 8, 'k-movie-awards:08', 'Project Y', '2026 Korean Film', 'K', 'title', 1401542, 'movie', '/5KbWvXsXqwA1UDDtdodAt4wEi2c.jpg'),
    ('k-movie-awards', 9, 'k-movie-awards:09', 'Tazza: The Song of Beelzebub', '2026 Korean Film', 'K', 'title', 1394740, 'movie', '/nmVCk33Heit7ePc2tqJijyy444f.jpg'),
    ('c-grand-prize', 0, 'c-grand-prize:00', 'Swords into Plowshares', '2026 C-Drama', 'C', 'title', 279446, 'tv', '/eXxUEedwMQVQ2XimUK1MyBtDyla.jpg'),
    ('c-grand-prize', 1, 'c-grand-prize:01', 'Silent Honor', '2026 C-Drama', 'C', 'title', 281538, 'tv', '/m8zXBh8xtG2E5welZKEHXpvpG4n.jpg'),
    ('c-grand-prize', 2, 'c-grand-prize:02', 'Born to Be Alive', '2026 C-Drama', 'C', 'title', 282558, 'tv', '/8WMTHOMwSd6LZIAto8DXSmGLOvF.jpg'),
    ('c-grand-prize', 3, 'c-grand-prize:03', 'Pursuit of Jade', '2026 C-Drama', 'C', 'title', 279388, 'tv', '/g2CSCJuWm7IcpuRjxySQvZcJYnp.jpg'),
    ('c-grand-prize', 4, 'c-grand-prize:04', 'This Thriving Land', '2026 C-Drama', 'C', 'title', 272485, 'tv', '/svQ4AsJLwFxlNw9hRWo8Bi2UvJG.jpg'),
    ('c-grand-prize', 5, 'c-grand-prize:05', 'Against the Current', '2026 C-Drama', 'C', 'title', 282326, 'tv', '/euBlF64efQmsl2y54LeNmLQPNob.jpg'),
    ('c-grand-prize', 6, 'c-grand-prize:06', 'Where the Mask Ends', '2026 C-Drama', 'C', 'title', 300146, 'tv', '/lneFeeibBiJu7NpPlD3XUUb1pgI.jpg'),
    ('c-best-tv-series', 0, 'c-best-tv-series:00', 'Born to Be Alive', '2026 C-Drama', 'C', 'title', 282558, 'tv', '/8WMTHOMwSd6LZIAto8DXSmGLOvF.jpg'),
    ('c-best-tv-series', 1, 'c-best-tv-series:01', 'Swords into Plowshares', '2026 C-Drama', 'C', 'title', 279446, 'tv', '/eXxUEedwMQVQ2XimUK1MyBtDyla.jpg'),
    ('c-best-tv-series', 2, 'c-best-tv-series:02', 'Silent Honor', '2026 C-Drama', 'C', 'title', 281538, 'tv', '/m8zXBh8xtG2E5welZKEHXpvpG4n.jpg'),
    ('c-best-tv-series', 3, 'c-best-tv-series:03', 'This Thriving Land', '2026 C-Drama', 'C', 'title', 272485, 'tv', '/svQ4AsJLwFxlNw9hRWo8Bi2UvJG.jpg'),
    ('c-best-tv-series', 4, 'c-best-tv-series:04', 'Pursuit of Jade', '2026 C-Drama', 'C', 'title', 279388, 'tv', '/g2CSCJuWm7IcpuRjxySQvZcJYnp.jpg'),
    ('c-best-tv-series', 5, 'c-best-tv-series:05', 'Against the Current', '2026 C-Drama', 'C', 'title', 282326, 'tv', '/euBlF64efQmsl2y54LeNmLQPNob.jpg'),
    ('c-best-tv-series', 6, 'c-best-tv-series:06', 'The Early Spring', '2026 C-Drama', 'C', 'title', 299952, 'tv', '/lGFngmJWMO4HTPcI0sUGKBAFqMe.jpg'),
    ('c-best-actor', 0, 'c-best-actor:00', 'Yu Hewei', 'Silent Honor', 'C', 'person', 1344903, 'person', '/rtHbXVr0NUWYkV1vqCCdhgyyNXG.jpg'),
    ('c-best-actor', 1, 'c-best-actor:01', 'Bai Yu', 'Swords into Plowshares', 'C', 'person', 1698814, 'person', '/9CWqaJKh4IlJZ60SwqkOMXNAroL.jpg'),
    ('c-best-actor', 2, 'c-best-actor:02', 'Hu Ge', 'Born to Be Alive', 'C', 'person', 1106514, 'person', '/4JJTsyrM9lc25oxKviuOWC84PyP.jpg'),
    ('c-best-actor', 3, 'c-best-actor:03', 'Zhang Linghe', 'Pursuit of Jade', 'C', 'person', 3091887, 'person', '/aLJgImwImy1lfOCZTOBkh4T0xt5.jpg'),
    ('c-best-actor', 4, 'c-best-actor:04', 'Jing Boran', 'The Early Spring', 'C', 'person', 1094210, 'person', '/vsXA4vbmlYDUmAAUuLBYQUUcMcF.jpg'),
    ('c-best-actor', 5, 'c-best-actor:05', 'Chen Xingxu', 'Love Between Lines', 'C', 'person', 2243681, 'person', '/coASvXYBdg4xTrW7W46ZQmfkwxk.jpg'),
    ('c-best-actor', 6, 'c-best-actor:06', 'Chen Feiyu', 'Love Story in the 1970s', 'C', 'person', 2165598, 'person', '/1sLStiZfOOi2Yo3ACjy4q24s7nz.jpg'),
    ('c-best-actress', 0, 'c-best-actress:00', 'Yang Zi', 'Born to Be Alive', 'C', 'person', 1696482, 'person', '/rix91XOQ3xiNSLoWHXFnuklRxgi.jpg'),
    ('c-best-actress', 1, 'c-best-actress:01', 'Song Jia', 'Fifty Years Old', 'C', 'person', 96614, 'person', '/hCQK1SXOEwzMvEzBhQM8J9rvuhc.jpg'),
    ('c-best-actress', 2, 'c-best-actress:02', 'Tian Xiwei', 'Pursuit of Jade', 'C', 'person', 2430198, 'person', '/8k0wgguw0sYfZjG6hw7ntQnYrOn.jpg'),
    ('c-best-actress', 3, 'c-best-actress:03', 'Tian Xiwei', 'Where the Mask Ends', 'C', 'person', 2430198, 'person', '/8k0wgguw0sYfZjG6hw7ntQnYrOn.jpg'),
    ('c-best-actress', 4, 'c-best-actress:04', 'Tan Songyun', 'Against the Current', 'C', 'person', 1614218, 'person', '/zn5f0GMBFHFo9DepX6ieokszRsv.jpg'),
    ('c-best-actress', 5, 'c-best-actress:05', 'Sun Qian', 'The Early Spring', 'C', 'person', 2084573, 'person', '/3W570R5S7hcjKb1gLLRMVc7liJH.jpg'),
    ('c-best-actress', 6, 'c-best-actress:06', 'Sun Qian', 'Love Story in the 1970s', 'C', 'person', 2084573, 'person', '/3W570R5S7hcjKb1gLLRMVc7liJH.jpg'),
    ('c-best-supporting-actor', 0, 'c-best-supporting-actor:00', 'Dong Yong', 'Swords into Plowshares', 'C', 'person', 52899, 'person', '/f5iYGoPA3wZ2APo6nwvGLWAAtqG.jpg'),
    ('c-best-supporting-actor', 1, 'c-best-supporting-actor:01', 'Zhu Yawen', 'Swords into Plowshares', 'C', 'person', 1376105, 'person', '/ihNzfo88inSx0TFzOgEyIiszXTD.jpg'),
    ('c-best-supporting-actor', 2, 'c-best-supporting-actor:02', 'Supporting Actor', 'Silent Honor', 'C', 'person', 281538, 'tv', '/m8zXBh8xtG2E5welZKEHXpvpG4n.jpg'),
    ('c-best-supporting-actor', 3, 'c-best-supporting-actor:03', 'Supporting Actor', 'Born to Be Alive', 'C', 'person', 282558, 'tv', '/8WMTHOMwSd6LZIAto8DXSmGLOvF.jpg'),
    ('c-best-supporting-actor', 4, 'c-best-supporting-actor:04', 'Supporting Actor', 'This Thriving Land', 'C', 'person', 272485, 'tv', '/svQ4AsJLwFxlNw9hRWo8Bi2UvJG.jpg'),
    ('c-best-supporting-actor', 5, 'c-best-supporting-actor:05', 'Supporting Actor', 'Pursuit of Jade', 'C', 'person', 279388, 'tv', '/g2CSCJuWm7IcpuRjxySQvZcJYnp.jpg'),
    ('c-best-supporting-actor', 6, 'c-best-supporting-actor:06', 'Supporting Actor', 'Against the Current', 'C', 'person', 282326, 'tv', '/euBlF64efQmsl2y54LeNmLQPNob.jpg'),
    ('c-best-supporting-actress', 0, 'c-best-supporting-actress:00', 'Chi Peng', 'This Thriving Land', 'C', 'person', 148093, 'person', '/jfHwSFSLCNAeCKGAUnCAawkP412.jpg'),
    ('c-best-supporting-actress', 1, 'c-best-supporting-actress:01', 'Mei Ting', 'Born to Be Alive', 'C', 'person', 131343, 'person', '/90RGl03U4aRAHmpUuDMsal3NzSi.jpg'),
    ('c-best-supporting-actress', 2, 'c-best-supporting-actress:02', 'Supporting Actress', 'Swords into Plowshares', 'C', 'person', 279446, 'tv', '/eXxUEedwMQVQ2XimUK1MyBtDyla.jpg'),
    ('c-best-supporting-actress', 3, 'c-best-supporting-actress:03', 'Supporting Actress', 'Silent Honor', 'C', 'person', 281538, 'tv', '/m8zXBh8xtG2E5welZKEHXpvpG4n.jpg'),
    ('c-best-supporting-actress', 4, 'c-best-supporting-actress:04', 'Supporting Actress', 'Pursuit of Jade', 'C', 'person', 279388, 'tv', '/g2CSCJuWm7IcpuRjxySQvZcJYnp.jpg'),
    ('c-best-supporting-actress', 5, 'c-best-supporting-actress:05', 'Supporting Actress', 'Against the Current', 'C', 'person', 282326, 'tv', '/euBlF64efQmsl2y54LeNmLQPNob.jpg'),
    ('c-best-supporting-actress', 6, 'c-best-supporting-actress:06', 'Supporting Actress', 'Where the Mask Ends', 'C', 'person', 300146, 'tv', '/lneFeeibBiJu7NpPlD3XUUb1pgI.jpg'),
    ('c-best-director', 0, 'c-best-director:00', 'Li Xue', 'Born to Be Alive', 'C', 'production', 1805546, 'person', '/i6RfpcyQD47BsxuW04xfmqKZRVM.jpg'),
    ('c-best-director', 1, 'c-best-director:01', 'Director', 'Swords into Plowshares', 'C', 'production', 1855783, 'person', '/gkUD5ttKWZhfJPfea0WIOlHmwQD.jpg'),
    ('c-best-director', 2, 'c-best-director:02', 'Director', 'Silent Honor', 'C', 'production', 281538, 'tv', '/m8zXBh8xtG2E5welZKEHXpvpG4n.jpg'),
    ('c-best-director', 3, 'c-best-director:03', 'Director', 'Pursuit of Jade', 'C', 'production', 2234681, 'person', '/yBZMu2fUYNvLR1OX12JCUJqPoxw.jpg'),
    ('c-best-director', 4, 'c-best-director:04', 'Director', 'This Thriving Land', 'C', 'production', 2272429, 'person', '/tef1fuvyVGuqIRkFlLgmEgalZSU.jpg'),
    ('c-best-director', 5, 'c-best-director:05', 'Director', 'Against the Current', 'C', 'production', 4394301, 'person', '/5ry36AmN53kZzDiyQflvS8iLNYf.jpg'),
    ('c-best-director', 6, 'c-best-director:06', 'Director', 'The Early Spring', 'C', 'production', 299952, 'tv', '/lGFngmJWMO4HTPcI0sUGKBAFqMe.jpg'),
    ('c-best-screenplay-original', 0, 'c-best-screenplay-original:00', 'Dong Zhe', 'Swords into Plowshares', 'C', 'production', 1553652, 'person', '/58NDpeNIEAygjZeYj3zc8he2Zsr.jpg'),
    ('c-best-screenplay-original', 1, 'c-best-screenplay-original:01', 'Born to Be Alive', 'Original Screenplay', 'C', 'production', 282558, 'tv', '/8WMTHOMwSd6LZIAto8DXSmGLOvF.jpg'),
    ('c-best-screenplay-original', 2, 'c-best-screenplay-original:02', 'Silent Honor', 'Original Screenplay', 'C', 'production', 281538, 'tv', '/m8zXBh8xtG2E5welZKEHXpvpG4n.jpg'),
    ('c-best-screenplay-original', 3, 'c-best-screenplay-original:03', 'Pursuit of Jade', 'Original Screenplay', 'C', 'production', 279388, 'tv', '/g2CSCJuWm7IcpuRjxySQvZcJYnp.jpg'),
    ('c-best-screenplay-original', 4, 'c-best-screenplay-original:04', 'Against the Current', 'Original Screenplay', 'C', 'production', 282326, 'tv', '/euBlF64efQmsl2y54LeNmLQPNob.jpg'),
    ('c-best-screenplay-original', 5, 'c-best-screenplay-original:05', 'Love Between Lines', 'Original Screenplay', 'C', 'production', 279136, 'tv', '/3jlaQYWWZgmLQMIsQ7uZid99Mlo.jpg'),
    ('c-best-screenplay-original', 6, 'c-best-screenplay-original:06', 'The Early Spring', 'Original Screenplay', 'C', 'production', 299952, 'tv', '/lGFngmJWMO4HTPcI0sUGKBAFqMe.jpg'),
    ('c-best-screenplay-adapted', 0, 'c-best-screenplay-adapted:00', 'Wang He', 'This Thriving Land', 'C', 'production', 272485, 'tv', '/svQ4AsJLwFxlNw9hRWo8Bi2UvJG.jpg'),
    ('c-best-screenplay-adapted', 1, 'c-best-screenplay-adapted:01', 'Where the Mask Ends', 'Adapted Screenplay', 'C', 'production', 300146, 'tv', '/lneFeeibBiJu7NpPlD3XUUb1pgI.jpg'),
    ('c-best-screenplay-adapted', 2, 'c-best-screenplay-adapted:02', 'Love Story in the 1970s', 'Adapted Screenplay', 'C', 'production', 287760, 'tv', '/oHJEOqCThfhyLthWV9NldZketwU.jpg'),
    ('c-best-screenplay-adapted', 3, 'c-best-screenplay-adapted:03', 'How Dare You!?', 'Adapted Screenplay', 'C', 'production', 280632, 'tv', '/fZdsMwqzOPu6UroxZD78yA1zqKR.jpg'),
    ('c-best-screenplay-adapted', 4, 'c-best-screenplay-adapted:04', 'Low IQ Crime', 'Adapted Screenplay', 'C', 'production', 272432, 'tv', '/3t7xGceBAsSzWMuDdUpa6xS0x7p.jpg'),
    ('c-best-screenplay-adapted', 5, 'c-best-screenplay-adapted:05', 'Veil of Shadows', 'Adapted Screenplay', 'C', 'production', 278275, 'tv', '/y5d81ViUlIBXxeEKsDAayxvEdAv.jpg'),
    ('c-best-screenplay-adapted', 6, 'c-best-screenplay-adapted:06', 'No Pain No Gain', 'Adapted Screenplay', 'C', 'production', 278882, 'tv', '/1oSfM5DhWYCeD7giWWJhPyr9k86.jpg'),
    ('c-best-cinematography', 0, 'c-best-cinematography:00', 'Anti-Drug Storm / The Narcotic Operation', 'Cinematography', 'C', 'production', 292575, 'tv', '/rYUslUWtcetgFbGUamGTiGsbmZ0.jpg'),
    ('c-best-cinematography', 1, 'c-best-cinematography:01', 'Swords into Plowshares', 'Cinematography', 'C', 'production', 279446, 'tv', '/eXxUEedwMQVQ2XimUK1MyBtDyla.jpg'),
    ('c-best-cinematography', 2, 'c-best-cinematography:02', 'Born to Be Alive', 'Cinematography', 'C', 'production', 282558, 'tv', '/8WMTHOMwSd6LZIAto8DXSmGLOvF.jpg'),
    ('c-best-cinematography', 3, 'c-best-cinematography:03', 'Pursuit of Jade', 'Cinematography', 'C', 'production', 279388, 'tv', '/g2CSCJuWm7IcpuRjxySQvZcJYnp.jpg'),
    ('c-best-cinematography', 4, 'c-best-cinematography:04', 'Against the Current', 'Cinematography', 'C', 'production', 282326, 'tv', '/euBlF64efQmsl2y54LeNmLQPNob.jpg'),
    ('c-best-cinematography', 5, 'c-best-cinematography:05', 'Veil of Shadows', 'Cinematography', 'C', 'production', 278275, 'tv', '/y5d81ViUlIBXxeEKsDAayxvEdAv.jpg'),
    ('c-best-cinematography', 6, 'c-best-cinematography:06', 'Where the Mask Ends', 'Cinematography', 'C', 'production', 300146, 'tv', '/lneFeeibBiJu7NpPlD3XUUb1pgI.jpg'),
    ('c-best-art-direction', 0, 'c-best-art-direction:00', 'A Love Never Lost', 'Art Direction', 'C', 'production', 206219, 'tv', '/tQxyDvhFbCzrfi2y2eQutd255yj.jpg'),
    ('c-best-art-direction', 1, 'c-best-art-direction:01', 'Swords into Plowshares', 'Art Direction', 'C', 'production', 279446, 'tv', '/eXxUEedwMQVQ2XimUK1MyBtDyla.jpg'),
    ('c-best-art-direction', 2, 'c-best-art-direction:02', 'Pursuit of Jade', 'Art Direction', 'C', 'production', 279388, 'tv', '/g2CSCJuWm7IcpuRjxySQvZcJYnp.jpg'),
    ('c-best-art-direction', 3, 'c-best-art-direction:03', 'Born to Be Alive', 'Art Direction', 'C', 'production', 282558, 'tv', '/8WMTHOMwSd6LZIAto8DXSmGLOvF.jpg'),
    ('c-best-art-direction', 4, 'c-best-art-direction:04', 'Against the Current', 'Art Direction', 'C', 'production', 282326, 'tv', '/euBlF64efQmsl2y54LeNmLQPNob.jpg'),
    ('c-best-art-direction', 5, 'c-best-art-direction:05', 'Where the Mask Ends', 'Art Direction', 'C', 'production', 300146, 'tv', '/lneFeeibBiJu7NpPlD3XUUb1pgI.jpg'),
    ('c-best-art-direction', 6, 'c-best-art-direction:06', 'How Dare You!?', 'Art Direction', 'C', 'production', 280632, 'tv', '/fZdsMwqzOPu6UroxZD78yA1zqKR.jpg'),
    ('c-popularity-male', 0, 'c-popularity-male:00', 'Zhang Linghe', 'Pursuit of Jade', 'C', 'person', 3091887, 'person', '/aLJgImwImy1lfOCZTOBkh4T0xt5.jpg'),
    ('c-popularity-male', 1, 'c-popularity-male:01', 'Bai Yu', 'Swords into Plowshares', 'C', 'person', 1698814, 'person', '/9CWqaJKh4IlJZ60SwqkOMXNAroL.jpg'),
    ('c-popularity-male', 2, 'c-popularity-male:02', 'Yu Hewei', 'Silent Honor', 'C', 'person', 1344903, 'person', '/rtHbXVr0NUWYkV1vqCCdhgyyNXG.jpg'),
    ('c-popularity-male', 3, 'c-popularity-male:03', 'Hu Ge', 'Born to Be Alive', 'C', 'person', 1106514, 'person', '/4JJTsyrM9lc25oxKviuOWC84PyP.jpg'),
    ('c-popularity-male', 4, 'c-popularity-male:04', 'Jing Boran', 'The Early Spring', 'C', 'person', 1094210, 'person', '/vsXA4vbmlYDUmAAUuLBYQUUcMcF.jpg'),
    ('c-popularity-male', 5, 'c-popularity-male:05', 'Chen Xingxu', 'Love Between Lines', 'C', 'person', 2243681, 'person', '/coASvXYBdg4xTrW7W46ZQmfkwxk.jpg'),
    ('c-popularity-male', 6, 'c-popularity-male:06', 'Cheng Lei', 'How Dare You!?', 'C', 'person', 3093089, 'person', '/lPCcaPjZkd1LVzIf9ZYRB82u9Z0.jpg'),
    ('c-popularity-female', 0, 'c-popularity-female:00', 'Tian Xiwei', 'Pursuit of Jade · Where the Mask Ends · Low IQ Crime', 'C', 'person', 2430198, 'person', '/8k0wgguw0sYfZjG6hw7ntQnYrOn.jpg'),
    ('c-popularity-female', 1, 'c-popularity-female:01', 'Yang Zi', 'Born to Be Alive', 'C', 'person', 1696482, 'person', '/rix91XOQ3xiNSLoWHXFnuklRxgi.jpg'),
    ('c-popularity-female', 2, 'c-popularity-female:02', 'Song Jia', 'Fifty Years Old', 'C', 'person', 96614, 'person', '/hCQK1SXOEwzMvEzBhQM8J9rvuhc.jpg'),
    ('c-popularity-female', 3, 'c-popularity-female:03', 'Tan Songyun', 'Against the Current', 'C', 'person', 1614218, 'person', '/zn5f0GMBFHFo9DepX6ieokszRsv.jpg'),
    ('c-popularity-female', 4, 'c-popularity-female:04', 'Sun Qian', 'The Early Spring · Love Story in the 1970s', 'C', 'person', 2084573, 'person', '/3W570R5S7hcjKb1gLLRMVc7liJH.jpg'),
    ('c-popularity-female', 5, 'c-popularity-female:05', 'Lu Yuxiao', 'Love Between Lines', 'C', 'person', 3503861, 'person', '/eBJiOAiqCpWBaLv2PzbcgTNGnVq.jpg'),
    ('c-popularity-female', 6, 'c-popularity-female:06', 'Wang Churan', 'How Dare You!?', 'C', 'person', 2271369, 'person', '/trE6PMD0vgcuvEMog7gRpnWr8TQ.jpg'),
    ('c-hidden-gem', 0, 'c-hidden-gem:00', 'Low IQ Crime', 'Hidden Gem · 2026', 'C', 'title', 272432, 'tv', '/3t7xGceBAsSzWMuDdUpa6xS0x7p.jpg'),
    ('c-hidden-gem', 1, 'c-hidden-gem:01', 'No Pain No Gain', 'Hidden Gem · 2026', 'C', 'title', 278882, 'tv', '/1oSfM5DhWYCeD7giWWJhPyr9k86.jpg'),
    ('c-hidden-gem', 2, 'c-hidden-gem:02', 'Silent Tides', 'Hidden Gem · 2026', 'C', 'title', 286126, 'tv', '/wcxKUos6s1xwgR1c66wAbdfA5BC.jpg'),
    ('c-hidden-gem', 3, 'c-hidden-gem:03', 'A Small Town Remedy', 'Hidden Gem · 2026', 'C', 'title', 285625, 'tv', '/yXlDXC1dPDoVAGWOk0Pb25zggqE.jpg'),
    ('c-hidden-gem', 4, 'c-hidden-gem:04', 'Full Steam Ahead', 'Hidden Gem · 2026', 'C', 'title', 251994, 'tv', '/ksMA63vzx7VJf6al60XrsGgDIOI.jpg'),
    ('c-hidden-gem', 5, 'c-hidden-gem:05', 'Love Between Lines', 'Hidden Gem · 2026', 'C', 'title', 279136, 'tv', '/3jlaQYWWZgmLQMIsQ7uZid99Mlo.jpg'),
    ('c-hidden-gem', 6, 'c-hidden-gem:06', 'Veil of Shadows', 'Hidden Gem · 2026', 'C', 'title', 278275, 'tv', '/y5d81ViUlIBXxeEKsDAayxvEdAv.jpg'),
    ('c-best-film', 0, 'c-best-film:00', 'Pegasus 3', '2026 Chinese Film', 'C', 'title', 1462229, 'movie', '/7lA564Na4uofXpfqRUnVQdSa2bg.jpg'),
    ('c-best-film', 1, 'c-best-film:01', 'Once Upon a Time in the Middle East', '2026 Chinese Film', 'C', 'title', 1391021, 'movie', '/uS5RSCYHw9DJFZ0mMLJaPnuKNjA.jpg'),
    ('c-best-film', 2, 'c-best-film:02', 'Kung Fu Soccer', '2026 Chinese Film', 'C', 'title', 1491920, 'movie', '/6QgJQrClh9ej357yzLWgCxrjAmJ.jpg'),
    ('c-best-film', 3, 'c-best-film:03', 'All Wishes Come True!', '2026 Chinese Film', 'C', 'title', 1633056, 'movie', '/wJ9FLxq3Q6D4ve8TUepYsr0PL3p.jpg'),
    ('c-best-film', 4, 'c-best-film:04', 'Dear You', '2026 Chinese Film', 'C', 'title', 1671548, 'movie', '/rjmhzdVS3Ia535pFawju857e2Na.jpg'),
    ('c-best-film', 5, 'c-best-film:05', 'Blades of the Guardians', '2026 Chinese Film', 'C', 'title', 1305781, 'movie', '/AbunjMKX4P1sDNlKfhYrWkIoRD9.jpg'),
    ('c-best-film', 6, 'c-best-film:06', 'Scare Out', '2026 Chinese Film', 'C', 'title', 1447971, 'movie', '/egsAHuXOji708Wp7qx8Nm2aGyOw.jpg'),
    ('c-best-film', 7, 'c-best-film:07', 'Boonie Bears: The Hidden Protector', '2026 Chinese Film', 'C', 'title', 1607088, 'movie', '/n5NCHODZocVB3uZuK5CQS14tnBa.jpg'),
    ('c-best-film', 8, 'c-best-film:08', 'Traces of Justice', '2026 Chinese Film', 'C', 'title', 1439171, 'movie', '/u0uZxCR0hs7PFVFuvRmOjpxEK0S.jpg'),
    ('c-best-film', 9, 'c-best-film:09', 'V', '2026 Chinese Film', 'C', 'title', 1567937, 'movie', '/gT72HFCF4PBjMbNeqWpWToMkcAn.jpg'),
    ('c-best-actor-movie', 0, 'c-best-actor-movie:00', 'Shen Teng', 'Pegasus 3', 'C', 'person', 1519026, 'person', '/h9l1fHqty8EdCqDWNWjO5tp48xZ.jpg'),
    ('c-best-actor-movie', 1, 'c-best-actor-movie:01', 'Lead Actor', 'Once Upon a Time in the Middle East', 'C', 'person', 1391021, 'movie', '/uS5RSCYHw9DJFZ0mMLJaPnuKNjA.jpg'),
    ('c-best-actor-movie', 2, 'c-best-actor-movie:02', 'Stephen Chow Team', 'Kung Fu Soccer', 'C', 'person', 57607, 'person', '/vCCyAspvQDFmOB2SJj0X7Wr2gil.jpg'),
    ('c-best-actor-movie', 3, 'c-best-actor-movie:03', 'Lead Actor', 'Dear You', 'C', 'person', 1671548, 'movie', '/rjmhzdVS3Ia535pFawju857e2Na.jpg'),
    ('c-best-actor-movie', 4, 'c-best-actor-movie:04', 'Lead Actor', 'Blades of the Guardians', 'C', 'person', 1305781, 'movie', '/AbunjMKX4P1sDNlKfhYrWkIoRD9.jpg'),
    ('c-best-actor-movie', 5, 'c-best-actor-movie:05', 'Lead Actor', 'Scare Out', 'C', 'person', 1447971, 'movie', '/egsAHuXOji708Wp7qx8Nm2aGyOw.jpg'),
    ('c-best-actor-movie', 6, 'c-best-actor-movie:06', 'Lead Actor', 'Traces of Justice', 'C', 'person', 1439171, 'movie', '/u0uZxCR0hs7PFVFuvRmOjpxEK0S.jpg'),
    ('c-best-actor-movie', 7, 'c-best-actor-movie:07', 'Lead Actor', 'V', 'C', 'person', 1567937, 'movie', '/gT72HFCF4PBjMbNeqWpWToMkcAn.jpg'),
    ('c-best-actor-movie', 8, 'c-best-actor-movie:08', 'Lead Actor', 'All Wishes Come True!', 'C', 'person', 1633056, 'movie', '/wJ9FLxq3Q6D4ve8TUepYsr0PL3p.jpg'),
    ('c-best-actor-movie', 9, 'c-best-actor-movie:09', 'Lead Actor', 'Vanishing Point', 'C', 'person', 1658653, 'movie', '/v1mXfFXyAQRedKHIg1ji9gGKmSt.jpg'),
    ('c-best-actress-movie', 0, 'c-best-actress-movie:00', 'Lead Actress', 'Dear You', 'C', 'person', 1671548, 'movie', '/rjmhzdVS3Ia535pFawju857e2Na.jpg'),
    ('c-best-actress-movie', 1, 'c-best-actress-movie:01', 'Lead Actress', 'Pegasus 3', 'C', 'person', 1462229, 'movie', '/7lA564Na4uofXpfqRUnVQdSa2bg.jpg'),
    ('c-best-actress-movie', 2, 'c-best-actress-movie:02', 'Lead Actress', 'Once Upon a Time in the Middle East', 'C', 'person', 1391021, 'movie', '/uS5RSCYHw9DJFZ0mMLJaPnuKNjA.jpg'),
    ('c-best-actress-movie', 3, 'c-best-actress-movie:03', 'Lead Actress', 'Kung Fu Soccer', 'C', 'person', 1491920, 'movie', '/6QgJQrClh9ej357yzLWgCxrjAmJ.jpg'),
    ('c-best-actress-movie', 4, 'c-best-actress-movie:04', 'Lead Actress', 'All Wishes Come True!', 'C', 'person', 1633056, 'movie', '/wJ9FLxq3Q6D4ve8TUepYsr0PL3p.jpg'),
    ('c-best-actress-movie', 5, 'c-best-actress-movie:05', 'Lead Actress', 'Blades of the Guardians', 'C', 'person', 1305781, 'movie', '/AbunjMKX4P1sDNlKfhYrWkIoRD9.jpg'),
    ('c-best-actress-movie', 6, 'c-best-actress-movie:06', 'Lead Actress', 'Scare Out', 'C', 'person', 1447971, 'movie', '/egsAHuXOji708Wp7qx8Nm2aGyOw.jpg'),
    ('c-best-actress-movie', 7, 'c-best-actress-movie:07', 'Lead Actress', 'Traces of Justice', 'C', 'person', 1439171, 'movie', '/u0uZxCR0hs7PFVFuvRmOjpxEK0S.jpg'),
    ('c-best-actress-movie', 8, 'c-best-actress-movie:08', 'Lead Actress', 'V', 'C', 'person', 1567937, 'movie', '/gT72HFCF4PBjMbNeqWpWToMkcAn.jpg'),
    ('c-best-actress-movie', 9, 'c-best-actress-movie:09', 'Lead Actress', 'Vanishing Point', 'C', 'person', 1658653, 'movie', '/v1mXfFXyAQRedKHIg1ji9gGKmSt.jpg'),
    ('c-best-director-movie', 0, 'c-best-director-movie:00', 'Han Han', 'Pegasus 3', 'C', 'production', 1326036, 'person', '/uAYoUdcgLedCQASTsQ34joMeD9y.jpg'),
    ('c-best-director-movie', 1, 'c-best-director-movie:01', 'Wen Muye', 'Once Upon a Time in the Middle East', 'C', 'production', 1958907, 'person', '/8iot35qIoFNZYwmCiQ0FZV178Zi.jpg'),
    ('c-best-director-movie', 2, 'c-best-director-movie:02', 'Stephen Chow', 'Kung Fu Soccer', 'C', 'production', 57607, 'person', '/vCCyAspvQDFmOB2SJj0X7Wr2gil.jpg'),
    ('c-best-director-movie', 3, 'c-best-director-movie:03', 'Director', 'Dear You', 'C', 'production', 2174298, 'person', '/tJBdzKO8aTKtyYsmtZFX1t0dnPK.jpg'),
    ('c-best-director-movie', 4, 'c-best-director-movie:04', 'Yuen Woo-ping', 'Blades of the Guardians', 'C', 'production', 18899, 'person', '/ZUNnqF9qAp6QnYBtTwxHXihpro.jpg'),
    ('c-best-director-movie', 5, 'c-best-director-movie:05', 'Zhang Yimou', 'Scare Out', 'C', 'production', 607, 'person', '/kxFHPOMBMdWkY5INxX9ZSfQXoGg.jpg'),
    ('c-best-director-movie', 6, 'c-best-director-movie:06', 'Chen Sicheng', 'Traces of Justice', 'C', 'production', 1065761, 'person', '/5mY1OUuxxBFQeyj7HeiDcoyID1N.jpg'),
    ('c-best-director-movie', 7, 'c-best-director-movie:07', 'Han Yan', 'V', 'C', 'production', 1068848, 'person', '/b6qm5JUOtPeEJHquIZlkvZGaDfQ.jpg'),
    ('c-best-director-movie', 8, 'c-best-director-movie:08', 'Director', 'All Wishes Come True!', 'C', 'production', 6000152, 'person', '/to2UgoAHkpyyEiqNjj99dX3ogfU.jpg'),
    ('c-best-director-movie', 9, 'c-best-director-movie:09', 'Director', 'Boonie Bears: The Hidden Protector', 'C', 'production', 1607088, 'movie', '/n5NCHODZocVB3uZuK5CQS14tnBa.jpg');

  for cat_row in select * from tmp_official_cats order by sort loop
    select c.id into cat_id
    from award_categories c
    join award_programs p on p.id = c.program_id
    where p.edition_id = ed and c.slug = cat_row.slug
    limit 1;

    if cat_id is null then
      insert into award_categories (
        program_id, slug, title, description, scope, nominee_kind, nominee_limit,
        votes_visible, allow_vote_edit, status, opens_at, closes_at, tier, sort, reveal_order
      ) values (
        annual, cat_row.slug, cat_row.title, cat_row.description, cat_row.scope,
        cat_row.kind::award_nominee_kind, cat_row.cap, true, false, 'open',
        now(), close_at, cat_row.tier, cat_row.sort, cat_row.reveal_order
      ) returning id into cat_id;
    else
      update award_categories set
        program_id = annual,
        title = cat_row.title,
        description = cat_row.description,
        scope = cat_row.scope,
        nominee_kind = cat_row.kind::award_nominee_kind,
        nominee_limit = cat_row.cap,
        votes_visible = true,
        status = 'open',
        closes_at = close_at,
        tier = cat_row.tier,
        sort = cat_row.sort,
        reveal_order = cat_row.reveal_order
      where id = cat_id;
    end if;

    -- Archive old slot rows before upserting new canonical slots
    update award_nominees set archived = true
    where category_id = cat_id
      and (external_ref is null or external_ref not in (
        select n.ext_ref from tmp_official_noms n where n.cat_slug = cat_row.slug
      ));

    for nom in select * from tmp_official_noms where cat_slug = cat_row.slug order by sort loop
      update award_nominees set
        kind = nom.kind::award_nominee_kind,
        display_name = nom.display_name,
        subtitle = nom.subtitle,
        world = nom.world,
        sort = nom.sort,
        tmdb_id = coalesce(nom.tmdb_id, tmdb_id),
        tmdb_media_type = coalesce(nom.tmdb_media_type, tmdb_media_type),
        image_path = coalesce(nom.image_path, image_path),
        archived = false
      where category_id = cat_id and external_ref = nom.ext_ref;

      if not found then
        insert into award_nominees (
          category_id, kind, display_name, subtitle, world, sort,
          tmdb_id, tmdb_media_type, image_path, external_ref, archived
        ) values (
          cat_id, nom.kind::award_nominee_kind, nom.display_name, nom.subtitle, nom.world, nom.sort,
          nom.tmdb_id, nom.tmdb_media_type, nom.image_path, nom.ext_ref, false
        );
      end if;
    end loop;
  end loop;

  -- Archive legacy categories outside the 33-category official 2026 slate
  update award_categories c set status = 'archived'
  from award_programs p
  where p.id = c.program_id
    and p.edition_id = ed
    and c.slug not in (select slug from tmp_official_cats);

  insert into award_audit_logs (actor_kind, action, subject_type, subject_id, reason)
  values (
    'system',
    'edition.reconciled_official_2026_slate',
    'award_edition',
    ed,
    'Migration 128: Reconciled Hallyu Awards 2026 official 33-category K & C slate with verified TMDB imagery and 0.001% precision standings'
  );
end $$;
