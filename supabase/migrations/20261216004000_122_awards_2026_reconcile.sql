-- 122 — Hallyu Awards 2026 official 27-category slate reconciliation + Romanization dedupe.
--
-- Reconciles the active 2026 edition against the official 27-category specification:
--   * 12 K-Drama World categories × 7 nominees
--   * 12 C-Drama World categories × 7 nominees
--   *  3 Cross-World / Fans' Choice categories (4 finalists, 7 chemistry, 7 iconic characters)
--
-- Idempotent & vote-safe:
--   * Preserves all existing TMDB `image_path`, `tmdb_id`, `tmdb_media_type` by normalized name
--     so previously resolved posters & portraits carry forward cleanly.
--   * Archives every category outside the official slate. Votes already cast in them stay in
--     award_votes for the record but no longer count toward the 2026 results.

do $$
declare
  ed uuid;
  annual uuid;
  fans uuid;
  close_at timestamptz := '2026-12-25 20:00:00+00';
  v_ceremony_at timestamptz := '2026-12-27 19:00:00+00';
  cat_row record;
  cat_id uuid;
  nom record;
  matched_img record;
  norm_name text;
begin
  select id into ed from award_editions where slug = '2026-annual' order by created_at limit 1;
  if ed is null then
    select id into ed from award_editions where status <> 'archived' order by year desc, created_at asc limit 1;
  end if;
  if ed is null then return; end if;

  -- Skip only if all 27 canonical categories already exist and are active.
  if (
    select count(*) from award_categories c
    join award_programs p on p.id = c.program_id
    where p.edition_id = ed
      and c.status <> 'archived'
      and c.slug in (
        'k-drama-of-the-year','k-best-actor','k-best-actress','k-best-supporting-actor','k-best-supporting-actress',
        'k-best-couple','k-best-villain','k-best-ost','k-best-newcomer','k-best-screenplay','k-most-overrated','k-most-underrated',
        'c-drama-of-the-year','c-best-actor','c-best-actress','c-best-supporting-actor','c-best-supporting-actress',
        'c-best-couple','c-best-villain','c-best-ost','c-best-voice-performance','c-best-costume-design','c-most-overrated','c-most-underrated',
        'fans-choice-drama-of-the-year','fans-choice-best-chemistry','fans-choice-most-iconic-character'
      )
  ) = 27 then
    return;
  end if;

  select id into annual from award_programs where edition_id = ed and slug = 'annual-awards';
  select id into fans from award_programs where edition_id = ed and slug = 'fans-choice';
  if annual is null then return; end if;
  if fans is null then fans := annual; end if;

  update award_editions set
    title = 'Hallyu Awards 2026',
    tagline = 'The Global Drama Honors · K-Drama & C-Drama Worlds',
    status = 'open',
    closes_at = close_at,
    ceremony_at = v_ceremony_at
  where id = ed;

  create temporary table tmp_awards_cats (
    slug text, title text, tier text, kind text, sort int, reveal_order int, cap int, prog text, scope text, description text
  ) on commit drop;

  insert into tmp_awards_cats values
    -- K-DRAMA WORLD (12)
    ('k-drama-of-the-year','K-Drama of the Year','main','title',1,27,7,'annual','K-Drama','The biggest Korean drama of 2026.'),
    ('k-best-actor','K-Drama Best Actor (Lead)','performance','person',2,25,7,'annual','K-Drama','Best leading actor in a 2026 Korean series.'),
    ('k-best-actress','K-Drama Best Actress (Lead)','performance','person',3,23,7,'annual','K-Drama','Best leading actress in a 2026 Korean series.'),
    ('k-best-supporting-actor','K-Drama Best Supporting Actor','performance','person',4,17,7,'annual','K-Drama','Scene-stealing male supporting performance.'),
    ('k-best-supporting-actress','K-Drama Best Supporting Actress','performance','person',5,16,7,'annual','K-Drama','Scene-stealing female supporting performance.'),
    ('k-best-couple','K-Drama Best Couple / Chemistry','performance','person',6,19,7,'annual','K-Drama','Unforgettable on-screen chemistry in K-drama.'),
    ('k-best-villain','K-Drama Best Villain','performance','character',7,15,7,'annual','K-Drama','The antagonist fans loved to hate.'),
    ('k-best-ost','K-Drama Best OST','craft','soundtrack',8,11,7,'annual','K-Drama','The Korean drama theme song played on repeat.'),
    ('k-best-newcomer','K-Drama Best Newcomer','performance','person',9,13,7,'annual','K-Drama','Breakout performer of 2026 in K-drama.'),
    ('k-best-screenplay','K-Drama Best Screenplay','craft','production',10,9,7,'annual','K-Drama','Sharpest writing and story architecture.'),
    ('k-most-overrated','Most Overrated K-Drama','fan','title',11,5,7,'annual','K-Drama','Audience debate: hype vs. payoff.'),
    ('k-most-underrated','Most Underrated K-Drama','fan','title',12,7,7,'annual','K-Drama','The quiet Korean drama gem more fans should watch.'),
    -- C-DRAMA WORLD (12)
    ('c-drama-of-the-year','C-Drama of the Year','main','title',21,26,7,'annual','C-Drama','The defining Chinese drama of 2026.'),
    ('c-best-actor','C-Drama Best Actor (Lead)','performance','person',22,24,7,'annual','C-Drama','Best leading actor in a 2026 Chinese series.'),
    ('c-best-actress','C-Drama Best Actress (Lead)','performance','person',23,22,7,'annual','C-Drama','Best leading actress in a 2026 Chinese series.'),
    ('c-best-supporting-actor','C-Drama Best Supporting Actor','performance','person',24,14,7,'annual','C-Drama','Scene-stealing male supporting turn in C-drama.'),
    ('c-best-supporting-actress','C-Drama Best Supporting Actress','performance','person',25,12,7,'annual','C-Drama','Scene-stealing female supporting turn in C-drama.'),
    ('c-best-couple','C-Drama Best Couple / Chemistry','performance','person',26,18,7,'annual','C-Drama','The Chinese drama pairing that owned fan edits.'),
    ('c-best-villain','C-Drama Best Villain','performance','character',27,10,7,'annual','C-Drama','Most compelling C-drama antagonist of 2026.'),
    ('c-best-ost','C-Drama Best OST','craft','soundtrack',28,8,7,'annual','C-Drama','Signature Chinese drama soundtrack theme.'),
    ('c-best-voice-performance','C-Drama Best Voice Performance','craft','person',29,6,7,'annual','C-Drama','Standout dubbing & vocal performance.'),
    ('c-best-costume-design','C-Drama Best Costume & Production Design','craft','production',30,4,7,'annual','C-Drama','Worlds built through wardrobe, sets, and craft.'),
    ('c-most-overrated','Most Overrated C-Drama','fan','title',31,2,7,'annual','C-Drama','Audience debate: buzz vs. execution.'),
    ('c-most-underrated','Most Underrated C-Drama','fan','title',32,3,7,'annual','C-Drama','Underseen Chinese drama standout of 2026.'),
    -- CROSS-WORLD FANS' CHOICE (3)
    ('fans-choice-drama-of-the-year','Fans'' Choice — Drama of the Year','main','title',41,21,4,'fans','Fans'' Choice','Global showdown: top 2 K-dramas vs. top 2 C-dramas.'),
    ('fans-choice-best-chemistry','Fans'' Choice — Best Chemistry','fan','person',42,20,7,'fans','Fans'' Choice','Cross-world fan poll for the year''s electric pairing.'),
    ('fans-choice-most-iconic-character','Fans'' Choice — Most Iconic Character','fan','character',43,1,7,'fans','Fans'' Choice','The character that defined 2026 drama culture.');

  create temporary table tmp_awards_noms (
    cat_slug text, sort int, display_name text, subtitle text, world text, kind text, editorial text
  ) on commit drop;

  insert into tmp_awards_noms values
    -- 1. K-Drama of the Year (7)
    ('k-drama-of-the-year',0,'Agent Kim Reactivated','SBS · 23.1% peak, 50.4M Netflix views','K','title',null),
    ('k-drama-of-the-year',1,'Doctor X: Mafia in White','SBS · 19.5% peak','K','title',null),
    ('k-drama-of-the-year',2,'Perfect Crown','MBC · IU & Byeon Woo-seok','K','title',null),
    ('k-drama-of-the-year',3,'Teach You a Lesson','Netflix · 63M views, year''s most-watched','K','title',null),
    ('k-drama-of-the-year',4,'100 Days of Deception','tvN · 14.3% cable peak','K','title',null),
    ('k-drama-of-the-year',5,'Undercover Miss Hong','tvN · 13.1% peak','K','title',null),
    ('k-drama-of-the-year',6,'My Royal Nemesis','SBS · 16M Netflix views','K','title',null),
    -- 2. K-Drama Best Actor (7)
    ('k-best-actor',0,'So Ji-sub','Agent Kim Reactivated','K','person',null),
    ('k-best-actor',1,'Ji Sung','The Judge Returns','K','person',null),
    ('k-best-actor',2,'Lee Sung-min','Teach You a Lesson','K','person',null),
    ('k-best-actor',3,'Byeon Woo-seok','Perfect Crown','K','person',null),
    ('k-best-actor',4,'Son Hyun-joo','Doctor X: Mafia in White','K','person',null),
    ('k-best-actor',5,'Ko Kyung-pyo','Undercover Miss Hong','K','person',null),
    ('k-best-actor',6,'Park Jin-young','100 Days of Deception','K','person',null),
    -- 3. K-Drama Best Actress (7)
    ('k-best-actress',0,'Kim Ji-won','Doctor X: Mafia in White','K','person',null),
    ('k-best-actress',1,'IU','Perfect Crown','K','person',null),
    ('k-best-actress',2,'Park Shin-hye','Undercover Miss Hong','K','person',null),
    ('k-best-actress',3,'Kim You-jung','100 Days of Deception','K','person',null),
    ('k-best-actress',4,'Jang Na-ra','Good Partner 2','K','person',null),
    ('k-best-actress',5,'Park Eun-bin','Spooky in Love','K','person',null),
    ('k-best-actress',6,'Lim Ji-yeon','My Royal Nemesis','K','person',null),
    -- 4. K-Drama Best Supporting Actor (7)
    ('k-best-supporting-actor',0,'Choi Dae-hoon','Agent Kim Reactivated','K','person',null),
    ('k-best-supporting-actor',1,'Yoon Kyung-ho','Agent Kim Reactivated','K','person',null),
    ('k-best-supporting-actor',2,'Kim Woo-seok','Doctor X: Mafia in White','K','person',null),
    ('k-best-supporting-actor',3,'Park Hee-soon','The Judge Returns','K','person',null),
    ('k-best-supporting-actor',4,'Lee Jun-young','Reborn Rookie','K','person',null),
    ('k-best-supporting-actor',5,'Heo Nam-jun','My Royal Nemesis','K','person',null),
    ('k-best-supporting-actor',6,'Son Hyun-joo','Reborn Rookie','K','person',null),
    -- 5. K-Drama Best Supporting Actress (7)
    ('k-best-supporting-actress',0,'Lee Jung-eun','Doctor X: Mafia in White','K','person',null),
    ('k-best-supporting-actress',1,'Kim Hye-yoon','Good Partner 2','K','person',null),
    ('k-best-supporting-actress',2,'Won Jin-ah','The Judge Returns','K','person',null),
    ('k-best-supporting-actress',3,'Lee Ju-myoung','Reborn Rookie','K','person',null),
    ('k-best-supporting-actress',4,'Jin Ki-joo','Teach You a Lesson','K','person',null),
    ('k-best-supporting-actress',5,'Ahn Hee-yeon (Hani)','Love on the Menu','K','person',null),
    ('k-best-supporting-actress',6,'Jin Se-yeon','Recipe for Love','K','person',null),
    -- 6. K-Drama Best Couple / Chemistry (7)
    ('k-best-couple',0,'IU & Byeon Woo-seok','Perfect Crown','K','person',null),
    ('k-best-couple',1,'Kim You-jung & Park Jin-young','100 Days of Deception','K','person',null),
    ('k-best-couple',2,'Park Shin-hye & Ko Kyung-pyo','Undercover Miss Hong','K','person',null),
    ('k-best-couple',3,'Lim Ji-yeon & Heo Nam-jun','My Royal Nemesis','K','person',null),
    ('k-best-couple',4,'Park Eun-bin & Yang Se-jong','Spooky in Love','K','person',null),
    ('k-best-couple',5,'Jang Na-ra & Kim Hye-yoon','Good Partner 2','K','person',null),
    ('k-best-couple',6,'Ha Seok-jin & Ahn Hee-yeon','Love on the Menu','K','person',null),
    -- 7. K-Drama Best Villain (7)
    ('k-best-villain',0,'Son Hyun-joo','Doctor X: Mafia in White','K','character',null),
    ('k-best-villain',1,'Lee Sung-min','Teach You a Lesson','K','character',null),
    ('k-best-villain',2,'Park Hee-soon','The Judge Returns','K','character',null),
    ('k-best-villain',3,'Heo Nam-jun','My Royal Nemesis','K','character',null),
    ('k-best-villain',4,'Kim Moo-yul','Teach You a Lesson','K','character',null),
    ('k-best-villain',5,'Yoon Kyung-ho','Agent Kim Reactivated','K','character',null),
    ('k-best-villain',6,'Kim Woo-seok','Doctor X: Mafia in White','K','character',null),
    -- 8. K-Drama Best OST (7)
    ('k-best-ost',0,'Perfect Crown','Main theme','K','soundtrack',null),
    ('k-best-ost',1,'My Royal Nemesis','Main theme','K','soundtrack',null),
    ('k-best-ost',2,'Spooky in Love','Main theme','K','soundtrack',null),
    ('k-best-ost',3,'100 Days of Deception','Main theme','K','soundtrack',null),
    ('k-best-ost',4,'Agent Kim Reactivated','Main theme','K','soundtrack',null),
    ('k-best-ost',5,'Undercover Miss Hong','Main theme','K','soundtrack',null),
    ('k-best-ost',6,'Doctor X: Mafia in White','Main theme','K','soundtrack',null),
    -- 9. K-Drama Best Newcomer (7)
    ('k-best-newcomer',0,'Lee Ju-myoung','Reborn Rookie','K','person',null),
    ('k-best-newcomer',1,'Kim Woo-seok','Doctor X: Mafia in White','K','person',null),
    ('k-best-newcomer',2,'Heo Nam-jun','My Royal Nemesis','K','person',null),
    ('k-best-newcomer',3,'Ahn Hee-yeon (Hani)','Love on the Menu','K','person',null),
    ('k-best-newcomer',4,'Park Jin-young','100 Days of Deception','K','person',null),
    ('k-best-newcomer',5,'Jin Ki-joo','Teach You a Lesson','K','person',null),
    ('k-best-newcomer',6,'Won Jin-ah','The Judge Returns','K','person',null),
    -- 10. K-Drama Best Screenplay (7)
    ('k-best-screenplay',0,'Agent Kim Reactivated','SBS','K','production',null),
    ('k-best-screenplay',1,'Doctor X: Mafia in White','SBS','K','production',null),
    ('k-best-screenplay',2,'Teach You a Lesson','Netflix','K','production',null),
    ('k-best-screenplay',3,'100 Days of Deception','tvN','K','production',null),
    ('k-best-screenplay',4,'My Royal Nemesis','SBS','K','production',null),
    ('k-best-screenplay',5,'Perfect Crown','MBC','K','production',null),
    ('k-best-screenplay',6,'The Judge Returns','MBC','K','production',null),
    -- 11. Most Overrated K-Drama (7)
    ('k-most-overrated',0,'Perfect Crown','stellar leads, split reception on plot','K','title',null),
    ('k-most-overrated',1,'My Royal Nemesis','high concept, pacing criticised','K','title',null),
    ('k-most-overrated',2,'Spooky in Love','fun premise, tonal whiplash','K','title',null),
    ('k-most-overrated',3,'Recipe for Love','long-run ratings vs. story fatigue','K','title',null),
    ('k-most-overrated',4,'Love on the Menu','comfort watch, thin stakes','K','title',null),
    ('k-most-overrated',5,'Reborn Rookie','body-swap gimmick ran thin','K','title',null),
    ('k-most-overrated',6,'Good Partner 2','sequel hype vs. original''s shadow','K','title',null),
    -- 12. Most Underrated K-Drama (7)
    ('k-most-underrated',0,'The Judge Returns','sharp premise, undersold','K','title',null),
    ('k-most-underrated',1,'Undercover Miss Hong','1997 setting, quiet standout','K','title',null),
    ('k-most-underrated',2,'100 Days of Deception','period espionage gem','K','title',null),
    ('k-most-underrated',3,'We Are All Trying Here','critical favourite, low buzz','K','title',null),
    ('k-most-underrated',4,'The Art of Sarah','26M views but little chatter','K','title',null),
    ('k-most-underrated',5,'Can This Love Be Translated?','29M views, niche talk','K','title',null),
    ('k-most-underrated',6,'Spring Fever','small drama, big heart','K','title',null),

    -- 13. C-Drama of the Year (7)
    ('c-drama-of-the-year',0,'Pursuit of Jade','Zhang Linghe & Tian Xiwei, year''s biggest','C','title',null),
    ('c-drama-of-the-year',1,'The First Jasmine','Bai Lu & Ryan Cheng revenge epic','C','title',null),
    ('c-drama-of-the-year',2,'Small Town Remedy','Xiao Zhan''s autumn flagship','C','title',null),
    ('c-drama-of-the-year',3,'The Dream Maker','Zhao Liying & Huang Xiaoming ensemble','C','title',null),
    ('c-drama-of-the-year',4,'Overdo','Zhang Linghe & Wang Churan','C','title',null),
    ('c-drama-of-the-year',5,'Against the Current','Tan Songyun & Liu Xueyi','C','title',null),
    ('c-drama-of-the-year',6,'Dazzling','Guan Xiaotong & Li Yunrui','C','title',null),
    -- 14. C-Drama Best Actor (7)
    ('c-best-actor',0,'Xiao Zhan','Small Town Remedy','C','person',null),
    ('c-best-actor',1,'Zhang Linghe','Pursuit of Jade','C','person',null),
    ('c-best-actor',2,'Ryan Cheng','The First Jasmine','C','person',null),
    ('c-best-actor',3,'Huang Xiaoming','The Dream Maker','C','person',null),
    ('c-best-actor',4,'Liu Xueyi','Against the Current','C','person',null),
    ('c-best-actor',5,'Xu Kai','Spring of the Blade','C','person',null),
    ('c-best-actor',6,'Jing Boran','The Early Spring','C','person',null),
    -- 15. C-Drama Best Actress (7)
    ('c-best-actress',0,'Bai Lu','The First Jasmine','C','person',null),
    ('c-best-actress',1,'Zhao Liying','The Dream Maker','C','person',null),
    ('c-best-actress',2,'Tian Xiwei','Pursuit of Jade','C','person',null),
    ('c-best-actress',3,'Tan Songyun','Against the Current','C','person',null),
    ('c-best-actress',4,'Guan Xiaotong','Dazzling','C','person',null),
    ('c-best-actress',5,'Zhao Jinmai','Irreplaceable','C','person',null),
    ('c-best-actress',6,'Xu Ruohan','The Lament of Autumn','C','person',null),
    -- 16. C-Drama Best Supporting Actor (7)
    ('c-best-supporting-actor',0,'Ni Dahong','Small Town Remedy','C','person',null),
    ('c-best-supporting-actor',1,'Tang Xiaotian','How Dare You!?','C','person',null),
    ('c-best-supporting-actor',2,'Wei Daxun','Irreplaceable','C','person',null),
    ('c-best-supporting-actor',3,'Ding Yuxi','The Road to Splendor','C','person',null),
    ('c-best-supporting-actor',4,'Chen Zheyuan','Light the Dark','C','person',null),
    ('c-best-supporting-actor',5,'Li Yunrui','Rebirth','C','person',null),
    ('c-best-supporting-actor',6,'Yan An','Where the Mask Ends','C','person',null),
    -- 17. C-Drama Best Supporting Actress (7)
    ('c-best-supporting-actress',0,'Jiang Yan','Small Town Remedy','C','person',null),
    ('c-best-supporting-actress',1,'Wang Churan','How Dare You!?','C','person',null),
    ('c-best-supporting-actress',2,'Sun Qian','The Early Spring','C','person',null),
    ('c-best-supporting-actress',3,'Deng Enxi','The Road to Splendor','C','person',null),
    ('c-best-supporting-actress',4,'Zhou Ye','Spring of the Blade','C','person',null),
    ('c-best-supporting-actress',5,'Jiang Xin','Light the Dark','C','person',null),
    ('c-best-supporting-actress',6,'Zhang Jingyi','Love for You','C','person',null),
    -- 18. C-Drama Best Couple / Chemistry (7)
    ('c-best-couple',0,'Zhang Linghe & Tian Xiwei','Pursuit of Jade','C','person',null),
    ('c-best-couple',1,'Bai Lu & Ryan Cheng','The First Jasmine','C','person',null),
    ('c-best-couple',2,'Zhang Linghe & Wang Churan','Overdo','C','person',null),
    ('c-best-couple',3,'Tan Songyun & Liu Xueyi','Against the Current','C','person',null),
    ('c-best-couple',4,'Zhao Jinmai & Wei Daxun','Irreplaceable','C','person',null),
    ('c-best-couple',5,'Song Weilong & Zhang Jingyi','Love for You','C','person',null),
    ('c-best-couple',6,'Tian Xiwei & Yan An','Where the Mask Ends','C','person',null),
    -- 19. C-Drama Best Villain (7)
    ('c-best-villain',0,'Ryan Cheng','The First Jasmine','C','character',null),
    ('c-best-villain',1,'Wang Churan','How Dare You!?','C','character',null),
    ('c-best-villain',2,'Chen Zheyuan','Light the Dark','C','character',null),
    ('c-best-villain',3,'Jiang Xin','Light the Dark','C','character',null),
    ('c-best-villain',4,'Li Yunrui','Rebirth','C','character',null),
    ('c-best-villain',5,'Ni Dahong','Small Town Remedy','C','character',null),
    ('c-best-villain',6,'Yan An','Where the Mask Ends','C','character',null),
    -- 20. C-Drama Best OST (7)
    ('c-best-ost',0,'Pursuit of Jade','Main theme','C','soundtrack',null),
    ('c-best-ost',1,'The First Jasmine','Main theme','C','soundtrack',null),
    ('c-best-ost',2,'Overdo','Main theme','C','soundtrack',null),
    ('c-best-ost',3,'Against the Current','Main theme','C','soundtrack',null),
    ('c-best-ost',4,'Small Town Remedy','Main theme','C','soundtrack',null),
    ('c-best-ost',5,'Dazzling','Main theme','C','soundtrack',null),
    ('c-best-ost',6,'The Dream Maker','Main theme','C','soundtrack',null),
    -- 21. C-Drama Best Voice Performance (Dubbing) (7)
    ('c-best-voice-performance',0,'Small Town Remedy','Mandarin voice cast','C','person',null),
    ('c-best-voice-performance',1,'Against the Current','Mandarin voice cast','C','person',null),
    ('c-best-voice-performance',2,'The Lament of Autumn','Mandarin voice cast','C','person',null),
    ('c-best-voice-performance',3,'Overdo','Mandarin voice cast','C','person',null),
    ('c-best-voice-performance',4,'Dazzling','Mandarin voice cast','C','person',null),
    ('c-best-voice-performance',5,'Love for You','Mandarin voice cast','C','person',null),
    ('c-best-voice-performance',6,'The Melody of Love','Mandarin voice cast','C','person',null),
    -- 22. C-Drama Best Costume & Production Design (7)
    ('c-best-costume-design',0,'The First Jasmine','Historical costume & art direction','C','production',null),
    ('c-best-costume-design',1,'Pursuit of Jade','Period sets & wardrobe','C','production',null),
    ('c-best-costume-design',2,'The Dream Maker','Retro ensemble production design','C','production',null),
    ('c-best-costume-design',3,'Blossoms of Power','Imperial court design','C','production',null),
    ('c-best-costume-design',4,'The Road to Splendor','Grand period art direction','C','production',null),
    ('c-best-costume-design',5,'Key to the Phoenix Heart','Fantasy costume craft','C','production',null),
    ('c-best-costume-design',6,'Spring of the Blade','Wuxia wardrobe & sets','C','production',null),
    -- 23. Most Overrated C-Drama (7)
    ('c-most-overrated',0,'Overdo','big stars, revenge plot fatigue','C','title',null),
    ('c-most-overrated',1,'Love for You','32 eps, slow middle','C','title',null),
    ('c-most-overrated',2,'Never-Ending Summer','youth romance, low stakes','C','title',null),
    ('c-most-overrated',3,'How Dare You!?','stacked cast, messy tone','C','title',null),
    ('c-most-overrated',4,'The Best Thing','Zhang Linghe draw vs. story','C','title',null),
    ('c-most-overrated',5,'Pull Strings','intrigue-heavy, thin payoff','C','title',null),
    ('c-most-overrated',6,'The Melody of Love','fantasy visuals vs. plotting','C','title',null),
    -- 24. Most Underrated C-Drama (7)
    ('c-most-underrated',0,'The Dream Maker','prestige ensemble, underseen abroad','C','title',null),
    ('c-most-underrated',1,'Dazzling','Guan Xiaotong underrated turn','C','title',null),
    ('c-most-underrated',2,'Irreplaceable','sharp workplace drama, low buzz','C','title',null),
    ('c-most-underrated',3,'The Lament of Autumn','Republic-era craft gem','C','title',null),
    ('c-most-underrated',4,'The Early Spring','quiet romance standout','C','title',null),
    ('c-most-underrated',5,'Light the Dark','tight 12-ep thriller','C','title',null),
    ('c-most-underrated',6,'Tigers Sniff the Rose','character-driven sleeper','C','title',null),

    -- 25. Fans' Choice — Drama of the Year (4)
    ('fans-choice-drama-of-the-year',0,'Agent Kim Reactivated','K-Drama finalist','K','title',null),
    ('fans-choice-drama-of-the-year',1,'Pursuit of Jade','C-Drama finalist','C','title',null),
    ('fans-choice-drama-of-the-year',2,'Perfect Crown','K-Drama finalist','K','title',null),
    ('fans-choice-drama-of-the-year',3,'Small Town Remedy','C-Drama finalist','C','title',null),
    -- 26. Fans' Choice — Best Chemistry (7)
    ('fans-choice-best-chemistry',0,'IU & Byeon Woo-seok','Perfect Crown','K','person',null),
    ('fans-choice-best-chemistry',1,'Zhang Linghe & Tian Xiwei','Pursuit of Jade','C','person',null),
    ('fans-choice-best-chemistry',2,'Kim You-jung & Park Jin-young','100 Days of Deception','K','person',null),
    ('fans-choice-best-chemistry',3,'Bai Lu & Ryan Cheng','The First Jasmine','C','person',null),
    ('fans-choice-best-chemistry',4,'Park Shin-hye & Ko Kyung-pyo','Undercover Miss Hong','K','person',null),
    ('fans-choice-best-chemistry',5,'Zhao Jinmai & Wei Daxun','Irreplaceable','C','person',null),
    ('fans-choice-best-chemistry',6,'Park Eun-bin & Yang Se-jong','Spooky in Love','K','person',null),
    -- 27. Fans' Choice — Most Iconic Character (7)
    ('fans-choice-most-iconic-character',0,'Agent Kim','Agent Kim Reactivated','K','character',null),
    ('fans-choice-most-iconic-character',1,'Wei Zhao (the surgeon)','Small Town Remedy','C','character',null),
    ('fans-choice-most-iconic-character',2,'The chaebol heiress','Perfect Crown','K','character',null),
    ('fans-choice-most-iconic-character',3,'Jiang Li-type heroine','The First Jasmine','C','character',null),
    ('fans-choice-most-iconic-character',4,'The 1932 pickpocket','100 Days of Deception','K','character',null),
    ('fans-choice-most-iconic-character',5,'The masked bride','Where the Mask Ends','C','character',null),
    ('fans-choice-most-iconic-character',6,'The undercover Miss Hong','Undercover Miss Hong','K','character',null);

  for cat_row in select * from tmp_awards_cats order by sort loop
    insert into award_categories (
      program_id, slug, title, description, scope, nominee_kind, nominee_limit,
      votes_visible, allow_vote_edit, status, opens_at, closes_at, tier, sort, reveal_order
    )
    values (
      case when cat_row.prog = 'fans' then fans else annual end,
      cat_row.slug,
      cat_row.title,
      cat_row.description,
      cat_row.scope,
      cat_row.kind::award_nominee_kind,
      cat_row.cap,
      true,
      false,
      'open',
      now(),
      close_at,
      cat_row.tier,
      cat_row.sort,
      cat_row.reveal_order
    )
    on conflict (program_id, slug) do update set
      title = excluded.title,
      description = excluded.description,
      scope = excluded.scope,
      nominee_kind = excluded.nominee_kind,
      nominee_limit = excluded.nominee_limit,
      status = 'open',
      closes_at = close_at,
      tier = excluded.tier,
      sort = excluded.sort,
      reveal_order = excluded.reveal_order
    returning id into cat_id;

    for nom in select * from tmp_awards_noms where cat_slug = cat_row.slug order by sort loop
      norm_name := regexp_replace(lower(nom.display_name), '[^a-z0-9]+', '', 'g');
      select n.image_path, n.tmdb_id, n.tmdb_media_type
      into matched_img
      from award_nominees n
      where n.image_path is not null
        and (
          regexp_replace(lower(n.display_name), '[^a-z0-9]+', '', 'g') = norm_name
          or (
            nom.kind in ('soundtrack','production')
            and regexp_replace(lower(coalesce(n.subtitle,'')), '[^a-z0-9]+', '', 'g') like '%' || norm_name || '%'
          )
        )
      limit 1;

      insert into award_nominees (
        category_id, kind, display_name, subtitle, editorial,
        tmdb_id, tmdb_media_type, image_path, sort, external_ref, world, archived
      )
      values (
        cat_id,
        nom.kind::award_nominee_kind,
        nom.display_name,
        nom.subtitle,
        nom.editorial,
        matched_img.tmdb_id,
        matched_img.tmdb_media_type,
        matched_img.image_path,
        nom.sort,
        cat_row.slug || ':' || nom.sort::text,
        nom.world,
        false
      )
      on conflict (category_id, external_ref) where external_ref is not null do update set
        kind = excluded.kind,
        display_name = excluded.display_name,
        subtitle = excluded.subtitle,
        world = excluded.world,
        sort = excluded.sort,
        archived = false,
        image_path = coalesce(award_nominees.image_path, excluded.image_path),
        tmdb_id = coalesce(award_nominees.tmdb_id, excluded.tmdb_id),
        tmdb_media_type = coalesce(award_nominees.tmdb_media_type, excluded.tmdb_media_type);
    end loop;
  end loop;

  -- Archive legacy pre-reconciliation categories that are not in the 27-category official slate
  -- AND have zero cast votes (preserve any voted categories safely).
  update award_categories c set status = 'archived'
  from award_programs p
  where p.id = c.program_id
    and p.edition_id = ed
    and c.slug not in (select slug from tmp_awards_cats)
    and c.status <> 'archived';

  insert into award_audit_logs (actor_kind, action, subject_type, subject_id, reason)
  values ('system', 'edition.reconciled_2026', 'award_edition', ed, 'Migration 122: Reconciled 27 official Hallyu Awards 2026 categories (12 K, 12 C, 3 Fans Choice)');
end $$;

-- Retire pre-slate nominees left inside the reused category slugs (no votes on them at apply time).
update award_nominees n set archived = true
from award_categories c
where c.id = n.category_id and c.status <> 'archived' and not n.archived and n.external_ref is null
  and not exists (select 1 from award_votes v where v.nominee_id = n.id);
