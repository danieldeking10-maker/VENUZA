import { createHash } from 'crypto';
import type {
  AccountRestriction,
  Booking,
  BookingAgreement,
  BookingStatus,
  DigitalPaymentReceipt,
  OwnerAccountStanding,
  Venue,
  VenuzaDatabase,
} from '../src/types/venuza.js';

export const NON_CUSTODIAL_NOTICE =
  'Venuza verifies payments made directly to the verified event centre owner. Venuza does not hold customer funds or act as a custodial escrow wallet.';

export const PROTECTION_AGREEMENT_VERSION = 'v1.2-protection';

export const PROTECTION_CANCELLATION_POLICY =
  'Confirmed paid bookings lock the venue date exclusively. Owners cannot double-book or silently unlock confirmed dates without an auditable amendment/cancellation record.';

export const PROTECTION_COMPENSATION_POLICY =
  'Combined Protection Policy (Option D): If a centre owner fails to provide a confirmed paid venue, Venuza may restrict new owner bookings during investigation, require full refund of amounts paid, facilitate alternative venue matching, and assess documented replacement cost differences and compensation.';

export const LOCKING_BOOKING_STATUSES: BookingStatus[] = [
  'pending',
  'awaiting_payment',
  'payment_pending',
  'payment_uploaded',
  'confirmed',
  'event_in_progress',
  'awaiting_completion_review',
  'completed',
  'disputed',
];

export const CONFIRMED_ACTIVE_STATUSES: BookingStatus[] = [
  'confirmed',
  'event_in_progress',
  'awaiting_completion_review',
  'completed',
];

function parseTimeToMinutes(timeStr: string | undefined, fallbackMinutes: number): number {
  if (!timeStr) return fallbackMinutes;
  const match = /^(\d{1,2}):(\d{2})$/.exec(timeStr.trim());
  if (!match) return fallbackMinutes;
  const hours = Number(match[1]);
  const mins = Number(match[2]);
  if (hours < 0 || hours > 23 || mins < 0 || mins > 59) return fallbackMinutes;
  return hours * 60 + mins;
}

export function generateCheckinCredentials(
  bookingId: string,
  venueId: string,
  eventDate: string,
): { checkinCode: string; qrToken: string } {
  const hash = createHash('sha256')
    .update(`${bookingId}|${venueId}|${eventDate}|venuza-protection`)
    .digest('hex')
    .slice(0, 6)
    .toUpperCase();
  const checkinCode = `VNZ-${hash}`;
  return {
    checkinCode,
    qrToken: `VENUZA:${bookingId}:${checkinCode}`,
  };
}

export function buildDigitalReceipt(
  booking: Booking,
  venue: Pick<Venue, 'name' | 'city'> | undefined,
  providerLabel: string,
  transactionReference?: string,
): DigitalPaymentReceipt {
  const shortHash = createHash('sha256')
    .update(`${booking.id}|${booking.paymentReference}`)
    .digest('hex')
    .slice(0, 8)
    .toUpperCase();

  return {
    receiptNumber: `RCP-${shortHash}`,
    bookingId: booking.id,
    venueName: booking.venueName || venue?.name || 'Event Centre',
    venueCity: booking.venueCity || venue?.city || '',
    amountPaid: booking.amount,
    currency: booking.currency,
    outstandingBalance: booking.outstandingBalance ?? 0,
    paymentDate: booking.receipt?.paymentDate || booking.createdAt || new Date().toISOString(),
    transactionReference: transactionReference || booking.paymentReference,
    provider: providerLabel,
    eventDate: booking.eventDate,
    eventStartTime: booking.eventStartTime || '09:00',
    eventEndTime: booking.eventEndTime || '22:00',
    nonCustodialNotice: NON_CUSTODIAL_NOTICE,
    issuedAt: booking.receipt?.issuedAt || new Date().toISOString(),
  };
}

