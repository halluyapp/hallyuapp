-- 125: the provider runtime selects custom_headers; without the column the whole provider read
-- failed and only hard-coded providers resolved ("unknown provider: coarena").
alter table public.operator_provider add column if not exists custom_headers jsonb not null default '{}'::jsonb;
