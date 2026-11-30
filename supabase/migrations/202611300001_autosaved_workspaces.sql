-- Per-user autosaved workspace snapshots for drafts and generated work.
create table if not exists public.work_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  module text not null check (char_length(module) between 1 and 80),
  payload jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now(),
  unique (user_id, module)
);
create index if not exists work_items_user_updated_idx on public.work_items(user_id, updated_at desc);
alter table public.work_items enable row level security;
create policy "Users manage own work items" on public.work_items
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
grant select, insert, update, delete on public.work_items to authenticated;
