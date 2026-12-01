create table if not exists public.venuza_app_state (
  id text primary key,
  data jsonb not null,
  updated_at timestamptz not null default timezone('utc', now())
);

alter table public.venuza_app_state enable row level security;
