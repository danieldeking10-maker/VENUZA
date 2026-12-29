-- ============================================================================
-- VENUZA VENUE PROTECTION ENGINE MIGRATION (2026-12-14)
-- Implements non-custodial payment evidence verification, date-locking with
-- start/end/buffer windows, digital booking agreements, QR/OTP event-day
-- check-in, dual event completion confirmation, incident reporting, Option D
-- temporary owner restrictions, refunds, combined compensation claims, and
-- owner violation tracking.
-- ============================================================================

-- 1. Extend venues with accountability & buffer defaults
alter table public.venues
  add column if not exists verification_status text not null default 'verified_property'
    check (verification_status in ('verified_property', 'pending_review')),
  add column if not exists payout_account_verified boolean not null default true,
  add column if not exists account_standing text not null default 'active'
    check (account_standing in ('active', 'restricted', 'suspended')),
  add column if not exists restriction_reason text,
  add column if not exists setup_buffer_hours integer not null default 2 check (setup_buffer_hours >= 0),
  add column if not exists cleanup_buffer_hours integer not null default 2 check (cleanup_buffer_hours >= 0),
  add column if not exists cancellation_policy text not null default 'Full refund + documented replacement difference on owner failure; 7-day notice for booker amendments.';

-- 2. Extend bookings with full lifecycle statuses, time windows, receipt, QR check-in & dual completion
alter table public.bookings
  add column if not exists event_start_time text not null default '09:00',
  add column if not exists event_end_time text not null default '22:00',
  add column if not exists setup_buffer_hours integer not null default 2,
  add column if not exists cleanup_buffer_hours integer not null default 2,
  add column if not exists outstanding_balance numeric(12, 2) not null default 0,
  add column if not exists agreement_id text,
  add column if not exists agreement_accepted_at timestamptz,
  add column if not exists digital_receipt jsonb,
  add column if not exists checkin_code text,
  add column if not exists qr_token text,
  add column if not exists checked_in_at timestamptz,
  add column if not exists checked_in_by text,
  add column if not exists booker_confirmed_completion_at timestamptz,
  add column if not exists owner_confirmed_completion_at timestamptz,
  add column if not exists reservation_expires_at timestamptz,
  add column if not exists amended_at timestamptz,
  add column if not exists amendment_reason text,
  add column if not exists cancelled_at timestamptz,
  add column if not exists cancellation_reason text;

alter table public.bookings drop constraint if exists bookings_status_check;
alter table public.bookings add constraint bookings_status_check
  check (status in (
    'pending',
    'awaiting_payment',
    'payment_pending',
    'payment_uploaded',
    'confirmed',
    'event_in_progress',
    'awaiting_completion_review',
    'completed',
    'disputed',
    'failed',
    'cancelled',
    'refund_pending',
    'refund_completed',
    'rejected'
  ));

drop index if exists public.bookings_one_active_per_venue_date_idx;
create unique index bookings_one_active_per_venue_date_idx
  on public.bookings(venue_id, event_date)
  where status in (
    'pending',
    'awaiting_payment',
    'payment_pending',
    'payment_uploaded',
    'confirmed',
    'event_in_progress',
    'awaiting_completion_review',
    'completed',
    'disputed'
  );

-- 3. Venue availability & window locks
create table if not exists public.venue_availability (
  id text primary key,
  venue_id text not null references public.venues(id) on delete cascade,
  event_date date not null,
  start_time text not null default '09:00',
  end_time text not null default '22:00',
  setup_buffer_hours integer not null default 2,
  cleanup_buffer_hours integer not null default 2,
  lock_type text not null check (lock_type in ('temporary_hold', 'confirmed_booking', 'owner_blocked')),
  booking_id text references public.bookings(id) on delete set null,
  expires_at timestamptz,
  created_at timestamptz not null default timezone('utc', now()),
  unique (venue_id, event_date)
);

