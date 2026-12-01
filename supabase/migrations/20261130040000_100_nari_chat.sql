-- ─────────────────────────────────────────────────────────────────────────────
-- 100 · Nari Chat — dedicated ChatGPT-style AI conversations (additive)
--
-- Members get a real AI chat surface in-app: threads they own, messages they
-- own, raw providers through the Rork AI Gateway. The operator DM thread and
-- the executive Operator Workspace keep working unchanged.
-- ─────────────────────────────────────────────────────────────────────────────

create table if not exists public.nari_chat_threads (
  id          uuid primary key default gen_random_uuid(),
  owner_id    uuid not null references public.profiles (id) on delete cascade,
  title       text not null default 'New chat',
  model       text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create index if not exists nari_chat_threads_owner_updated_idx
  on public.nari_chat_threads (owner_id, updated_at desc);

create table if not exists public.nari_chat_messages (
  id          uuid primary key default gen_random_uuid(),
  thread_id   uuid not null references public.nari_chat_threads (id) on delete cascade,
  role        text not null check (role in ('user', 'assistant')),
  content     text not null,
  model       text,
  created_at  timestamptz not null default now()
);

create index if not exists nari_chat_messages_thread_created_idx
  on public.nari_chat_messages (thread_id, created_at);

alter table public.nari_chat_threads enable row level security;
alter table public.nari_chat_messages enable row level security;

drop policy if exists "nari_chat_threads_owner_all" on public.nari_chat_threads;
create policy "nari_chat_threads_owner_all"
  on public.nari_chat_threads
  for all
  using (owner_id = auth.uid())
  with check (owner_id = auth.uid());

drop policy if exists "nari_chat_messages_owner_all" on public.nari_chat_messages;
create policy "nari_chat_messages_owner_all"
  on public.nari_chat_messages
  for all
  using (
    exists (
      select 1
      from public.nari_chat_threads t
      where t.id = nari_chat_messages.thread_id
        and t.owner_id = auth.uid()
    )
  )
  with check (
    exists (
      select 1
      from public.nari_chat_threads t
      where t.id = nari_chat_messages.thread_id
        and t.owner_id = auth.uid()
    )
  );

-- Keep the thread's updated_at fresh so "recent" sorts honestly.
create or replace function public.nari_chat_touch_thread()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.nari_chat_threads
     set updated_at = now()
   where id = new.thread_id;
  return new;
end;
$$;

drop trigger if exists nari_chat_messages_touch_thread on public.nari_chat_messages;
create trigger nari_chat_messages_touch_thread
  after insert on public.nari_chat_messages
  for each row execute function public.nari_chat_touch_thread();
