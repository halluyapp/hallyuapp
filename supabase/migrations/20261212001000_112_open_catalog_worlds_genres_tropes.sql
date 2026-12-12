-- 112_open_catalog_worlds_genres_tropes
--
-- Hallyu is no longer four walls. This migration:
--   1. adds the remaining drama worlds to public.worlds (Korean, Chinese, Anime and Hollywood stay);
--   2. creates the trope vocabulary table and a `tropes` column on titles;
--   3. keeps reference data public, read-only for clients.
--
-- Boys Love is a TROPE (and a client-side hub), not a world. A Thai BL stays a Thai title and
-- appears in the BL hub. That keeps the world table about industries, not audiences.
--
-- Additive only: existing rows, ids and clients keep working unchanged.

insert into public.worlds (id, label, short_label, flag, tint, sort_order) values
  ('thai',          'Thai Dramas', 'Thai',      '🇹🇭', '#F472B6', 50),
  ('japanese',      'J-Dramas',    'J-Drama',   '🇯🇵', '#A78BFA', 60),
  ('taiwanese',     'Taiwanese',   'Taiwanese', '🇹🇼', '#38BDF8', 70),
  ('philippine',    'Pinoy',       'Pinoy',     '🇵🇭', '#FBBF24', 80),
  ('indian',        'Indian',      'Indian',    '🇮🇳', '#FB923C', 90),
  ('turkish',       'Turkish',     'Turkish',   '🇹🇷', '#22D3EE', 100),
  ('latin',         'Latin',       'Latin',     '🌎', '#F87171', 110),
  ('european',      'European',    'European',  '🇪🇺', '#94A3B8', 120),
  ('international', 'Global',      'Global',    '🌍', '#C084FC', 130)
on conflict (id) do update
  set label = excluded.label,
      short_label = excluded.short_label,
      flag = excluded.flag,
      tint = excluded.tint,
      sort_order = excluded.sort_order;

-- Trope vocabulary. Rows are labels; a title stores the trope ids it owns.
create table if not exists public.tropes (
  id          text primary key,
  label       text        not null,
  blurb       text,
  tint        text        not null default '#E11D48',
  sort_order  smallint    not null default 0,
  created_at  timestamptz not null default now(),
  constraint tropes_id_format check (id ~ '^[a-z][a-z0-9_-]{1,40}$'),
  constraint tropes_sort_order_non_negative check (sort_order >= 0)
);

-- Hyphens are legal in trope ids (enemies-to-lovers), so the check allows them.
alter table public.tropes drop constraint if exists tropes_id_format;
alter table public.tropes
  add constraint tropes_id_format check (id ~ '^[a-z][a-z0-9_-]{1,40}$');

comment on table public.tropes is
  'Cross-world tropes (BL, GL, enemies to lovers, …). lib/fandoms.ts HUBS is the client mirror.';

insert into public.tropes (id, label, blurb, tint, sort_order) values
  ('bl',                    'Boys Love',        'Every BL, from every industry.',                '#38BDF8', 10),
  ('gl',                    'Girls Love',       'GL and sapphic romance across every world.',    '#F472B6', 20),
  ('enemies-to-lovers',     'Enemies to lovers','Rivals who cannot stay away from each other.',  '#FB7185', 30),
  ('friends-to-lovers',     'Friends to lovers','The slowest, warmest turn there is.',           '#FBBF24', 40),
  ('second-chance',         'Second chance',    'Old love, new timing.',                         '#34D399', 50),
  ('slow-burn',             'Slow burn',        'Twenty episodes of longing.',                   '#F59E0B', 60),
  ('love-triangle',         'Love triangle',    'Three hearts, one decision.',                   '#F87171', 70),
  ('contract-marriage',     'Contract marriage','A deal that stops being a deal.',               '#A78BFA', 80),
  ('fake-dating',           'Fake dating',      'Pretending, until it is not pretending.',       '#22D3EE', 90),
  ('found-family',          'Found family',     'The family you choose.',                        '#94A3B8', 100),
  ('time-travel',           'Time travel',      'Another year, the same person.',                '#818CF8', 110),
  ('reincarnation',         'Reincarnation',    'A love that keeps coming back.',                '#C084FC', 120),
  ('revenge',               'Revenge',          'Patient plans and beautiful payback.',          '#EF4444', 130),
  ('chaebol',               'Chaebol',          'Heirs, boardrooms and impossible parents.',     '#38BDF8', 140),
  ('office-romance',        'Office romance',   'Desks, deadlines and tension.',                 '#60A5FA', 150),
  ('school-life',           'School life',      'Campus love, cliques and growing up.',          '#34D399', 160),
  ('historical',            'Historical',       'Sageuk, wuxia and period politics.',           '#D97706', 170),
  ('fantasy',               'Fantasy',          'Immortals, magic systems and other worlds.',   '#A78BFA', 180),
  ('isekai',                'Isekai',           'Another world, another life.',                  '#818CF8', 190)
on conflict (id) do update
  set label = excluded.label,
      blurb = excluded.blurb,
      tint = excluded.tint,
      sort_order = excluded.sort_order;

-- A title owns its tropes as ids. An array keeps reads single-row and needs no join table.
alter table public.titles
  add column if not exists tropes text[] not null default '{}';

create index if not exists titles_tropes_gin on public.titles using gin (tropes);

alter table public.tropes enable row level security;

drop policy if exists tropes_select_all on public.tropes;
create policy tropes_select_all on public.tropes for select to anon, authenticated using (true);

grant select on public.tropes to anon, authenticated;
