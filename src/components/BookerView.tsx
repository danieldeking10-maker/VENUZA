import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Calendar,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  FileCheck2,
  Globe,
  Mail,
  MapPin,
  Phone,
  QrCode,
  Search,
  ShieldAlert,
  ShieldCheck,
  SlidersHorizontal,
  Star,
  Upload,
  Users,
  X,
} from 'lucide-react';
import type {
  AuthUser,
  Booking,
  BookingStatus,
  CompensationClaim,
  CurrencyCode,
  PaymentMethod,
  RefundRecord,
  Venue,
  VenueIncident,
  VerifiedReview,
} from '../types/venuza';
import { CURRENCY_META, convertCurrency, formatMoney } from '../utils/currency';
import { normalizeVenuePhotos, readAndCompressImageFile } from '../utils/venuePhotos';
import { VenueSlideshow } from './VenueSlideshow';
import { VenueMap } from './VenueMap';
import {
  BookingAgreementSummary,
  DigitalReceiptModal,
  ReportProblemModal,
  type ReportProblemPayload,
} from './ProtectionModals';

const LOCKING_STATUSES: BookingStatus[] = [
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

const CONFIRMED_STATUSES: BookingStatus[] = [
  'confirmed',
  'event_in_progress',
  'awaiting_completion_review',
  'completed',
];

function getBookingStatusMeta(status: BookingStatus): { label: string; colorClass: string } {
  switch (status) {
    case 'confirmed':
      return { label: 'Confirmed & Locked', colorClass: 'text-emerald-400' };
    case 'event_in_progress':
      return { label: 'Checked In / Event Live', colorClass: 'text-emerald-300' };
    case 'awaiting_completion_review':
      return { label: 'Awaiting Dual Completion', colorClass: 'text-[#f5c04a]' };
    case 'completed':
      return { label: 'Completed & Verified', colorClass: 'text-emerald-400' };
    case 'payment_uploaded':
      return { label: 'Proof Uploaded / Pending Owner Check', colorClass: 'text-[#f5c04a]' };
    case 'payment_pending':
    case 'awaiting_payment':
    case 'pending':
      return { label: 'Payment Verification Pending', colorClass: 'text-[#f5c04a]' };
    case 'refund_pending':
      return { label: 'Refund Pending', colorClass: 'text-amber-300' };
    case 'refund_completed':
      return { label: 'Refund Completed', colorClass: 'text-emerald-400' };
    case 'disputed':
      return { label: 'Under Protection Review', colorClass: 'text-red-400' };
    case 'cancelled':
      return { label: 'Cancelled (Audited)', colorClass: 'text-[#848ab0]' };
    case 'failed':
    case 'rejected':
    default:
      return { label: 'Released / Rejected', colorClass: 'text-red-400' };
  }
}

interface BookerViewProps {
  user: AuthUser;
  venues: Venue[];
  bookings: Booking[];
  reviews: VerifiedReview[];
  incidents?: VenueIncident[];
  refunds?: RefundRecord[];
  compensationClaims?: CompensationClaim[];
  activeSubTab: 'explore' | 'bookings';
  onNavigateExplore?: () => void;
  onCreateBooking: (payload: {
    venueId: string;
    bookerContact: string;
    eventDate: string;
    eventStartTime: string;
    eventEndTime: string;
    eventType: string;
    guestCount: number;
    agreementAccepted: boolean;
  }) => Promise<{ ok: boolean; error?: string; localConfirmed?: boolean }>;
  onCreateManualBooking?: (payload: {
    venueId: string;
    bookerContact: string;
    eventDate: string;
    eventStartTime: string;
    eventEndTime: string;
    eventType: string;
    guestCount: number;
    paymentMethod: PaymentMethod;
    paymentReference: string;
    proofImage: string;
    proofFileName: string;
    agreementAccepted: boolean;
  }) => Promise<{ ok: boolean; error?: string }>;
  onConfirmCompletion?: (
    bookingId: string,
    confirmedCleanly: boolean,
    notes: string,
  ) => Promise<{ ok: boolean; error?: string }>;
  onReportIncident?: (
    payload: ReportProblemPayload,
  ) => Promise<{ ok: boolean; error?: string; alternativesCount?: number }>;
  onSubmitReview: (payload: {
    venueId: string;
    bookingId: string;
    bookerName: string;
    rating: number;
    comment: string;
  }) => Promise<{ ok: boolean; error?: string }>;
  onOpenTerms?: (onAccept?: () => void) => void;
}

function getDaysForMonth(year: number, monthIndex: number): string[] {
  const days: string[] = [];
  const total = new Date(year, monthIndex + 1, 0).getDate();
  for (let d = 1; d <= total; d++) {
    const mm = String(monthIndex + 1).padStart(2, '0');
    const dd = String(d).padStart(2, '0');
    days.push(`${year}-${mm}-${dd}`);
  }
  return days;
}

export const BookerView: React.FC<BookerViewProps> = ({
  user,
  venues,
  bookings,
  reviews,
  incidents = [],
  refunds = [],
  compensationClaims = [],
  activeSubTab,
  onNavigateExplore,
  onCreateBooking,
  onCreateManualBooking,
  onConfirmCompletion,
  onReportIncident,
  onSubmitReview,
  onOpenTerms,
}) => {
  const approvedVenues = useMemo(
    () => venues.filter((v) => v.status === 'approved'),
    [venues],
  );

  // Location Hierarchy & Filters
  const [countryFilter, setCountryFilter] = useState<string>('All');
  const [regionFilter, setRegionFilter] = useState<string>('All');
  const [cityFilter, setCityFilter] = useState<string>('All');
  const [eventTypeFilter, setEventTypeFilter] = useState<string>('All');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [minCapacity, setMinCapacity] = useState<number>(0);
  const [maxPriceConverted, setMaxPriceConverted] = useState<number>(0);
  const [minRating, setMinRating] = useState<number>(0);
  const [availableDateFilter, setAvailableDateFilter] = useState<string>('');
  const [visitorCurrency, setVisitorCurrency] = useState<CurrencyCode>('GHS');
  const [showMobileFilters, setShowMobileFilters] = useState<boolean>(false);

  // Selected Venue Detail & Booking Checkout
  const [selectedVenueId, setSelectedVenueId] = useState<string | null>(null);
  const [calendarMonthOffset, setCalendarMonthOffset] = useState<number>(0);

  // Checkout Modal State
  const [checkoutOpen, setCheckoutOpen] = useState<boolean>(false);
  const [chosenDate, setChosenDate] = useState<string>('');
  const [eventStartTime, setEventStartTime] = useState<string>('09:00');
  const [eventEndTime, setEventEndTime] = useState<string>('22:00');
  const [eventType, setEventType] = useState<string>('Conferences');
  const [guestCount, setGuestCount] = useState<number>(250);
  const [bookerContact, setBookerContact] = useState<string>(user.identifier || '+233 24 555 0199');
  const [paymentMode, setPaymentMode] = useState<'online' | 'manual'>('online');
  const [manualMethod, setManualMethod] = useState<PaymentMethod>('mtn_momo');
  const [manualReference, setManualReference] = useState<string>('');
  const [manualProofImage, setManualProofImage] = useState<string>('');
  const [manualProofName, setManualProofName] = useState<string>('');
  const [termsAccepted, setTermsAccepted] = useState<boolean>(false);
  const [bookingFeedback, setBookingFeedback] = useState<{ type: 'error' | 'success'; text: string } | null>(null);
  const [submittingBooking, setSubmittingBooking] = useState<boolean>(false);

  // Protection Modals & Action Feedback in My Bookings
  const [receiptBooking, setReceiptBooking] = useState<Booking | null>(null);
  const [reportBooking, setReportBooking] = useState<Booking | null>(null);
  const [bookingsActionBanner, setBookingsActionBanner] = useState<{ type: 'error' | 'success'; text: string } | null>(null);
  const [busyBookingId, setBusyBookingId] = useState<string | null>(null);

  // Review Form State
  const [reviewRating, setReviewRating] = useState<number>(5);
  const [reviewComment, setReviewComment] = useState<string>('');
  const [reviewError, setReviewError] = useState<string>('');

  // Cascading Country -> Region -> City options
  const countries = useMemo(
    () => Array.from(new Set(approvedVenues.map((v) => v.country))).sort(),
    [approvedVenues],
  );
  const regions = useMemo(() => {
    const base =
      countryFilter === 'All'
        ? approvedVenues
        : approvedVenues.filter((v) => v.country === countryFilter);
    return Array.from(new Set(base.map((v) => v.region))).sort();
  }, [approvedVenues, countryFilter]);

  const cities = useMemo(() => {
    const base = approvedVenues.filter(
      (v) =>
        (countryFilter === 'All' || v.country === countryFilter) &&
        (regionFilter === 'All' || v.region === regionFilter),
    );
    return Array.from(new Set(base.map((v) => v.city))).sort();
  }, [approvedVenues, countryFilter, regionFilter]);

  const filteredVenues = useMemo(() => {
    return approvedVenues.filter((v) => {
      if (countryFilter !== 'All' && v.country !== countryFilter) return false;
      if (regionFilter !== 'All' && v.region !== regionFilter) return false;
      if (cityFilter !== 'All' && v.city !== cityFilter) return false;
      if (eventTypeFilter !== 'All' && !v.eventTypes.includes(eventTypeFilter)) return false;
      if (minCapacity > 0 && v.capacity < minCapacity) return false;
      if (minRating > 0 && v.rating < minRating) return false;
      if (maxPriceConverted > 0) {
        const converted = convertCurrency(v.bookingCharge, v.currency, visitorCurrency);
        if (converted > maxPriceConverted) return false;
      }
      if (availableDateFilter) {
        if (v.bookedDates.includes(availableDateFilter)) return false;
        const pendingConflict = bookings.some(
          (b) =>
            b.venueId === v.id &&
            b.eventDate === availableDateFilter &&
            LOCKING_STATUSES.includes(b.status),
        );
        if (pendingConflict) return false;
      }
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const hay = `${v.name} ${v.city} ${v.region} ${v.country} ${v.description} ${v.eventTypes.join(' ')}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [
    approvedVenues,
    countryFilter,
    regionFilter,
    cityFilter,
    eventTypeFilter,
    minCapacity,
    minRating,
    maxPriceConverted,
    visitorCurrency,
    availableDateFilter,
    bookings,
    searchQuery,
  ]);

  const selectedVenue = useMemo(
    () => approvedVenues.find((v) => v.id === selectedVenueId) || null,
    [approvedVenues, selectedVenueId],
  );

  // Calendar calculation
  const calendarDate = useMemo(() => {
    const d = new Date();
    d.setDate(1);
    d.setMonth(d.getMonth() + calendarMonthOffset);
    return d;
  }, [calendarMonthOffset]);

  const monthDays = useMemo(
    () => getDaysForMonth(calendarDate.getFullYear(), calendarDate.getMonth()),
    [calendarDate],
  );
  const firstDayWeekday = new Date(calendarDate.getFullYear(), calendarDate.getMonth(), 1).getDay();

  const submitCheckout = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedVenue) return;
    if (selectedVenue.accountStanding && selectedVenue.accountStanding !== 'active') {
      setBookingFeedback({
        type: 'error',
        text: `New bookings for ${selectedVenue.name} are temporarily paused during an active protection investigation.`,
      });
      return;
    }
    if (!chosenDate) {
      setBookingFeedback({ type: 'error', text: 'Select an available date on the calendar first.' });
      return;
    }
    if (eventEndTime <= eventStartTime) {
      setBookingFeedback({ type: 'error', text: 'Event end time must be after the start time.' });
      return;
    }
    if (!termsAccepted) {
      setBookingFeedback({
        type: 'error',
        text: 'Please agree to the Venuza Terms & Conditions and Digital Booking Agreement before reserving this date.',
      });
      document.getElementById('vz-booker-terms')?.focus();
      return;
    }

    if (paymentMode === 'manual') {
      if (!manualReference.trim() || !manualProofImage) {
        setBookingFeedback({
          type: 'error',
          text: 'Enter your transaction reference and upload payment evidence before submitting.',
        });
        return;
      }
      if (!onCreateManualBooking) {
        setBookingFeedback({ type: 'error', text: 'Manual proof submission is currently unavailable.' });
        return;
      }
      setSubmittingBooking(true);
      setBookingFeedback(null);
      const res = await onCreateManualBooking({
        venueId: selectedVenue.id,
        bookerContact,
        eventDate: chosenDate,
        eventStartTime,
        eventEndTime,
        eventType,
        guestCount,
        paymentMethod: manualMethod,
        paymentReference: manualReference.trim(),
        proofImage: manualProofImage,
        proofFileName: manualProofName || 'payment-proof.png',
        agreementAccepted: termsAccepted,
      });
      setSubmittingBooking(false);
      if (!res.ok) {
        setBookingFeedback({ type: 'error', text: res.error || 'Could not submit payment proof.' });
      } else {
        setManualReference('');
        setManualProofImage('');
        setManualProofName('');
        setBookingFeedback({
          type: 'success',
          text: 'Payment proof uploaded for independent verification. Remember: screenshots alone do not confirm payment until verified by the owner or administrator.',
        });
      }
      return;
    }

    setSubmittingBooking(true);
    setBookingFeedback(null);
    const res = await onCreateBooking({
      venueId: selectedVenue.id,
      bookerContact,
      eventDate: chosenDate,
      eventStartTime,
      eventEndTime,
      eventType,
      guestCount,
      agreementAccepted: termsAccepted,
    });
    setSubmittingBooking(false);

    if (!res.ok) {
      setBookingFeedback({ type: 'error', text: res.error || 'Could not submit booking.' });
    } else if (res.localConfirmed) {
      setBookingFeedback({
        type: 'success',
        text: 'Payment verified, digital receipt issued, and event date permanently locked.',
      });
    } else {
      setBookingFeedback({
        type: 'success',
        text: 'Opening Paystack secure checkout…',
      });
    }
  };

  // ============================================================================
  // MY BOOKINGS SUB-TAB
  // ============================================================================
  if (activeSubTab === 'bookings') {
    const myBookings = bookings.filter(
      (b) =>
        b.bookerUserId === user.id ||
        b.bookerId === user.id ||
        (Boolean(user.isDemo) && b.bookerId === 'booker-demo'),
    );
    const displayBookings = user.isDemo ? bookings : myBookings;

    return (
      <section className="mx-auto max-w-6xl px-4 sm:px-8 py-6 pb-24 space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-xs font-medium tracking-normal text-[#f5c04a]">
              Verified Receipts, Event Passes &amp; Booking Protection
            </p>
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-white mt-1">
              Your Event Bookings
            </h1>
          </div>
          <span className="font-mono-num text-xs text-[#848ab0]">
            {displayBookings.length} active record(s)
          </span>
        </div>

        {bookingsActionBanner && (
          <div
            role="alert"
            className={`rounded-xl border px-4 py-3 text-xs flex items-center justify-between gap-3 ${
              bookingsActionBanner.type === 'error'
                ? 'border-red-500/35 bg-red-500/15 text-red-200'
                : 'border-emerald-500/35 bg-emerald-500/15 text-emerald-200'
            }`}
          >
            <span>{bookingsActionBanner.text}</span>
            <button type="button" onClick={() => setBookingsActionBanner(null)} aria-label="Dismiss">
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        {displayBookings.length === 0 ? (
          <div className="rounded-2xl border border-white/10 bg-[#111827] p-10 text-center">
            <Calendar className="mx-auto h-10 w-10 text-[#f5c04a] mb-3" />
            <h2 className="font-display text-xl font-semibold text-white">No bookings yet</h2>
            <p className="mt-2 text-sm text-[#c5cae3]">
              Explore verified event centres, review the Digital Booking Agreement, and complete checkout to receive your receipt and event pass.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {displayBookings.map((b) => {
              const statusMeta = getBookingStatusMeta(b.status);
              const isConfirmedOrActive = CONFIRMED_STATUSES.includes(b.status);
              const bookingIncident = incidents.find((inc) => inc.bookingId === b.id);
              const bookingRefund = refunds.find((ref) => ref.bookingId === b.id);
              const bookingClaim = compensationClaims.find((c) => c.bookingId === b.id);
              const altVenues = (bookingIncident?.alternativeVenueIds ?? [])
                .map((vid) => venues.find((v) => v.id === vid))
                .filter((v): v is Venue => Boolean(v));

              return (
                <div
                  key={b.id}
                  className="rounded-2xl border border-white/10 bg-[#111827] p-5 flex flex-col justify-between gap-4"
                >
                  <div className="space-y-4">
                    <div className="flex items-start justify-between gap-4">
                      <div>
                        <h3 className="font-display text-lg font-bold text-white">{b.venueName}</h3>
                        <p className="text-xs text-[#c5cae3] mt-0.5">
                          {b.venueCity} / {b.eventType} / <span className="font-mono-num">{b.guestCount}</span> guests
                        </p>
                      </div>
                      <span className={`text-xs font-semibold text-right ${statusMeta.colorClass}`}>
                        {statusMeta.label}
                      </span>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 border-t border-white/10 pt-4 text-xs">
                      <div>
                        <span className="text-[#848ab0] block">Event Date</span>
                        <span className="font-mono-num text-white font-medium mt-0.5 block">
                          {b.eventDate}
                        </span>
                        <span className="font-mono-num text-xs text-[#848ab0] block">
                          {b.eventStartTime || '09:00'}–{b.eventEndTime || '22:00'}
                        </span>
                      </div>
                      <div>
                        <span className="text-[#848ab0] block">Booking Charge</span>
                        <span className="font-mono-num text-[#f5c04a] font-medium mt-0.5 block">
                          {formatMoney(b.amount, b.currency)}
                        </span>
                      </div>
                      <div>
                        <span className="text-[#848ab0] block">Payment Method</span>
                        <span className="text-white mt-0.5 block">
                          {b.paymentMethod === 'paystack'
                            ? 'Paystack'
                            : b.paymentMethod === 'mtn_momo'
                              ? 'MTN MoMo'
                              : b.paymentMethod === 'telecel_cash'
                                ? 'Telecel Cash'
                                : 'Bank Transfer'}
                        </span>
                      </div>
                      <div>
                        <span className="text-[#848ab0] block">Reference</span>
                        <span className="font-mono-num text-white mt-0.5 block truncate">
                          {b.paymentReference}
                        </span>
                      </div>
                    </div>

                    {b.status === 'payment_uploaded' && (
                      <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-200">
                        Uploaded screenshots alone do not confirm payment. Your date is temporarily held pending independent owner or administrator verification.
                      </div>
                    )}

                    {isConfirmedOrActive && (
                      <div className="rounded-xl border border-emerald-500/25 bg-[#0a0b1e] p-3.5 space-y-2 text-xs">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-semibold text-emerald-400 inline-flex items-center gap-1.5">
                            <FileCheck2 className="h-4 w-4" />
                            <span>Receipt {b.receipt?.receiptNumber || 'Issued'}</span>
                          </span>
                          <span className="font-mono-num font-bold text-[#f5c04a]">
                            Pass: {b.checkinCode || 'Pending'}
                          </span>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs text-[#c5cae3] pt-1 border-t border-white/10">
                          <span>
                            Check-In:{' '}
                            <strong className={b.checkedInAt ? 'text-emerald-400' : 'text-white'}>
                              {b.checkedInAt ? 'Verified on site' : 'Present QR at venue'}
                            </strong>
                          </span>
                          <span>
                            Booker Confirm:{' '}
                            <strong className={b.bookerConfirmedCompletionAt ? 'text-emerald-400' : 'text-white'}>
                              {b.bookerConfirmedCompletionAt ? 'Confirmed' : 'Pending'}
                            </strong>
                          </span>
                          <span>
                            Owner Confirm:{' '}
                            <strong className={b.ownerConfirmedCompletionAt ? 'text-emerald-400' : 'text-white'}>
                              {b.ownerConfirmedCompletionAt ? 'Confirmed' : 'Pending'}
                            </strong>
                          </span>
                        </div>
                      </div>
                    )}

                    {b.proofImage && (
                      <div className="rounded-xl border border-white/10 bg-[#0a0b1e] p-2.5 flex items-center gap-3">
                        <img
                          src={b.proofImage}
                          alt={`Payment receipt ${b.paymentReference}`}
                          width={96}
                          height={56}
                          referrerPolicy="no-referrer"
                          className="h-14 w-24 rounded-lg object-cover border border-white/10"
                        />
                        <div className="min-w-0 flex-1">
                          <p className="text-xs font-medium text-white truncate">{b.proofFileName}</p>
                          <p className="text-xs text-[#848ab0]">Uploaded payment evidence</p>
                        </div>
                      </div>
                    )}

                    {(bookingIncident || bookingRefund || bookingClaim) && (
                      <div className="rounded-xl border border-red-500/30 bg-red-500/5 p-3.5 space-y-2.5 text-xs">
                        {bookingIncident && (
                          <div className="space-y-1.5">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <span className="font-semibold text-red-300 inline-flex items-center gap-1.5">
                                <ShieldAlert className="h-4 w-4" />
                                Case {bookingIncident.id} / {bookingIncident.type.replace(/_/g, ' ')}
                              </span>
                              <span className="font-mono-num text-xs text-[#f5c04a] uppercase">
                                {bookingIncident.status.replace(/_/g, ' ')}
                              </span>
                            </div>
                            <p className="text-[#e2e6f5]">{bookingIncident.description}</p>
                            <p className="text-xs text-[#848ab0]">
                              SLA: Immediate acknowledgment / Owner 2h event-day response window
                              {bookingIncident.ownerAutoRestricted
                                ? ' / Owner new bookings paused during review'
                                : ''}
                            </p>
                            {bookingIncident.ownerResponse && (
                              <p className="rounded-lg border border-white/10 bg-[#0a0b1e] p-2 text-xs text-[#c5cae3]">
                                <strong className="text-white">Owner response:</strong>{' '}
                                {bookingIncident.ownerResponse}
                              </p>
                            )}
                            {bookingIncident.adminDecision && (
                              <p className="rounded-lg border border-[#f5c04a]/30 bg-[#f5c04a]/10 p-2 text-xs text-[#f5c04a]">
                                <strong>Decision:</strong> {bookingIncident.adminDecision}
                                {bookingIncident.adminNotes ? `: ${bookingIncident.adminNotes}` : ''}
                              </p>
                            )}
                          </div>
                        )}

                        {bookingRefund && (
                          <div className="border-t border-white/10 pt-2 flex flex-wrap items-center justify-between gap-2 text-xs">
                            <span className="text-[#c5cae3]">
                              Refund Status:{' '}
                              <strong className="text-white uppercase">
                                {bookingRefund.status.replace(/_/g, ' ')}
                              </strong>
                            </span>
                            <span className="font-mono-num font-bold text-[#f5c04a]">
                              {formatMoney(bookingRefund.amount, bookingRefund.currency)}
                            </span>
                            {bookingRefund.ownerSettlementNote && (
                              <p className="w-full text-[#848ab0]">
                                Settlement note: {bookingRefund.ownerSettlementNote}
                              </p>
                            )}
                          </div>
                        )}

                        {bookingClaim && (
                          <div className="border-t border-white/10 pt-2 text-xs text-[#c5cae3] space-y-1">
                            <p className="font-semibold text-white">
                              Option D Combined Compensation Claim
                            </p>
                            <p className="font-mono-num">
                              Refund {formatMoney(bookingClaim.originalAmountRefund, bookingClaim.currency)} + Extra Replacement{' '}
                              {formatMoney(bookingClaim.documentedReplacementCost, bookingClaim.currency)} + Fee{' '}
                              {formatMoney(bookingClaim.agreedCompensationFee, bookingClaim.currency)} ={' '}
                              <strong className="text-[#f5c04a]">
                                {formatMoney(bookingClaim.totalPayableByOwner, bookingClaim.currency)}
                              </strong>
                            </p>
                          </div>
                        )}

                        {altVenues.length > 0 && (
                          <div className="border-t border-white/10 pt-2 space-y-1.5">
                            <p className="text-xs font-semibold text-[#f5c04a]">
                              Comparable Available Alternative Venues
                            </p>
                            <div className="flex flex-wrap gap-2">
                              {altVenues.map((alt) => (
                                <button
                                  key={alt.id}
                                  type="button"
                                  onClick={() => {
                                    setSelectedVenueId(alt.id);
                                    setChosenDate(b.eventDate);
                                    setCheckoutOpen(true);
                                    onNavigateExplore?.();
                                  }}
                                  className="min-h-[44px] rounded-lg border border-[#f5c04a]/40 bg-[#0a0b1e] px-2.5 text-xs font-medium text-white hover:border-[#f5c04a]"
                                >
                                  {alt.name} / {formatMoney(alt.bookingCharge, alt.currency)}
                                </button>
                              ))}
                            </div>
                          </div>
                        )}
                      </div>
                    )}
                  </div>

                  {/* Action Controls */}
                  <div className="flex flex-wrap items-center gap-2 border-t border-white/10 pt-3">
                    {isConfirmedOrActive && (
                      <button
                        type="button"
                        onClick={() => setReceiptBooking(b)}
                        className="min-h-[44px] inline-flex items-center gap-1.5 rounded-xl bg-[#f5c04a] px-3.5 text-xs font-semibold text-[#0a0b1e] hover:bg-[#ffd166] whitespace-nowrap"
                      >
                        <QrCode className="h-3.5 w-3.5" />
                        <span>Receipt &amp; QR Pass</span>
                      </button>
                    )}

                    {isConfirmedOrActive && !b.bookerConfirmedCompletionAt && onConfirmCompletion && (
                      <button
                        type="button"
                        disabled={busyBookingId === b.id}
                        onClick={async () => {
                          setBusyBookingId(b.id);
                          setBookingsActionBanner(null);
                          const res = await onConfirmCompletion(
                            b.id,
                            true,
                            'Booker confirmed venue was available and event completed as agreed.',
                          );
                          setBusyBookingId(null);
                          if (!res.ok) {
                            setBookingsActionBanner({
                              type: 'error',
                              text: res.error || 'Could not record event completion.',
                            });
                          } else {
                            setBookingsActionBanner({
                              type: 'success',
                              text: `Event completion recorded for ${b.venueName}.`,
                            });
                          }
                        }}
                        className="min-h-[44px] inline-flex items-center gap-1.5 rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-3.5 text-xs font-semibold text-emerald-300 hover:bg-emerald-500/20 disabled:opacity-60 whitespace-nowrap"
                      >
                        <CheckCircle2 className="h-3.5 w-3.5" />
                        <span>Confirm Event Completed</span>
                      </button>
                    )}

                    {onReportIncident && !['rejected', 'cancelled', 'refund_completed'].includes(b.status) && (
                      <button
                        type="button"
                        onClick={() => setReportBooking(b)}
                        className="min-h-[44px] inline-flex items-center gap-1.5 rounded-xl border border-red-500/40 bg-red-500/10 px-3.5 text-xs font-semibold text-red-300 hover:bg-red-500/20 whitespace-nowrap"
                      >
                        <AlertTriangle className="h-3.5 w-3.5" />
                        <span>Report a Booking Problem</span>
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}

        <DigitalReceiptModal booking={receiptBooking} onClose={() => setReceiptBooking(null)} />
        <ReportProblemModal
          booking={reportBooking}
          onClose={() => setReportBooking(null)}
          onSubmit={async (payload) => {
            if (!onReportIncident) return { ok: false, error: 'Incident reporting is unavailable.' };
            const res = await onReportIncident(payload);
            if (res.ok) {
              setBookingsActionBanner({
                type: 'success',
                text: `Incident report submitted (${res.alternativesCount ?? 0} comparable alternative venues matched).`,
              });
            }
            return res;
          }}
        />
      </section>
    );
  }

  // ============================================================================
  // VENUE DETAIL VIEW
  // ============================================================================
  if (selectedVenue) {
    const venueReviews = reviews.filter((r) => r.venueId === selectedVenue.id);
    const convertedCharge = convertCurrency(
      selectedVenue.bookingCharge,
      selectedVenue.currency,
      visitorCurrency,
    );
    const pendingDates = new Set(
      bookings
        .filter(
          (b) =>
            b.venueId === selectedVenue.id &&
            ['pending', 'awaiting_payment', 'payment_pending', 'payment_uploaded'].includes(b.status),
        )
        .map((b) => b.eventDate),
    );
    const eligibleBookingForReview = bookings.find(
      (b) =>
        b.venueId === selectedVenue.id &&
        CONFIRMED_STATUSES.includes(b.status) &&
        (b.bookerUserId === user.id || b.bookerId === user.id || Boolean(user.isDemo)) &&
        !reviews.some((r) => r.bookingId === b.id),
    );
    const isVenueRestricted =
      Boolean(selectedVenue.accountStanding && selectedVenue.accountStanding !== 'active');
    const todayStr = new Date().toISOString().slice(0, 10);

    return (
      <div className="relative">
        <VenueSlideshow
          photos={normalizeVenuePhotos(selectedVenue)}
          theme={selectedVenue.visualTheme}
          venueName={selectedVenue.name}
          variant="fullscreen"
          heroTopLeft={
            <button
              type="button"
              onClick={() => {
                setSelectedVenueId(null);
                setCheckoutOpen(false);
                setTermsAccepted(false);
                setBookingFeedback(null);
              }}
              aria-label="Back to all event centres"
              className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center rounded-full bg-transparent text-white/90 hover:text-[#f5c04a] transition-colors drop-shadow-[0_2px_8px_rgba(0,0,0,0.75)]"
            >
              <ArrowLeft className="h-5 w-5" />
            </button>
          }
          heroOverlay={
            <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
              <div>
                <div className="flex flex-wrap items-center gap-2 text-xs text-[#c5cae3] mb-1.5">
                  <span>{selectedVenue.country}</span>
                  <span aria-hidden="true"> / </span>
                  <span>{selectedVenue.region}</span>
                  <span aria-hidden="true"> / </span>
                  <span className="text-[#f5c04a] font-medium">{selectedVenue.city}</span>
                </div>
                <h1 className="font-display text-2xl sm:text-4xl font-bold text-white text-balance">
                  {selectedVenue.name}
                </h1>
                <div className="mt-2 flex flex-wrap items-center gap-4 text-xs sm:text-sm text-[#c5cae3]">
                  <span className="inline-flex items-center gap-1.5">
                    <Users className="h-4 w-4 text-[#f5c04a]" />
                    <span className="font-mono-num">{selectedVenue.capacity.toLocaleString()}</span> guests
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <Star className="h-4 w-4 text-[#f5c04a] fill-[#f5c04a]" />
                    <span className="font-mono-num">{selectedVenue.rating || 'New'}</span>
                    <span>({selectedVenue.reviewCount} verified reviews)</span>
                  </span>
                </div>
              </div>

              <div className="flex items-end md:flex-col md:items-end justify-between gap-2 shrink-0">
                <div className="md:text-right">
                  <span className="text-xs tracking-normal text-[#c5cae3] block">
                    Booking Charge
                  </span>
                  <span className="font-mono-num text-xl sm:text-2xl font-bold text-[#f5c04a]">
                    {formatMoney(selectedVenue.bookingCharge, selectedVenue.currency)}
                    <span className="text-xs font-normal text-[#c5cae3]"> / day</span>
                  </span>
                </div>
                <a
                  href="#venue-detail-panels"
                  className="min-h-[44px] inline-flex items-center justify-center rounded-xl bg-[#f5c04a] px-4 py-2 text-xs font-semibold text-[#0a0b1e] hover:bg-[#ffd166] transition-colors whitespace-nowrap"
                >
                  Details &amp; Calendar
                </a>
              </div>
            </div>
          }
        />

        <section
          id="venue-detail-panels"
          className="relative z-10 mx-auto max-w-6xl px-4 sm:px-8 pt-4 pb-24"
        >
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            {/* Left 7 Columns: Specs, Map, Reviews */}
            <div className="lg:col-span-7 space-y-6">
              {/* Description & Facilities */}
              <div className="vz-glass-panel rounded-2xl p-6 space-y-5">
                <div>
                  <h2 className="font-display text-lg font-semibold text-white">About this centre</h2>
                  <p className="mt-2 text-sm text-[#e2e6f5] leading-relaxed">{selectedVenue.description}</p>
                </div>
                <div className="border-t border-white/10 pt-4">
                  <h3 className="text-xs font-semibold tracking-normal text-[#c5cae3] mb-3">
                    Facilities &amp; Production Readiness
                  </h3>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-sm text-white">
                    {selectedVenue.facilities.map((fac) => (
                      <div key={fac} className="flex items-center gap-2">
                        <CheckCircle2 className="h-4 w-4 text-[#f5c04a] shrink-0" />
                        <span>{fac}</span>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              {/* Exact Location Map */}
              <VenueMap
                venueName={selectedVenue.name}
                city={selectedVenue.city}
                region={selectedVenue.region}
                country={selectedVenue.country}
                address={selectedVenue.address}
                mapX={selectedVenue.coordinates.mapX}
                mapY={selectedVenue.coordinates.mapY}
                lat={selectedVenue.coordinates.lat}
                lng={selectedVenue.coordinates.lng}
                translucent
              />

              {/* Verified Booker Reviews */}
              <div className="vz-glass-panel rounded-2xl p-6 space-y-5">
                <div className="flex items-center justify-between gap-4">
                  <div>
                    <h2 className="font-display text-lg font-semibold text-white">
                      Verified Booker Reviews
                    </h2>
                    <p className="text-xs text-[#c5cae3]">
                      Only bookers with a confirmed reservation can publish reviews.
                    </p>
                  </div>
                  <ShieldCheck className="h-5 w-5 text-[#f5c04a] shrink-0" />
                </div>

                {venueReviews.length === 0 ? (
                  <p className="text-sm text-[#c5cae3]">No verified reviews yet for this centre.</p>
                ) : (
                  <div className="divide-y divide-white/10">
                    {venueReviews.map((rev) => (
                      <div key={rev.id} className="py-4 first:pt-0 last:pb-0">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-sm font-semibold text-white">{rev.bookerName}</span>
                          <span className="font-mono-num text-xs text-[#f5c04a]">
                            {rev.rating}.0 / 5.0
                          </span>
                        </div>
                        <p className="text-xs text-[#c5cae3] mt-0.5">{rev.eventType}</p>
                        <p className="mt-2 text-sm text-[#e2e6f5]">{rev.comment}</p>
                      </div>
                    ))}
                  </div>
                )}

                {eligibleBookingForReview && (
                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      if (reviewComment.trim().length < 8) {
                        setReviewError('Please share a brief comment (at least 8 characters).');
                        return;
                      }
                      setReviewError('');
                      const r = await onSubmitReview({
                        venueId: selectedVenue.id,
                        bookingId: eligibleBookingForReview.id,
                        bookerName: user.name,
                        rating: reviewRating,
                        comment: reviewComment,
                      });
                      if (!r.ok) setReviewError(r.error || 'Could not submit review.');
                      else setReviewComment('');
                    }}
                    className="border-t border-white/10 pt-4 space-y-3"
                  >
                    <p className="text-xs font-medium text-[#f5c04a]">
                      Leave a verified review for your confirmed {eligibleBookingForReview.eventType}
                    </p>
                    <div className="flex items-center gap-2">
                      {[1, 2, 3, 4, 5].map((star) => (
                        <button
                          key={star}
                          type="button"
                          onClick={() => setReviewRating(star)}
                          aria-label={`Rate ${star} stars`}
                          className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg border border-white/15 bg-[#0a0b1e]/40"
                        >
                          <Star
                            className={`h-4 w-4 ${
                              star <= reviewRating ? 'text-[#f5c04a] fill-[#f5c04a]' : 'text-[#848ab0]'
                            }`}
                          />
                        </button>
                      ))}
                    </div>
                    <textarea
                      rows={2}
                      value={reviewComment}
                      onChange={(e) => setReviewComment(e.target.value)}
                      placeholder="Share acoustic quality, hospitality, and power backup experience..."
                      className="w-full rounded-xl border border-white/15 bg-[#0a0b1e]/45 p-3 text-sm text-white placeholder-[#848ab0] focus:border-[#f5c04a] focus-visible:outline-2 focus-visible:outline-[var(--accent)] focus-visible:outline-offset-1"
                    />
                    {reviewError && <p className="text-xs text-red-400">{reviewError}</p>}
                    <button
                      type="submit"
                      className="min-h-[44px] rounded-xl bg-[#f5c04a] px-4 py-2 text-xs font-semibold text-[#0a0b1e] hover:bg-[#ffd166] transition-colors"
                    >
                      Publish Verified Review
                    </button>
                  </form>
                )}
              </div>
            </div>

            {/* Right 5 Columns: Pricing, Interactive Availability Calendar, Contact & Booking */}
            <div className="lg:col-span-5 space-y-5 lg:sticky lg:top-24">
              <div className="vz-glass-panel rounded-2xl p-6 space-y-5">
                <div className="flex items-baseline justify-between gap-4 border-b border-white/10 pb-4">
                  <div>
                    <span className="text-xs text-[#c5cae3] block">Venue Booking Charge</span>
                    <span className="font-mono-num text-2xl sm:text-3xl font-bold text-[#f5c04a]">
                      {formatMoney(selectedVenue.bookingCharge, selectedVenue.currency)}
                    </span>
                  </div>
                  {visitorCurrency !== selectedVenue.currency && (
                    <div className="text-right">
                      <span className="text-xs text-[#c5cae3] block">Approx. in {visitorCurrency}</span>
                      <span className="font-mono-num text-sm font-semibold text-white">
                        {formatMoney(convertedCharge, visitorCurrency)}
                      </span>
                    </div>
                  )}
                </div>

                {/* Availability Calendar */}
                <div>
                  <div className="flex items-center justify-between mb-3">
                    <h2 className="font-display text-base font-semibold text-white">
                      {calendarDate.toLocaleDateString('en-US', { month: 'long', year: 'numeric' })}
                    </h2>
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => setCalendarMonthOffset((m) => Math.max(0, m - 1))}
                        disabled={calendarMonthOffset === 0}
                        aria-label="Previous month"
                        className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg border border-white/15 bg-[#0a0b1e]/35 text-white disabled:opacity-40"
                      >
                        <ChevronLeft className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => setCalendarMonthOffset((m) => m + 1)}
                        aria-label="Next month"
                        className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg border border-white/15 bg-[#0a0b1e]/35 text-white"
                      >
                        <ChevronRight className="h-4 w-4" />
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-7 gap-1 text-center text-xs text-[#c5cae3] mb-1.5">
                    {['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'].map((d) => (
                      <span key={d}>{d}</span>
                    ))}
                  </div>

                  <div className="grid grid-cols-7 gap-1">
                    {Array.from({ length: firstDayWeekday }).map((_, i) => (
                      <span key={`empty-${i}`} />
                    ))}
                    {monthDays.map((dateStr) => {
                      const isPast = dateStr < todayStr;
                      const isBooked = selectedVenue.bookedDates.includes(dateStr);
                      const isPending = pendingDates.has(dateStr);
                      const isSelected = chosenDate === dateStr;
                      const disabled = isPast || isBooked || isPending;

                      return (
                        <button
                          key={dateStr}
                          type="button"
                          disabled={disabled}
                          onClick={() => {
                            setChosenDate(dateStr);
                            setCheckoutOpen(true);
                            setBookingFeedback(null);
                          }}
                          className={`min-h-[44px] rounded-lg font-mono-num text-xs font-medium transition-colors ${
                            isSelected
                              ? 'bg-[#F59E0B] text-[#0B0F19] font-bold ring-2 ring-[#FBBF24]'
                              : isBooked
                                ? 'bg-red-500/20 text-red-300 border border-red-500/30 line-through cursor-not-allowed'
                                : isPending
                                  ? 'bg-amber-500/20 text-amber-300 border border-amber-500/30 cursor-not-allowed'
                                  : isPast
                                    ? 'text-white/25 cursor-not-allowed'
                                    : 'bg-emerald-500/15 text-emerald-200 border border-emerald-500/35 hover:bg-emerald-500/30'
                          }`}
                        >
                          {Number(dateStr.slice(-2))}
                        </button>
                      );
                    })}
                  </div>

                  <div className="mt-3 flex flex-wrap items-center gap-4 text-xs text-[#c5cae3]">
                    <span className="text-emerald-300">Free Date: Selectable Green</span>
                    <span className="text-red-300">Booked: Locked Red</span>
                    <span className="text-amber-300">Pending Proof: Amber</span>
                  </div>
                </div>

                {/* Owner Contact for Planning */}
                <div className="vz-glass-well rounded-xl p-4 space-y-2">
                  <p className="text-xs font-semibold tracking-normal text-[#f5c04a]">
                    Planning Contact
                  </p>
                  <p className="text-sm font-medium text-white">{selectedVenue.planningContact.name}</p>
                  <div className="flex flex-col gap-1 text-xs text-[#c5cae3]">
                    <span className="inline-flex items-center gap-2">
                      <Phone className="h-3.5 w-3.5 text-[#f5c04a]" />
                      <span className="font-mono-num">{selectedVenue.planningContact.phone}</span>
                    </span>
                    <span className="inline-flex items-center gap-2">
                      <Mail className="h-3.5 w-3.5 text-[#f5c04a]" />
                      <span>{selectedVenue.planningContact.email}</span>
                    </span>
                  </div>
                </div>

                {isVenueRestricted && (
                  <div className="rounded-xl border border-red-500/35 bg-red-500/10 p-3.5 text-xs text-red-200 flex items-start gap-2.5">
                    <ShieldAlert className="h-4 w-4 text-red-400 shrink-0 mt-0.5" />
                    <div>
                      <p className="font-semibold text-white">New Bookings Temporarily Paused</p>
                      <p className="mt-0.5">
                        {selectedVenue.restrictionReason ||
                          'This centre is undergoing a Venuza Protection investigation.'}
                      </p>
                    </div>
                  </div>
                )}

                {!checkoutOpen ? (
                  <button
                    type="button"
                    disabled={isVenueRestricted}
                    onClick={() => setCheckoutOpen(true)}
                    className="w-full min-h-[48px] rounded-xl bg-[#f5c04a] px-5 py-3 text-sm font-semibold text-[#0a0b1e] hover:bg-[#ffd166] disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
                  >
                    {isVenueRestricted
                      ? 'Bookings Paused During Review'
                      : chosenDate
                        ? `Reserve ${chosenDate}`
                        : 'Select a Date to Book'}
                  </button>
                ) : (
                  <form onSubmit={submitCheckout} className="space-y-4 border-t border-white/10 pt-4">
                    <div className="flex items-center justify-between">
                      <h3 className="font-display text-base font-semibold text-white">
                        Reserve &amp; Checkout
                      </h3>
                      <button
                        type="button"
                        onClick={() => setCheckoutOpen(false)}
                        aria-label="Close booking form"
                        className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg text-[#c5cae3] hover:text-white"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="text-xs text-[#c5cae3] block mb-1">Selected Date</label>
                        <input
                          type="date"
                          value={chosenDate}
                          min={todayStr}
                          onChange={(e) => setChosenDate(e.target.value)}
                          className="w-full rounded-xl border border-white/15 bg-[#0a0b1e]/55 px-3 py-2 text-xs text-white font-mono-num"
                        />
                      </div>
                      <div>
                        <label className="text-xs text-[#c5cae3] block mb-1">Guests</label>
                        <input
                          type="number"
                          min={10}
                          max={selectedVenue.capacity}
                          value={guestCount}
                          onChange={(e) => setGuestCount(Number(e.target.value))}
                          className="w-full rounded-xl border border-white/15 bg-[#0a0b1e]/55 px-3 py-2 text-xs text-white font-mono-num"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="text-xs text-[#c5cae3] block mb-1">
                          <Clock className="inline h-3 w-3 mr-1 text-[#f5c04a]" />
                          Start Time
                        </label>
                        <input
                          type="time"
                          value={eventStartTime}
                          onChange={(e) => setEventStartTime(e.target.value)}
                          className="w-full rounded-xl border border-white/15 bg-[#0a0b1e]/55 px-3 py-2 text-xs text-white font-mono-num"
                        />
                      </div>
                      <div>
                        <label className="text-xs text-[#c5cae3] block mb-1">
                          <Clock className="inline h-3 w-3 mr-1 text-[#f5c04a]" />
                          End Time
                        </label>
                        <input
                          type="time"
                          value={eventEndTime}
                          onChange={(e) => setEventEndTime(e.target.value)}
                          className="w-full rounded-xl border border-white/15 bg-[#0a0b1e]/55 px-3 py-2 text-xs text-white font-mono-num"
                        />
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <label className="text-xs text-[#c5cae3] block mb-1">Event Type</label>
                        <select
                          value={eventType}
                          onChange={(e) => setEventType(e.target.value)}
                          className="w-full rounded-xl border border-white/15 bg-[#0a0b1e]/55 px-3 py-2 text-xs text-white"
                        >
                          {selectedVenue.eventTypes.map((et) => (
                            <option key={et} value={et}>
                              {et}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="text-xs text-[#c5cae3] block mb-1">Your Contact</label>
                        <input
                          type="text"
                          value={bookerContact}
                          onChange={(e) => setBookerContact(e.target.value)}
                          className="w-full rounded-xl border border-white/15 bg-[#0a0b1e]/55 px-3 py-2 text-xs text-white"
                        />
                      </div>
                    </div>

                    {/* Payment Method Switcher */}
                    <div className="grid grid-cols-2 gap-2 rounded-xl border border-white/10 bg-[#0a0b1e]/75 p-1">
                      <button
                        type="button"
                        onClick={() => setPaymentMode('online')}
                        className={`min-h-[44px] rounded-lg px-2 text-xs font-semibold transition-colors ${
                          paymentMode === 'online'
                            ? 'bg-[#f5c04a] text-[#0a0b1e]'
                            : 'text-[#c5cae3] hover:text-white'
                        }`}
                      >
                        Verified Online Checkout
                      </button>
                      <button
                        type="button"
                        onClick={() => setPaymentMode('manual')}
                        className={`min-h-[44px] rounded-lg px-2 text-xs font-semibold transition-colors ${
                          paymentMode === 'manual'
                            ? 'bg-[#f5c04a] text-[#0a0b1e]'
                            : 'text-[#c5cae3] hover:text-white'
                        }`}
                      >
                        MoMo / Bank Proof
                      </button>
                    </div>

                    {paymentMode === 'manual' && (
                      <div className="rounded-xl border border-white/10 bg-[#0a0b1e]/75 p-3.5 space-y-3 text-xs">
                        <div className="text-xs text-[#c5cae3] space-y-1">
                          <p className="font-semibold text-[#f5c04a]">Direct Owner Settlement Details</p>
                          <p>
                            {selectedVenue.planningContact.momoNetwork}:{' '}
                            <span className="font-mono-num text-white">{selectedVenue.planningContact.momoNumber}</span>
                          </p>
                          <p>
                            Bank: <span className="font-mono-num text-white">{selectedVenue.planningContact.bankAccount}</span>
                          </p>
                          <p className="text-amber-200 pt-1">
                            Screenshots alone never confirm payment. The owner or Venuza admin must verify receipt before your date locks and your digital receipt is issued.
                          </p>
                        </div>

                        <div className="grid grid-cols-2 gap-2.5">
                          <div>
                            <label className="text-xs text-[#c5cae3] block mb-1">Channel</label>
                            <select
                              value={manualMethod}
                              onChange={(e) => setManualMethod(e.target.value as PaymentMethod)}
                              className="w-full rounded-lg border border-white/15 bg-[#111827] px-2.5 py-2 text-xs text-white"
                            >
                              <option value="mtn_momo">MTN MoMo</option>
                              <option value="telecel_cash">Telecel Cash</option>
                              <option value="bank_transfer">Bank Transfer</option>
                            </select>
                          </div>
                          <div>
                            <label className="text-xs text-[#c5cae3] block mb-1">Transaction Ref</label>
                            <input
                              type="text"
                              value={manualReference}
                              onChange={(e) => setManualReference(e.target.value)}
                              placeholder="e.g. MOMO-984122"
                              className="w-full rounded-lg border border-white/15 bg-[#111827] px-2.5 py-2 text-xs text-white font-mono-num"
                            />
                          </div>
                        </div>

                        <label className="flex items-center justify-center gap-2 rounded-lg border border-dashed border-white/20 bg-[#111827] px-3 py-2.5 text-xs text-[#c5cae3] cursor-pointer hover:border-[#f5c04a]">
                          <Upload className="h-4 w-4 text-[#f5c04a]" />
                          <span className="truncate">
                            {manualProofName ? `Attached: ${manualProofName}` : 'Upload payment proof screenshot'}
                          </span>
                          <input
                            type="file"
                            accept="image/*"
                            onChange={async (e) => {
                              const file = e.target.files?.[0];
                              if (!file) return;
                              const compressed = await readAndCompressImageFile(file);
                              setManualProofImage(compressed);
                              setManualProofName(file.name);
                              e.target.value = '';
                            }}
                            className="sr-only"
                          />
                        </label>
                      </div>
                    )}

                    <BookingAgreementSummary
                      venue={selectedVenue}
                      eventDate={chosenDate}
                      eventStartTime={eventStartTime}
                      eventEndTime={eventEndTime}
                    />

                    {bookingFeedback && (
                      <p
                        role="alert"
                        className={`text-xs rounded-xl p-3 ${
                          bookingFeedback.type === 'error'
                            ? 'bg-red-500/15 text-red-300 border border-red-500/30'
                            : 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
                        }`}
                      >
                        {bookingFeedback.text}
                      </p>
                    )}

                    <div
                      className={`rounded-xl border p-3 transition-colors ${
                        bookingFeedback?.type === 'error' && !termsAccepted
                          ? 'border-red-400/60 bg-red-500/10'
                          : 'border-white/10 bg-[#0a0b1e]/45'
                      }`}
                    >
                      <label
                        htmlFor="vz-booker-terms"
                        className="flex items-start gap-2.5 cursor-pointer select-none min-h-[28px]"
                      >
                        <input
                          id="vz-booker-terms"
                          type="checkbox"
                          checked={termsAccepted}
                          disabled={submittingBooking}
                          onChange={(e) => {
                            setTermsAccepted(e.target.checked);
                            if (e.target.checked && bookingFeedback?.type === 'error') {
                              setBookingFeedback(null);
                            }
                          }}
                          className="mt-0.5 h-4 w-4 shrink-0 rounded border-white/30 bg-[#0a0b1e] accent-[#f5c04a] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#f5c04a]"
                        />
                        <span className="text-xs text-[#e2e6f5] leading-relaxed">
                          I accept the Digital Booking Agreement (v1.2-protection) and the{' '}
                          <button
                            type="button"
                            onClick={(ev) => {
                              ev.preventDefault();
                              ev.stopPropagation();
                              onOpenTerms?.(() => {
                                setTermsAccepted(true);
                                if (bookingFeedback?.type === 'error') setBookingFeedback(null);
                              });
                            }}
                            className="text-[#f5c04a] hover:underline font-medium"
                          >
                            Venuza Terms &amp; Conditions
                          </button>
                          .
                        </span>
                      </label>
                    </div>

                    <button
                      type="submit"
                      disabled={submittingBooking || isVenueRestricted}
                      className="w-full min-h-[48px] rounded-xl bg-[#f5c04a] px-5 py-3 text-sm font-semibold text-[#0a0b1e] hover:bg-[#ffd166] disabled:opacity-60 transition-colors"
                    >
                      {submittingBooking
                        ? 'Processing protection reservation...'
                        : paymentMode === 'manual'
                          ? 'Send Payment Proof for Verification'
                          : 'Continue to verified checkout'}
                    </button>
                  </form>
                )}
              </div>
            </div>
          </div>
        </section>
      </div>
    );
  }

  // ============================================================================
  // BOOKER HOMEPAGE: COUNTRY -> REGION -> CITY + SEARCH & FILTERS
  // ============================================================================
  return (
    <section className="mx-auto max-w-7xl px-4 sm:px-8 py-6 pb-24 space-y-6">
      {/* Discovery Toolbar */}
      <div className="rounded-2xl border border-white/10 bg-[#111827] p-4 sm:p-6 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div>
            <p className="text-xs font-medium tracking-normal text-[#f5c04a]">
              Verified Event Centres
            </p>
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-white mt-0.5">
              Browse by Country, Region & City
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-2 rounded-xl border border-white/15 bg-[#0a0b1e] px-3 py-2">
              <Globe className="h-4 w-4 text-[#f5c04a]" />
              <label htmlFor="visitor-currency" className="sr-only">
                Display Currency
              </label>
              <select
                id="visitor-currency"
                value={visitorCurrency}
                onChange={(e) => setVisitorCurrency(e.target.value as CurrencyCode)}
                className="bg-transparent text-xs font-semibold text-white focus-visible:outline-2 focus-visible:outline-[var(--accent)] focus-visible:outline-offset-1"
              >
                {(Object.keys(CURRENCY_META) as CurrencyCode[]).map((code) => (
                  <option key={code} value={code} className="bg-[#0a0b1e]">
                    {code} ({CURRENCY_META[code].symbol})
                  </option>
                ))}
              </select>
            </div>

            <button
              type="button"
              onClick={() => setShowMobileFilters((v) => !v)}
              className="lg:hidden min-h-[44px] inline-flex items-center gap-2 rounded-xl border border-white/15 bg-[#0a0b1e] px-4 py-2 text-xs font-semibold text-white"
            >
              <SlidersHorizontal className="h-4 w-4 text-[#f5c04a]" />
              <span>Filters</span>
            </button>
          </div>
        </div>

        {/* Search + Cascading Location Hierarchy + Event Type */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-[#848ab0]" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search hall, summit, wedding..."
              className="w-full min-h-[44px] rounded-xl border border-white/15 bg-[#0a0b1e] pl-10 pr-3 text-sm text-white placeholder-[#848ab0] focus:border-[#f5c04a] focus-visible:outline-2 focus-visible:outline-[var(--accent)] focus-visible:outline-offset-1"
            />
          </div>

          <select
            aria-label="Filter by country"
            value={countryFilter}
            onChange={(e) => {
              setCountryFilter(e.target.value);
              setRegionFilter('All');
              setCityFilter('All');
            }}
            className="min-h-[44px] rounded-xl border border-white/15 bg-[#0a0b1e] px-3 text-sm text-white focus:border-[#f5c04a] focus-visible:outline-2 focus-visible:outline-[var(--accent)] focus-visible:outline-offset-1"
          >
            <option value="All">All Countries</option>
            {countries.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by region or state"
            value={regionFilter}
            onChange={(e) => {
              setRegionFilter(e.target.value);
              setCityFilter('All');
            }}
            className="min-h-[44px] rounded-xl border border-white/15 bg-[#0a0b1e] px-3 text-sm text-white focus:border-[#f5c04a] focus-visible:outline-2 focus-visible:outline-[var(--accent)] focus-visible:outline-offset-1"
          >
            <option value="All">All Regions / States</option>
            {regions.map((r) => (
              <option key={r} value={r}>
                {r}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by city"
            value={cityFilter}
            onChange={(e) => setCityFilter(e.target.value)}
            className="min-h-[44px] rounded-xl border border-white/15 bg-[#0a0b1e] px-3 text-sm text-white focus:border-[#f5c04a] focus-visible:outline-2 focus-visible:outline-[var(--accent)] focus-visible:outline-offset-1"
          >
            <option value="All">All Cities</option>
            {cities.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>

          <select
            aria-label="Filter by event type"
            value={eventTypeFilter}
            onChange={(e) => setEventTypeFilter(e.target.value)}
            className="min-h-[44px] rounded-xl border border-white/15 bg-[#0a0b1e] px-3 text-sm text-white focus:border-[#f5c04a] focus-visible:outline-2 focus-visible:outline-[var(--accent)] focus-visible:outline-offset-1"
          >
            <option value="All">All Event Types</option>
            <option value="Conferences">Conferences</option>
            <option value="Shows">Shows</option>
            <option value="Weddings">Weddings</option>
            <option value="Parties">Parties</option>
          </select>
        </div>

        {/* Secondary Capacity, Price, Rating, Date Filters */}
        <div
          className={`${
            showMobileFilters ? 'grid' : 'hidden lg:grid'
          } grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-2 border-t border-white/10`}
        >
          <div>
            <label className="text-xs text-[#848ab0] block mb-1">Minimum Capacity</label>
            <select
              value={minCapacity}
              onChange={(e) => setMinCapacity(Number(e.target.value))}
              className="w-full min-h-[44px] rounded-xl border border-white/15 bg-[#0a0b1e] px-3 text-xs text-white"
            >
              <option value={0}>Any capacity</option>
              <option value={300}>300+ guests</option>
              <option value={500}>500+ guests</option>
              <option value={800}>800+ guests</option>
              <option value={1000}>1,000+ guests</option>
            </select>
          </div>

          <div>
            <label className="text-xs text-[#848ab0] block mb-1">
              Max Budget ({visitorCurrency})
            </label>
            <input
              type="number"
              min={0}
              value={maxPriceConverted || ''}
              onChange={(e) => setMaxPriceConverted(Number(e.target.value || 0))}
              placeholder={`Any (${visitorCurrency})`}
              className="w-full min-h-[44px] rounded-xl border border-white/15 bg-[#0a0b1e] px-3 text-xs text-white font-mono-num"
            />
          </div>

          <div>
            <label className="text-xs text-[#848ab0] block mb-1">Minimum Rating</label>
            <select
              value={minRating}
              onChange={(e) => setMinRating(Number(e.target.value))}
              className="w-full min-h-[44px] rounded-xl border border-white/15 bg-[#0a0b1e] px-3 text-xs text-white"
            >
              <option value={0}>All ratings</option>
              <option value={4.5}>4.5+ stars</option>
              <option value={4.8}>4.8+ stars</option>
            </select>
          </div>

          <div>
            <label className="text-xs text-[#848ab0] block mb-1">Available on Date</label>
            <input
              type="date"
              value={availableDateFilter}
              onChange={(e) => setAvailableDateFilter(e.target.value)}
              className="w-full min-h-[44px] rounded-xl border border-white/15 bg-[#0a0b1e] px-3 text-xs text-white font-mono-num"
            />
          </div>
        </div>
      </div>

      {/* Results Grid */}
      {filteredVenues.length === 0 ? (
        <div className="rounded-2xl border border-white/10 bg-[#111827] p-10 text-center">
          <p className="font-display text-xl font-semibold text-white">No event centres match your filters</p>
          <p className="mt-2 text-sm text-[#c5cae3]">
            Reset location or budget constraints to explore all verified centres.
          </p>
          <button
            type="button"
            onClick={() => {
              setCountryFilter('All');
              setRegionFilter('All');
              setCityFilter('All');
              setEventTypeFilter('All');
              setSearchQuery('');
              setMinCapacity(0);
              setMaxPriceConverted(0);
              setMinRating(0);
              setAvailableDateFilter('');
            }}
            className="mt-4 min-h-[44px] rounded-xl bg-[#f5c04a] px-5 py-2.5 text-sm font-semibold text-[#0a0b1e]"
          >
            Reset Filters
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {filteredVenues.map((venue) => {
            const converted = convertCurrency(venue.bookingCharge, venue.currency, visitorCurrency);
            const venuePhotos = normalizeVenuePhotos(venue);
            return (
              <article
                key={venue.id}
                className="group rounded-2xl border border-white/10 bg-[#111827] overflow-hidden flex flex-col justify-between transition-colors hover:border-[#f5c04a]/50"
              >
                <div>
                  <VenueSlideshow
                    photos={venuePhotos}
                    theme={venue.visualTheme}
                    venueName={venue.name}
                    variant="card"
                    className="h-52 w-full"
                  />
                  <div className="p-5">
                    <div className="flex items-center justify-between gap-2 text-xs text-[#848ab0]">
                      <span className="truncate">
                        {venue.city} / {venue.country}
                      </span>
                      <span className="inline-flex items-center gap-1 font-mono-num text-[#f5c04a] shrink-0">
                        <Star className="h-3.5 w-3.5 fill-[#f5c04a]" />
                        {venue.rating || 'New'}
                      </span>
                    </div>

                    <h2 className="font-display text-xl font-bold text-white mt-1.5 group-hover:text-[#f5c04a] transition-colors">
                      {venue.name}
                    </h2>

                    <p className="mt-1 text-xs font-medium text-[#848ab0]">
                      {venue.eventTypes.join(' / ')}
                    </p>

                    <p className="mt-2 text-xs text-[#c5cae3] line-clamp-2 leading-relaxed">
                      {venue.description}
                    </p>

                    <div className="mt-4 flex items-center justify-between border-t border-white/10 pt-3.5 text-xs">
                      <span className="inline-flex items-center gap-1.5 text-[#c5cae3]">
                        <Users className="h-3.5 w-3.5 text-[#f5c04a]" />
                        <span className="font-mono-num">{venue.capacity.toLocaleString()}</span> cap
                      </span>
                      <span className="inline-flex items-center gap-1 text-[#c5cae3]">
                        <MapPin className="h-3.5 w-3.5 text-[#f5c04a]" />
                        {venue.region}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="px-5 pb-5 flex items-center justify-between gap-3">
                  <div>
                    <span className="font-mono-num text-lg font-bold text-[#f5c04a]">
                      {formatMoney(converted, visitorCurrency)}
                      <span className="text-xs font-normal text-[#848ab0]"> / day</span>
                    </span>
                    {visitorCurrency !== venue.currency && (
                      <span className="block font-mono-num text-xs text-[#848ab0]">
                        {formatMoney(venue.bookingCharge, venue.currency)} listed
                      </span>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedVenueId(venue.id);
                      setEventType(venue.eventTypes[0] || 'Conferences');
                      setGuestCount((prev) => Math.min(Math.max(10, prev), venue.capacity));
                      setChosenDate('');
                      setTermsAccepted(false);
                      setBookingFeedback(null);
                    }}
                    className="min-h-[44px] rounded-xl bg-[#f5c04a] px-4 py-2 text-xs font-semibold text-[#0a0b1e] hover:bg-[#ffd166] transition-colors whitespace-nowrap shrink-0"
                  >
                    View & Book
                  </button>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </section>
  );
};
