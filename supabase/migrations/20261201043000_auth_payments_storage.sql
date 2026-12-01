create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  full_name text not null default '',
  phone text,
  role text not null default 'booker' check (role in ('booker', 'owner', 'admin')),
  roles text[] not null default array['booker']::text[],
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  constraint profiles_roles_valid check (
    roles <@ array['booker', 'owner', 'admin']::text[]
    and role = any(roles)
  )
);

alter table public.profiles add column if not exists roles text[] not null default array['booker']::text[];
alter table public.profiles drop constraint if exists profiles_roles_valid;
alter table public.profiles add constraint profiles_roles_valid check (
  roles <@ array['booker', 'owner', 'admin']::text[]
  and role = any(roles)
);

alter table public.profiles enable row level security;
drop policy if exists profiles_read_own on public.profiles;
create policy profiles_read_own on public.profiles
  for select to authenticated using (id = auth.uid());
revoke insert, update, delete on public.profiles from anon, authenticated;
grant select on public.profiles to authenticated;

create or replace function public.create_profile_for_auth_user()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  insert into public.profiles (id, email, full_name, role, roles)
  values (
    new.id,
    coalesce(new.email, ''),
    coalesce(new.raw_user_meta_data ->> 'full_name', ''),
    case
      when new.raw_user_meta_data ->> 'requested_role' = 'owner' then 'owner'
      else 'booker'
    end,
    case
      when new.raw_user_meta_data ->> 'requested_role' = 'owner'
        then array['booker', 'owner']::text[]
      else array['booker']::text[]
    end
  )
  on conflict (id) do update
    set email = excluded.email,
        full_name = excluded.full_name;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created_venuza on auth.users;
create trigger on_auth_user_created_venuza
  after insert on auth.users
  for each row execute function public.create_profile_for_auth_user();

insert into public.profiles (id, email, full_name)
select
  id,
  coalesce(email, ''),
  coalesce(raw_user_meta_data ->> 'full_name', '')
from auth.users
on conflict (id) do nothing;

alter table public.venues
  add column if not exists owner_user_id uuid references auth.users(id) on delete set null;
alter table public.bookings
  add column if not exists owner_user_id uuid references auth.users(id) on delete set null,
  add column if not exists booker_user_id uuid references auth.users(id) on delete set null;
alter table public.app_notifications
  add column if not exists recipient_user_id uuid references auth.users(id) on delete cascade;
alter table public.owner_subscriptions
  add column if not exists owner_user_id uuid references auth.users(id) on delete set null;
alter table public.venue_booked_dates
  add column if not exists source_booking_id text references public.bookings(id) on delete set null;

alter table public.bookings alter column proof_image drop not null;
alter table public.bookings drop constraint if exists bookings_status_check;
alter table public.bookings add constraint bookings_status_check
  check (status in ('payment_pending', 'payment_uploaded', 'confirmed', 'disputed', 'rejected'));
alter table public.bookings drop constraint if exists bookings_payment_method_check;
alter table public.bookings add constraint bookings_payment_method_check
  check (payment_method in ('mtn_momo', 'telecel_cash', 'bank_transfer', 'paystack'));
drop index if exists public.bookings_one_active_per_venue_date_idx;
create unique index bookings_one_active_per_venue_date_idx
  on public.bookings(venue_id, event_date)
  where status in ('payment_pending', 'payment_uploaded', 'confirmed');

create table if not exists public.payment_transactions (
  id uuid primary key default gen_random_uuid(),
  booking_id text not null unique references public.bookings(id) on delete cascade,
  provider text not null check (provider = 'paystack'),
  reference text not null unique,
  amount_minor bigint not null check (amount_minor > 0),
  currency text not null check (currency in ('GHS', 'NGN')),
  status text not null default 'pending'
    check (status in ('pending', 'success', 'failed', 'refund_required')),
  provider_transaction_id text,
  gateway_response jsonb,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  paid_at timestamptz,
  expires_at timestamptz not null default (now() + interval '30 minutes')
);

