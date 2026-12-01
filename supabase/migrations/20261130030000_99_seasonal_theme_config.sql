-- Seasonal theme remote config.
-- One row per seasonal theme. The client polls this table (public read) and recolors the app
-- when the window is open. Admins flip `enabled` and `admin_preview` from the admin console:
-- `admin_preview` = true shows the theme to staff immediately; members get it at `starts_at`.
create table if not exists public.seasonal_config (
  theme_key     text primary key,
  label         text not null,
  enabled       boolean not null default true,
  admin_preview boolean not null default true,
  starts_at     timestamptz not null,
  ends_at       timestamptz not null,
  payload       jsonb not null default '{}'::jsonb,
  updated_at    timestamptz not null default now()
);

alter table public.seasonal_config enable row level security;

create policy "seasonal_config_public_read"
  on public.seasonal_config for select
  using (true);

create policy "seasonal_config_admin_write"
  on public.seasonal_config for update
  using (public.is_admin())
  with check (public.is_admin());

-- Christmas → New Year 2026/27 window (Africa/Lagos, UTC+01, no DST).
insert into public.seasonal_config (theme_key, label, enabled, admin_preview, starts_at, ends_at, payload)
values (
  'christmas',
  'Merry Christmas',
  true,
  true,
  '2026-12-04T00:00:00+01:00',
  '2027-01-07T23:59:59+01:00',
  '{
    "banner_title": "Merry Christmas",
    "banner_sub": "A season of stories — told together.",
    "new_year_from": "2026-12-31T00:00:00+01:00",
    "new_year_title": "Happy New Year",
    "new_year_sub": "New year. New dramas. Same Hallyu."
  }'::jsonb
)
on conflict (theme_key) do nothing;