export function createBookingAgreementRecord(
  booking: Booking,
  venue: Venue,
): BookingAgreement {
  return {
    id: booking.agreementId || `agr-${booking.id}`,
    bookingId: booking.id,
    venueId: venue.id,
    venueName: venue.name,
    bookerId: booking.bookerUserId || booking.bookerId,
    ownerId: venue.ownerUserId || venue.ownerId,
    version: PROTECTION_AGREEMENT_VERSION,
    agreedAmount: booking.amount,
    currency: booking.currency,
    eventDate: booking.eventDate,
    eventStartTime: booking.eventStartTime || '09:00',
    eventEndTime: booking.eventEndTime || '22:00',
    setupBufferHours: booking.setupBufferHours ?? venue.setupBufferHours ?? 2,
    cleanupBufferHours: booking.cleanupBufferHours ?? venue.cleanupBufferHours ?? 2,
    cancellationPolicy: venue.cancellationPolicy || PROTECTION_CANCELLATION_POLICY,
    compensationPolicy: PROTECTION_COMPENSATION_POLICY,
    nonCustodialNotice: NON_CUSTODIAL_NOTICE,
    bookerAcceptedAt: booking.agreementAcceptedAt || booking.createdAt || new Date().toISOString(),
    ownerPolicyAcceptedAt: venue.createdAt || booking.createdAt || new Date().toISOString(),
  };
}

export function isOwnerAccountRestricted(
  db: VenuzaDatabase,
  ownerId: string,
  venue?: Venue,
): {
  restricted: boolean;
  standing: OwnerAccountStanding;
  reason?: string;
  restriction?: AccountRestriction;
} {
  const restrictions = db.accountRestrictions ?? [];
  const activeRestriction = restrictions.find(
    (r) =>
      r.active &&
      r.standing !== 'active' &&
      (r.ownerId === ownerId ||
        (venue && (r.ownerId === venue.ownerId || r.ownerId === venue.ownerUserId))),
  );

  if (activeRestriction) {
    return {
      restricted: true,
      standing: activeRestriction.standing,
      reason: activeRestriction.reason,
      restriction: activeRestriction,
    };
  }

  if (venue?.accountStanding && venue.accountStanding !== 'active') {
    return {
      restricted: true,
      standing: venue.accountStanding,
      reason:
        venue.restrictionReason ||
        'Booking privileges are temporarily restricted pending an incident investigation.',
    };
  }

  return {
    restricted: false,
    standing: 'active',
  };
}

export function hasScheduleConflict(
  db: VenuzaDatabase,
  venue: Venue,
  eventDate: string,
  startTime = '09:00',
  endTime = '22:00',
  setupHours = venue.setupBufferHours ?? 2,
  cleanupHours = venue.cleanupBufferHours ?? 2,
  ignoreBookingId?: string,
): { conflict: boolean; reason?: string } {
  const reqStart = Math.max(0, parseTimeToMinutes(startTime, 9 * 60) - setupHours * 60);
  const reqEnd = Math.min(24 * 60, parseTimeToMinutes(endTime, 22 * 60) + cleanupHours * 60);

  if (reqEnd <= reqStart) {
    return {
      conflict: true,
      reason: 'Event end time must be after the start time.',
    };
  }

  const activeBookingsSameDay = db.bookings.filter(
    (b) =>
      b.id !== ignoreBookingId &&
      b.venueId === venue.id &&
      b.eventDate === eventDate &&
      LOCKING_BOOKING_STATUSES.includes(b.status),
  );

  for (const existing of activeBookingsSameDay) {
    const exStart = Math.max(
      0,
      parseTimeToMinutes(existing.eventStartTime, 9 * 60) -
        (existing.setupBufferHours ?? venue.setupBufferHours ?? 2) * 60,
    );
    const exEnd = Math.min(
      24 * 60,
      parseTimeToMinutes(existing.eventEndTime, 22 * 60) +
        (existing.cleanupBufferHours ?? venue.cleanupBufferHours ?? 2) * 60,
    );

    if (reqStart < exEnd && reqEnd > exStart) {
      return {
        conflict: true,
        reason:
          existing.status === 'payment_uploaded'
            ? 'Another booker has already submitted payment proof for this date and is awaiting verification.'
            : existing.status === 'payment_pending' || existing.status === 'awaiting_payment'
              ? 'This date is temporarily reserved while another booker completes payment verification.'
              : `This venue schedule conflicts with a locked booking (${existing.eventStartTime || '09:00'}–${existing.eventEndTime || '22:00'} including setup/cleanup buffers).`,
      };
    }
  }

  // If the date is manually blocked on the venue calendar without a matching active booking record
  if (venue.bookedDates.includes(eventDate)) {
    return {
      conflict: true,
      reason: 'This date is already locked on the venue availability calendar.',
    };
  }

  return { conflict: false };
}