create index if not exists payment_transactions_status_created_idx
  on public.payment_transactions(status, created_at);
alter table public.payment_transactions enable row level security;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'booking-proofs',
  'booking-proofs',
  false,
  5242880,
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update
  set public = false,
      file_size_limit = excluded.file_size_limit,
      allowed_mime_types = excluded.allowed_mime_types;

create or replace function public.create_paystack_booking(
  p_booking jsonb,
  p_reference text
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_venue public.venues%rowtype;
  v_booking public.bookings%rowtype;
  v_amount_minor bigint;
begin
  update public.payment_transactions
     set status = 'failed',
         updated_at = timezone('utc', now())
   where status = 'pending'
     and expires_at <= now();

  update public.bookings
     set status = 'rejected'
   where status = 'payment_pending'
     and id in (
       select booking_id
         from public.payment_transactions
        where status = 'failed'
          and expires_at <= now()
     );

  delete from public.venue_booked_dates
   where source_booking_id in (
     select booking_id
       from public.payment_transactions
      where status = 'failed'
        and expires_at <= now()
   );

  select *
    into v_venue
    from public.venues
   where id = p_booking ->> 'venueId'
     and status = 'approved'
   for update;

  if not found then
    raise exception 'Venue is unavailable for booking' using errcode = 'P0002';
  end if;
  if v_venue.currency not in ('GHS', 'NGN') then
    raise exception 'Paystack does not support this venue currency' using errcode = '22023';
  end if;

  if exists (
    select 1
      from public.venue_booked_dates
     where venue_id = v_venue.id
       and event_date = (p_booking ->> 'eventDate')::date
  ) then
    raise exception 'Venue date is already booked' using errcode = '23505';
  end if;

  v_amount_minor := round(v_venue.booking_charge * 100)::bigint;
  if v_amount_minor < 1 then
    raise exception 'Booking price is invalid' using errcode = '22023';
  end if;

  insert into public.bookings (
    id, venue_id, venue_name, venue_city, owner_id, owner_user_id,
    booker_id, booker_user_id, booker_name, booker_contact, event_date,
    event_type, guest_count, amount, currency, payment_method,
    payment_reference, proof_image, proof_file_name, status, created_at
  )
  values (
    p_booking ->> 'id', v_venue.id, v_venue.name, v_venue.city, v_venue.owner_id,
    v_venue.owner_user_id, p_booking ->> 'bookerId',
    (p_booking ->> 'bookerId')::uuid, p_booking ->> 'bookerName',
    coalesce(p_booking ->> 'bookerContact', ''), (p_booking ->> 'eventDate')::date,
    coalesce(p_booking ->> 'eventType', 'Conference'),
    coalesce((p_booking ->> 'guestCount')::integer, 100),
    v_venue.booking_charge, v_venue.currency, 'paystack', p_reference, null, null,
    'payment_pending', timezone('utc', now())
  )
  returning * into v_booking;

  insert into public.venue_booked_dates (venue_id, event_date, source_booking_id)
  values (v_venue.id, v_booking.event_date, v_booking.id);

  insert into public.payment_transactions (
    booking_id, provider, reference, amount_minor, currency
  )
  values (
    v_booking.id, 'paystack', p_reference, v_amount_minor, v_venue.currency
  );

  return jsonb_build_object(
    'booking', to_jsonb(v_booking),
    'amount_minor', v_amount_minor,
    'currency', v_venue.currency
  );
end;
$$;

create or replace function public.complete_paystack_payment(
  p_reference text,
  p_success boolean,
  p_provider_transaction_id text,
  p_amount_minor bigint,
  p_currency text,
  p_gateway_response jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_payment public.payment_transactions%rowtype;
  v_booking public.bookings%rowtype;
begin
  select *
    into v_payment
    from public.payment_transactions
   where reference = p_reference
   for update;

  if not found then
    raise exception 'Payment reference not found' using errcode = 'P0002';
  end if;
  if v_payment.amount_minor <> p_amount_minor or v_payment.currency <> p_currency then
    raise exception 'Verified payment amount or currency does not match the reservation'
      using errcode = '22023';
  end if;

  if v_payment.status <> 'pending' then
    if v_payment.status = 'failed' and p_success then
      begin
        update public.payment_transactions
           set status = 'success',
               provider_transaction_id = p_provider_transaction_id,
               gateway_response = p_gateway_response,
               updated_at = timezone('utc', now()),
               paid_at = timezone('utc', now())
         where id = v_payment.id;

        update public.bookings
           set status = 'confirmed'
         where id = v_payment.booking_id
         returning * into v_booking;

        insert into public.venue_booked_dates (venue_id, event_date, source_booking_id)
        values (v_booking.venue_id, v_booking.event_date, v_booking.id);

        return jsonb_build_object('booking', to_jsonb(v_booking), 'completed', true);
      exception when unique_violation then
        update public.payment_transactions
           set status = 'refund_required',
               provider_transaction_id = p_provider_transaction_id,
               gateway_response = p_gateway_response,
               updated_at = timezone('utc', now()),
               paid_at = timezone('utc', now())
         where id = v_payment.id;

        insert into public.app_notifications (
          id, target_role, title, message, channel, is_read, created_at
        )
        values (
          gen_random_uuid()::text, 'admin', 'Payment requires refund review',
          'A late Paystack payment succeeded after its venue date was released.',
          'In-App', false, timezone('utc', now())
        );

        select * into v_booking
          from public.bookings
         where id = v_payment.booking_id;
        return jsonb_build_object(
          'booking', to_jsonb(v_booking),
          'completed', true,
          'refund_required', true
        );
      end;
    end if;

    select * into v_booking
      from public.bookings
     where id = v_payment.booking_id;
    return jsonb_build_object(
      'booking', to_jsonb(v_booking),
      'completed', false,
      'refund_required', v_payment.status = 'refund_required'
    );
  end if;

  update public.payment_transactions
     set status = case when p_success then 'success' else 'failed' end,
         provider_transaction_id = p_provider_transaction_id,
         gateway_response = p_gateway_response,
         updated_at = timezone('utc', now()),
         paid_at = case when p_success then timezone('utc', now()) else null end
   where id = v_payment.id;

  if p_success then
    update public.bookings
       set status = 'confirmed'
     where id = v_payment.booking_id
     returning * into v_booking;
    update public.venue_booked_dates
       set source_booking_id = v_booking.id
     where venue_id = v_booking.venue_id
       and event_date = v_booking.event_date;

    insert into public.app_notifications (
      id, target_role, recipient_user_id, title, message, channel, is_read, created_at
    )
    values
      (
        gen_random_uuid()::text, 'booker', v_booking.booker_user_id,
        'Payment confirmed', 'Your venue booking payment has been confirmed.',
        'In-App', false, timezone('utc', now())
      ),
      (
        gen_random_uuid()::text, 'owner', v_booking.owner_user_id,
        'New paid booking', 'A booking payment for your venue has been confirmed.',
        'In-App', false, timezone('utc', now())
      );
  else
    update public.bookings
       set status = 'rejected'
     where id = v_payment.booking_id
     returning * into v_booking;

    delete from public.venue_booked_dates
     where venue_id = v_booking.venue_id
       and event_date = v_booking.event_date
       and source_booking_id = v_booking.id;
  end if;

  return jsonb_build_object('booking', to_jsonb(v_booking), 'completed', true);
end;
$$;

revoke all on function public.create_paystack_booking(jsonb, text) from public, anon, authenticated;
revoke all on function public.complete_paystack_payment(text, boolean, text, bigint, text, jsonb) from public, anon, authenticated;
grant execute on function public.create_paystack_booking(jsonb, text) to service_role;
grant execute on function public.complete_paystack_payment(text, boolean, text, bigint, text, jsonb) to service_role;
