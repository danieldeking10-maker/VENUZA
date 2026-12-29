import React, { useEffect, useMemo, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowRight,
  Bot,
  Calendar,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  CreditCard,
  FileCheck2,
  Images,
  Loader2,
  Plus,
  QrCode,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  Upload,
} from 'lucide-react';
import type {
  AccountRestriction,
  AuthUser,
  Booking,
  BookingStatus,
  CompensationClaim,
  CurrencyCode,
  IncidentEvidence,
  OwnerSubscription,
  OwnerViolation,
  RefundRecord,
  RefundStatus,
  SubscriptionPlan,
  Venue,
  VenueImages,
  VenueIncident,
  VenuePhoto,
  VenueVisualTheme,
} from '../types/venuza';
import {
  CURRENCY_META,
  calculateSubscriptionPricing,
  formatMoney,
} from '../utils/currency';
import {
  buildVenueImagesFromPhotos,
  normalizeVenuePhotos,
  readAndCompressImageFile,
} from '../utils/venuePhotos';
import { AI_DEMO_IMAGES } from '../utils/demoVenueMedia';
import { VenueMap } from './VenueMap';
import { VenueVisual } from './VenueVisual';
import { DigitalReceiptModal } from './ProtectionModals';

export type OwnerSubTab =
  | 'centres'
  | 'register'
  | 'calendar'
  | 'bookings'
  | 'incidents'
  | 'subscription';