export function findComparableAlternativeVenues(
  db: VenuzaDatabase,
  sourceVenue: Venue | undefined,
  eventDate: string,
  minCapacity = 50,
): Venue[] {
  const candidates = db.venues.filter((v) => {
    if (v.status !== 'approved') return false;
    if (sourceVenue && v.id === sourceVenue.id) return false;
    const ownerCheck = isOwnerAccountRestricted(db, v.ownerUserId || v.ownerId, v);
    if (ownerCheck.restricted) return false;
    if (v.capacity < Math.max(20, Math.round(minCapacity * 0.7))) return false;
    const conflict = hasScheduleConflict(db, v, eventDate);
    return !conflict.conflict;
  });

  return candidates.sort((a, b) => {
    const score = (v: Venue) => {
      let s = 0;
      if (sourceVenue && v.city.toLowerCase() === sourceVenue.city.toLowerCase()) s += 40;
      else if (sourceVenue && v.region.toLowerCase() === sourceVenue.region.toLowerCase()) s += 20;
      else if (sourceVenue && v.country.toLowerCase() === sourceVenue.country.toLowerCase()) s += 10;
      if (sourceVenue && v.currency === sourceVenue.currency) s += 8;
      s += Number(v.rating || 0) * 3;
      return s;
    };
    return score(b) - score(a);
  });
}

