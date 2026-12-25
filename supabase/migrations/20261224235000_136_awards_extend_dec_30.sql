-- Migration 136: Extend Hallyu Awards 2026 voting deadline to December 30, 2026 (9:00 PM WAT)
-- and move the Winners & Wrapped reveal date to December 31, 2026 (8:00 PM WAT).
--
-- Idempotent: safe to run more than once. Updates only non-archived, unpublished categories
-- in the Hallyu Awards 2026 edition.

do $$
declare
  v_edition_id uuid;
  v_new_close timestamptz := '2026-12-30 20:00:00+00'; -- Dec 30, 2026 · 9:00 PM WAT
  v_new_reveal timestamptz := '2026-12-31 19:00:00+00'; -- Dec 31, 2026 · 8:00 PM WAT
begin
  select id into v_edition_id
    from public.award_editions
   where year = 2026
   order by created_at asc
   limit 1;

  if v_edition_id is null then
    return;
  end if;

  update public.award_editions
     set closes_at = v_new_close,
         ceremony_at = v_new_reveal,
         status = case when status = 'closed' then 'open' else status end,
         updated_at = now()
   where id = v_edition_id;

  update public.award_categories c
     set closes_at = v_new_close,
         status = case when c.status = 'closed' then 'open' else c.status end,
         updated_at = now()
    from public.award_programs p
   where p.id = c.program_id
     and p.edition_id = v_edition_id
     and c.status in ('open', 'closed', 'scheduled')
     and not exists (
       select 1 from public.award_results r where r.category_id = c.id
     );
end $$;
