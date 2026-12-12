-- 115 · TIGHTEN THE TAGGER
--
-- 113 matched the word "fantasy" anywhere, so a synopsis line like "a fantasy come true" tagged a
-- wrestling show. Fantasy and historical now come from the catalogue genre itself, and the text
-- rules only add the explicit words. A tag now means the catalogue says so, not that one word
-- appeared in a blurb.

create or replace function public.tag_title_tropes()
returns integer
language plpgsql
security definer
set search_path to 'public', 'pg_temp'
as $fn$
declare
  v_updated integer := 0;
begin
  with rules(trope, pattern) as (values
    ('bl',                '\yboys love\y|\ybl\y|\yyaoi\y|\ybromance\y'),
    ('gl',                '\ygirls love\y|\ygl\y|\yyuri\y|\ysapphic\y|\ywlw\y'),
    ('enemies-to-lovers', 'enemies to lovers|enemy to lover|rivals to lovers'),
    ('friends-to-lovers', 'friends to lovers|friend to lover|childhood friends'),
    ('second-chance',     'second chance|reunite[sd]? with (his|her|an) (first|old) love'),
    ('slow-burn',         'slow burn|slow-burning'),
    ('love-triangle',     'love triangle'),
    ('contract-marriage', 'contract marriage|contract wedding|fake marriage|marriage of convenience|arranged marriage'),
    ('fake-dating',       'fake dating|pretend(ing)? (to date|relationship)'),
    ('found-family',      'found family|chosen family'),
    ('time-travel',       'time travel|time-travel|travels? back in time|back to the past'),
    ('reincarnation',     'reincarnat|rebirth|reborn'),
    ('revenge',           'revenge|vengeance|payback'),
    ('chaebol',           'chaebol|conglomerate|heir to|heiress'),
    ('office-romance',    'office romance|workplace romance|co-?workers? (romance|love)|boss and (his|her) (employee|assistant)'),
    ('school-life',       'high school|campus|university|college student|classmates'),
    ('historical',        '\ysageuk\y|period drama|wuxia|joseon|historical'),
    ('fantasy',           'magic(al)? (world|realm)|immortal|fantasy world'),
    ('isekai',            '\yisekai\y|transported to another world|reincarnated in another world')
  ),
  tagged as (
    select t.id,
           coalesce((
             select array_agg(s.trope order by s.trope)
               from (
                 select 'fantasy'::text as trope where 'Fantasy' = any (coalesce(t.genres, '{}'::text[]))
                 union
                 select 'historical'::text where 'Historical' = any (coalesce(t.genres, '{}'::text[]))
                 union
                 select r.trope
                   from rules r
                  where lower(concat_ws(' ',
                          t.title,
                          t.original_title,
                          t.synopsis,
                          array_to_string(coalesce(t.tags, '{}'::text[]), ' ')
                        )) ~ r.pattern
               ) s
           ), '{}'::text[]) as tropes
      from public.titles t
     where t.catalog_unavailable_at is null
  )
  update public.titles t
     set tropes = g.tropes,
         updated_at = now()
    from tagged g
   where t.id = g.id
     and t.tropes is distinct from g.tropes;

  get diagnostics v_updated = row_count;
  return v_updated;
end;
$fn$;

revoke all on function public.tag_title_tropes() from anon, authenticated;
grant execute on function public.tag_title_tropes() to service_role;

select public.tag_title_tropes();
