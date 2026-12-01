create table if not exists public.venues (
  id text primary key,
  name text not null,
  description text not null default '',
  country text not null,
  region text not null,
  city text not null,
  address text not null,
  latitude double precision not null,
  longitude double precision not null,
  map_x double precision not null default 50,
  map_y double precision not null default 50,
  capacity integer not null check (capacity >= 0),
  event_types text[] not null default '{}',
  facilities text[] not null default '{}',
  booking_charge numeric(12, 2) not null check (booking_charge >= 0),
  currency text not null check (currency in ('GHS', 'USD', 'GBP', 'NGN', 'EUR')),
  planning_contact jsonb not null default '{}'::jsonb,
  visual_theme text not null,
  images jsonb not null default '{}'::jsonb,
  status text not null check (status in ('approved', 'pending_approval', 'changes_requested', 'rejected')),
  admin_note text,
  bot_report jsonb not null default '{}'::jsonb,
  rating numeric(3, 2) not null default 0 check (rating between 0 and 5),
  review_count integer not null default 0 check (review_count >= 0),
  owner_id text not null,
  owner_name text not null,
  created_at timestamptz not null
);

create table if not exists public.venue_booked_dates (
  venue_id text not null references public.venues(id) on delete cascade,
  event_date date not null,
  primary key (venue_id, event_date)
);

create table if not exists public.bookings (
  id text primary key,
  venue_id text not null references public.venues(id) on delete restrict,
  venue_name text not null,
  venue_city text not null,
  owner_id text not null,
  booker_id text not null,
  booker_name text not null,
  booker_contact text not null default '',
  event_date date not null,
  event_type text not null,
  guest_count integer not null check (guest_count >= 0),
  amount numeric(12, 2) not null check (amount >= 0),
  currency text not null check (currency in ('GHS', 'USD', 'GBP', 'NGN', 'EUR')),
  payment_method text not null check (payment_method in ('mtn_momo', 'telecel_cash', 'bank_transfer')),
  payment_reference text not null,
  proof_image text not null,
  proof_file_name text not null,
  status text not null check (status in ('payment_uploaded', 'confirmed', 'disputed', 'rejected')),
  dispute_reason text,
  resolution_note text,
  created_at timestamptz not null
);

create table if not exists public.verified_reviews (
  id text primary key,
  venue_id text not null references public.venues(id) on delete cascade,
  booking_id text not null unique,
  booker_name text not null,
  rating integer not null check (rating between 1 and 5),
  comment text not null default '',
  event_type text not null,
  created_at timestamptz not null
);

create table if not exists public.app_notifications (
  id text primary key,
  target_role text not null check (target_role in ('booker', 'owner', 'admin', 'all')),
  title text not null,
  message text not null,
  channel text not null check (channel in ('In-App', 'SMS', 'Email')),
  is_read boolean not null default false,
  created_at timestamptz not null
);

create table if not exists public.audit_logs (
  id text primary key,
  actor text not null,
  action text not null,
  target text not null,
  detail text not null,
  created_at timestamptz not null
);

create table if not exists public.owner_subscriptions (
  owner_id text primary key,
  plan text not null check (plan in ('standard_trial', 'standard', 'super_package')),
  trial_days_remaining integer not null default 0 check (trial_days_remaining >= 0),
  status text not null check (status in ('trialing', 'active')),
  next_billing_date date not null
);

create index if not exists venues_status_city_idx on public.venues(status, city);
create index if not exists venues_owner_id_idx on public.venues(owner_id);
create index if not exists bookings_venue_event_status_idx on public.bookings(venue_id, event_date, status);
create index if not exists bookings_booker_id_idx on public.bookings(booker_id);
create index if not exists bookings_owner_id_idx on public.bookings(owner_id);
create unique index if not exists bookings_one_active_per_venue_date_idx
  on public.bookings(venue_id, event_date)
  where status in ('payment_uploaded', 'confirmed');
create index if not exists verified_reviews_venue_id_idx on public.verified_reviews(venue_id);
create index if not exists app_notifications_target_read_idx on public.app_notifications(target_role, is_read);
create index if not exists audit_logs_created_at_idx on public.audit_logs(created_at desc);

alter table public.venues enable row level security;
alter table public.venue_booked_dates enable row level security;
alter table public.bookings enable row level security;
alter table public.verified_reviews enable row level security;
alter table public.app_notifications enable row level security;
alter table public.audit_logs enable row level security;
alter table public.owner_subscriptions enable row level security;