const OWNER_LOCKING_STATUSES: BookingStatus[] = [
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

const OWNER_CONFIRMED_STATUSES: BookingStatus[] = [
  'confirmed',
  'event_in_progress',
  'awaiting_completion_review',
  'completed',
];

interface OwnerViewProps {
  user: AuthUser;
  venues: Venue[];
  bookings: Booking[];
  subscription: OwnerSubscription;
  incidents?: VenueIncident[];
  incidentEvidence?: IncidentEvidence[];
  refunds?: RefundRecord[];
  compensationClaims?: CompensationClaim[];
  ownerViolations?: OwnerViolation[];
  accountRestrictions?: AccountRestriction[];
  activeSubTab: OwnerSubTab;
  onChangeSubTab: (tab: OwnerSubTab) => void;
  onCreateVenue: (payload: Record<string, unknown>) => Promise<{ ok: boolean; error?: string; venue?: Venue }>;
  onUpdateVenue: (
    venueId: string,
    payload: {
      bookingCharge?: number;
      currency?: CurrencyCode;
      bookedDates?: string[];
      images?: VenueImages;
    },
  ) => Promise<{ ok: boolean; error?: string }>;
  onConfirmBooking: (bookingId: string) => Promise<{ ok: boolean; error?: string }>;
  onDisputeBooking: (bookingId: string, reason: string) => Promise<{ ok: boolean; error?: string }>;
  onCheckInBooking?: (bookingId: string, code: string) => Promise<{ ok: boolean; error?: string }>;
  onConfirmCompletion?: (
    bookingId: string,
    confirmedCleanly: boolean,
    notes: string,
  ) => Promise<{ ok: boolean; error?: string }>;
  onAmendBooking?: (payload: {
    bookingId: string;
    action: 'reschedule' | 'cancel';
    reason: string;
    eventDate?: string;
    eventStartTime?: string;
    eventEndTime?: string;
  }) => Promise<{ ok: boolean; error?: string }>;
  onRespondIncident?: (payload: {
    incidentId: string;
    responseText: string;
    evidenceImages?: Array<{ fileName: string; imageUrl: string; caption: string }>;
  }) => Promise<{ ok: boolean; error?: string }>;
  onUpdateRefundStatus?: (
    refundId: string,
    status: RefundStatus,
    note?: string,
  ) => Promise<{ ok: boolean; error?: string }>;
  onUpdateSubscription: (plan: SubscriptionPlan) => Promise<{ ok: boolean; error?: string }>;
  onOpenTerms?: (onAccept?: () => void) => void;
}

const FACILITY_OPTIONS = [
  'Backup Generator',
  'Line-Array Concert Audio',
  '4K LED Stage Wall',
  'Air Conditioning',
  'VIP Green Rooms',
  'Valet Parking',
  'Industrial Kitchen',
  'High-Speed Fiber Wi-Fi',
];

const EVENT_TYPE_OPTIONS = [
  'Conferences',
  'Shows',
  'Weddings',
  'Parties',
];

export const OwnerView: React.FC<OwnerViewProps> = ({
  user,
  venues,
  bookings,
  subscription,
  incidents = [],
  incidentEvidence = [],
  refunds = [],
  compensationClaims = [],
  ownerViolations = [],
  accountRestrictions = [],
  activeSubTab,
  onChangeSubTab,
  onCreateVenue,
  onUpdateVenue,
  onConfirmBooking,
  onDisputeBooking,
  onCheckInBooking,
  onConfirmCompletion,
  onAmendBooking,
  onRespondIncident,
  onUpdateRefundStatus,
  onUpdateSubscription,
  onOpenTerms,
}) => {
  const ownedVenues = useMemo(() => {
    const canViewSeedDemo = Boolean(user.isDemo) || user.id.startsWith('local-');
    return venues.filter(
      (v) =>
        v.ownerUserId === user.id ||
        v.ownerId === user.id ||
        (canViewSeedDemo && v.ownerId === 'owner-demo'),
    );
  }, [venues, user.id, user.isDemo]);

  const ownedVenueIds = useMemo(() => new Set(ownedVenues.map((v) => v.id)), [ownedVenues]);
  const ownerBookings = useMemo(() => {
    const canViewSeedDemo = Boolean(user.isDemo) || user.id.startsWith('local-');
    return bookings.filter(
      (b) =>
        ownedVenueIds.has(b.venueId) ||
        b.ownerUserId === user.id ||
        b.ownerId === user.id ||
        (canViewSeedDemo && b.ownerId === 'owner-demo'),
    );
  }, [bookings, ownedVenueIds, user.id, user.isDemo]);

  // Price editing map
  const [priceDrafts, setPriceDrafts] = useState<Record<string, number>>({});
  const [priceSavedId, setPriceSavedId] = useState<string | null>(null);
  const [ownerFeedback, setOwnerFeedback] = useState<{ type: 'error' | 'success'; text: string } | null>(null);
  const [busyActionId, setBusyActionId] = useState<string | null>(null);

  // Calendar management
  const [calendarVenueId, setCalendarVenueId] = useState<string>(ownedVenues[0]?.id || '');
  const activeCalendarVenue =
    ownedVenues.find((v) => v.id === calendarVenueId) || ownedVenues[0] || null;

  // Registration Form State
  const [regName, setRegName] = useState('');
  const [regDesc, setRegDesc] = useState('');
  const [regCountry, setRegCountry] = useState('Ghana');
  const [regRegion, setRegRegion] = useState('Greater Accra');
  const [regCity, setRegCity] = useState('Accra');
  const [regAddress, setRegAddress] = useState('');
  const [regCoords, setRegCoords] = useState({ lat: 5.6037, lng: -0.187, mapX: 52, mapY: 48 });
  const [regCapacity, setRegCapacity] = useState(500);
  const [regCharge, setRegCharge] = useState(14000);
  const [regCurrency, setRegCurrency] = useState<CurrencyCode>('GHS');
  const [regTheme, setRegTheme] = useState<VenueVisualTheme>('grand_ballroom');
  const [regFacilities, setRegFacilities] = useState<string[]>([
    'Backup Generator',
    'Air Conditioning',
    'VIP Green Rooms',
  ]);
  const [regEventTypes, setRegEventTypes] = useState<string[]>(['Conferences', 'Weddings']);
  const [regContactName, setRegContactName] = useState(user.name);
  const [regPhone, setRegPhone] = useState('+233 24 510 8822');
  const [regEmail, setRegEmail] = useState('events@myvenue.gh');
  const [regMomo, setRegMomo] = useState('024 510 8822');
  const [regMomoNet, setRegMomoNet] = useState<'MTN MoMo' | 'Telecel Cash'>('MTN MoMo');
  const [regBank, setRegBank] = useState('Ecobank Ghana / 14410099182');
  const [regPhotos, setRegPhotos] = useState<VenuePhoto[]>([]);
  const [uploadingPhotos, setUploadingPhotos] = useState(false);
  const [photoDragActive, setPhotoDragActive] = useState(false);

  // Existing centre photo manager state
  const [editingPhotosVenueId, setEditingPhotosVenueId] = useState<string | null>(null);
  const [draftPhotosByVenue, setDraftPhotosByVenue] = useState<Record<string, VenuePhoto[]>>({});
  const [gallerySavedId, setGallerySavedId] = useState<string | null>(null);
  const [regStep, setRegStep] = useState<1 | 2 | 3 | 4>(1);
  const [botProgressStep, setBotProgressStep] = useState<number>(0);
  const [submittedBotVenue, setSubmittedBotVenue] = useState<Venue | null>(null);
  const [regTermsAccepted, setRegTermsAccepted] = useState(false);
  const [regResult, setRegResult] = useState<{ type: 'error' | 'success'; text: string } | null>(null);
  const [submittingVenue, setSubmittingVenue] = useState(false);

  const [disputeBookingId, setDisputeBookingId] = useState<string | null>(null);
  const [disputeReason, setDisputeReason] = useState('');

  // Protection Engine UI state
  const [checkinInputs, setCheckinInputs] = useState<Record<string, string>>({});
  const [receiptBooking, setReceiptBooking] = useState<Booking | null>(null);
  const [amendBookingId, setAmendBookingId] = useState<string | null>(null);
  const [amendAction, setAmendAction] = useState<'reschedule' | 'cancel'>('reschedule');
  const [amendDate, setAmendDate] = useState<string>('');
  const [amendStart, setAmendStart] = useState<string>('09:00');
  const [amendEnd, setAmendEnd] = useState<string>('22:00');
  const [amendReason, setAmendReason] = useState<string>('');
  const [incidentResponses, setIncidentResponses] = useState<Record<string, string>>({});
  const [incidentCounterImages, setIncidentCounterImages] = useState<
    Record<string, Array<{ fileName: string; imageUrl: string; caption: string }>>
  >({});
  const [refundSettlementNotes, setRefundSettlementNotes] = useState<Record<string, string>>({});

  const ownerIncidents = useMemo(() => {
    const canViewSeedDemo = Boolean(user.isDemo) || user.id.startsWith('local-');
    return incidents.filter(
      (inc) =>
        ownedVenueIds.has(inc.venueId) ||
        inc.ownerId === user.id ||
        (canViewSeedDemo && inc.ownerId === 'owner-demo'),
    );
  }, [incidents, ownedVenueIds, user.id, user.isDemo]);

  const ownerRefunds = useMemo(() => {
    const canViewSeedDemo = Boolean(user.isDemo) || user.id.startsWith('local-');
    return refunds.filter(
      (ref) => ref.ownerId === user.id || (canViewSeedDemo && ref.ownerId === 'owner-demo'),
    );
  }, [refunds, user.id, user.isDemo]);

  const ownerClaims = useMemo(() => {
    const canViewSeedDemo = Boolean(user.isDemo) || user.id.startsWith('local-');
    return compensationClaims.filter(
      (c) => c.ownerId === user.id || (canViewSeedDemo && c.ownerId === 'owner-demo'),
    );
  }, [compensationClaims, user.id, user.isDemo]);

  const activeRestriction = useMemo(
    () =>
      accountRestrictions.find(
        (r) =>
          r.active &&
          r.standing !== 'active' &&
          (r.ownerId === user.id || ownedVenues.some((v) => v.ownerId === r.ownerId || v.ownerUserId === r.ownerId)),
      ) ||
      ownedVenues.find((v) => v.accountStanding && v.accountStanding !== 'active'),
    [accountRestrictions, ownedVenues, user.id],
  );

  const totalStrikes = useMemo(
    () =>
      ownerViolations
        .filter((v) => v.ownerId === user.id || ownedVenueIds.has(v.venueId))
        .reduce((sum, v) => sum + Number(v.strikePoints || 0), 0),
    [ownerViolations, ownedVenueIds, user.id],
  );

  useEffect(() => {
    if (!submittedBotVenue || botProgressStep >= 4) return;
    const t = setTimeout(() => {
      setBotProgressStep((s) => Math.min(4, s + 1));
    }, 550);
    return () => clearTimeout(t);
  }, [submittedBotVenue, botProgressStep]);

  const appendUploadedFiles = async (
    files: FileList | File[],
    target: 'registration' | string,
  ) => {
    const imageFiles = Array.from(files).filter((f) => f.type.startsWith('image/'));
    if (imageFiles.length === 0) return;

    setUploadingPhotos(true);
    try {
      const processed: VenuePhoto[] = [];
      for (let i = 0; i < imageFiles.length; i++) {
        const file = imageFiles[i];
        const url = await readAndCompressImageFile(file);
        const angleCycle = (['interior', 'exterior', 'surroundings'] as const)[i % 3];
        const cleanName = file.name.replace(/\.[^/.]+$/, '').replace(/[-_]+/g, ' ').trim();
        processed.push({
          id: `photo-${Date.now()}-${i}-${Math.random().toString(36).slice(2, 6)}`,
          url,
          angle: angleCycle,
          caption: cleanName || `Venue View ${i + 1}`,
        });
      }

      if (target === 'registration') {
        setRegPhotos((prev) => [...prev, ...processed]);
      } else {
        setDraftPhotosByVenue((prev) => ({
          ...prev,
          [target]: [...(prev[target] || []), ...processed],
        }));
      }
    } finally {
      setUploadingPhotos(false);
    }
  };

  const loadArchitecturalSamples = () => {
    const baseName = regName.trim() || 'Event Centre';
    setRegPhotos([
      {
        id: `sample-${Date.now()}-1`,
        url: AI_DEMO_IMAGES.aurumInterior,
        angle: 'interior',
        caption: `${baseName}: Main Event Hall`,
      },
      {
        id: `sample-${Date.now()}-2`,
        url: AI_DEMO_IMAGES.aurumExterior,
        angle: 'exterior',
        caption: `${baseName}: Architectural Entrance`,
      },
      {
        id: `sample-${Date.now()}-3`,
        url: AI_DEMO_IMAGES.courtyardGrounds,
        angle: 'surroundings',
        caption: `${baseName}: Courtyard & Grounds`,
      },
    ]);
  };

  const handleRegisterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!regName.trim() || regDesc.trim().length < 25 || !regAddress.trim()) {
      setRegResult({
        type: 'error',
        text: 'Enter a venue name, full street address, and a description of at least 25 characters.',
      });
      return;
    }
    if (!regTermsAccepted) {
      setRegResult({
        type: 'error',
        text: 'Please agree to the Venuza Terms & Conditions before submitting your venue.',
      });
      document.getElementById('vz-owner-terms')?.focus();
      return;
    }

    const finalPhotos: VenuePhoto[] =
      regPhotos.length > 0
        ? regPhotos
        : [
            {
              id: `default-${Date.now()}`,
              url: `preset:${regTheme}:interior`,
              angle: 'interior',
              caption: `${regName.trim()}: Main Showcase`,
            },
          ];

    setSubmittingVenue(true);
    setRegResult(null);
    const res = await onCreateVenue({
      name: regName.trim(),
      description: regDesc.trim(),
      country: regCountry,
      region: regRegion,
      city: regCity,
      address: regAddress.trim(),
      coordinates: regCoords,
      capacity: regCapacity,
      bookingCharge: regCharge,
      currency: regCurrency,
      visualTheme: regTheme,
      facilities: regFacilities,
      eventTypes: regEventTypes,
      ownerId: user.id,
      ownerName: user.name,
      planningContact: {
        name: regContactName,
        phone: regPhone,
        email: regEmail,
        momoNumber: regMomo,
        momoNetwork: regMomoNet,
        bankAccount: regBank,
      },
      images: buildVenueImagesFromPhotos(finalPhotos, regTheme),
    });
    setSubmittingVenue(false);

    if (!res.ok) {
      setRegResult({ type: 'error', text: res.error || 'Registration failed.' });
    } else if (res.venue) {
      setSubmittedBotVenue(res.venue);
      setBotProgressStep(1);
      setRegName('');
      setRegDesc('');
      setRegAddress('');
      setRegPhotos([]);
      setRegTermsAccepted(false);
    }
  };

  // ============================================================================
  // SUB-TAB: MULTI-STEP REGISTRATION + REAL-TIME VENUZA VERIFICATION BOT
  // ============================================================================
  if (activeSubTab === 'register') {
    if (submittedBotVenue) {
      return (
        <section className="mx-auto max-w-3xl px-4 sm:px-8 py-8 pb-24">
          <div className="vz-card rounded-2xl p-6 sm:p-8 space-y-6">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-xs font-semibold tracking-normal text-[#e2542c]">
                  VENUZA Verification Bot
                </p>
                <h1 className="font-display text-2xl sm:text-3xl font-bold text-white mt-1">
                  {submittedBotVenue.name}
                </h1>
                <p className="text-sm text-[#c9c4b6] mt-1">
                  Automated integrity checks running prior to Website Admin review.
                </p>
              </div>
              <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-[#e2542c]/20 text-[#e2542c]">
                <Bot className="h-6 w-6" />
              </div>
            </div>

            <div className="space-y-3">
              {submittedBotVenue.botReport.checks.map((chk, idx) => {
                const completed = botProgressStep > idx;
                const active = botProgressStep === idx;
                return (
                  <motion.div
                    key={chk.label}
                    initial={{ opacity: 0, x: -12 }}
                    animate={{ opacity: 1, x: 0 }}
                    transition={{ delay: idx * 0.15 }}
                    className={`rounded-xl border p-4 flex items-start gap-3 ${
                      completed
                        ? chk.passed
                          ? 'border-emerald-500/35 bg-emerald-500/10'
                          : 'border-amber-500/35 bg-amber-500/10'
                        : 'border-white/10 bg-[#0e1110]'
                    }`}
                  >
                    {completed ? (
                      chk.passed ? (
                        <CheckCircle2 className="h-5 w-5 text-emerald-400 shrink-0 mt-0.5" />
                      ) : (
                        <AlertTriangle className="h-5 w-5 text-amber-400 shrink-0 mt-0.5" />
                      )
                    ) : active ? (
                      <Loader2 className="h-5 w-5 text-[#e2542c] shrink-0 mt-0.5" />
                    ) : (
                      <Clock className="h-5 w-5 text-[#a39e90] shrink-0 mt-0.5" />
                    )}
                    <div>
                      <p className="text-sm font-semibold text-white">{chk.label}</p>
                      <p className="text-xs text-[#c9c4b6] mt-0.5">
                        {completed ? chk.detail : 'Scanning submitted record...'}
                      </p>
                    </div>
                  </motion.div>
                );
              })}
            </div>

            {botProgressStep >= 4 && (
              <motion.div
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                className="rounded-xl border border-[#e2542c]/35 bg-[#e2542c]/10 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
              >
                <div>
                  <p className="text-sm font-semibold text-[#e2542c]">
                    Routed to Website Admin ({submittedBotVenue.botReport.score}% Bot Score)
                  </p>
                  <p className="text-xs text-[#c9c4b6] mt-0.5">
                    {submittedBotVenue.botReport.summary}
                  </p>
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      setSubmittedBotVenue(null);
                      setRegStep(1);
                      onChangeSubTab('centres');
                    }}
                    className="vz-btn-primary min-h-[44px] rounded-xl px-4 text-xs"
                  >
                    View My Centres
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setSubmittedBotVenue(null);
                      setRegStep(1);
                    }}
                    className="vz-btn-secondary min-h-[44px] rounded-xl px-4 text-xs"
                  >
                    Register Another
                  </button>
                </div>
              </motion.div>
            )}
          </div>
        </section>
      );
    }

    const steps = [
      { id: 1 as const, label: '01. Identity' },
      { id: 2 as const, label: '02. Location' },
      { id: 3 as const, label: '03. Payment' },
      { id: 4 as const, label: '04. Photos' },
    ];

    const prefillSampleVenue = () => {
      setRegName('Osu Velvet Glass Pavilion');
      setRegDesc(
        'Architectural obsidian & glass pavilion featuring full concert acoustics, backup generator, VIP suites, and courtyard reception grounds.',
      );
      setRegCountry('Ghana');
      setRegRegion('Greater Accra');
      setRegCity('Accra');
      setRegAddress('18 Oxford Street Promenade, Osu, Accra');
      setRegCapacity(650);
      setRegCharge(16500);
      setRegCurrency('GHS');
      setRegTheme('glass_pavilion');
      setRegPhotos([
        {
          id: `demo-p1-${Date.now()}`,
          url: AI_DEMO_IMAGES.osuPavilion,
          angle: 'interior',
          caption: 'Osu Velvet Glass Pavilion: Main Event Hall',
        },
        {
          id: `demo-p2-${Date.now()}`,
          url: AI_DEMO_IMAGES.aurumExterior,
          angle: 'exterior',
          caption: 'Osu Velvet Glass Pavilion: Grand Entrance',
        },
        {
          id: `demo-p3-${Date.now()}`,
          url: AI_DEMO_IMAGES.courtyardGrounds,
          angle: 'surroundings',
          caption: 'Osu Velvet Glass Pavilion: Botanical Terrace',
        },
      ]);
      setRegResult(null);
      setRegStep(4);
    };

    return (
      <section className="mx-auto max-w-4xl px-4 sm:px-8 py-6 pb-24">
        <div className="mb-6 flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <p className="text-xs font-semibold tracking-normal text-[#e2542c]">
              Centre Owner Onboarding
            </p>
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-white mt-1">
              Register an Event Centre
            </h1>
            <p className="text-sm text-[#c9c4b6] mt-1">
              Complete the 4 steps below. The VENUZA Verification Bot validates your data before Admin approval.
            </p>
          </div>
          <button
            type="button"
            onClick={prefillSampleVenue}
            className="vz-btn-secondary min-h-[44px] rounded-xl px-4 text-xs whitespace-nowrap shrink-0"
          >
            Prefill Sample Venue
          </button>
        </div>

        {/* Interactive Step Switcher */}
        <div className="mb-6 grid grid-cols-2 sm:grid-cols-4 gap-2">
          {steps.map((s) => (
            <button
              key={s.id}
              type="button"
              onClick={() => setRegStep(s.id)}
              className={`min-h-[44px] rounded-xl px-3 text-xs font-semibold border transition-colors ${
                regStep === s.id
                  ? 'border-[#e2542c] bg-[#e2542c] text-[#0e1110]'
                  : regStep > s.id
                    ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-300'
                    : 'border-white/10 bg-[#141916] text-[#a39e90]'
              }`}
            >
              {s.label}
            </button>
          ))}
        </div>

        <form onSubmit={handleRegisterSubmit} className="space-y-6">
          <AnimatePresence mode="wait">
            {regStep === 1 && (
              <motion.div
                key="step1"
                initial={{ opacity: 0, x: 16 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -16 }}
                transition={{ duration: 0.2 }}
                className="vz-card rounded-2xl p-5 sm:p-6 space-y-4"
              >
                <h2 className="font-display text-lg font-semibold text-white">
                  1. Centre Name, Capacity & Description
                </h2>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="text-xs text-[#c9c4b6] block mb-1">Centre Name</label>
                    <input
                      type="text"
                      required
                      value={regName}
                      onChange={(e) => setRegName(e.target.value)}
                      placeholder="e.g. Labone Velvet Auditorium"
                      className="vz-input w-full min-h-[44px] px-3.5 text-sm"
                    />
                  </div>
                  <div>
                    <label className="text-xs text-[#c9c4b6] block mb-1">
                      Architectural Style
                    </label>
                    <select
                      value={regTheme}
                      onChange={(e) => setRegTheme(e.target.value as VenueVisualTheme)}
                      className="vz-input w-full min-h-[44px] px-3.5 text-sm"
                    >
                      <option value="grand_ballroom">Grand Ballroom</option>
                      <option value="glass_pavilion">Glass Pavilion</option>
                      <option value="auditorium_stage">Conference Auditorium</option>
                      <option value="rooftop_terrace">Rooftop Terrace</option>
                      <option value="courtyard_garden">Botanical Courtyard</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="text-xs text-[#c9c4b6] block mb-1">
                    Venue Description (min 25 chars for Verification Bot)
                  </label>
                  <textarea
                    rows={3}
                    required
                    value={regDesc}
                    onChange={(e) => setRegDesc(e.target.value)}
                    placeholder="Describe stage setup, acoustics, power backup, parking, and catering suites..."
                    className="vz-input w-full p-3.5 text-sm"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="text-xs text-[#c9c4b6] block mb-1">
                      Max Guest Capacity
                    </label>
                    <input
                      type="number"
                      min={20}
                      value={regCapacity}
                      onChange={(e) => setRegCapacity(Number(e.target.value))}
                      className="vz-input w-full min-h-[44px] px-3.5 text-sm font-mono-num"
                    />
                  </div>
                  <div>
                    <p className="text-xs text-[#c9c4b6] mb-1.5">Supported Event Types</p>
                    <div className="flex flex-wrap gap-1.5">
                      {EVENT_TYPE_OPTIONS.map((et) => {
                        const active = regEventTypes.includes(et);
                        return (
                          <button
                            key={et}
                            type="button"
                            onClick={() =>
                              setRegEventTypes((prev) =>
                                active ? prev.filter((x) => x !== et) : [...prev, et],
                              )
                            }
                            className={`min-h-[44px] rounded-lg px-2.5 text-xs font-semibold border transition-colors ${
                              active
                                ? 'border-[#e2542c] bg-[#e2542c]/25 text-white'
                                : 'border-white/10 bg-[#0e1110] text-[#a39e90]'
                            }`}
                          >
                            {et}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>
              </motion.div>
            )}

            {regStep === 2 && (
              <motion.div
                key="step2"
                initial={{ opacity: 0, x: 16 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -16 }}
                transition={{ duration: 0.2 }}
                className="vz-card rounded-2xl p-5 sm:p-6 space-y-4"
              >
                <h2 className="font-display text-lg font-semibold text-white">
                  2. Exact Location & Map Pin
                </h2>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div>
                    <label className="text-xs text-[#c9c4b6] block mb-1">Country</label>
                    <input
                      type="text"
                      value={regCountry}
                      onChange={(e) => setRegCountry(e.target.value)}
                      className="vz-input w-full min-h-[44px] px-3.5 text-sm"
                    />
                  </div>
                  <div>
                    <label className="text-xs text-[#c9c4b6] block mb-1">
                      Region / State
                    </label>
                    <input
                      type="text"
                      value={regRegion}
                      onChange={(e) => setRegRegion(e.target.value)}
                      className="vz-input w-full min-h-[44px] px-3.5 text-sm"
                    />
                  </div>
                  <div>
                    <label className="text-xs text-[#c9c4b6] block mb-1">City</label>
                    <input
                      type="text"
                      value={regCity}
                      onChange={(e) => setRegCity(e.target.value)}
                      className="vz-input w-full min-h-[44px] px-3.5 text-sm"
                    />
                  </div>
                </div>
                <div>
                  <label className="text-xs text-[#c9c4b6] block mb-1">
                    Street Address
                  </label>
                  <input
                    type="text"
                    required
                    value={regAddress}
                    onChange={(e) => setRegAddress(e.target.value)}
                    placeholder="e.g. 24 Liberation Road, Airport Residential, Accra"
                    className="vz-input w-full min-h-[44px] px-3.5 text-sm"
                  />
                </div>
                <VenueMap
                  venueName={regName || 'New Venue Pin'}
                  city={regCity}
                  region={regRegion}
                  country={regCountry}
                  address={regAddress || 'Click on map above to set exact entrance pin'}
                  mapX={regCoords.mapX}
                  mapY={regCoords.mapY}
                  lat={regCoords.lat}
                  lng={regCoords.lng}
                  editable
                  onPinChange={setRegCoords}
                />
              </motion.div>
            )}

            {regStep === 3 && (
              <motion.div
                key="step3"
                initial={{ opacity: 0, x: 16 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -16 }}
                transition={{ duration: 0.2 }}
                className="vz-card rounded-2xl p-5 sm:p-6 space-y-4"
              >
                <h2 className="font-display text-lg font-semibold text-white">
                  3. Booking Charge, Contact & Payment Receiving Account
                </h2>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="text-xs text-[#c9c4b6] block mb-1">
                      Booking Charge / Day
                    </label>
                    <input
                      type="number"
                      min={100}
                      value={regCharge}
                      onChange={(e) => setRegCharge(Number(e.target.value))}
                      className="vz-input w-full min-h-[44px] px-3.5 text-sm font-mono-num"
                    />
                  </div>
                  <div>
                    <label className="text-xs text-[#c9c4b6] block mb-1">
                      Receiving Currency
                    </label>
                    <select
                      value={regCurrency}
                      onChange={(e) => setRegCurrency(e.target.value as CurrencyCode)}
                      className="vz-input w-full min-h-[44px] px-3.5 text-sm"
                    >
                      {(Object.keys(CURRENCY_META) as CurrencyCode[]).map((c) => (
                        <option key={c} value={c}>
                          {CURRENCY_META[c].label}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div>
                    <label className="text-xs text-[#c9c4b6] block mb-1">
                      Planning Contact Name
                    </label>
                    <input
                      type="text"
                      value={regContactName}
                      onChange={(e) => setRegContactName(e.target.value)}
                      className="vz-input w-full min-h-[44px] px-3.5 text-sm"
                    />
                  </div>
                  <div>
                    <label className="text-xs text-[#c9c4b6] block mb-1">
                      Planning Phone
                    </label>
                    <input
                      type="text"
                      value={regPhone}
                      onChange={(e) => setRegPhone(e.target.value)}
                      className="vz-input w-full min-h-[44px] px-3.5 text-sm"
                    />
                  </div>
                  <div>
                    <label className="text-xs text-[#c9c4b6] block mb-1">
                      Planning Email
                    </label>
                    <input
                      type="email"
                      value={regEmail}
                      onChange={(e) => setRegEmail(e.target.value)}
                      className="vz-input w-full min-h-[44px] px-3.5 text-sm"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div>
                    <label className="text-xs text-[#c9c4b6] block mb-1">
                      Mobile Money Network
                    </label>
                    <select
                      value={regMomoNet}
                      onChange={(e) => setRegMomoNet(e.target.value as 'MTN MoMo' | 'Telecel Cash')}
                      className="vz-input w-full min-h-[44px] px-3.5 text-sm"
                    >
                      <option value="MTN MoMo">MTN MoMo</option>
                      <option value="Telecel Cash">Telecel Cash</option>
                    </select>
                  </div>
                  <div>
                    <label className="text-xs text-[#c9c4b6] block mb-1">
                      MoMo Wallet / Merchant
                    </label>
                    <input
                      type="text"
                      value={regMomo}
                      onChange={(e) => setRegMomo(e.target.value)}
                      className="vz-input w-full min-h-[44px] px-3.5 text-sm"
                    />
                  </div>
                  <div>
                    <label className="text-xs text-[#c9c4b6] block mb-1">
                      Bank Account
                    </label>
                    <input
                      type="text"
                      value={regBank}
                      onChange={(e) => setRegBank(e.target.value)}
                      className="vz-input w-full min-h-[44px] px-3.5 text-sm"
                    />
                  </div>
                </div>
              </motion.div>
            )}

            {regStep === 4 && (
              <motion.div
                key="step4"
                initial={{ opacity: 0, x: 16 }}
                animate={{ opacity: 1, x: 0 }}
                exit={{ opacity: 0, x: -16 }}
                transition={{ duration: 0.2 }}
                className="vz-card rounded-2xl p-5 sm:p-6 space-y-5"
              >
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="font-display text-lg font-semibold text-white">
                      4. Upload 1 or More Venue Pictures + Facilities
                    </h2>
                    <p className="text-xs text-[#c9c4b6] mt-0.5">
                      Upload 1 picture for a single showcase image, or 2+ pictures to present a formally animated slideshow to bookers.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={loadArchitecturalSamples}
                    className="min-h-[44px] rounded-xl border border-[#e2542c]/50 bg-[#e2542c]/15 px-3 text-xs font-semibold text-[#e2542c] hover:bg-[#e2542c]/25 transition-colors"
                  >
                    Load 3 AI Demo Photos
                  </button>
                </div>

                {/* Multi-File Dropzone */}
                <label
                  onDragOver={(e) => {
                    e.preventDefault();
                    setPhotoDragActive(true);
                  }}
                  onDragLeave={() => setPhotoDragActive(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setPhotoDragActive(false);
                    if (e.dataTransfer.files?.length) {
                      appendUploadedFiles(e.dataTransfer.files, 'registration');
                    }
                  }}
                  className={`flex flex-col items-center justify-center gap-2 rounded-2xl border-2 border-dashed px-6 py-7 text-center cursor-pointer transition-colors ${
                    photoDragActive
                      ? 'border-[#e2542c] bg-[#e2542c]/10'
                      : 'border-white/20 bg-[#0e1110] hover:border-[#e2542c]/70'
                  }`}
                >
                  {uploadingPhotos ? (
                    <Loader2 className="h-7 w-7 text-[#e2542c]" />
                  ) : (
                    <Upload className="h-7 w-7 text-[#e2542c]" />
                  )}
                  <p className="text-sm font-semibold text-white">
                    {uploadingPhotos
                      ? 'Optimizing uploaded pictures...'
                      : regPhotos.length === 0
                        ? 'Click or drag & drop 1 or more venue pictures'
                        : `Add more pictures (${regPhotos.length} uploaded)`}
                  </p>
                  <p className="text-xs text-[#a39e90]">
                    Select one file or hold Ctrl/Cmd to upload multiple JPG, PNG, or WebP photos at once
                  </p>
                  <input
                    type="file"
                    accept="image/*"
                    multiple
                    onChange={(e) => {
                      if (e.target.files?.length) {
                        appendUploadedFiles(e.target.files, 'registration');
                        e.target.value = '';
                      }
                    }}
                    className="sr-only"
                  />
                </label>

                {/* Presentation Mode Status Banner */}
                <div
                  className={`rounded-xl border px-4 py-3 text-xs flex items-center justify-between gap-3 ${
                    regPhotos.length > 1
                      ? 'border-emerald-500/35 bg-emerald-500/10 text-emerald-200'
                      : regPhotos.length === 1
                        ? 'border-amber-500/35 bg-amber-500/10 text-amber-200'
                        : 'border-white/10 bg-[#0e1110] text-[#c9c4b6]'
                  }`}
                >
                  <span className="inline-flex items-center gap-2">
                    <Images className="h-4 w-4 shrink-0" />
                    {regPhotos.length > 1
                      ? `${regPhotos.length} pictures ready: Bookers will experience a formally animated slideshow with slide controls and filmstrip.`
                      : regPhotos.length === 1
                        ? '1 picture uploaded: Bookers will see a clean single showcase image. Upload 1+ more to enable the animated slideshow.'
                        : 'No custom pictures uploaded yet: if left blank, 1 architectural sample frame will be attached.'}
                  </span>
                  <span className="font-mono-num font-bold shrink-0">
                    {regPhotos.length} {regPhotos.length === 1 ? 'photo' : 'photos'}
                  </span>
                </div>

                {/* Uploaded Pictures List */}
                {regPhotos.length > 0 && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                    {regPhotos.map((photo, idx) => (
                      <div
                        key={photo.id}
                        className="rounded-xl border border-white/10 bg-[#0e1110] overflow-hidden flex flex-col"
                      >
                        <div className="relative h-36 w-full">
                          <VenueVisual
                            src={photo.url}
                            theme={regTheme}
                            angle={photo.angle}
                            venueName={regName || 'Venue Preview'}
                            className="h-full w-full"
                          />
                          <span className="absolute top-2 left-2 rounded-md bg-[#0e1110]/85 border border-white/15 px-2 py-0.5 font-mono-num text-xs font-semibold text-[#e2542c]">
                            #{String(idx + 1).padStart(2, '0')}
                          </span>
                          <button
                            type="button"
                            onClick={() =>
                              setRegPhotos((prev) => prev.filter((item) => item.id !== photo.id))
                            }
                            aria-label={`Remove photo ${idx + 1}`}
                            className="absolute top-2 right-2 flex h-7 w-7 items-center justify-center rounded-lg bg-[#0e1110]/85 border border-red-500/40 text-red-300 hover:bg-red-500 hover:text-white transition-colors"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        </div>
                        <div className="p-3 space-y-2">
                          <input
                            type="text"
                            value={photo.caption}
                            onChange={(e) =>
                              setRegPhotos((prev) =>
                                prev.map((item) =>
                                  item.id === photo.id
                                    ? { ...item, caption: e.target.value }
                                    : item,
                                ),
                              )
                            }
                            placeholder="Slide caption..."
                            className="vz-input w-full px-2.5 py-1.5 text-xs"
                          />
                          <div className="flex items-center justify-between gap-2">
                            <select
                              aria-label={`Photo ${idx + 1} angle`}
                              value={photo.angle}
                              onChange={(e) =>
                                setRegPhotos((prev) =>
                                  prev.map((item) =>
                                    item.id === photo.id
                                      ? {
                                          ...item,
                                          angle: e.target.value as
                                            | 'interior'
                                            | 'exterior'
                                            | 'surroundings',
                                        }
                                      : item,
                                  ),
                                )
                              }
                              className="vz-input px-2 py-1 text-xs"
                            >
                              <option value="interior">Interior</option>
                              <option value="exterior">Exterior</option>
                              <option value="surroundings">Surroundings</option>
                            </select>
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                disabled={idx === 0}
                                onClick={() =>
                                  setRegPhotos((prev) => {
                                    const copy = [...prev];
                                    [copy[idx - 1], copy[idx]] = [copy[idx], copy[idx - 1]];
                                    return copy;
                                  })
                                }
                                aria-label="Move photo earlier"
                                className="h-7 w-7 flex items-center justify-center rounded-lg border border-white/15 text-white disabled:opacity-30 hover:border-[#e2542c]"
                              >
                                <ChevronLeft className="h-3.5 w-3.5" />
                              </button>
                              <button
                                type="button"
                                disabled={idx === regPhotos.length - 1}
                                onClick={() =>
                                  setRegPhotos((prev) => {
                                    const copy = [...prev];
                                    [copy[idx], copy[idx + 1]] = [copy[idx + 1], copy[idx]];
                                    return copy;
                                  })
                                }
                                aria-label="Move photo later"
                                className="h-7 w-7 flex items-center justify-center rounded-lg border border-white/15 text-white disabled:opacity-30 hover:border-[#e2542c]"
                              >
                                <ChevronRight className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}

                <div>
                  <p className="text-xs text-[#c9c4b6] mb-2">Available Facilities</p>
                  <div className="flex flex-wrap gap-2">
                    {FACILITY_OPTIONS.map((fac) => {
                      const active = regFacilities.includes(fac);
                      return (
                        <button
                          key={fac}
                          type="button"
                          onClick={() =>
                            setRegFacilities((prev) =>
                              active ? prev.filter((x) => x !== fac) : [...prev, fac],
                            )
                          }
                          className={`min-h-[44px] rounded-xl px-3 py-1.5 text-xs font-medium border transition-colors ${
                            active
                              ? 'border-[#e2542c] bg-[#e2542c]/15 text-[#e2542c]'
                              : 'border-white/10 bg-[#0e1110] text-[#c9c4b6]'
                          }`}
                        >
                          {fac}
                        </button>
                      );
                    })}
                  </div>
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          {regResult && (
            <div
              role="alert"
              className={`rounded-2xl p-4 text-sm border ${
                regResult.type === 'error'
                  ? 'bg-red-500/15 border-red-500/30 text-red-300'
                  : 'bg-emerald-500/15 border-emerald-500/30 text-emerald-300'
              }`}
            >
              {regResult.text}
            </div>
          )}

          {regStep === 4 && (
            <div
              className={`rounded-xl border p-3.5 transition-colors ${
                regResult?.type === 'error' && !regTermsAccepted
                  ? 'border-red-400/60 bg-red-500/10'
                  : 'border-white/10 bg-[#141916]'
              }`}
            >
              <label
                htmlFor="vz-owner-terms"
                className="flex items-start gap-2.5 cursor-pointer select-none min-h-[28px]"
              >
                <input
                  id="vz-owner-terms"
                  type="checkbox"
                  checked={regTermsAccepted}
                  disabled={submittingVenue}
                  onChange={(e) => {
                    setRegTermsAccepted(e.target.checked);
                    if (e.target.checked && regResult?.type === 'error') {
                      setRegResult(null);
                    }
                  }}
                  className="mt-0.5 h-4 w-4 shrink-0 rounded border-white/30 bg-[#0e1110] accent-[#e2542c] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#e2542c]"
                />
                <span className="text-xs text-[#e2e6f5] leading-relaxed">
                  I confirm these venue details and photos are accurate and agree to the{' '}
                  <button
                    type="button"
                    onClick={(ev) => {
                      ev.preventDefault();
                      ev.stopPropagation();
                      onOpenTerms?.(() => {
                        setRegTermsAccepted(true);
                        if (regResult?.type === 'error') setRegResult(null);
                      });
                    }}
                    className="text-[#e2542c] hover:underline font-medium"
                  >
                    Venuza Terms & Conditions
                  </button>
                  .
                </span>
              </label>
            </div>
          )}

          <div className="flex items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => {
                if (regStep > 1) setRegStep((s) => (s - 1) as 1 | 2 | 3 | 4);
                else onChangeSubTab('centres');
              }}
              className="vz-btn-secondary min-h-[46px] inline-flex items-center gap-2 rounded-xl px-5 py-2.5 text-sm"
            >
              <ArrowLeft className="h-4 w-4" />
              <span>{regStep === 1 ? 'Cancel' : 'Previous'}</span>
            </button>

            {regStep < 4 ? (
              <button
                type="button"
                onClick={() => setRegStep((s) => (s + 1) as 1 | 2 | 3 | 4)}
                className="vz-btn-primary min-h-[46px] inline-flex items-center gap-2 rounded-xl px-6 py-2.5 text-sm"
              >
                <span>Next Step</span>
                <ArrowRight className="h-4 w-4" />
              </button>
            ) : (
              <button
                type="submit"
                disabled={submittingVenue}
                className="vz-btn-primary min-h-[46px] rounded-xl px-6 py-2.5 text-sm disabled:opacity-60"
              >
                {submittingVenue ? 'Running Verification Bot...' : 'Run Verification Check'}
              </button>
            )}
          </div>
        </form>
      </section>
    );
  }

  // ============================================================================
  // SUB-TAB: CALENDAR AVAILABILITY MANAGER
  // ============================================================================
  if (activeSubTab === 'calendar') {
    const now = new Date();
    const year = now.getFullYear();
    const month = now.getMonth();
    const totalDays = new Date(year, month + 1, 0).getDate();
    const days = Array.from({ length: totalDays }, (_, i) => {
      const mm = String(month + 1).padStart(2, '0');
      const dd = String(i + 1).padStart(2, '0');
      return `${year}-${mm}-${dd}`;
    });

    const lockedDateSet = new Set(
      bookings
        .filter((b) => b.venueId === activeCalendarVenue?.id && OWNER_LOCKING_STATUSES.includes(b.status))
        .map((b) => b.eventDate),
    );
    const venueActiveBookings = ownerBookings.filter(
      (b) => b.venueId === activeCalendarVenue?.id && OWNER_LOCKING_STATUSES.includes(b.status),
    );

    const toggleDate = async (dateStr: string) => {
      if (!activeCalendarVenue) return;
      if (lockedDateSet.has(dateStr)) return;
      const exists = activeCalendarVenue.bookedDates.includes(dateStr);
      const nextDates = exists
        ? activeCalendarVenue.bookedDates.filter((d) => d !== dateStr)
        : [...activeCalendarVenue.bookedDates, dateStr].sort();
      setOwnerFeedback(null);
      const res = await onUpdateVenue(activeCalendarVenue.id, { bookedDates: nextDates });
      if (!res.ok) {
        setOwnerFeedback({ type: 'error', text: res.error || 'Could not update availability date.' });
      }
    };

    return (
      <section className="mx-auto max-w-5xl px-4 sm:px-8 py-6 pb-24 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <p className="text-xs font-semibold tracking-normal text-[#e2542c]">
              Double-Booking Protection
            </p>
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-white mt-0.5">
              Manage Booked & Available Dates
            </h1>
          </div>
          {ownedVenues.length > 0 && (
            <select
              aria-label="Select venue calendar"
              value={activeCalendarVenue?.id || ''}
              onChange={(e) => setCalendarVenueId(e.target.value)}
              className="vz-input min-h-[44px] px-4 text-sm"
            >
              {ownedVenues.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.name} ({v.city})
                </option>
              ))}
            </select>
          )}
        </div>

        {ownerFeedback && (
          <div
            role="alert"
            className={`rounded-xl border px-4 py-3 text-xs ${
              ownerFeedback.type === 'error'
                ? 'border-red-400/35 bg-red-500/15 text-red-200'
                : 'border-emerald-400/35 bg-emerald-500/15 text-emerald-200'
            }`}
          >
            {ownerFeedback.text}
          </div>
        )}

        {!activeCalendarVenue ? (
          <div className="vz-card rounded-2xl p-10 text-center space-y-3">
            <Calendar className="mx-auto h-10 w-10 text-[#e2542c]" />
            <h2 className="font-display text-xl font-semibold text-white">No centres registered yet</h2>
            <p className="text-sm text-[#c9c4b6]">
              Register your event centre first to manage open and booked calendar dates.
            </p>
            <button
              type="button"
              onClick={() => onChangeSubTab('register')}
              className="vz-btn-primary min-h-[44px] rounded-xl px-5 text-xs"
            >
              Register an Event Centre
            </button>
          </div>
        ) : (
          <div className="space-y-6">
            <div className="vz-card rounded-2xl p-6">
              <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
                <h2 className="font-display text-lg font-semibold text-white">
                  {now.toLocaleDateString('en-US', { month: 'long', year: 'numeric' })} /{' '}
                  {activeCalendarVenue.name}
                </h2>
                <span className="text-xs text-[#c9c4b6]">
                  Confirmed or held booking dates cannot be toggled off manually
                </span>
              </div>

              <div className="grid grid-cols-7 gap-2">
                {days.map((dateStr) => {
                  const isBooked = activeCalendarVenue.bookedDates.includes(dateStr);
                  const isLockedByBooking = lockedDateSet.has(dateStr);

                  return (
                    <button
                      key={dateStr}
                      type="button"
                      disabled={isLockedByBooking}
                      onClick={() => toggleDate(dateStr)}
                      className={`min-h-[54px] rounded-xl border p-2 text-left transition-colors ${
                        isLockedByBooking
                          ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-200 cursor-not-allowed'
                          : isBooked
                            ? 'border-red-500/40 bg-red-500/20 text-red-200 hover:bg-red-500/30'
                            : 'border-white/10 bg-[#0e1110] text-[#c9c4b6] hover:border-[#e2542c]/60'
                      }`}
                    >
                      <span className="font-mono-num text-sm font-bold block">
                        {Number(dateStr.slice(-2))}
                      </span>
                      <span className="text-xs block mt-0.5 truncate">
                        {isLockedByBooking ? 'Locked' : isBooked ? 'Blocked' : 'Open'}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {venueActiveBookings.length > 0 && (
              <div className="vz-card rounded-2xl p-5 sm:p-6 space-y-4">
                <div>
                  <p className="text-xs font-semibold tracking-normal text-[#e2542c]">
                    Auditable Schedule Amendments
                  </p>
                  <p className="text-xs text-[#c9c4b6] mt-0.5">
                    Locked reservations require an auditable reschedule or cancellation log entry (releasing paid bookings creates a refund obligation record).
                  </p>
                </div>

                <div className="divide-y divide-white/10">
                  {venueActiveBookings.map((b) => (
                    <div key={b.id} className="py-3 first:pt-0 last:pb-0 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
                        <div>
                          <span className="font-semibold text-white">{b.bookerName}</span>
                          <span className="text-[#a39e90]"> / </span>
                          <span className="font-mono-num text-[#e2542c]">{b.eventDate}</span>
                          <span className="text-[#a39e90]"> / </span>
                          <span className="font-mono-num text-[#c9c4b6]">
                            {b.eventStartTime || '09:00'}–{b.eventEndTime || '22:00'}
                          </span>
                        </div>
                        {onAmendBooking && (
                          <button
                            type="button"
                            onClick={() => {
                              if (amendBookingId === b.id) {
                                setAmendBookingId(null);
                              } else {
                                setAmendBookingId(b.id);
                                setAmendAction('reschedule');
                                setAmendDate(b.eventDate);
                                setAmendStart(b.eventStartTime || '09:00');
                                setAmendEnd(b.eventEndTime || '22:00');
                                setAmendReason('');
                              }
                            }}
                            className="min-h-[44px] rounded-lg border border-white/15 px-3 text-xs font-semibold text-[#e2542c] hover:border-[#e2542c]"
                          >
                            {amendBookingId === b.id ? 'Close' : 'Amend / Cancel'}
                          </button>
                        )}
                      </div>

                      {amendBookingId === b.id && onAmendBooking && (
                        <div className="rounded-xl border border-white/10 bg-[#0e1110] p-3.5 space-y-3 text-xs">
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => setAmendAction('reschedule')}
                              className={`min-h-[44px] rounded-lg px-3 font-semibold ${
                                amendAction === 'reschedule'
                                  ? 'bg-[#e2542c] text-[#0e1110]'
                                  : 'border border-white/15 text-[#c9c4b6]'
                              }`}
                            >
                              Reschedule Date/Time
                            </button>
                            <button
                              type="button"
                              onClick={() => setAmendAction('cancel')}
                              className={`min-h-[44px] rounded-lg px-3 font-semibold ${
                                amendAction === 'cancel'
                                  ? 'bg-red-500 text-white'
                                  : 'border border-white/15 text-[#c9c4b6]'
                              }`}
                            >
                              Auditable Cancellation
                            </button>
                          </div>

                          {amendAction === 'reschedule' && (
                            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                              <input
                                type="date"
                                value={amendDate}
                                onChange={(e) => setAmendDate(e.target.value)}
                                className="vz-input px-2.5 py-2 text-xs font-mono-num"
                              />
                              <input
                                type="time"
                                value={amendStart}
                                onChange={(e) => setAmendStart(e.target.value)}
                                className="vz-input px-2.5 py-2 text-xs font-mono-num"
                              />
                              <input
                                type="time"
                                value={amendEnd}
                                onChange={(e) => setAmendEnd(e.target.value)}
                                className="vz-input px-2.5 py-2 text-xs font-mono-num"
                              />
                            </div>
                          )}

                          <input
                            type="text"
                            value={amendReason}
                            onChange={(e) => setAmendReason(e.target.value)}
                            placeholder="Auditable reason (min 6 chars)..."
                            className="vz-input w-full px-3 py-2 text-xs"
                          />

                          <button
                            type="button"
                            disabled={busyActionId === `amend-${b.id}`}
                            onClick={async () => {
                              setBusyActionId(`amend-${b.id}`);
                              setOwnerFeedback(null);
                              const res = await onAmendBooking({
                                bookingId: b.id,
                                action: amendAction,
                                reason: amendReason,
                                ...(amendAction === 'reschedule'
                                  ? {
                                      eventDate: amendDate,
                                      eventStartTime: amendStart,
                                      eventEndTime: amendEnd,
                                    }
                                  : {}),
                              });
                              setBusyActionId(null);
                              if (!res.ok) {
                                setOwnerFeedback({
                                  type: 'error',
                                  text: res.error || 'Could not amend booking.',
                                });
                              } else {
                                setAmendBookingId(null);
                                setOwnerFeedback({
                                  type: 'success',
                                  text: `Auditable ${amendAction} recorded for ${b.bookerName}.`,
                                });
                              }
                            }}
                            className="vz-btn-primary min-h-[44px] rounded-lg px-4 text-xs disabled:opacity-60"
                          >
                            Commit Audited {amendAction === 'reschedule' ? 'Reschedule' : 'Cancellation'}
                          </button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}
      </section>
    );
  }

  // ============================================================================
  // SUB-TAB: BOOKING REQUESTS & PAYMENT PROOFS
  // ============================================================================
  if (activeSubTab === 'bookings') {
    return (
      <section className="mx-auto max-w-6xl px-4 sm:px-8 py-6 pb-24 space-y-6">
        <div>
          <p className="text-xs font-semibold tracking-normal text-[#e2542c]">
            Payment Verification &amp; Event-Day Check-In
          </p>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-white mt-0.5">
            Verify Transfers, Scan Event Passes &amp; Confirm Completion
          </h1>
        </div>

        <div className="rounded-xl border border-white/10 bg-[#141916] px-4 py-3 text-xs text-[#c9c4b6]">
          <strong className="text-white">Independent Verification Policy:</strong> Uploaded screenshots alone never confirm a booking. Confirm receipt only after verifying actual settlement in your MoMo/bank statement or Paystack dashboard, then verify the booker&apos;s QR/check-in code on event day.
        </div>

        {ownerFeedback && (
          <div
            role="alert"
            className={`rounded-xl border px-4 py-3 text-xs ${
              ownerFeedback.type === 'error'
                ? 'border-red-400/35 bg-red-500/15 text-red-200'
                : 'border-emerald-400/35 bg-emerald-500/15 text-emerald-200'
            }`}
          >
            {ownerFeedback.text}
          </div>
        )}

        {ownerBookings.length === 0 ? (
          <div className="vz-card rounded-2xl p-10 text-center text-sm text-[#c9c4b6]">
            No incoming booking proofs or confirmed events yet.
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            {ownerBookings.map((b) => {
              const isConfirmedActive = OWNER_CONFIRMED_STATUSES.includes(b.status);
              return (
                <div key={b.id} className="vz-card rounded-2xl p-5 space-y-4">
                  <div className="flex items-start justify-between gap-4">
                    <div>
                      <h2 className="font-display text-lg font-bold text-white">{b.venueName}</h2>
                      <p className="text-xs text-[#c9c4b6]">
                        Booker: <strong className="text-white">{b.bookerName}</strong> / {' '}
                        {b.bookerContact}
                      </p>
                    </div>
                    <span
                      className={`text-xs font-semibold ${
                        b.status === 'completed' || b.status === 'confirmed' || b.status === 'event_in_progress'
                          ? 'text-emerald-400'
                          : b.status === 'disputed' || b.status === 'rejected'
                            ? 'text-red-400'
                            : 'text-[#e2542c]'
                      }`}
                    >
                      {b.status.replace(/_/g, ' ')}
                    </span>
                  </div>

                  <div className="grid grid-cols-3 gap-3 text-xs border-y border-white/10 py-3">
                    <div>
                      <span className="text-[#a39e90] block">Event Date</span>
                      <span className="font-mono-num text-white font-semibold">{b.eventDate}</span>
                      <span className="font-mono-num text-xs text-[#a39e90] block">
                        {b.eventStartTime || '09:00'}–{b.eventEndTime || '22:00'}
                      </span>
                    </div>
                    <div>
                      <span className="text-[#a39e90] block">Amount</span>
                      <span className="font-mono-num text-[#e2542c] font-semibold">
                        {formatMoney(b.amount, b.currency)}
                      </span>
                    </div>
                    <div>
                      <span className="text-[#a39e90] block">Ref ID</span>
                      <span className="font-mono-num text-white truncate block">{b.paymentReference}</span>
                    </div>
                  </div>

                  {b.proofImage && (
                    <div className="vz-well rounded-xl p-3">
                      <p className="text-xs text-[#a39e90] mb-2">
                        Uploaded Receipt ({b.proofFileName})
                      </p>
                      <img
                        src={b.proofImage}
                        alt={`Receipt ${b.paymentReference}`}
                        width={480}
                        height={192}
                        referrerPolicy="no-referrer"
                        className="max-h-48 w-full rounded-lg object-contain bg-[#141916] border border-white/10"
                      />
                    </div>
                  )}

                  {b.status === 'payment_uploaded' && (
                    <div className="flex flex-wrap gap-2.5">
                      <button
                        type="button"
                        disabled={busyActionId === b.id}
                        onClick={async () => {
                          setBusyActionId(b.id);
                          setOwnerFeedback(null);
                          const res = await onConfirmBooking(b.id);
                          setBusyActionId(null);
                          if (!res.ok) {
                            setOwnerFeedback({
                              type: 'error',
                              text: res.error || 'Could not confirm booking.',
                            });
                          } else {
                            setOwnerFeedback({
                              type: 'success',
                              text: `Confirmed ${b.venueName} for ${b.eventDate}. Digital receipt & QR pass issued.`,
                            });
                          }
                        }}
                        className="vz-btn-primary flex-1 min-h-[44px] rounded-xl px-4 py-2 text-xs disabled:opacity-60"
                      >
                        Verify Funds &amp; Lock Date
                      </button>
                      <button
                        type="button"
                        disabled={busyActionId === b.id}
                        onClick={() => setDisputeBookingId(b.id)}
                        className="min-h-[44px] rounded-xl border border-red-500/40 bg-red-500/10 px-4 py-2 text-xs font-semibold text-red-300 hover:bg-red-500/20 disabled:opacity-60"
                      >
                        Flag Dispute
                      </button>
                    </div>
                  )}

                  {isConfirmedActive && (
                    <div className="rounded-xl border border-white/10 bg-[#0e1110] p-3.5 space-y-3 text-xs">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-semibold text-[#e2542c] inline-flex items-center gap-1.5">
                          <QrCode className="h-4 w-4" />
                          <span>Event-Day Check-In &amp; Completion</span>
                        </span>
                        <button
                          type="button"
                          onClick={() => setReceiptBooking(b)}
                          className="text-xs font-semibold text-white hover:text-[#e2542c] inline-flex items-center gap-1"
                        >
                          <FileCheck2 className="h-3.5 w-3.5" />
                          <span>View Receipt</span>
                        </button>
                      </div>

                      {b.checkedInAt ? (
                        <p className="text-emerald-400 font-medium">
                          Venue access verified on{' '}
                          <span className="font-mono-num">{new Date(b.checkedInAt).toLocaleString()}</span> by{' '}
                          {b.checkedInBy}
                        </p>
                      ) : (
                        onCheckInBooking && (
                          <div className="flex flex-wrap gap-2">
                            <input
                              type="text"
                              value={checkinInputs[b.id] || ''}
                              onChange={(e) =>
                                setCheckinInputs((prev) => ({ ...prev, [b.id]: e.target.value }))
                              }
                              placeholder="Enter booker VNZ-XXXXXX or QR token"
                              className="vz-input flex-1 min-h-[44px] px-3 text-xs font-mono-num"
                            />
                            <button
                              type="button"
                              disabled={busyActionId === `checkin-${b.id}`}
                              onClick={async () => {
                                setBusyActionId(`checkin-${b.id}`);
                                setOwnerFeedback(null);
                                const res = await onCheckInBooking(b.id, checkinInputs[b.id] || '');
                                setBusyActionId(null);
                                if (!res.ok) {
                                  setOwnerFeedback({
                                    type: 'error',
                                    text: res.error || 'Could not verify arrival code.',
                                  });
                                } else {
                                  setOwnerFeedback({
                                    type: 'success',
                                    text: `Booker arrival pass verified for ${b.venueName}.`,
                                  });
                                }
                              }}
                              className="vz-btn-primary min-h-[44px] rounded-xl px-4 text-xs whitespace-nowrap disabled:opacity-60"
                            >
                              Verify Check-In
                            </button>
                          </div>
                        )
                      )}

                      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-2.5 text-xs text-[#c9c4b6]">
                        <span>
                          Booker Confirm:{' '}
                          <strong className={b.bookerConfirmedCompletionAt ? 'text-emerald-400' : 'text-white'}>
                            {b.bookerConfirmedCompletionAt ? 'Confirmed' : 'Pending'}
                          </strong>
                        </span>
                        {b.ownerConfirmedCompletionAt ? (
                          <span className="text-emerald-400 font-semibold">Owner Confirmed Completion</span>
                        ) : (
                          onConfirmCompletion && (
                            <button
                              type="button"
                              disabled={busyActionId === `complete-${b.id}`}
                              onClick={async () => {
                                setBusyActionId(`complete-${b.id}`);
                                setOwnerFeedback(null);
                                const res = await onConfirmCompletion(
                                  b.id,
                                  true,
                                  'Centre owner confirmed venue was provided and event completed smoothly.',
                                );
                                setBusyActionId(null);
                                if (!res.ok) {
                                  setOwnerFeedback({
                                    type: 'error',
                                    text: res.error || 'Could not record owner completion.',
                                  });
                                } else {
                                  setOwnerFeedback({
                                    type: 'success',
                                    text: `Completion confirmation recorded for ${b.venueName}.`,
                                  });
                                }
                              }}
                              className="min-h-[44px] rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-3 text-xs font-semibold text-emerald-300 hover:bg-emerald-500/20 disabled:opacity-60"
                            >
                              Confirm Event Completed
                            </button>
                          )
                        )}
                      </div>
                    </div>
                  )}

                  {disputeBookingId === b.id && (
                    <div className="space-y-2 rounded-xl border border-red-500/30 bg-red-500/10 p-3">
                      <input
                        type="text"
                        value={disputeReason}
                        onChange={(e) => setDisputeReason(e.target.value)}
                        placeholder="Describe discrepancy (e.g. reference not found in MoMo statement)..."
                        className="vz-input w-full px-3 py-2 text-xs"
                      />
                      <div className="flex gap-2">
                        <button
                          type="button"
                          disabled={busyActionId === b.id}
                          onClick={async () => {
                            setBusyActionId(b.id);
                            setOwnerFeedback(null);
                            const res = await onDisputeBooking(
                              b.id,
                              disputeReason || 'Payment receipt could not be matched in statement.',
                            );
                            setBusyActionId(null);
                            if (!res.ok) {
                              setOwnerFeedback({
                                type: 'error',
                                text: res.error || 'Could not escalate dispute.',
                              });
                            } else {
                              setDisputeBookingId(null);
                              setDisputeReason('');
                              setOwnerFeedback({
                                type: 'success',
                                text: 'Dispute escalated to Venuza administration.',
                              });
                            }
                          }}
                          className="min-h-[44px] rounded-lg bg-red-500 px-3 text-xs font-semibold text-white disabled:opacity-60"
                        >
                          Escalate to Admin
                        </button>
                        <button
                          type="button"
                          onClick={() => setDisputeBookingId(null)}
                          className="min-h-[44px] px-3 text-xs text-[#c9c4b6]"
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        <DigitalReceiptModal booking={receiptBooking} onClose={() => setReceiptBooking(null)} />
      </section>
    );
  }

  // ============================================================================
  // SUB-TAB: INCIDENTS, ACCOUNTABILITY & REFUND OBLIGATIONS
  // ============================================================================
  if (activeSubTab === 'incidents') {
    return (
      <section className="mx-auto max-w-6xl px-4 sm:px-8 py-6 pb-24 space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-xs font-semibold tracking-normal text-[#e2542c]">
              Protection &amp; Accountability Desk
            </p>
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-white mt-0.5">
              Incidents, Standing &amp; Refund Obligations
            </h1>
          </div>
          <span className="font-mono-num text-xs text-[#c9c4b6]">
            Standing:{' '}
            <strong className={activeRestriction ? 'text-red-400 uppercase' : 'text-emerald-400 uppercase'}>
              {activeRestriction
                ? ('standing' in activeRestriction ? activeRestriction.standing : activeRestriction.accountStanding) || 'restricted'
                : 'active'}
            </strong>{' '} / Strikes: <strong className="text-[#e2542c]">{totalStrikes}</strong>
          </span>
        </div>

        {ownerFeedback && (
          <div
            role="alert"
            className={`rounded-xl border px-4 py-3 text-xs ${
              ownerFeedback.type === 'error'
                ? 'border-red-400/35 bg-red-500/15 text-red-200'
                : 'border-emerald-400/35 bg-emerald-500/15 text-emerald-200'
            }`}
          >
            {ownerFeedback.text}
          </div>
        )}

        {activeRestriction && (
          <div className="rounded-2xl border border-red-500/40 bg-red-500/10 p-5 flex items-start gap-3 text-xs text-red-200">
            <ShieldAlert className="h-5 w-5 text-red-400 shrink-0 mt-0.5" />
            <div>
              <p className="text-sm font-bold text-white">
                Booking Privileges Temporarily Paused
              </p>
              <p className="mt-1">
                {'reason' in activeRestriction
                  ? activeRestriction.reason
                  : activeRestriction.restrictionReason}
              </p>
              <p className="mt-1 text-xs text-amber-200">
                Submit your written response and supporting evidence below within the 2-hour event-day SLA so administrators can complete investigation.
              </p>
            </div>
          </div>
        )}

        {ownerIncidents.length === 0 ? (
          <div className="vz-card rounded-2xl p-10 text-center space-y-2">
            <ShieldCheck className="mx-auto h-10 w-10 text-emerald-400" />
            <h2 className="font-display text-xl font-semibold text-white">Clean Protection Record</h2>
            <p className="text-sm text-[#c9c4b6]">
              Zero booking failure incidents reported against your centres.
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            {ownerIncidents.map((inc) => {
              const evList = incidentEvidence.filter((e) => e.incidentId === inc.id);
              return (
                <div key={inc.id} className="vz-card rounded-2xl p-5 space-y-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <p className="text-xs font-mono-num text-[#e2542c]">
                        Case {inc.id} / SLA Response Target: {new Date(inc.slaOwnerResponseTarget).toLocaleString()}
                      </p>
                      <h2 className="font-display text-xl font-bold text-white mt-0.5">
                        {inc.venueName}: {inc.type.replace(/_/g, ' ')}
                      </h2>
                      <p className="text-xs text-[#c9c4b6]">
                        Booker: {inc.bookerName} / Date:{' '}
                        <span className="font-mono-num">{inc.incidentDate}</span> / Requested:{' '}
                        {inc.requestedRemedy.replace(/_/g, ' ')}
                      </p>
                    </div>
                    <span className="text-xs font-semibold uppercase text-red-400">
                      {inc.status.replace(/_/g, ' ')}
                    </span>
                  </div>

                  <p className="rounded-xl border border-white/10 bg-[#0e1110] p-3 text-xs text-[#e2e6f5]">
                    {inc.description}
                  </p>

                  {evList.length > 0 && (
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                      {evList.map((ev) => (
                        <div key={ev.id} className="rounded-lg border border-white/10 bg-[#0e1110] overflow-hidden">
                          <img src={ev.imageUrl} alt={ev.caption} width={200} height={80} className="h-20 w-full object-cover" />
                          <p className="p-1.5 text-xs text-[#c9c4b6] truncate">
                            {ev.uploadedByRole}: {ev.fileName}
                          </p>
                        </div>
                      ))}
                    </div>
                  )}

                  {inc.ownerResponse && (
                    <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/10 p-3 text-xs text-emerald-100">
                      <p className="font-semibold">Submitted Response ({inc.ownerRespondedAt ? new Date(inc.ownerRespondedAt).toLocaleString() : ''})</p>
                      <p className="mt-1">{inc.ownerResponse}</p>
                    </div>
                  )}

                  {onRespondIncident && !['resolved_owner_liable', 'resolved_emergency', 'rejected'].includes(inc.status) && (
                    <div className="space-y-3 border-t border-white/10 pt-3">
                      <textarea
                        rows={2}
                        value={incidentResponses[inc.id] ?? inc.ownerResponse ?? ''}
                        onChange={(e) =>
                          setIncidentResponses((prev) => ({ ...prev, [inc.id]: e.target.value }))
                        }
                        placeholder="Submit your official explanation, check-in records, or emergency documentation..."
                        className="vz-input w-full p-3 text-xs"
                      />
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <label className="min-h-[44px] inline-flex items-center gap-1.5 rounded-lg border border-white/15 px-3 text-xs text-[#c9c4b6] cursor-pointer hover:border-[#e2542c]">
                          <Upload className="h-3.5 w-3.5 text-[#e2542c]" />
                          <span>
                            Attach Counter-Evidence ({(incidentCounterImages[inc.id] || []).length})
                          </span>
                          <input
                            type="file"
                            accept="image/*"
                            multiple
                            onChange={async (e) => {
                              const files = e.target.files ? Array.from(e.target.files).slice(0, 4) : [];
                              const loaded: Array<{ fileName: string; imageUrl: string; caption: string }> = [];
                              for (const file of files) {
                                const imageUrl = await readAndCompressImageFile(file);
                                loaded.push({
                                  fileName: file.name,
                                  imageUrl,
                                  caption: `Owner counter-evidence (${file.name})`,
                                });
                              }
                              setIncidentCounterImages((prev) => ({
                                ...prev,
                                [inc.id]: [...(prev[inc.id] || []), ...loaded].slice(0, 4),
                              }));
                              e.target.value = '';
                            }}
                            className="sr-only"
                          />
                        </label>
                        <button
                          type="button"
                          disabled={busyActionId === `resp-${inc.id}`}
                          onClick={async () => {
                            setBusyActionId(`resp-${inc.id}`);
                            setOwnerFeedback(null);
                            const res = await onRespondIncident({
                              incidentId: inc.id,
                              responseText: incidentResponses[inc.id] || '',
                              evidenceImages: incidentCounterImages[inc.id] || [],
                            });
                            setBusyActionId(null);
                            if (!res.ok) {
                              setOwnerFeedback({
                                type: 'error',
                                text: res.error || 'Could not submit owner response.',
                              });
                            } else {
                              setOwnerFeedback({
                                type: 'success',
                                text: `Official response recorded for case ${inc.id}.`,
                              });
                            }
                          }}
                          className="vz-btn-primary min-h-[44px] rounded-xl px-4 text-xs disabled:opacity-60"
                        >
                          Send Official Response
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {(ownerRefunds.length > 0 || ownerClaims.length > 0) && (
          <div className="vz-card rounded-2xl p-5 space-y-4">
            <h2 className="font-display text-lg font-bold text-white">
              Refund &amp; Option D Compensation Obligations
            </h2>
            <div className="space-y-3">
              {ownerRefunds.map((ref) => (
                <div
                  key={ref.id}
                  className="rounded-xl border border-white/10 bg-[#0e1110] p-3.5 space-y-2 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-mono-num font-bold text-[#e2542c]">
                      Refund {ref.id} / {formatMoney(ref.amount, ref.currency)}
                    </span>
                    <span className="uppercase font-semibold text-white">
                      {ref.status.replace(/_/g, ' ')}
                    </span>
                  </div>
                  <p className="text-[#c9c4b6]">{ref.reason}</p>
                  {onUpdateRefundStatus &&
                    ['approved', 'awaiting_owner_payment'].includes(ref.status) && (
                      <div className="flex flex-wrap gap-2 pt-1">
                        <input
                          type="text"
                          value={refundSettlementNotes[ref.id] || ''}
                          onChange={(e) =>
                            setRefundSettlementNotes((prev) => ({
                              ...prev,
                              [ref.id]: e.target.value,
                            }))
                          }
                          placeholder="Enter bank/MoMo refund transfer reference..."
                          className="vz-input flex-1 min-h-[44px] px-3 text-xs font-mono-num"
                        />
                        <button
                          type="button"
                          disabled={busyActionId === `ref-${ref.id}`}
                          onClick={async () => {
                            setBusyActionId(`ref-${ref.id}`);
                            setOwnerFeedback(null);
                            const res = await onUpdateRefundStatus(
                              ref.id,
                              'processing',
                              refundSettlementNotes[ref.id] || 'Owner submitted settlement transfer reference.',
                            );
                            setBusyActionId(null);
                            if (!res.ok) {
                              setOwnerFeedback({
                                type: 'error',
                                text: res.error || 'Could not update refund settlement.',
                              });
                            } else {
                              setOwnerFeedback({
                                type: 'success',
                                text: `Refund ${ref.id} marked as processing for administrator confirmation.`,
                              });
                            }
                          }}
                          className="vz-btn-primary min-h-[44px] rounded-lg px-3.5 text-xs"
                        >
                          Save Refund Reference
                        </button>
                      </div>
                    )}
                </div>
              ))}

              {ownerClaims.map((clm) => (
                <div
                  key={clm.id}
                  className="rounded-xl border border-amber-500/25 bg-amber-500/5 p-3.5 text-xs space-y-1"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold text-white">Compensation Claim {clm.id}</span>
                    <span className="font-mono-num font-bold text-[#e2542c]">
                      Total Payable: {formatMoney(clm.totalPayableByOwner, clm.currency)}
                    </span>
                  </div>
                  <p className="text-[#c9c4b6]">{clm.notes}</p>
                </div>
              ))}
            </div>
          </div>
        )}
      </section>
    );
  }

  // ============================================================================
  // SUB-TAB: SUBSCRIPTION & PRICING MODEL
  // ============================================================================
  if (activeSubTab === 'subscription') {
    const primaryVenue = ownedVenues[0];
    const sampleCharge = primaryVenue?.bookingCharge || 18500;
    const sampleCurrency = primaryVenue?.currency || 'GHS';
    const pricing = calculateSubscriptionPricing(sampleCharge);

    return (
      <section className="mx-auto max-w-5xl px-4 sm:px-8 py-6 pb-24 space-y-6">
        <div className="vz-card rounded-2xl p-6 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <p className="text-xs font-semibold tracking-normal text-[#e2542c]">
              Owner Subscription
            </p>
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-white mt-0.5">
              {subscription.plan === 'super_package'
                ? 'Super Package Active (15 Months)'
                : subscription.plan === 'standard_trial'
                  ? `14-Day Free Trial (${subscription.trialDaysRemaining} days left)`
                  : 'Standard Monthly Plan'}
            </h1>
            <p className="text-xs text-[#c9c4b6] mt-1">
              Calculated on {primaryVenue?.name || 'your primary venue'} booking charge of{' '}
              <span className="font-mono-num text-white font-semibold">
                {formatMoney(sampleCharge, sampleCurrency)}
              </span>
            </p>
          </div>
          <CreditCard className="h-8 w-8 text-[#e2542c] shrink-0" />
        </div>

        {ownerFeedback && (
          <div
            role="alert"
            className={`rounded-xl border px-4 py-3 text-xs ${
              ownerFeedback.type === 'error'
                ? 'border-red-400/35 bg-red-500/15 text-red-200'
                : 'border-emerald-400/35 bg-emerald-500/15 text-emerald-200'
            }`}
          >
            {ownerFeedback.text}
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {/* Standard Plan */}
          <div
            className={`vz-card rounded-2xl p-6 flex flex-col justify-between ${
              subscription.plan !== 'super_package' ? 'border-[#e2542c]/60' : ''
            }`}
          >
            <div>
              <p className="text-xs font-semibold tracking-normal text-[#e2542c]">
                For Single-Season & Growing Centres
              </p>
              <h2 className="font-display text-2xl font-bold text-white mt-1">Standard Plan</h2>
              <p className="mt-3 font-mono-num text-3xl font-bold text-white">
                {formatMoney(pricing.monthlyStandard, sampleCurrency)}
                <span className="text-sm font-normal text-[#a39e90]"> / month</span>
              </p>
              <p className="mt-2 text-xs text-[#c9c4b6]">
                10% of your listed booking fee per month, starting with a 14-day free trial.
              </p>
              <ul className="mt-5 space-y-2 text-xs text-[#c9c4b6]">
                <li>14-day free trial before first billing</li>
                <li>Unlimited booking proof confirmations</li>
                <li>Real-time calendar double-booking lock</li>
              </ul>
            </div>
            <button
              type="button"
              disabled={busyActionId === 'sub-standard'}
              onClick={async () => {
                setBusyActionId('sub-standard');
                setOwnerFeedback(null);
                const res = await onUpdateSubscription('standard_trial');
                setBusyActionId(null);
                if (!res.ok) {
                  setOwnerFeedback({
                    type: 'error',
                    text: res.error || 'Could not update subscription plan.',
                  });
                } else {
                  setOwnerFeedback({ type: 'success', text: 'Subscription updated to Standard Plan.' });
                }
              }}
              className="mt-6 w-full min-h-[46px] rounded-xl border border-[#e2542c] px-4 py-2.5 text-sm font-semibold text-[#e2542c] hover:bg-[#e2542c] hover:text-[#0e1110] transition-colors disabled:opacity-60"
            >
              {subscription.plan === 'standard_trial' ? 'Current Plan (14-Day Trial)' : 'Switch to Standard'}
            </button>
          </div>

          {/* Super Package */}
          <div
            className={`vz-card rounded-2xl p-6 flex flex-col justify-between ${
              subscription.plan === 'super_package' ? 'border-[#e2542c]' : ''
            }`}
          >
            <div>
              <p className="text-xs font-semibold tracking-normal text-[#e2542c]">
                For Multi-Quarter High-Volume Venues
              </p>
              <h2 className="font-display text-2xl font-bold text-white mt-1">
                Super Package (15 Months)
              </h2>
              <p className="mt-3 font-mono-num text-3xl font-bold text-[#e2542c]">
                {formatMoney(pricing.superPackageTotal, sampleCurrency)}
                <span className="text-sm font-normal text-[#a39e90]"> / 15 months</span>
              </p>
              <p className="mt-2 text-xs text-[#c9c4b6]">
                15 months upfront (10% × 15 − 10% discount): saves{' '}
                <strong className="font-mono-num text-white">
                  {formatMoney(pricing.superPackageDiscount, sampleCurrency)}
                </strong>{' '}
                ({formatMoney(pricing.superPackageEffectiveMonthly, sampleCurrency)}/mo effective).
              </p>
              <ul className="mt-5 space-y-2 text-xs text-[#c9c4b6]">
                <li>10% total discount on 15-month commitment</li>
                <li>Priority placement in regional city search</li>
                <li>Dedicated verification & dispute fast-track</li>
              </ul>
            </div>
            <button
              type="button"
              disabled={busyActionId === 'sub-super'}
              onClick={async () => {
                setBusyActionId('sub-super');
                setOwnerFeedback(null);
                const res = await onUpdateSubscription('super_package');
                setBusyActionId(null);
                if (!res.ok) {
                  setOwnerFeedback({
                    type: 'error',
                    text: res.error || 'Could not activate Super Package.',
                  });
                } else {
                  setOwnerFeedback({
                    type: 'success',
                    text: 'Super Package (15 Months) is now active.',
                  });
                }
              }}
              className="mt-6 w-full min-h-[46px] rounded-xl bg-[#e2542c] px-4 py-2.5 text-sm font-semibold text-[#0e1110] hover:bg-[#f06b45] transition-colors disabled:opacity-60"
            >
              {subscription.plan === 'super_package'
                ? 'Super Package Active'
                : 'Activate Super Package'}
            </button>
          </div>
        </div>
      </section>
    );
  }

  // ============================================================================
  // DEFAULT SUB-TAB: MY CENTRES & DYNAMIC PRICING
  // ============================================================================
  return (
    <section className="mx-auto max-w-6xl px-4 sm:px-8 py-6 pb-24 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <p className="text-xs font-semibold tracking-normal text-[#e2542c]">
            Centre Owner Workspace
          </p>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-white mt-0.5">
            Your Event Centres & Pricing
          </h1>
        </div>
        <button
          type="button"
          onClick={() => onChangeSubTab('register')}
          className="vz-btn-primary min-h-[44px] inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs sm:text-sm whitespace-nowrap shrink-0"
        >
          <Plus className="h-4 w-4" />
          <span>List New Centre</span>
        </button>
      </div>

      {activeRestriction && (
        <div className="rounded-2xl border border-red-500/40 bg-red-500/10 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-red-200">
          <div className="flex items-start gap-2.5">
            <ShieldAlert className="h-5 w-5 text-red-400 shrink-0 mt-0.5" />
            <div>
              <p className="font-bold text-white">
                Account Standing Temporarily Restricted ({totalStrikes} strike{totalStrikes === 1 ? '' : 's'})
              </p>
              <p className="mt-0.5">
                {'reason' in activeRestriction
                  ? activeRestriction.reason
                  : activeRestriction.restrictionReason}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={() => onChangeSubTab('incidents')}
            className="min-h-[44px] rounded-xl bg-red-500 px-4 text-xs font-semibold text-white whitespace-nowrap shrink-0"
          >
            Respond to Incident
          </button>
        </div>
      )}

      {/* KPI Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="vz-card rounded-2xl p-4">
          <span className="text-xs text-[#a39e90]">Listed Centres</span>
          <p className="font-mono-num text-2xl font-bold text-white mt-1">{ownedVenues.length}</p>
        </div>
        <div className="vz-card rounded-2xl p-4">
          <span className="text-xs text-[#a39e90]">Awaiting Proof Check</span>
          <p className="font-mono-num text-2xl font-bold text-[#e2542c] mt-1">
            {ownerBookings.filter((b) => b.status === 'payment_uploaded').length}
          </p>
        </div>
        <div className="vz-card rounded-2xl p-4">
          <span className="text-xs text-[#a39e90]">Active Confirmed</span>
          <p className="font-mono-num text-2xl font-bold text-emerald-400 mt-1">
            {ownerBookings.filter((b) => OWNER_CONFIRMED_STATUSES.includes(b.status)).length}
          </p>
        </div>
        <div className="vz-card rounded-2xl p-4">
          <span className="text-xs text-[#a39e90]">Plan &amp; Standing</span>
          <p className="text-sm font-semibold text-white mt-2">
            {subscription.plan === 'super_package'
              ? 'Super Package'
              : `Trial (${subscription.trialDaysRemaining}d left)`}
          </p>
          <p className={`text-xs font-semibold mt-1 ${activeRestriction ? 'text-red-400' : 'text-emerald-400'}`}>
            {activeRestriction ? 'Restricted' : 'Active'} / {' '}
            <span className="font-mono-num text-white">{totalStrikes} strikes</span>
          </p>
        </div>
      </div>

      {ownerFeedback && (
        <div
          role="alert"
          className={`rounded-xl border px-4 py-3 text-xs ${
            ownerFeedback.type === 'error'
              ? 'border-red-400/35 bg-red-500/15 text-red-200'
              : 'border-emerald-400/35 bg-emerald-500/15 text-emerald-200'
          }`}
        >
          {ownerFeedback.text}
        </div>
      )}

      {/* Venues List with Live Price Editor, Photo Manager & Verification Bot Status */}
      {ownedVenues.length === 0 ? (
        <div className="vz-card rounded-2xl p-10 text-center space-y-3">
          <Bot className="mx-auto h-10 w-10 text-[#e2542c]" />
          <h2 className="font-display text-xl font-semibold text-white">
            No event centres listed under your account yet
          </h2>
          <p className="text-sm text-[#c9c4b6] max-w-md mx-auto">
            Register your first event centre to configure daily rates, availability calendars, and payment verification.
          </p>
          <button
            type="button"
            onClick={() => onChangeSubTab('register')}
            className="vz-btn-primary min-h-[44px] inline-flex items-center gap-2 rounded-xl px-5 text-xs"
          >
            <Plus className="h-4 w-4" />
            <span>Register an Event Centre</span>
          </button>
        </div>
      ) : (
      <div className="space-y-4">
        {ownedVenues.map((venue) => {
          const draftPrice = priceDrafts[venue.id] ?? venue.bookingCharge;
          const currentPhotos = normalizeVenuePhotos(venue);
          const isEditingPhotos = editingPhotosVenueId === venue.id;
          const draftPhotos = draftPhotosByVenue[venue.id] ?? currentPhotos;

          return (
            <div key={venue.id} className="vz-card rounded-2xl p-5 space-y-4">
              <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-center">
                <div className="lg:col-span-3 relative">
                  <VenueVisual
                    src={currentPhotos[0]?.url || venue.images.interior}
                    theme={venue.visualTheme}
                    angle={currentPhotos[0]?.angle || 'interior'}
                    venueName={venue.name}
                    className="h-36 w-full rounded-xl border border-white/10"
                  />
                  <span className="absolute bottom-2 right-2 rounded-md border border-white/15 bg-[#0e1110]/85 px-2 py-0.5 font-mono-num text-xs font-semibold text-[#e2542c]">
                    {currentPhotos.length} {currentPhotos.length === 1 ? 'photo' : 'slides'}
                  </span>
                </div>

                <div className="lg:col-span-5 space-y-2">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <span
                      className={`font-semibold inline-flex items-center gap-1 ${
                        venue.status === 'approved'
                          ? 'text-emerald-400'
                          : venue.status === 'pending_approval'
                            ? 'text-[#e2542c]'
                            : 'text-red-400'
                      }`}
                    >
                      {venue.status === 'approved' ? (
                        <CheckCircle2 className="h-3.5 w-3.5" />
                      ) : venue.status === 'pending_approval' ? (
                        <Clock className="h-3.5 w-3.5" />
                      ) : (
                        <AlertTriangle className="h-3.5 w-3.5" />
                      )}
                      {venue.status === 'approved'
                        ? 'Live on Venuza'
                        : venue.status === 'pending_approval'
                          ? 'Pending Admin Approval'
                          : venue.status === 'changes_requested'
                            ? 'Changes Requested'
                            : 'Rejected'}
                    </span>
                    <span className="text-[#a39e90]"> / </span>
                    <span className="text-[#c9c4b6]">
                      {venue.city}, {venue.country}
                    </span>
                  </div>

                  <h2 className="font-display text-xl font-bold text-white">{venue.name}</h2>

                  <div className="vz-well rounded-xl p-3 text-xs text-[#c9c4b6] flex items-start gap-2.5">
                    <Bot className="h-4 w-4 text-[#e2542c] shrink-0 mt-0.5" />
                    <div>
                      <span className="font-semibold text-white">
                        Verification Bot ({venue.botReport.score}%):
                      </span>{' '}
                      {venue.botReport.summary}
                      {venue.adminNote && (
                        <p className="mt-1 text-[#e2542c]">Admin note: {venue.adminNote}</p>
                      )}
                    </div>
                  </div>
                </div>

                <div className="lg:col-span-4 space-y-3 border-t lg:border-t-0 lg:border-l border-white/10 pt-4 lg:pt-0 lg:pl-5">
                  <label className="text-xs text-[#a39e90] block">
                    Update Booking Charge ({venue.currency})
                  </label>
                  <div className="flex items-center gap-2">
                    <input
                      type="number"
                      min={100}
                      value={draftPrice}
                      onChange={(e) =>
                        setPriceDrafts((prev) => ({ ...prev, [venue.id]: Number(e.target.value) }))
                      }
                      className="vz-input w-full min-h-[44px] px-3 text-sm font-mono-num"
                    />
                    <button
                      type="button"
                      disabled={busyActionId === `price-${venue.id}`}
                      onClick={async () => {
                        setBusyActionId(`price-${venue.id}`);
                        setOwnerFeedback(null);
                        const res = await onUpdateVenue(venue.id, { bookingCharge: draftPrice });
                        setBusyActionId(null);
                        if (!res.ok) {
                          setOwnerFeedback({
                            type: 'error',
                            text: res.error || 'Could not update booking charge.',
                          });
                          return;
                        }
                        setPriceSavedId(venue.id);
                        setTimeout(() => setPriceSavedId(null), 2000);
                      }}
                      className="vz-btn-primary min-h-[44px] rounded-xl px-4 text-xs whitespace-nowrap shrink-0 disabled:opacity-60"
                    >
                      {priceSavedId === venue.id ? 'Saved' : 'Update'}
                    </button>
                  </div>
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <button
                      type="button"
                      onClick={() => {
                        if (isEditingPhotos) {
                          setEditingPhotosVenueId(null);
                        } else {
                          setDraftPhotosByVenue((prev) => ({
                            ...prev,
                            [venue.id]: currentPhotos,
                          }));
                          setEditingPhotosVenueId(venue.id);
                        }
                      }}
                      className="text-[#e2542c] font-semibold hover:underline inline-flex items-center gap-1"
                    >
                      <Images className="h-3.5 w-3.5" />
                      <span>
                        {isEditingPhotos
                          ? 'Close Photos'
                          : `Manage Photos (${currentPhotos.length})`}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setCalendarVenueId(venue.id);
                        onChangeSubTab('calendar');
                      }}
                      className="text-[#e2542c] font-semibold hover:underline inline-flex items-center gap-1"
                    >
                      <Calendar className="h-3.5 w-3.5" />
                      <span>Edit Calendar ({venue.bookedDates.length})</span>
                    </button>
                  </div>
                </div>
              </div>

              {/* Inline Multi-Photo Gallery Manager */}
              {isEditingPhotos && (
                <div className="border-t border-white/10 pt-4 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <p className="text-xs font-semibold tracking-normal text-[#e2542c]">
                        Gallery & Slideshow Manager
                      </p>
                      <p className="text-xs text-[#c9c4b6] mt-0.5">
                        {draftPhotos.length > 1
                          ? `${draftPhotos.length} pictures active: bookers see a formally animated slideshow.`
                          : '1 picture active: upload another picture to enable the animated slideshow.'}
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <label className="min-h-[44px] cursor-pointer inline-flex items-center gap-1.5 rounded-xl border border-[#e2542c]/40 bg-[#e2542c]/10 px-3.5 text-xs font-semibold text-[#e2542c] hover:bg-[#e2542c]/20">
                        <Upload className="h-3.5 w-3.5" />
                        <span>Upload Pictures</span>
                        <input
                          type="file"
                          accept="image/*"
                          multiple
                          onChange={(e) => {
                            if (e.target.files?.length) {
                              appendUploadedFiles(e.target.files, venue.id);
                              e.target.value = '';
                            }
                          }}
                          className="sr-only"
                        />
                      </label>
                      <button
                        type="button"
                        disabled={busyActionId === `gallery-${venue.id}`}
                        onClick={async () => {
                          setBusyActionId(`gallery-${venue.id}`);
                          setOwnerFeedback(null);
                          const res = await onUpdateVenue(venue.id, {
                            images: buildVenueImagesFromPhotos(draftPhotos, venue.visualTheme),
                          });
                          setBusyActionId(null);
                          if (!res.ok) {
                            setOwnerFeedback({
                              type: 'error',
                              text: res.error || 'Could not save venue gallery.',
                            });
                            return;
                          }
                          setGallerySavedId(venue.id);
                          setTimeout(() => setGallerySavedId(null), 2000);
                        }}
                        className="vz-btn-primary min-h-[44px] rounded-xl px-4 text-xs disabled:opacity-60"
                      >
                        {gallerySavedId === venue.id ? 'Gallery Saved' : 'Save Gallery'}
                      </button>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                    {draftPhotos.map((photo, idx) => (
                      <div
                        key={photo.id}
                        className="rounded-xl border border-white/10 bg-[#0e1110] overflow-hidden"
                      >
                        <div className="relative h-28 w-full">
                          <VenueVisual
                            src={photo.url}
                            theme={venue.visualTheme}
                            angle={photo.angle}
                            venueName={venue.name}
                            className="h-full w-full"
                          />
                          <span className="absolute top-2 left-2 rounded bg-[#0e1110]/85 border border-white/15 px-1.5 py-0.5 font-mono-num text-xs font-semibold text-[#e2542c]">
                            {String(idx + 1).padStart(2, '0')}
                          </span>
                          {draftPhotos.length > 1 && (
                            <button
                              type="button"
                              aria-label="Remove photo"
                              onClick={() =>
                                setDraftPhotosByVenue((prev) => ({
                                  ...prev,
                                  [venue.id]: (prev[venue.id] || draftPhotos).filter(
                                    (item) => item.id !== photo.id,
                                  ),
                                }))
                              }
                              className="absolute top-2 right-2 flex h-6 w-6 items-center justify-center rounded-md bg-[#0e1110]/85 border border-red-500/40 text-red-300 hover:bg-red-500 hover:text-white"
                            >
                              <Trash2 className="h-3 w-3" />
                            </button>
                          )}
                        </div>
                        <div className="p-2.5 space-y-1.5">
                          <input
                            type="text"
                            value={photo.caption}
                            onChange={(e) =>
                              setDraftPhotosByVenue((prev) => ({
                                ...prev,
                                [venue.id]: (prev[venue.id] || draftPhotos).map((item) =>
                                  item.id === photo.id
                                    ? { ...item, caption: e.target.value }
                                    : item,
                                ),
                              }))
                            }
                            className="vz-input w-full px-2 py-1 text-xs"
                          />
                          <div className="flex items-center justify-between gap-1">
                            <select
                              value={photo.angle}
                              onChange={(e) =>
                                setDraftPhotosByVenue((prev) => ({
                                  ...prev,
                                  [venue.id]: (prev[venue.id] || draftPhotos).map((item) =>
                                    item.id === photo.id
                                      ? {
                                          ...item,
                                          angle: e.target.value as
                                            | 'interior'
                                            | 'exterior'
                                            | 'surroundings',
                                        }
                                      : item,
                                  ),
                                }))
                              }
                              className="vz-input px-1.5 py-0.5 text-xs"
                            >
                              <option value="interior">Interior</option>
                              <option value="exterior">Exterior</option>
                              <option value="surroundings">Surroundings</option>
                            </select>
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                disabled={idx === 0}
                                onClick={() =>
                                  setDraftPhotosByVenue((prev) => {
                                    const copy = [...(prev[venue.id] || draftPhotos)];
                                    [copy[idx - 1], copy[idx]] = [copy[idx], copy[idx - 1]];
                                    return { ...prev, [venue.id]: copy };
                                  })
                                }
                                className="h-6 w-6 flex items-center justify-center rounded border border-white/15 text-white disabled:opacity-30"
                              >
                                <ChevronLeft className="h-3 w-3" />
                              </button>
                              <button
                                type="button"
                                disabled={idx === draftPhotos.length - 1}
                                onClick={() =>
                                  setDraftPhotosByVenue((prev) => {
                                    const copy = [...(prev[venue.id] || draftPhotos)];
                                    [copy[idx], copy[idx + 1]] = [copy[idx + 1], copy[idx]];
                                    return { ...prev, [venue.id]: copy };
                                  })
                                }
                                className="h-6 w-6 flex items-center justify-center rounded border border-white/15 text-white disabled:opacity-30"
                              >
                                <ChevronRight className="h-3 w-3" />
                              </button>
                            </div>
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
      )}
    </section>
  );
};
