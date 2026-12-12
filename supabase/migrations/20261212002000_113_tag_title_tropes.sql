-- 113 · TRUE TROPE TAGGING FOR THE CATALOGUE
--
-- Fills public.titles.tropes (added in 112) from the words the catalogue already carries:
-- title, original title, synopsis, genres and tags. Rules are plain regexes, so a re-run gives the
-- same answer and a nightly job picks up new rows after the catalogue sync.
--
-- Nothing is invented: a title only gets a trope when its own text says so. A title with no match
-- keeps an empty array, and the hub shelves simply show fewer cards.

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
    ('fantasy',           '\yfantasy\y|magic(al)? (world|realm)|immortal'),
    ('isekai',            '\yisekai\y|transported to another world|reincarnated in another world')
  )
  update public.titles t
     set tropes = coalesce((
           select array_agg(r.trope order by r.trope)
             from rules r
            where lower(concat_ws(' ',
                    t.title,
                    t.original_title,
                    t.synopsis,
                    array_to_string(coalesce(t.genres, '{}'::text[]), ' '),
                    array_to_string(coalesce(t.tags, '{}'::text[]), ' ')
                  )) ~ r.pattern
         ), '{}'::text[]),
         updated_at = now()
   where t.catalog_unavailable_at is null
     and t.tropes is distinct from coalesce((
           select array_agg(r.trope order by r.trope)
             from rules r
            where lower(concat_ws(' ',
                    t.title,
                    t.original_title,
                    t.synopsis,
                    array_to_string(coalesce(t.genres, '{}'::text[]), ' '),
                    array_to_string(coalesce(t.tags, '{}'::text[]), ' ')
                  )) ~ r.pattern
         ), '{}'::text[]);

  get diagnostics v_updated = row_count;
  return v_updated;
end;
$fn$;

revoke all on function public.tag_title_tropes() from anon, authenticated;
grant execute on function public.tag_title_tropes() to service_role;

-- Tag the rows that are already here, then keep it fresh after every catalogue sync.
select public.tag_title_tropes();

select cron.schedule(
  'hallyu-trope-tagging',
  '45 4 * * *',
  'select public.tag_title_tropes();'
);
