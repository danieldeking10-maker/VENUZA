export type UserRole = 'booker' | 'owner' | 'admin';

export type CurrencyCode = 'GHS' | 'USD' | 'GBP' | 'NGN' | 'EUR';

export type VenueVisualTheme =
  | 'grand_ballroom'
  | 'glass_pavilion'
  | 'auditorium_stage'
  | 'rooftop_terrace'
  | 'courtyard_garden';

export type VenueStatus = 'approved' | 'pending_approval' | 'changes_requested' | 'rejected';

export type OwnerAccountStanding = 'active' | 'restricted' | 'suspended';

export type PaymentMethod = 'mtn_momo' | 'telecel_cash' | 'bank_transfer' | 'paystack';

export type BookingStatus =
  | 'pending'
  | 'awaiting_payment'
  | 'payment_pending'
  | 'payment_uploaded'
  | 'confirmed'
  | 'event_in_progress'
  | 'awaiting_completion_review'
  | 'completed'
  | 'disputed'
  | 'failed'
  | 'cancelled'
  | 'refund_pending'
  | 'refund_completed'
  | 'rejected';

export type SubscriptionPlan = 'standard_trial' | 'standard' | 'super_package';

export type DemoScenarioId =
  | 'welcome_3d'
  | 'booker_slideshow'
  | 'booker_checkout'
  | 'owner_register_bot'
  | 'owner_proofs_calendar'
  | 'admin_moderation';

export interface AuthUser {
  id: string;
  name: string;
  identifier: string; // email or phone
  role: UserRole;
  roles?: UserRole[];
  avatarInitials: string;
  phone?: string;
  isDemo?: boolean;
}

export interface VerificationBotCheck {
  label: string;
  passed: boolean;
  detail: string;
}

export interface VerificationBotReport {
  recommendation: 'recommend_approval' | 'flag_for_review';
  score: number; // 0-100 internal completeness score used by bot
  summary: string;
  checks: VerificationBotCheck[];
  checkedAt: string;
}

export interface VenuePhoto {
  id: string;
  url: string;
  angle: 'interior' | 'exterior' | 'surroundings';
  caption: string;
}

export interface VenueImages {
  interior: string;
  exterior: string;
  surroundings: string;
  gallery?: VenuePhoto[];
}

export interface Venue {
  id: string;
  name: string;
  description: string;
  country: string;
  region: string;
  city: string;
  address: string;
  coordinates: {
    lat: number;
    lng: number;
    mapX: number; // 0-100 percentage on interactive map canvas
    mapY: number; // 0-100 percentage on interactive map canvas
  };
  capacity: number;
  eventTypes: string[];
  facilities: string[];
  bookingCharge: number;
  currency: CurrencyCode;
  planningContact: {
    name: string;
    phone: string;
    email: string;
    momoNumber: string;
    momoNetwork: 'MTN MoMo' | 'Telecel Cash';
    bankAccount: string;
  };
  visualTheme: VenueVisualTheme;
  images: VenueImages;
  bookedDates: string[]; // YYYY-MM-DD
  status: VenueStatus;
  adminNote?: string;
  botReport: VerificationBotReport;
  rating: number;
  reviewCount: number;
  ownerId: string;
  ownerUserId?: string;
  ownerName: string;
  verificationStatus?: 'verified_property' | 'pending_review';
  payoutAccountVerified?: boolean;
  accountStanding?: OwnerAccountStanding;
  restrictionReason?: string;
  setupBufferHours?: number;
  cleanupBufferHours?: number;
  cancellationPolicy?: string;
  createdAt: string;
}

export interface DigitalPaymentReceipt {
  receiptNumber: string;
  bookingId: string;
  venueName: string;
  venueCity: string;
  amountPaid: number;
  currency: CurrencyCode;
  outstandingBalance: number;
  paymentDate: string;
  transactionReference: string;
  provider: string;
  eventDate: string;
  eventStartTime: string;
  eventEndTime: string;
  nonCustodialNotice: string;
  issuedAt: string;
}

export interface Booking {
  id: string;
  venueId: string;
  venueName: string;
  venueCity: string;
  ownerId: string;
  ownerUserId?: string;
  bookerId: string;
  bookerUserId?: string;
  bookerName: string;
  bookerContact: string;
  eventDate: string; // YYYY-MM-DD
  eventStartTime?: string; // HH:MM
  eventEndTime?: string; // HH:MM
  setupBufferHours?: number;
  cleanupBufferHours?: number;
  eventType: string;
  guestCount: number;
  amount: number;
  outstandingBalance?: number;
  currency: CurrencyCode;
  paymentMethod: PaymentMethod;
  paymentReference: string;
  proofImage: string;
  proofFileName: string;
  status: BookingStatus;
  agreementId?: string;
  agreementAcceptedAt?: string;
  receipt?: DigitalPaymentReceipt;
  checkinCode?: string;
  qrToken?: string;
  checkedInAt?: string;
  checkedInBy?: string;
  bookerConfirmedCompletionAt?: string;
  ownerConfirmedCompletionAt?: string;
  reservationExpiresAt?: string;
  amendedAt?: string;
  amendmentReason?: string;
  cancelledAt?: string;
  cancellationReason?: string;
  disputeReason?: string;
  resolutionNote?: string;
  createdAt: string;
}

export interface BookingAgreement {
  id: string;
  bookingId: string;
  venueId: string;
  venueName: string;
  bookerId: string;
  ownerId: string;
  version: string;
  agreedAmount: number;
  currency: CurrencyCode;
  eventDate: string;
  eventStartTime: string;
  eventEndTime: string;
  setupBufferHours: number;
  cleanupBufferHours: number;
  cancellationPolicy: string;
  compensationPolicy: string;
  nonCustodialNotice: string;
  bookerAcceptedAt: string;
  ownerPolicyAcceptedAt: string;
}

