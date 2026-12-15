-- 114 · READ A HUB SHELF BY ITS TROPE
--
-- Hub pages need one cheap read: "the best titles tagged with this trope". A title keeps its own
-- world, so a Thai BL still reads as a Thai drama on the card.

create or replace function public.discover_catalog_trope(p_trope text, p_limit integer default 24)
returns setof public.titles
language sql
stable
security definer
set search_path to 'public', 'pg_temp'
as $fn$
  select t.*
  from public.titles t
  where t.catalog_unavailable_at is null
    and p_trope = any (t.tropes)
  order by coalesce(t.popularity, 0) desc, t.updated_at desc
  limit least(greatest(coalesce(p_limit, 24), 1), 60);
$fn$;

revoke all on function public.discover_catalog_trope(text, integer) from public;
grant execute on function public.discover_catalog_trope(text, integer) to anon, authenticated, service_role;