-- 4. Pre-payment digital booking agreements
create table if not exists public.booking_agreements (
  id text primary key,
  booking_id text not null references public.bookings(id) on delete cascade,
  venue_id text not null references public.venues(id) on delete cascade,
  venue_name text not null,
  booker_id text not null,
  owner_id text not null,
  version text not null default 'v1.2-protection',
  agreed_amount numeric(12, 2) not null,
  currency text not null,
  event_date date not null,
  event_start_time text not null,
  event_end_time text not null,
  setup_buffer_hours integer not null default 2,
  cleanup_buffer_hours integer not null default 2,
  cancellation_policy text not null,
  compensation_policy text not null,
  non_custodial_notice text not null,
  booker_accepted_at timestamptz not null,
  owner_policy_accepted_at timestamptz not null
);

-- 5. Verified payment records & immutable payment event log
create table if not exists public.payments (
  id text primary key,
  booking_id text not null references public.bookings(id) on delete cascade,
  provider text not null,
  reference text not null,
  provider_transaction_id text,
  amount numeric(12, 2) not null,
  currency text not null,
  verification_source text not null check (
    verification_source in (
      'provider_webhook',
      'provider_callback',
      'owner_verified_ledger',
      'admin_reconciled',
      'manual_proof_pending'
    )
  ),
  status text not null check (status in ('pending', 'verified', 'failed', 'refund_required')),
  verified_at timestamptz,
  created_at timestamptz not null default timezone('utc', now())
);

create table if not exists public.payment_events (
  id text primary key,
  payment_id text not null references public.payments(id) on delete cascade,
  booking_id text not null references public.bookings(id) on delete cascade,
  event_type text not null,
  payload_summary text not null,
  created_at timestamptz not null default timezone('utc', now())
);

-- 6. Event completion confirmations (Dual-party)
create table if not exists public.event_completion_confirmations (
  id text primary key,
  booking_id text not null references public.bookings(id) on delete cascade,
  role text not null check (role in ('booker', 'owner')),
  actor_id text not null,
  actor_name text not null,
  confirmed_cleanly boolean not null,
  notes text not null default '',
  submitted_at timestamptz not null default timezone('utc', now()),
  unique (booking_id, role)
);

-- 7. Incidents, evidence, disputes, refunds, compensation claims
create table if not exists public.incidents (
  id text primary key,
  booking_id text not null references public.bookings(id) on delete cascade,
  venue_id text not null references public.venues(id) on delete cascade,
  venue_name text not null,
  booker_id text not null,
  booker_name text not null,
  owner_id text not null,
  owner_name text not null,
  type text not null check (
    type in (
      'venue_unavailable',
      'owner_refused_access',
      'double_booked',
      'payment_dispute',
      'unauthorized_charges',
      'facilities_missing'
    )
  ),
  status text not null check (
    status in (
      'reported',
      'under_investigation',
      'owner_responded',
      'resolved_owner_liable',
      'resolved_emergency',
      'rejected'
    )
  ),
  severity text not null check (severity in ('standard', 'high', 'critical')),
  incident_date text not null,
  description text not null,
  requested_remedy text not null check (requested_remedy in ('refund', 'alternative_venue', 'both')),
  documented_additional_expense numeric(12, 2) not null default 0,
  currency text not null,
  owner_response text,
  owner_responded_at timestamptz,
  admin_decision text,
  admin_notes text,
  alternative_venue_ids text[] not null default '{}',
  owner_auto_restricted boolean not null default false,
  sla_acknowledge_target text not null,
  sla_owner_response_target text not null,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now()),
  resolved_at timestamptz
);

create table if not exists public.incident_evidence (
  id text primary key,
  incident_id text not null references public.incidents(id) on delete cascade,
  uploaded_by_role text not null check (uploaded_by_role in ('booker', 'owner', 'admin')),
  uploaded_by_name text not null,
  file_name text not null,
  image_url text not null,
  caption text not null default '',
  created_at timestamptz not null default timezone('utc', now())
);

create table if not exists public.disputes (
  id text primary key,
  booking_id text not null references public.bookings(id) on delete cascade,
  incident_id text references public.incidents(id) on delete set null,
  opened_by_role text not null check (opened_by_role in ('booker', 'owner', 'admin')),
  reason text not null,
  status text not null check (status in ('open', 'resolved_confirmed', 'resolved_rejected')),
  resolution_note text,
  created_at timestamptz not null default timezone('utc', now()),
  resolved_at timestamptz
);