export interface PaymentRecord {
  id: string;
  bookingId: string;
  provider: string;
  reference: string;
  providerTransactionId?: string;
  amount: number;
  currency: CurrencyCode;
  verificationSource: 'provider_webhook' | 'provider_callback' | 'owner_verified_ledger' | 'admin_reconciled' | 'manual_proof_pending';
  status: 'pending' | 'verified' | 'failed' | 'refund_required';
  verifiedAt?: string;
  createdAt: string;
}

export interface PaymentEventRecord {
  id: string;
  paymentId: string;
  bookingId: string;
  eventType: string;
  payloadSummary: string;
  createdAt: string;
}

export interface EventCompletionConfirmation {
  id: string;
  bookingId: string;
  role: 'booker' | 'owner';
  actorId: string;
  actorName: string;
  confirmedCleanly: boolean;
  notes: string;
  submittedAt: string;
}

export type VenueIncidentType =
  | 'venue_unavailable'
  | 'owner_refused_access'
  | 'double_booked'
  | 'payment_dispute'
  | 'unauthorized_charges'
  | 'facilities_missing';

export type IncidentRemedy = 'refund' | 'alternative_venue' | 'both';

export type IncidentStatus =
  | 'reported'
  | 'under_investigation'
  | 'owner_responded'
  | 'resolved_owner_liable'
  | 'resolved_emergency'
  | 'rejected';

export interface VenueIncident {
  id: string;
  bookingId: string;
  venueId: string;
  venueName: string;
  bookerId: string;
  bookerName: string;
  ownerId: string;
  ownerName: string;
  type: VenueIncidentType;
  status: IncidentStatus;
  severity: 'standard' | 'high' | 'critical';
  incidentDate: string;
  description: string;
  requestedRemedy: IncidentRemedy;
  documentedAdditionalExpense: number;
  currency: CurrencyCode;
  ownerResponse?: string;
  ownerRespondedAt?: string;
  adminDecision?: string;
  adminNotes?: string;
  alternativeVenueIds?: string[];
  ownerAutoRestricted: boolean;
  slaAcknowledgeTarget: string;
  slaOwnerResponseTarget: string;
  createdAt: string;
  updatedAt: string;
  resolvedAt?: string;
}

export interface IncidentEvidence {
  id: string;
  incidentId: string;
  uploadedByRole: UserRole;
  uploadedByName: string;
  fileName: string;
  imageUrl: string;
  caption: string;
  createdAt: string;
}

export type RefundStatus =
  | 'requested'
  | 'under_review'
  | 'approved'
  | 'awaiting_owner_payment'
  | 'processing'
  | 'completed'
  | 'failed'
  | 'rejected';

export interface RefundRecord {
  id: string;
  bookingId: string;
  incidentId?: string;
  ownerId: string;
  bookerId: string;
  amount: number;
  currency: CurrencyCode;
  status: RefundStatus;
  reason: string;
  ownerSettlementNote?: string;
  updatedAt: string;
  createdAt: string;
}

export interface CompensationClaim {
  id: string;
  incidentId: string;
  bookingId: string;
  ownerId: string;
  bookerId: string;
  currency: CurrencyCode;
  originalAmountRefund: number;
  documentedReplacementCost: number;
  agreedCompensationFee: number;
  totalPayableByOwner: number;
  replacementVenueId?: string;
  replacementVenueName?: string;
  status: 'under_review' | 'approved' | 'awaiting_owner_payment' | 'settled' | 'rejected';
  notes: string;
  createdAt: string;
  updatedAt: string;
}

export interface OwnerViolation {
  id: string;
  ownerId: string;
  ownerName: string;
  venueId: string;
  incidentId: string;
  bookingId: string;
  violationType: string;
  severity: 'warning' | 'major' | 'critical';
  strikePoints: number;
  summary: string;
  createdAt: string;
}

export interface AccountRestriction {
  id: string;
  ownerId: string;
  ownerName: string;
  standing: OwnerAccountStanding;
  reason: string;
  incidentId?: string;
  active: boolean;
  appliedBy: string;
  appliedAt: string;
  liftedAt?: string;
  liftedBy?: string;
}

export interface VerifiedReview {
  id: string;
  venueId: string;
  bookingId: string;
  bookerName: string;
  rating: number;
  comment: string;
  eventType: string;
  createdAt: string;
}

export interface AppNotification {
  id: string;
  targetRole: UserRole | 'all';
  recipientUserId?: string;
  title: string;
  message: string;
  channel: 'In-App' | 'SMS' | 'Email';
  read: boolean;
  createdAt: string;
}

export interface AuditLogEntry {
  id: string;
  actor: string;
  action: string;
  target: string;
  detail: string;
  createdAt: string;
}

export interface OwnerSubscription {
  ownerId: string;
  plan: SubscriptionPlan;
  trialDaysRemaining: number;
  status: 'trialing' | 'active';
  nextBillingDate: string;
}

export interface VenuzaDatabase {
  venues: Venue[];
  bookings: Booking[];
  reviews: VerifiedReview[];
  notifications: AppNotification[];
  auditLogs: AuditLogEntry[];
  subscriptions: OwnerSubscription[];
  agreements?: BookingAgreement[];
  payments?: PaymentRecord[];
  paymentEvents?: PaymentEventRecord[];
  incidents?: VenueIncident[];
  incidentEvidence?: IncidentEvidence[];
  refunds?: RefundRecord[];
  compensationClaims?: CompensationClaim[];
  ownerViolations?: OwnerViolation[];
  accountRestrictions?: AccountRestriction[];
  completionConfirmations?: EventCompletionConfirmation[];
}
