-- 109: Tighter Nari tag matching — "@Nari" counts, but emails like "me@nari.com" or words like "@narissa" don't.
create or replace function public.operator_is_nari_tag(p_text text, p_handle text, p_name text)
returns boolean
language sql
immutable
set search_path to 'public', 'pg_temp'
as $$
  select exists (
    select 1
    from unnest(array_remove(array[
      'nari', 'hallyu.ai', 'hallyuai',
      nullif(lower(btrim(coalesce(p_handle, ''))), ''),
      nullif(lower(replace(btrim(coalesce(p_name, '')), ' ', '')), '')
    ], null)) as names(n)
    where lower(coalesce(p_text, '')) ~ ('(^|[^a-z0-9_.@])@' || regexp_replace(names.n, '\.', '\\.', 'g') || '($|[^a-z0-9_@.]|\.($|[^a-z0-9_]))')
  );
$$;