create table if not exists public.refunds (
  id text primary key,
  booking_id text not null references public.bookings(id) on delete cascade,
  incident_id text references public.incidents(id) on delete set null,
  owner_id text not null,
  booker_id text not null,
  amount numeric(12, 2) not null check (amount >= 0),
  currency text not null,
  status text not null check (
    status in (
      'requested',
      'under_review',
      'approved',
      'awaiting_owner_payment',
      'processing',
      'completed',
      'failed',
      'rejected'
    )
  ),
  reason text not null,
  owner_settlement_note text,
  updated_at timestamptz not null default timezone('utc', now()),
  created_at timestamptz not null default timezone('utc', now())
);

create table if not exists public.compensation_claims (
  id text primary key,
  incident_id text not null references public.incidents(id) on delete cascade,
  booking_id text not null references public.bookings(id) on delete cascade,
  owner_id text not null,
  booker_id text not null,
  currency text not null,
  original_amount_refund numeric(12, 2) not null default 0,
  documented_replacement_cost numeric(12, 2) not null default 0,
  agreed_compensation_fee numeric(12, 2) not null default 0,
  total_payable_by_owner numeric(12, 2) not null default 0,
  replacement_venue_id text,
  replacement_venue_name text,
  status text not null check (
    status in ('under_review', 'approved', 'awaiting_owner_payment', 'settled', 'rejected')
  ),
  notes text not null default '',
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

-- 8. Owner violations & temporary/permanent account restrictions
create table if not exists public.owner_violations (
  id text primary key,
  owner_id text not null,
  owner_name text not null,
  venue_id text not null references public.venues(id) on delete cascade,
  incident_id text not null references public.incidents(id) on delete cascade,
  booking_id text not null references public.bookings(id) on delete cascade,
  violation_type text not null,
  severity text not null check (severity in ('warning', 'major', 'critical')),
  strike_points integer not null default 1 check (strike_points >= 0),
  summary text not null,
  created_at timestamptz not null default timezone('utc', now())
);

create table if not exists public.account_restrictions (
  id text primary key,
  owner_id text not null,
  owner_name text not null,
  standing text not null check (standing in ('active', 'restricted', 'suspended')),
  reason text not null,
  incident_id text references public.incidents(id) on delete set null,
  active boolean not null default true,
  applied_by text not null,
  applied_at timestamptz not null default timezone('utc', now()),
  lifted_at timestamptz,
  lifted_by text
);

-- 9. Protection storage & state persistence table (for unified state hydration if used)
create table if not exists public.venuza_app_state (
  id text primary key,
  data jsonb not null,
  updated_at timestamptz not null default timezone('utc', now())
);

-- 10. Indexes & Row Level Security
create index if not exists incidents_status_created_idx on public.incidents(status, created_at desc);
create index if not exists incidents_owner_id_idx on public.incidents(owner_id);
create index if not exists account_restrictions_owner_active_idx on public.account_restrictions(owner_id, active);
create index if not exists refunds_status_created_idx on public.refunds(status, created_at desc);

alter table public.venue_availability enable row level security;
alter table public.booking_agreements enable row level security;
alter table public.payments enable row level security;
alter table public.payment_events enable row level security;
alter table public.event_completion_confirmations enable row level security;
alter table public.incidents enable row level security;
alter table public.incident_evidence enable row level security;
alter table public.disputes enable row level security;
alter table public.refunds enable row level security;
alter table public.compensation_claims enable row level security;
alter table public.owner_violations enable row level security;
alter table public.account_restrictions enable row level security;
alter table public.venuza_app_state enable row level security;

-- 11. Harden Paystack RPCs to enforce owner account standing & generate check-in codes + digital receipt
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
  v_expires_at timestamptz := now() + interval '30 minutes';
begin
  update public.payment_transactions
     set status = 'failed',
         updated_at = timezone('utc', now())
   where status = 'pending'
     and expires_at <= now();

  update public.bookings
     set status = 'rejected'
   where status in ('payment_pending', 'awaiting_payment')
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

  if v_venue.account_standing in ('restricted', 'suspended')
     or exists (
       select 1
         from public.account_restrictions ar
        where ar.active = true
          and ar.standing in ('restricted', 'suspended')
          and (ar.owner_id = v_venue.owner_id or ar.owner_id = v_venue.owner_user_id::text)
     ) then
    raise exception 'This event centre is temporarily paused while an active booking protection investigation is underway.'
      using errcode = '42501';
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
    event_start_time, event_end_time, setup_buffer_hours, cleanup_buffer_hours,
    event_type, guest_count, amount, outstanding_balance, currency, payment_method,
    payment_reference, proof_image, proof_file_name, status,
    agreement_accepted_at, reservation_expires_at, created_at
  )
  values (
    p_booking ->> 'id', v_venue.id, v_venue.name, v_venue.city, v_venue.owner_id,
    v_venue.owner_user_id, p_booking ->> 'bookerId',
    (p_booking ->> 'bookerId')::uuid, p_booking ->> 'bookerName',
    coalesce(p_booking ->> 'bookerContact', ''), (p_booking ->> 'eventDate')::date,
    coalesce(p_booking ->> 'eventStartTime', '09:00'),
    coalesce(p_booking ->> 'eventEndTime', '22:00'),
    coalesce(v_venue.setup_buffer_hours, 2),
    coalesce(v_venue.cleanup_buffer_hours, 2),
    coalesce(p_booking ->> 'eventType', 'Conference'),
    coalesce((p_booking ->> 'guestCount')::integer, 100),
    v_venue.booking_charge, 0, v_venue.currency, 'paystack', p_reference, '', '',
    'payment_pending', timezone('utc', now()), v_expires_at, timezone('utc', now())
  )
  returning * into v_booking;

  insert into public.venue_booked_dates (venue_id, event_date, source_booking_id)
  values (v_venue.id, v_booking.event_date, v_booking.id);

  insert into public.payment_transactions (
    booking_id, provider, reference, amount_minor, currency, expires_at
  )
  values (
    v_booking.id, 'paystack', p_reference, v_amount_minor, v_venue.currency, v_expires_at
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
  v_checkin_code text;
  v_qr_token text;
  v_receipt jsonb;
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
    v_checkin_code := 'VNZ-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 6));
    v_qr_token := 'VENUZA:' || v_payment.booking_id || ':' || v_checkin_code;

    select * into v_booking from public.bookings where id = v_payment.booking_id;
    v_receipt := jsonb_build_object(
      'receiptNumber', 'RCP-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8)),
      'bookingId', v_booking.id,
      'venueName', v_booking.venue_name,
      'venueCity', v_booking.venue_city,
      'amountPaid', v_booking.amount,
      'currency', v_booking.currency,
      'outstandingBalance', coalesce(v_booking.outstanding_balance, 0),
      'paymentDate', timezone('utc', now()),
      'transactionReference', coalesce(p_provider_transaction_id, p_reference),
      'provider', 'Paystack Verified Settlement',
      'eventDate', v_booking.event_date,
      'eventStartTime', coalesce(v_booking.event_start_time, '09:00'),
      'eventEndTime', coalesce(v_booking.event_end_time, '22:00'),
      'nonCustodialNotice', 'Venuza verified payment directly to the venue owner without holding customer funds.',
      'issuedAt', timezone('utc', now())
    );

    update public.bookings
       set status = 'confirmed',
           checkin_code = coalesce(checkin_code, v_checkin_code),
           qr_token = coalesce(qr_token, v_qr_token),
           digital_receipt = coalesce(digital_receipt, v_receipt)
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
        'Payment verified & digital receipt issued',
        'Verified payment confirmed for ' || v_booking.venue_name || '. Your QR event pass is ready.',
        'In-App', false, timezone('utc', now())
      ),
      (
        gen_random_uuid()::text, 'owner', v_booking.owner_user_id,
        'New confirmed booking locked',
        'Verified payment received for ' || v_booking.venue_name || ' on ' || v_booking.event_date::text || '.',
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