export function normalizeProtectionDatabase(rawDb: VenuzaDatabase): VenuzaDatabase {
  const db: VenuzaDatabase = {
    venues: Array.isArray(rawDb.venues) ? rawDb.venues : [],
    bookings: Array.isArray(rawDb.bookings) ? rawDb.bookings : [],
    reviews: Array.isArray(rawDb.reviews) ? rawDb.reviews : [],
    notifications: Array.isArray(rawDb.notifications) ? rawDb.notifications : [],
    auditLogs: Array.isArray(rawDb.auditLogs) ? rawDb.auditLogs : [],
    subscriptions: Array.isArray(rawDb.subscriptions) ? rawDb.subscriptions : [],
    agreements: Array.isArray(rawDb.agreements) ? rawDb.agreements : [],
    payments: Array.isArray(rawDb.payments) ? rawDb.payments : [],
    paymentEvents: Array.isArray(rawDb.paymentEvents) ? rawDb.paymentEvents : [],
    incidents: Array.isArray(rawDb.incidents) ? rawDb.incidents : [],
    incidentEvidence: Array.isArray(rawDb.incidentEvidence) ? rawDb.incidentEvidence : [],
    refunds: Array.isArray(rawDb.refunds) ? rawDb.refunds : [],
    compensationClaims: Array.isArray(rawDb.compensationClaims) ? rawDb.compensationClaims : [],
    ownerViolations: Array.isArray(rawDb.ownerViolations) ? rawDb.ownerViolations : [],
    accountRestrictions: Array.isArray(rawDb.accountRestrictions) ? rawDb.accountRestrictions : [],
    completionConfirmations: Array.isArray(rawDb.completionConfirmations)
      ? rawDb.completionConfirmations
      : [],
  };

  const nowMs = Date.now();

  // Auto-release expired temporary payment reservations
  for (const booking of db.bookings) {
    if (
      (booking.status === 'payment_pending' || booking.status === 'awaiting_payment') &&
      booking.reservationExpiresAt &&
      Date.parse(booking.reservationExpiresAt) <= nowMs
    ) {
      booking.status = 'rejected';
      booking.resolutionNote =
        booking.resolutionNote || 'Temporary payment reservation expired without provider verification.';
      const venue = db.venues.find((v) => v.id === booking.venueId);
      if (venue) {
        const otherLocks = db.bookings.some(
          (other) =>
            other.id !== booking.id &&
            other.venueId === venue.id &&
            other.eventDate === booking.eventDate &&
            LOCKING_BOOKING_STATUSES.includes(other.status),
        );
        if (!otherLocks) {
          venue.bookedDates = venue.bookedDates.filter((d) => d !== booking.eventDate);
        }
      }
    }
  }

  // Ensure venue protection defaults reflect active restrictions
  for (const venue of db.venues) {
    if (!venue.verificationStatus) {
      venue.verificationStatus = venue.status === 'approved' ? 'verified_property' : 'pending_review';
    }
    if (typeof venue.payoutAccountVerified !== 'boolean') {
      venue.payoutAccountVerified = Boolean(
        venue.planningContact?.momoNumber || venue.planningContact?.bankAccount,
      );
    }
    if (!venue.setupBufferHours && venue.setupBufferHours !== 0) venue.setupBufferHours = 2;
    if (!venue.cleanupBufferHours && venue.cleanupBufferHours !== 0) venue.cleanupBufferHours = 2;
    if (!venue.cancellationPolicy) venue.cancellationPolicy = PROTECTION_CANCELLATION_POLICY;

    const restriction = (db.accountRestrictions ?? []).find(
      (r) =>
        r.active &&
        r.standing !== 'active' &&
        (r.ownerId === venue.ownerId || r.ownerId === venue.ownerUserId),
    );
    if (restriction) {
      venue.accountStanding = restriction.standing;
      venue.restrictionReason = restriction.reason;
    } else if (!venue.accountStanding) {
      venue.accountStanding = 'active';
    }
  }

  // Ensure confirmed/active bookings have receipt, check-in QR credentials, and agreement record
  for (const booking of db.bookings) {
    const venue = db.venues.find((v) => v.id === booking.venueId);
    if (!booking.eventStartTime) booking.eventStartTime = '09:00';
    if (!booking.eventEndTime) booking.eventEndTime = '22:00';
    if (booking.setupBufferHours === undefined) booking.setupBufferHours = venue?.setupBufferHours ?? 2;
    if (booking.cleanupBufferHours === undefined) booking.cleanupBufferHours = venue?.cleanupBufferHours ?? 2;
    if (booking.outstandingBalance === undefined) booking.outstandingBalance = 0;

    if (CONFIRMED_ACTIVE_STATUSES.includes(booking.status)) {
      if (!booking.checkinCode || !booking.qrToken) {
        const creds = generateCheckinCredentials(booking.id, booking.venueId, booking.eventDate);
        booking.checkinCode = booking.checkinCode || creds.checkinCode;
        booking.qrToken = booking.qrToken || creds.qrToken;
      }
      if (!booking.receipt) {
        const providerLabel =
          booking.paymentMethod === 'paystack'
            ? 'Paystack Verified Settlement'
            : booking.paymentMethod === 'mtn_momo'
              ? 'MTN MoMo Owner-Verified Ledger'
              : booking.paymentMethod === 'telecel_cash'
                ? 'Telecel Cash Owner-Verified Ledger'
                : 'Bank Transfer Owner-Verified Ledger';
        booking.receipt = buildDigitalReceipt(booking, venue, providerLabel);
      }
      if (venue && !(db.agreements ?? []).some((a) => a.bookingId === booking.id)) {
        const agr = createBookingAgreementRecord(booking, venue);
        booking.agreementId = agr.id;
        booking.agreementAcceptedAt = agr.bookerAcceptedAt;
        db.agreements!.push(agr);
      }
    }
  }

  return db;
}

export function getVerificationSourceLabel(method: Booking['paymentMethod']): string {
  switch (method) {
    case 'paystack':
      return 'Paystack Provider Verification';
    case 'mtn_momo':
      return 'MTN MoMo Verified Transfer';
    case 'telecel_cash':
      return 'Telecel Cash Verified Transfer';
    default:
      return 'Bank Transfer Verified Settlement';
  }
}
