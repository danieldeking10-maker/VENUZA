import express from 'express';
import { randomUUID } from 'crypto';
import {
  completePaystackBooking,
  createBookingProofSignedUrl,
  deleteBookingProof,
  loadDatabase,
  reservePaystackBooking,
  runVerificationBot,
  saveDatabase,
  uploadBookingProof,
} from './db.js';
import {
  activateOwnerRole,
  createLocalSession,
  getAuthenticatedUserProfile,
  getSupabasePublishableKey,
  getSupabaseUrl,
  hasSupabaseServerCredentials,
  requireAuth,
  requireRole,
  signOAuthState,
  verifyOAuthState,
} from './auth.js';
import { dispatchExternalNotification } from './notifications.js';
import {
  initializePaystackTransaction,
  isValidPaystackSignature,
  verifyPaystackTransaction,
} from './paystack.js';
import type {
  AccountRestriction,
  Booking,
  BookingAgreement,
  CompensationClaim,
  EventCompletionConfirmation,
  IncidentEvidence,
  IncidentRemedy,
  OwnerAccountStanding,
  OwnerViolation,
  PaymentEventRecord,
  PaymentRecord,
  RefundRecord,
  RefundStatus,
  SubscriptionPlan,
  Venue,
  VenueIncident,
  VenueIncidentType,
  VerifiedReview,
} from '../src/types/venuza.js';
import {
  CONFIRMED_ACTIVE_STATUSES,
  LOCKING_BOOKING_STATUSES,
  NON_CUSTODIAL_NOTICE,
  buildDigitalReceipt,
  createBookingAgreementRecord,
  findComparableAlternativeVenues,
  generateCheckinCredentials,
  getVerificationSourceLabel,
  hasScheduleConflict,
  isOwnerAccountRestricted,
} from './protection.js';

interface RequestWithRawBody extends express.Request {
  rawBody?: Buffer;
}

function hasAnySupabaseAuthConfig(): boolean {
  return (
    hasSupabaseServerCredentials() ||
    Boolean(getSupabaseUrl() && getSupabasePublishableKey())
  );
}

function scopeDatabaseForUser(
  db: Awaited<ReturnType<typeof loadDatabase>>,
  user: NonNullable<express.Request['authUser']>,
) {
  if (user.roles.includes('admin')) return db;

  const isLocalMode = !hasSupabaseServerCredentials();
  const ownedVenues = new Set(
    db.venues
      .filter(
        (venue) =>
          venue.ownerUserId === user.id ||
          venue.ownerId === user.id ||
          (isLocalMode && user.roles.includes('owner') && venue.ownerId === 'owner-demo'),
      )
      .map((venue) => venue.id),
  );
  const visibleVenues = db.venues.filter(
    (venue) => venue.status === 'approved' || ownedVenues.has(venue.id),
  );
  const visibleVenueIds = new Set(visibleVenues.map((venue) => venue.id));
  const bookings = db.bookings.filter(
    (booking) =>
      booking.bookerUserId === user.id ||
      booking.bookerId === user.id ||
      booking.ownerUserId === user.id ||
      ownedVenues.has(booking.venueId),
  );
  const visibleBookingIds = new Set(bookings.map((b) => b.id));
  const incidents = (db.incidents ?? []).filter(
    (inc) =>
      inc.bookerId === user.id ||
      inc.ownerId === user.id ||
      ownedVenues.has(inc.venueId) ||
      visibleBookingIds.has(inc.bookingId),
  );
  const visibleIncidentIds = new Set(incidents.map((inc) => inc.id));

  return {
    venues: visibleVenues,
    bookings,
    reviews: db.reviews.filter((review) => visibleVenueIds.has(review.venueId)),
    notifications: db.notifications.filter(
      (notification) =>
        notification.recipientUserId === user.id || notification.targetRole === 'all',
    ),
    auditLogs: [],
    subscriptions: db.subscriptions.filter(
      (subscription) => subscription.ownerId === user.id,
    ),
    agreements: (db.agreements ?? []).filter((a) => visibleBookingIds.has(a.bookingId)),
    payments: (db.payments ?? []).filter((p) => visibleBookingIds.has(p.bookingId)),
    paymentEvents: (db.paymentEvents ?? []).filter((e) => visibleBookingIds.has(e.bookingId)),
    incidents,
    incidentEvidence: (db.incidentEvidence ?? []).filter((ev) =>
      visibleIncidentIds.has(ev.incidentId),
    ),
    refunds: (db.refunds ?? []).filter((r) => visibleBookingIds.has(r.bookingId)),
    compensationClaims: (db.compensationClaims ?? []).filter((c) =>
      visibleBookingIds.has(c.bookingId),
    ),
    ownerViolations: (db.ownerViolations ?? []).filter(
      (v) => v.ownerId === user.id || ownedVenues.has(v.venueId),
    ),
    accountRestrictions: (db.accountRestrictions ?? []).filter(
      (r) =>
        r.ownerId === user.id ||
        db.venues.some((v) => ownedVenues.has(v.id) && (v.ownerId === r.ownerId || v.ownerUserId === r.ownerId)),
    ),
    completionConfirmations: (db.completionConfirmations ?? []).filter((c) =>
      visibleBookingIds.has(c.bookingId),
    ),
  };
}

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ISO_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

function resolveNotificationRecipientId(candidate?: string | null): string | undefined {
  if (!candidate) return undefined;
  if (UUID_REGEX.test(candidate) || !hasSupabaseServerCredentials()) {
    return candidate;
  }
  return undefined;
}

async function safeLookupProfile(userId: string) {
  if (!userId) return null;
  try {
    return await getAuthenticatedUserProfile(userId);
  } catch (error) {
    console.warn(`Could not look up notification profile for ${userId}:`, error);
    return null;
  }
}

function dispatchNotification(input: Parameters<typeof dispatchExternalNotification>[0]): void {
  if (!input.email && !input.phone) return;
  void dispatchExternalNotification(input).catch((error) => {
    console.error('External notification delivery failed:', error);
  });
}

async function applyVerifiedPaystackPayment(
  transaction: Awaited<ReturnType<typeof verifyPaystackTransaction>>,
) {
  const result = await completePaystackBooking({
    reference: transaction.reference,
    success: transaction.status === 'success',
    providerTransactionId: String(transaction.id),
    amountMinor: transaction.amount,
    currency: transaction.currency,
    gatewayResponse: transaction,
  });

  const booking = result.booking as Record<string, unknown> | undefined;
  if (result.completed && booking?.status === 'confirmed') {
    const bookerId = String(booking.booker_user_id || '');
    const ownerId = String(booking.owner_user_id || '');
    const venueName = String(booking.venue_name || 'venue');
    const eventDate = String(booking.event_date || '');
    const [booker, owner] = await Promise.all([
      safeLookupProfile(bookerId),
      safeLookupProfile(ownerId),
    ]);
    const message = `Payment confirmed for ${venueName} on ${eventDate}.`;
    if (booker) {
      dispatchNotification({
        email: booker.email,
        phone: booker.phone,
        subject: 'Your Venuza booking is confirmed',
        message,
        idempotencyKey: `paystack-${transaction.reference}-booker`,
      });
    }
    if (owner) {
      dispatchNotification({
        email: owner.email,
        phone: owner.phone,
        subject: 'A venue booking payment is confirmed',
        message,
        idempotencyKey: `paystack-${transaction.reference}-owner`,
      });
    }
  }
  return result;
}

function asyncRoute(
  handler: (req: express.Request, res: express.Response) => Promise<void>,
): express.RequestHandler {
  return (req, res, next) => {
    void handler(req, res).catch(next);
  };
}

function resolveSafeAppUrl(req: express.Request): string {
  const configured = process.env.APP_URL?.trim();
  if (configured && /^https?:\/\//i.test(configured) && !configured.includes('MY_APP_URL')) {
    return configured.replace(/\/$/, '');
  }
  const vercelUrl = process.env.VERCEL_URL?.trim();
  if (vercelUrl) {
    return `https://${vercelUrl.replace(/^https?:\/\//i, '').replace(/\/$/, '')}`;
  }
  const rawHost = (req.get('x-forwarded-host') || req.get('host') || 'localhost:3000').split(',')[0].trim();
  const safeHost = /^[a-zA-Z0-9.-]+(:\d{1,5})?$/.test(rawHost) ? rawHost : 'localhost:3000';
  const proto = req.protocol === 'https' || req.get('x-forwarded-proto') === 'https' ? 'https' : 'http';
  return `${proto}://${safeHost}`;
}

export function createApiApp(): express.Express {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    if (req.path.startsWith('/api/auth/')) {
      res.setHeader('Cache-Control', 'no-store');
    }
    next();
  });

  // Support uploaded base64 screenshots/photos safely up to 25mb
  app.use(
    express.json({
      limit: '25mb',
      verify: (req, _res, buffer) => {
        (req as RequestWithRawBody).rawBody = Buffer.from(buffer);
      },
    }),
  );

  app.post('/api/webhooks/paystack', asyncRoute(async (req, res) => {
    const rawBody = (req as RequestWithRawBody).rawBody;
    const signature = req.header('x-paystack-signature') || '';
    if (!rawBody || !isValidPaystackSignature(rawBody, signature)) {
      res.status(401).json({ error: 'Invalid payment webhook signature.' });
      return;
    }

    if (req.body?.event !== 'charge.success') {
      res.status(200).json({ received: true });
      return;
    }

    const reference = String(req.body.data?.reference || '');
    if (!reference) {
      res.status(400).json({ error: 'Payment reference is missing.' });
      return;
    }

    const transaction = await verifyPaystackTransaction(reference);
    await applyVerifiedPaystackPayment(transaction);
    res.status(200).json({ received: true });
  }));

  app.get('/api/payments/callback', asyncRoute(async (req, res) => {
    const reference =
      typeof req.query.reference === 'string' && req.query.reference
        ? req.query.reference
        : typeof req.query.trxref === 'string'
          ? req.query.trxref
          : '';
    if (!reference) {
      res.redirect('/?payment=failed');
      return;
    }

    try {
      const transaction = await verifyPaystackTransaction(reference);
      const result = await applyVerifiedPaystackPayment(transaction);
      const booking = result.booking as Record<string, unknown> | undefined;
      const paymentState = result.refund_required
        ? 'refund-pending'
        : booking?.status === 'confirmed'
          ? 'success'
          : 'failed';
      res.redirect(`/?payment=${paymentState}`);
    } catch (error) {
      console.error('Paystack callback verification failed:', error);
      res.redirect('/?payment=failed');
    }
  }));

  app.get('/api/auth/config', (_req, res) => {
    const supabaseUrl = getSupabaseUrl() || null;
    const supabasePublishableKey = getSupabasePublishableKey() || null;
res.json({
    authMode: hasAnySupabaseAuthConfig() ? 'supabase' : 'local',
    paystackConfigured: Boolean(process.env.PAYSTACK_SECRET_KEY),
    googleConfigured: Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET),
    googleClientId: process.env.GOOGLE_CLIENT_ID || null,
    supabaseUrl,
    supabasePublishableKey,
  });
  });

  app.post('/api/auth/local-signin', (req, res) => {
    if (hasAnySupabaseAuthConfig()) {
      res.status(400).json({ error: 'Use Supabase authentication when Supabase is configured.' });
      return;
    }
    const email = typeof req.body?.email === 'string' ? req.body.email.trim() : '';
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      res.status(400).json({ error: 'Provide a valid email address.' });
      return;
    }
    const fullName = typeof req.body?.fullName === 'string' ? req.body.fullName.trim() : undefined;
    const role = req.body?.role === 'owner' ? 'owner' : 'booker';
    const session = createLocalSession({ email, fullName, role });
    res.json(session);
  });

  app.get(['/api/auth/oauth-callback', '/api/auth/oauth-callback/'], (_req, res) => {
    res.setHeader('Content-Type', 'text/html; charset=utf-8');
    res.send(`<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <title>Venuza Sign In</title>
  </head>
  <body style="background:#0B0F19;color:#F8FAFC;font-family:system-ui,sans-serif;display:flex;align-items:center;justify-content:center;min-height:100vh;margin:0">
    <div style="text-align:center;padding:24px;max-width:360px">
      <p style="font-size:15px;font-weight:600;margin:0 0 8px">Completing Venuza sign-in…</p>
      <p style="font-size:13px;color:#94A3B8;margin:0">This window will close automatically.</p>
    </div>
    <script>
      (function () {
        var payload = {
          type: 'VENUZA_OAUTH_CALLBACK',
          hash: window.location.hash || '',
          search: window.location.search || ''
        };
        if (window.opener && !window.opener.closed) {
          try {
            window.opener.postMessage(payload, window.location.origin);
          } catch (err) {
            // Do not broadcast OAuth tokens to wildcard origins.
          }
          window.close();
          return;
        }
        window.location.replace('/' + (window.location.search || '') + (window.location.hash || ''));
      })();
    </script>
  </body>
</html>`);
  });

app.get('/api/auth/google/start', (req, res) => {
    const clientId = process.env.GOOGLE_CLIENT_ID?.trim();
    if (!clientId) {
      res.status(500).json({ error: 'Google OAuth is not configured.' });
      return;
    }
    const role = req.query.role === 'owner' ? 'owner' : 'booker';
    const ownerSignup = req.query.ownerSignup === 'true';
    const state = signOAuthState({ role, ownerSignup });
    const appUrl = resolveSafeAppUrl(req);
    const redirectUri = process.env.GOOGLE_REDIRECT_URI?.trim() || `${appUrl}/api/auth/google/callback`;
    const url = new URL('https://accounts.google.com/o/oauth2/v2/auth');
    url.searchParams.set('client_id', clientId);
    url.searchParams.set('redirect_uri', redirectUri);
    url.searchParams.set('response_type', 'code');
    url.searchParams.set('scope', 'openid email profile');
    url.searchParams.set('state', state);
    url.searchParams.set('prompt', 'select_account');
    res.redirect(url.toString());
  });

  app.get('/api/auth/google/callback', asyncRoute(async (req, res) => {
    const code = typeof req.query.code === 'string' ? req.query.code : '';
    const state = typeof req.query.state === 'string' ? req.query.state : '';
    const verifiedState = verifyOAuthState(state);
    const clientId = process.env.GOOGLE_CLIENT_ID?.trim();
    const clientSecret = process.env.GOOGLE_CLIENT_SECRET?.trim();
    if (!code || !verifiedState || !clientId || !clientSecret) {
      res.redirect('/?auth=failed');
      return;
    }

    const appUrl = resolveSafeAppUrl(req);
    const redirectUri = process.env.GOOGLE_REDIRECT_URI?.trim() || `${appUrl}/api/auth/google/callback`;

    const tokenResponse = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code,
        client_id: clientId,
        client_secret: clientSecret,
        redirect_uri: redirectUri,
        grant_type: 'authorization_code',
      }),
    });
    const tokenData = (await tokenResponse.json()) as { id_token?: string; error?: string };
    if (!tokenResponse.ok || !tokenData.id_token) {
      res.redirect('/?auth=failed');
      return;
    }

    const verifyResponse = await fetch(
      `https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(tokenData.id_token)}`,
    );
    const profile = (await verifyResponse.json()) as {
      aud?: string;
      email?: string;
      email_verified?: string;
      name?: string;
    };
    if (!verifyResponse.ok || profile.aud !== clientId || profile.email_verified !== 'true' || !profile.email) {
      res.redirect('/?auth=failed');
      return;
    }

    const session = createLocalSession({
      email: profile.email,
      fullName: profile.name,
      role: verifiedState.ownerSignup && verifiedState.role === 'owner' ? 'owner' : verifiedState.role,
    });
    res.redirect(`/#google_token=${encodeURIComponent(session.token)}`);
  }));

  app.use('/api', requireAuth);

  app.get('/api/auth/me', asyncRoute(async (req, res) => {
    res.json(req.authUser);
  }));

  app.post('/api/auth/become-owner', requireRole('booker', 'owner'), asyncRoute(async (req, res) => {
    const user = await activateOwnerRole(req.authUser!.id);
    res.json(user);
  }));

  // Bootstrap all dynamic data
  app.get('/api/bootstrap', asyncRoute(async (req, res) => {
    const db = await loadDatabase();
    const scopedDb = scopeDatabaseForUser(db, req.authUser!);
    await Promise.all(
      scopedDb.bookings.map(async (booking) => {
        if (
          booking.proofImage &&
          !booking.proofImage.startsWith('data:') &&
          !/^https?:\/\//i.test(booking.proofImage)
        ) {
          booking.proofImage = await createBookingProofSignedUrl(booking.proofImage);
        }
      }),
    );
    res.json(scopedDb);
  }));

  // Create new venue (Owner registration -> Verification Bot -> pending_approval)
  app.post('/api/venues', requireRole('owner'), asyncRoute(async (req, res) => {
    const db = await loadDatabase();
    const body = req.body;

    if (!body?.name || !body?.country || !body?.region || !body?.city || !body?.address) {
      res.status(400).json({ error: 'Venue name and complete location hierarchy are required.' });
      return;
    }

    const botReport = runVerificationBot(
      {
        name: String(body.name),
        description: String(body.description || ''),
        country: String(body.country),
        region: String(body.region),
        city: String(body.city),
        address: String(body.address),
        capacity: Number(body.capacity || 0),
        bookingCharge: Number(body.bookingCharge || 0),
        planningContact: body.planningContact || { name: '', phone: '', email: '' },
        images: body.images || { interior: '', exterior: '', surroundings: '' },
        coordinates: body.coordinates || { lat: 5.6, lng: -0.2 },
      },
      db.venues,
    );

    const newVenue: Venue = {
      id: `ven-${Date.now()}`,
      name: String(body.name).trim(),
      description: String(body.description || '').trim(),
      country: String(body.country).trim(),
      region: String(body.region).trim(),
      city: String(body.city).trim(),
      address: String(body.address).trim(),
      coordinates: {
        lat: Number(body.coordinates?.lat ?? 5.6037),
        lng: Number(body.coordinates?.lng ?? -0.187),
        mapX: Number(body.coordinates?.mapX ?? 50),
        mapY: Number(body.coordinates?.mapY ?? 50),
      },
      capacity: Number(body.capacity || 200),
      eventTypes:
        Array.isArray(body.eventTypes) && body.eventTypes.length > 0
          ? body.eventTypes
          : ['Conferences', 'Weddings'],
      facilities: Array.isArray(body.facilities) ? body.facilities : ['Backup Generator', 'Air Conditioning'],
      bookingCharge: Number(body.bookingCharge || 5000),
      currency: body.currency || 'GHS',
      planningContact: {
        name: String(body.planningContact?.name || body.ownerName || 'Venue Manager'),
        phone: String(body.planningContact?.phone || ''),
        email: String(body.planningContact?.email || ''),
        momoNumber: String(body.planningContact?.momoNumber || body.planningContact?.phone || ''),
        momoNetwork: body.planningContact?.momoNetwork || 'MTN MoMo',
        bankAccount: String(body.planningContact?.bankAccount || 'Provided upon booking'),
      },
      visualTheme: body.visualTheme || 'grand_ballroom',
      images: {
        interior: body.images?.interior || `preset:${body.visualTheme || 'grand_ballroom'}:interior`,
        exterior: body.images?.exterior || `preset:${body.visualTheme || 'grand_ballroom'}:exterior`,
        surroundings: body.images?.surroundings || `preset:${body.visualTheme || 'grand_ballroom'}:surroundings`,
        ...(Array.isArray(body.images?.gallery) && body.images.gallery.length > 0
          ? { gallery: body.images.gallery }
          : {}),
      },
      bookedDates: [],
      status: 'pending_approval',
      botReport,
      rating: 0,
      reviewCount: 0,
      ownerId: req.authUser!.id,
      ownerUserId: req.authUser!.id,
      ownerName: req.authUser!.fullName,
      createdAt: new Date().toISOString(),
    };

    db.venues.unshift(newVenue);
    db.notifications.unshift({
      id: `notif-${Date.now()}`,
      targetRole: 'admin',
      title: 'New venue pending approval',
      message: `${newVenue.name} (${newVenue.city}) submitted — Bot: ${botReport.recommendation === 'recommend_approval' ? 'Recommended' : 'Flagged'}.`,
      channel: 'In-App',
      read: false,
      createdAt: new Date().toISOString(),
    });
    db.auditLogs.unshift({
      id: `aud-${Date.now()}`,
      actor: 'Verification Bot',
      action: botReport.recommendation === 'recommend_approval' ? 'PRE_CHECK_PASSED' : 'PRE_CHECK_FLAGGED',
      target: newVenue.name,
      detail: botReport.summary,
      createdAt: new Date().toISOString(),
    });

    await saveDatabase(db);
    res.status(201).json(newVenue);
  }));

  // Owner updates pricing or bookedDates
  app.patch('/api/venues/:id', requireRole('owner', 'admin'), asyncRoute(async (req, res) => {
    const db = await loadDatabase();
    const venue = db.venues.find((v) => v.id === req.params.id);
    if (!venue) {
      res.status(404).json({ error: 'Venue not found.' });
      return;
    }
    const venueOwnerId = venue.ownerUserId || venue.ownerId;
    const isDemoSeedEditable = !hasSupabaseServerCredentials() && venue.ownerId === 'owner-demo';
    if (!req.authUser!.roles.includes('admin') && venueOwnerId !== req.authUser!.id && !isDemoSeedEditable) {
      res.status(403).json({ error: 'You can only update venues you own.' });
      return;
    }

    if (typeof req.body.bookingCharge === 'number' && req.body.bookingCharge > 0) {
      venue.bookingCharge = req.body.bookingCharge;
    }
    if (req.body.currency) {
      venue.currency = req.body.currency;
    }
    if (Array.isArray(req.body.bookedDates)) {
      const lockedDates = new Set(
        db.bookings
          .filter(
            (b) =>
              b.venueId === venue.id &&
              LOCKING_BOOKING_STATUSES.includes(b.status),
          )
          .map((b) => b.eventDate),
      );
      const nextSet = new Set<string>(
        req.body.bookedDates
          .map((d: unknown) => String(d || '').trim())
          .filter((d: string) => ISO_DATE_REGEX.test(d)),
      );
      for (const locked of lockedDates) {
        if (ISO_DATE_REGEX.test(locked)) nextSet.add(locked);
      }
      venue.bookedDates = Array.from(nextSet).sort();
    }
    if (req.body.images && typeof req.body.images === 'object') {
      const nextGallery = Array.isArray(req.body.images.gallery)
        ? req.body.images.gallery.filter((g: { url?: string }) => Boolean(g?.url))
        : venue.images.gallery;
      venue.images = {
        interior: req.body.images.interior || venue.images.interior,
        exterior: req.body.images.exterior || venue.images.exterior,
        surroundings: req.body.images.surroundings || venue.images.surroundings,
        ...(nextGallery && nextGallery.length > 0 ? { gallery: nextGallery } : {}),
      };
    }

    await saveDatabase(db);
    res.json(venue);
  }));

  // Booker creates a manual payment proof booking (Screenshot alone NEVER confirms booking)
  app.post('/api/bookings', requireRole('booker'), asyncRoute(async (req, res) => {
    const db = await loadDatabase();
    const body = req.body;
    const venue = db.venues.find((v) => v.id === body.venueId);
    if (!venue) {
      res.status(404).json({ error: 'Selected venue not found.' });
      return;
    }
    if (venue.status !== 'approved') {
      res.status(400).json({ error: 'This venue is not currently open for bookings.' });
      return;
    }

    const standingCheck = isOwnerAccountRestricted(db, venue.ownerUserId || venue.ownerId, venue);
    if (standingCheck.restricted) {
      res.status(403).json({
        error: `New bookings for ${venue.name} are temporarily paused during an active protection investigation.`,
      });
      return;
    }

    if (!body.agreementAccepted) {
      res.status(400).json({
        error: 'You must accept the Digital Booking Agreement before submitting payment details.',
      });
      return;
    }

    const eventDate = String(body.eventDate || '').trim();
    const eventStartTime = String(body.eventStartTime || '09:00').trim();
    const eventEndTime = String(body.eventEndTime || '22:00').trim();
    if (!eventDate || !body.paymentReference || !body.proofImage) {
      res.status(400).json({ error: 'Event date, payment reference, and proof of payment image are required.' });
      return;
    }
    if (!ISO_DATE_REGEX.test(eventDate)) {
      res.status(400).json({ error: 'Event date must use YYYY-MM-DD format.' });
      return;
    }

    const conflict = hasScheduleConflict(
      db,
      venue,
      eventDate,
      eventStartTime,
      eventEndTime,
      venue.setupBufferHours ?? 2,
      venue.cleanupBufferHours ?? 2,
    );
    if (conflict.conflict) {
      res.status(409).json({ error: conflict.reason || 'This venue schedule is already reserved.' });
      return;
    }

    const proofPath = await uploadBookingProof(req.authUser!.id, String(body.proofImage));
    const bookingId = `bkg-${Date.now()}`;
    const nowIso = new Date().toISOString();
    const newBooking: Booking = {
      id: bookingId,
      venueId: venue.id,
      venueName: venue.name,
      venueCity: venue.city,
      ownerId: venue.ownerId,
      ...(venue.ownerUserId ? { ownerUserId: venue.ownerUserId } : {}),
      bookerId: req.authUser!.id,
      bookerUserId: req.authUser!.id,
      bookerName: req.authUser!.fullName || req.authUser!.email,
      bookerContact: String(body.bookerContact || req.authUser!.phone || req.authUser!.email),
      eventDate,
      eventStartTime,
      eventEndTime,
      setupBufferHours: venue.setupBufferHours ?? 2,
      cleanupBufferHours: venue.cleanupBufferHours ?? 2,
      eventType: String(body.eventType || 'Conferences'),
      guestCount: Number(body.guestCount || 100),
      amount: venue.bookingCharge,
      outstandingBalance: 0,
      currency: venue.currency,
      paymentMethod: body.paymentMethod || 'mtn_momo',
      paymentReference: String(body.paymentReference).trim(),
      proofImage: proofPath,
      proofFileName: String(body.proofFileName || 'payment-proof.png'),
      status: 'payment_uploaded',
      agreementId: `agr-${bookingId}`,
      agreementAcceptedAt: nowIso,
      createdAt: nowIso,
    };

    const agreement: BookingAgreement = createBookingAgreementRecord(newBooking, venue);
    const paymentRecord: PaymentRecord = {
      id: `pay-${Date.now()}`,
      bookingId: newBooking.id,
      provider: getVerificationSourceLabel(newBooking.paymentMethod),
      reference: newBooking.paymentReference,
      amount: newBooking.amount,
      currency: newBooking.currency,
      verificationSource: 'manual_proof_pending',
      status: 'pending',
      createdAt: nowIso,
    };
    const paymentEvent: PaymentEventRecord = {
      id: `pevt-${Date.now()}`,
      paymentId: paymentRecord.id,
      bookingId: newBooking.id,
      eventType: 'PROOF_UPLOADED_PENDING_VERIFICATION',
      payloadSummary: 'Manual payment proof uploaded. Screenshot alone does not confirm booking until independently verified.',
      createdAt: nowIso,
    };

    db.agreements = db.agreements ?? [];
    db.payments = db.payments ?? [];
    db.paymentEvents = db.paymentEvents ?? [];
    db.agreements.unshift(agreement);
    db.payments.unshift(paymentRecord);
    db.paymentEvents.unshift(paymentEvent);

    const ownerRecipient = resolveNotificationRecipientId(venue.ownerUserId || venue.ownerId);
    db.bookings.unshift(newBooking);
    db.notifications.unshift({
      id: `notif-${Date.now()}`,
      targetRole: 'owner',
      ...(ownerRecipient ? { recipientUserId: ownerRecipient } : {}),
      title: 'Payment proof awaiting verification',
      message: `${newBooking.bookerName} uploaded proof (${newBooking.paymentReference}) for ${venue.name} on ${newBooking.eventDate}. Verify receipt in your account before confirming.`,
      channel: 'SMS',
      read: false,
      createdAt: nowIso,
    });

    try {
      await saveDatabase(db);
    } catch (error) {
      try {
        await deleteBookingProof(proofPath);
      } catch (cleanupError) {
        console.error('Could not clean up an orphaned receipt upload:', cleanupError);
      }
      throw error;
    }
    const owner = await safeLookupProfile(String(venue.ownerUserId || venue.ownerId));
    if (owner) {
      dispatchNotification({
        email: owner.email,
        phone: owner.phone,
        subject: 'New payment proof awaiting verification',
        message: `${newBooking.bookerName} uploaded proof (${newBooking.paymentReference}) for ${venue.name} on ${newBooking.eventDate}.`,
        idempotencyKey: `booking-proof-${newBooking.id}`,
      });
    }
    res.status(201).json(newBooking);
  }));

  // Owner verifies manual payment receipt -> locks date, issues Digital Receipt & QR/Check-In Pass
  app.post('/api/bookings/:id/confirm', requireRole('owner', 'admin'), asyncRoute(async (req, res) => {
    const db = await loadDatabase();
    const booking = db.bookings.find((b) => b.id === req.params.id);
    if (!booking) {
      res.status(404).json({ error: 'Booking not found.' });
      return;
    }
    const venue = db.venues.find((v) => v.id === booking.venueId);
    if (!venue) {
      res.status(404).json({ error: 'Venue not found.' });
      return;
    }
    const venueOwnerId = venue.ownerUserId || venue.ownerId;
    const isDemoSeedConfirmable = !hasSupabaseServerCredentials() && venue.ownerId === 'owner-demo';
    if (!req.authUser!.roles.includes('admin') && venueOwnerId !== req.authUser!.id && !isDemoSeedConfirmable) {
      res.status(403).json({ error: 'You can only confirm bookings for your own venues.' });
      return;
    }

    const standingCheck = isOwnerAccountRestricted(db, venueOwnerId, venue);
    if (standingCheck.restricted && !req.authUser!.roles.includes('admin')) {
      res.status(403).json({
        error: 'Your booking privileges are temporarily paused during an incident investigation. Please respond to the open case first.',
      });
      return;
    }

    const otherConflict = db.bookings.some(
      (other) =>
        other.id !== booking.id &&
        other.venueId === venue.id &&
        other.eventDate === booking.eventDate &&
        CONFIRMED_ACTIVE_STATUSES.includes(other.status),
    );
    if (otherConflict) {
      res.status(409).json({
        error: 'Cannot confirm: another confirmed booking already occupies this venue and date.',
      });
      return;
    }

    const nowIso = new Date().toISOString();
    const creds = generateCheckinCredentials(booking.id, venue.id, booking.eventDate);
    booking.status = 'confirmed';
    booking.checkinCode = booking.checkinCode || creds.checkinCode;
    booking.qrToken = booking.qrToken || creds.qrToken;
    booking.receipt = buildDigitalReceipt(
      booking,
      venue,
      getVerificationSourceLabel(booking.paymentMethod),
      booking.paymentReference,
    );

    if (!venue.bookedDates.includes(booking.eventDate)) {
      venue.bookedDates.push(booking.eventDate);
      venue.bookedDates.sort();
    }

    db.payments = db.payments ?? [];
    db.paymentEvents = db.paymentEvents ?? [];
    let payment = db.payments.find((p) => p.bookingId === booking.id);
    if (!payment) {
      payment = {
        id: `pay-${Date.now()}`,
        bookingId: booking.id,
        provider: getVerificationSourceLabel(booking.paymentMethod),
        reference: booking.paymentReference,
        amount: booking.amount,
        currency: booking.currency,
        verificationSource: 'owner_verified_ledger',
        status: 'verified',
        verifiedAt: nowIso,
        createdAt: nowIso,
      };
      db.payments.unshift(payment);
    } else {
      payment.status = 'verified';
      payment.verificationSource = 'owner_verified_ledger';
      payment.verifiedAt = nowIso;
    }
    db.paymentEvents.unshift({
      id: `pevt-${Date.now()}`,
      paymentId: payment.id,
      bookingId: booking.id,
      eventType: 'PAYMENT_VERIFIED_RECEIPT_ISSUED',
      payloadSummary: `Verified payment ${booking.paymentReference}. Digital Receipt ${booking.receipt.receiptNumber} and Check-In Code ${booking.checkinCode} issued.`,
      createdAt: nowIso,
    });
    db.auditLogs.unshift({
      id: `aud-${Date.now()}`,
      actor: req.authUser!.fullName || req.authUser!.email,
      action: 'BOOKING_PAYMENT_CONFIRMED',
      target: `${venue.name} (${booking.eventDate})`,
      detail: `Confirmed payment ref ${booking.paymentReference}; date locked and QR event pass ${booking.checkinCode} issued.`,
      createdAt: nowIso,
    });

    const bookerRecipient = resolveNotificationRecipientId(booking.bookerUserId || booking.bookerId);
    db.notifications.unshift({
      id: `notif-${Date.now()}`,
      targetRole: 'booker',
      ...(bookerRecipient ? { recipientUserId: bookerRecipient } : {}),
      title: 'Payment confirmed & digital receipt issued',
      message: `${venue.name} confirmed receipt (${booking.paymentReference}) for ${booking.eventDate}. Check-In Code: ${booking.checkinCode}.`,
      channel: 'Email',
      read: false,
      createdAt: nowIso,
    });

    await saveDatabase(db);
    const [booker, owner] = await Promise.all([
      safeLookupProfile(String(booking.bookerUserId || booking.bookerId)),
      safeLookupProfile(String(booking.ownerUserId || booking.ownerId)),
    ]);
    const confirmationMessage = `${venue.name} confirmed receipt of payment (${booking.paymentReference}) for ${booking.eventDate}. Event Pass Code: ${booking.checkinCode}.`;
    if (booker) {
      dispatchNotification({
        email: booker.email,
        phone: booker.phone,
        subject: 'Your Venuza booking & digital receipt are confirmed',
        message: confirmationMessage,
        idempotencyKey: `booking-confirmed-${booking.id}-booker`,
      });
    }
    if (owner) {
      dispatchNotification({
        email: owner.email,
        phone: owner.phone,
        subject: 'Booking payment confirmed & calendar locked',
        message: confirmationMessage,
        idempotencyKey: `booking-confirmed-${booking.id}-owner`,
      });
    }
    res.json({ booking, venue });
  }));

  // Owner or Booker flags a dispute on payment evidence
  app.post('/api/bookings/:id/dispute', requireRole('booker', 'owner', 'admin'), asyncRoute(async (req, res) => {
    const db = await loadDatabase();
    const booking = db.bookings.find((b) => b.id === req.params.id);
    if (!booking) {
      res.status(404).json({ error: 'Booking not found.' });
      return;
    }
    const bookingBookerId = booking.bookerUserId || booking.bookerId;
    const bookingOwnerId = booking.ownerUserId || booking.ownerId;
    const isDemoParticipant = !hasSupabaseServerCredentials() && booking.ownerId === 'owner-demo';
    if (
      !req.authUser!.roles.includes('admin') &&
      bookingBookerId !== req.authUser!.id &&
      bookingOwnerId !== req.authUser!.id &&
      !isDemoParticipant
    ) {
      res.status(403).json({ error: 'You are not a participant in this booking.' });
      return;
    }

    booking.status = 'disputed';
    booking.disputeReason = String(req.body.reason || 'Payment proof requires administrator verification.');

    db.notifications.unshift({
      id: `notif-${Date.now()}`,
      targetRole: 'admin',
      title: 'Payment dispute escalated',
      message: `Dispute opened for ${booking.venueName} (${booking.eventDate}) — Ref: ${booking.paymentReference}.`,
      channel: 'In-App',
      read: false,
      createdAt: new Date().toISOString(),
    });

    await saveDatabase(db);
    res.json(booking);
  }));

  // Admin reviews a pending venue
  app.post('/api/admin/venues/:id/review', requireRole('admin'), asyncRoute(async (req, res) => {
    const db = await loadDatabase();
    const venue = db.venues.find((v) => v.id === req.params.id);
    if (!venue) {
      res.status(404).json({ error: 'Venue not found.' });
      return;
    }
    const decision = req.body.decision as 'approved' | 'changes_requested' | 'rejected';
    const note = String(req.body.note || '').trim();
    if (!['approved', 'changes_requested', 'rejected'].includes(decision)) {
      res.status(400).json({ error: 'Invalid admin decision.' });
      return;
    }

    venue.status = decision;
    if (note) venue.adminNote = note;

    const ownerRecipient = resolveNotificationRecipientId(venue.ownerUserId || venue.ownerId);
    db.notifications.unshift({
      id: `notif-${Date.now()}`,
      targetRole: 'owner',
      ...(ownerRecipient ? { recipientUserId: ownerRecipient } : {}),
      title:
        decision === 'approved'
          ? 'Venue listing approved'
          : decision === 'changes_requested'
            ? 'Listing changes requested'
            : 'Venue listing rejected',
      message: `${venue.name}: ${note || `Decision recorded as ${decision.replace('_', ' ')}.`}`,
      channel: 'Email',
      read: false,
      createdAt: new Date().toISOString(),
    });

    db.auditLogs.unshift({
      id: `aud-${Date.now()}`,
      actor: 'Administrator',
      action: `LISTING_${decision.toUpperCase()}`,
      target: venue.name,
      detail: note || `Admin marked listing as ${decision}.`,
      createdAt: new Date().toISOString(),
    });

    await saveDatabase(db);
    const owner = await safeLookupProfile(String(venue.ownerUserId || venue.ownerId));
    const subject =
      decision === 'approved'
        ? 'Your Venuza venue listing was approved'
        : decision === 'changes_requested'
          ? 'Changes requested for your Venuza listing'
          : 'Your Venuza venue listing was rejected';
    if (owner) {
      dispatchNotification({
        email: owner.email,
        phone: owner.phone,
        subject,
        message: `${venue.name}: ${note || `Decision recorded as ${decision.replace('_', ' ')}.`}`,
        idempotencyKey: `venue-review-${venue.id}-${decision}`,
      });
    }
    res.json(venue);
  }));

  // Admin resolves a payment dispute
  app.post('/api/admin/disputes/:id/resolve', requireRole('admin'), asyncRoute(async (req, res) => {
    const resolution = req.body?.resolution as 'confirmed' | 'rejected';
    if (!['confirmed', 'rejected'].includes(resolution)) {
      res.status(400).json({ error: 'Invalid dispute resolution decision.' });
      return;
    }

    const db = await loadDatabase();
    const booking = db.bookings.find((b) => b.id === req.params.id);
    if (!booking) {
      res.status(404).json({ error: 'Booking not found.' });
      return;
    }
    const note = String(req.body.note || '').trim();
    const venue = db.venues.find((v) => v.id === booking.venueId);

    booking.status = resolution;
    booking.resolutionNote = note || `Resolved by Admin as ${resolution}.`;

    booking.status = resolution;
    booking.resolutionNote = note || `Resolved by Admin as ${resolution}.`;

    if (resolution === 'confirmed' && venue) {
      const creds = generateCheckinCredentials(booking.id, venue.id, booking.eventDate);
      booking.checkinCode = booking.checkinCode || creds.checkinCode;
      booking.qrToken = booking.qrToken || creds.qrToken;
      booking.receipt = buildDigitalReceipt(
        booking,
        venue,
        getVerificationSourceLabel(booking.paymentMethod),
        booking.paymentReference,
      );
      if (!venue.bookedDates.includes(booking.eventDate)) {
        venue.bookedDates.push(booking.eventDate);
        venue.bookedDates.sort();
      }
    } else if (resolution === 'rejected' && venue) {
      const stillLocked = db.bookings.some(
        (other) =>
          other.id !== booking.id &&
          other.venueId === venue.id &&
          other.eventDate === booking.eventDate &&
          LOCKING_BOOKING_STATUSES.includes(other.status),
      );
      if (!stillLocked) {
        venue.bookedDates = venue.bookedDates.filter((d) => d !== booking.eventDate);
      }
    }

    db.auditLogs.unshift({
      id: `aud-${Date.now()}`,
      actor: 'Administrator',
      action: `DISPUTE_${resolution.toUpperCase()}`,
      target: `${booking.venueName} (${booking.paymentReference})`,
      detail: booking.resolutionNote,
      createdAt: new Date().toISOString(),
    });

    await saveDatabase(db);
    res.json({ booking, venue });
  }));

  // Auditable amendment or cancellation for an existing booking
  app.post('/api/bookings/:id/amend', requireRole('booker', 'owner', 'admin'), asyncRoute(async (req, res) => {
    const db = await loadDatabase();
    const booking = db.bookings.find((b) => b.id === req.params.id);
    if (!booking) {
      res.status(404).json({ error: 'Booking not found.' });
      return;
    }
    const venue = db.venues.find((v) => v.id === booking.venueId);
    if (!venue) {
      res.status(404).json({ error: 'Venue not found.' });
      return;
    }

    const isAdmin = req.authUser!.roles.includes('admin');
    const isOwner = (venue.ownerUserId || venue.ownerId) === req.authUser!.id;
    const isBooker = (booking.bookerUserId || booking.bookerId) === req.authUser!.id;
    if (!isAdmin && !isOwner && !isBooker) {
      res.status(403).json({ error: 'You are not authorized to amend this booking.' });
      return;
    }

    const action = req.body?.action === 'reschedule' ? 'reschedule' : 'cancel';
    const reason = String(req.body?.reason || '').trim();
    if (reason.length < 6) {
      res.status(400).json({ error: 'Provide an auditable reason (at least 6 characters).' });
      return;
    }

    const nowIso = new Date().toISOString();
    const actorName = req.authUser!.fullName || req.authUser!.email;

    if (action === 'reschedule') {
      const nextDate = String(req.body?.eventDate || '').trim();
      const nextStart = String(req.body?.eventStartTime || booking.eventStartTime || '09:00').trim();
      const nextEnd = String(req.body?.eventEndTime || booking.eventEndTime || '22:00').trim();
      if (!ISO_DATE_REGEX.test(nextDate)) {
        res.status(400).json({ error: 'Provide a valid new event date (YYYY-MM-DD).' });
        return;
      }

      const prevDate = booking.eventDate;
      const conflict = hasScheduleConflict(
        db,
        venue,
        nextDate,
        nextStart,
        nextEnd,
        venue.setupBufferHours ?? 2,
        venue.cleanupBufferHours ?? 2,
        booking.id,
      );
      if (conflict.conflict) {
        res.status(409).json({ error: conflict.reason || 'Target date conflicts with another reservation.' });
        return;
      }

      booking.eventDate = nextDate;
      booking.eventStartTime = nextStart;
      booking.eventEndTime = nextEnd;
      booking.amendedAt = nowIso;
      booking.amendmentReason = `${actorName}: ${reason}`;
      if (CONFIRMED_ACTIVE_STATUSES.includes(booking.status)) {
        const creds = generateCheckinCredentials(booking.id, venue.id, nextDate);
        booking.checkinCode = creds.checkinCode;
        booking.qrToken = creds.qrToken;
        booking.receipt = buildDigitalReceipt(
          booking,
          venue,
          getVerificationSourceLabel(booking.paymentMethod),
          booking.paymentReference,
        );
      }

      const oldStillLocked = db.bookings.some(
        (other) =>
          other.id !== booking.id &&
          other.venueId === venue.id &&
          other.eventDate === prevDate &&
          LOCKING_BOOKING_STATUSES.includes(other.status),
      );
      if (!oldStillLocked) {
        venue.bookedDates = venue.bookedDates.filter((d) => d !== prevDate);
      }
      if (!venue.bookedDates.includes(nextDate)) {
        venue.bookedDates.push(nextDate);
        venue.bookedDates.sort();
      }

      db.auditLogs.unshift({
        id: `aud-${Date.now()}`,
        actor: actorName,
        action: 'BOOKING_AMENDED',
        target: `${venue.name} (${booking.id})`,
        detail: `Rescheduled ${prevDate} -> ${nextDate} (${nextStart}-${nextEnd}). Reason: ${reason}`,
        createdAt: nowIso,
      });
    } else {
      const wasPaid = CONFIRMED_ACTIVE_STATUSES.includes(booking.status);
      booking.status = wasPaid ? 'refund_pending' : 'cancelled';
      booking.cancelledAt = nowIso;
      booking.cancellationReason = `${actorName}: ${reason}`;

      const stillLocked = db.bookings.some(
        (other) =>
          other.id !== booking.id &&
          other.venueId === venue.id &&
          other.eventDate === booking.eventDate &&
          LOCKING_BOOKING_STATUSES.includes(other.status),
      );
      if (!stillLocked) {
        venue.bookedDates = venue.bookedDates.filter((d) => d !== booking.eventDate);
      }

      if (wasPaid) {
        db.refunds = db.refunds ?? [];
        const refund: RefundRecord = {
          id: `ref-${Date.now()}`,
          bookingId: booking.id,
          ownerId: venue.ownerUserId || venue.ownerId,
          bookerId: booking.bookerUserId || booking.bookerId,
          amount: booking.amount,
          currency: booking.currency,
          status: isOwner ? 'awaiting_owner_payment' : 'requested',
          reason: `Booking cancelled (${actorName}): ${reason}. ${NON_CUSTODIAL_NOTICE}`,
          createdAt: nowIso,
          updatedAt: nowIso,
        };
        db.refunds.unshift(refund);
      }

      db.auditLogs.unshift({
        id: `aud-${Date.now()}`,
        actor: actorName,
        action: 'BOOKING_CANCELLED',
        target: `${venue.name} (${booking.eventDate})`,
        detail: `Auditable cancellation recorded. Reason: ${reason}`,
        createdAt: nowIso,
      });
    }

    await saveDatabase(db);
    res.json({ booking, venue });
  }));

  // Event-Day Check-In Verification (Separate from payment verification & event completion)
  app.post('/api/bookings/:id/checkin', requireRole('owner', 'admin'), asyncRoute(async (req, res) => {
    const db = await loadDatabase();
    const booking = db.bookings.find((b) => b.id === req.params.id);
    if (!booking) {
      res.status(404).json({ error: 'Booking not found.' });
      return;
    }
    const venue = db.venues.find((v) => v.id === booking.venueId);
    if (!venue) {
      res.status(404).json({ error: 'Venue not found.' });
      return;
    }

    const isAdmin = req.authUser!.roles.includes('admin');
    const isDemoSeedOwner = !hasSupabaseServerCredentials() && venue.ownerId === 'owner-demo';
    if (!isAdmin && (venue.ownerUserId || venue.ownerId) !== req.authUser!.id && !isDemoSeedOwner) {
      res.status(403).json({ error: 'Only the venue owner or staff may scan this event pass.' });
      return;
    }

    if (!['confirmed', 'event_in_progress'].includes(booking.status)) {
      res.status(400).json({
        error: 'Only confirmed bookings with verified payment evidence can be checked in on event day.',
      });
      return;
    }

    const submitted = String(req.body?.code || '').trim().toUpperCase();
    const expectedCode = String(booking.checkinCode || '').toUpperCase();
    const expectedToken = String(booking.qrToken || '').toUpperCase();
    if (!submitted || (submitted !== expectedCode && submitted !== expectedToken)) {
      res.status(400).json({
        error: 'Verification code or QR token does not match this booking.',
      });
      return;
    }

    const nowIso = new Date().toISOString();
    booking.status = 'event_in_progress';
    booking.checkedInAt = booking.checkedInAt || nowIso;
    booking.checkedInBy = req.authUser!.fullName || req.authUser!.email;

    const bookerRecipient = resolveNotificationRecipientId(booking.bookerUserId || booking.bookerId);
    db.notifications.unshift({
      id: `notif-${Date.now()}`,
      targetRole: 'booker',
      ...(bookerRecipient ? { recipientUserId: bookerRecipient } : {}),
      title: 'Event-day venue access verified',
      message: `${venue.name} verified your arrival pass (${booking.checkinCode}) on ${new Date(nowIso).toLocaleString()}.`,
      channel: 'In-App',
      read: false,
      createdAt: nowIso,
    });
    db.auditLogs.unshift({
      id: `aud-${Date.now()}`,
      actor: booking.checkedInBy,
      action: 'EVENT_DAY_CHECKIN_VERIFIED',
      target: `${venue.name} (${booking.id})`,
      detail: `Verified access code ${booking.checkinCode} for ${booking.eventDate}.`,
      createdAt: nowIso,
    });

    await saveDatabase(db);
    res.json({ booking });
  }));

  // Dual Event Completion Confirmation (Requires both Booker and Owner clean confirmation)
  app.post('/api/bookings/:id/completion', requireRole('booker', 'owner', 'admin'), asyncRoute(async (req, res) => {
    const db = await loadDatabase();
    const booking = db.bookings.find((b) => b.id === req.params.id);
    if (!booking) {
      res.status(404).json({ error: 'Booking not found.' });
      return;
    }
    const venue = db.venues.find((v) => v.id === booking.venueId);
    if (!venue) {
      res.status(404).json({ error: 'Venue not found.' });
      return;
    }

    const isBooker = (booking.bookerUserId || booking.bookerId) === req.authUser!.id;
    const isOwner =
      (venue.ownerUserId || venue.ownerId) === req.authUser!.id ||
      (!hasSupabaseServerCredentials() && venue.ownerId === 'owner-demo');
    const isAdmin = req.authUser!.roles.includes('admin');
    if (!isBooker && !isOwner && !isAdmin) {
      res.status(403).json({ error: 'Only the booker or centre owner may submit completion confirmation.' });
      return;
    }

    if (!CONFIRMED_ACTIVE_STATUSES.includes(booking.status)) {
      res.status(400).json({ error: 'Booking must be confirmed before recording event completion.' });
      return;
    }

    const requestedRole = req.body?.role === 'owner' ? 'owner' : 'booker';
    const actorRole: 'booker' | 'owner' =
      requestedRole === 'owner' && (isOwner || isAdmin)
        ? 'owner'
        : isBooker
          ? 'booker'
          : 'owner';
    const confirmedCleanly = req.body?.confirmedCleanly !== false;
    const notes = String(req.body?.notes || '').trim();
    const nowIso = new Date().toISOString();

    db.completionConfirmations = db.completionConfirmations ?? [];
    const existingIdx = db.completionConfirmations.findIndex(
      (c) => c.bookingId === booking.id && c.role === actorRole,
    );
    const confirmation: EventCompletionConfirmation = {
      id: existingIdx >= 0 ? db.completionConfirmations[existingIdx].id : `cmp-${Date.now()}`,
      bookingId: booking.id,
      role: actorRole,
      actorId: req.authUser!.id,
      actorName: req.authUser!.fullName || req.authUser!.email,
      confirmedCleanly,
      notes: notes || (confirmedCleanly ? 'Venue provided and event completed as agreed.' : 'Issue reported at completion.'),
      submittedAt: nowIso,
    };

    if (existingIdx >= 0) db.completionConfirmations[existingIdx] = confirmation;
    else db.completionConfirmations.unshift(confirmation);

    if (actorRole === 'booker' && confirmedCleanly) {
      booking.bookerConfirmedCompletionAt = nowIso;
    } else if (actorRole === 'owner' && confirmedCleanly) {
      booking.ownerConfirmedCompletionAt = nowIso;
    }

    const bookerConf = db.completionConfirmations.find(
      (c) => c.bookingId === booking.id && c.role === 'booker',
    );
    const ownerConf = db.completionConfirmations.find(
      (c) => c.bookingId === booking.id && c.role === 'owner',
    );

    if (!confirmedCleanly) {
      booking.status = 'disputed';
      booking.disputeReason = notes || `${actorRole} flagged an issue during completion verification.`;
      db.notifications.unshift({
        id: `notif-${Date.now()}`,
        targetRole: 'admin',
        title: 'Completion issue flagged',
        message: `${actorRole === 'booker' ? booking.bookerName : venue.name} reported an issue on booking ${booking.id}: ${booking.disputeReason}`,
        channel: 'In-App',
        read: false,
        createdAt: nowIso,
      });
    } else if (bookerConf?.confirmedCleanly && ownerConf?.confirmedCleanly) {
      booking.status = 'completed';
      db.auditLogs.unshift({
        id: `aud-${Date.now()}`,
        actor: 'Dual Completion Engine',
        action: 'EVENT_COMPLETED_DUAL_VERIFIED',
        target: `${venue.name} (${booking.id})`,
        detail: `Both booker (${bookerConf.actorName}) and owner (${ownerConf.actorName}) confirmed successful event completion.`,
        createdAt: nowIso,
      });
    } else {
      booking.status = 'awaiting_completion_review';
    }

    await saveDatabase(db);
    res.json({ booking, confirmation });
  }));

  // Report a Booking Problem (Venue Failure Incident + Option D Immediate Owner Restriction)
  app.post('/api/incidents', requireRole('booker', 'admin'), asyncRoute(async (req, res) => {
    const db = await loadDatabase();
    const bookingId = String(req.body?.bookingId || '').trim();
    const booking = db.bookings.find((b) => b.id === bookingId);
    if (!booking) {
      res.status(404).json({ error: 'Booking not found.' });
      return;
    }
    const isAdmin = req.authUser!.roles.includes('admin');
    const bookingBookerId = booking.bookerUserId || booking.bookerId;
    if (!isAdmin && bookingBookerId !== req.authUser!.id) {
      res.status(403).json({ error: 'You can only report an incident for your own booking.' });
      return;
    }

    const venue = db.venues.find((v) => v.id === booking.venueId);
    if (!venue) {
      res.status(404).json({ error: 'Venue not found.' });
      return;
    }

    const validTypes: VenueIncidentType[] = [
      'venue_unavailable',
      'owner_refused_access',
      'double_booked',
      'payment_dispute',
      'unauthorized_charges',
      'facilities_missing',
    ];
    const type: VenueIncidentType = validTypes.includes(req.body?.type)
      ? req.body.type
      : 'venue_unavailable';
    const requestedRemedy: IncidentRemedy = ['refund', 'alternative_venue', 'both'].includes(
      req.body?.requestedRemedy,
    )
      ? req.body.requestedRemedy
      : 'both';
    const description = String(req.body?.description || '').trim();
    if (description.length < 15) {
      res.status(400).json({ error: 'Please describe what happened at the venue (at least 15 characters).' });
      return;
    }

    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();
    const incidentId = `inc-${nowMs}`;
    const wasConfirmedPaid = CONFIRMED_ACTIVE_STATUSES.includes(booking.status);
    const isSevereVenueFailure = [
      'venue_unavailable',
      'owner_refused_access',
      'double_booked',
      'unauthorized_charges',
      'facilities_missing',
    ].includes(type);
    const shouldAutoRestrict = wasConfirmedPaid && isSevereVenueFailure;

    const alternatives = findComparableAlternativeVenues(
      db,
      venue,
      booking.eventDate,
      booking.guestCount,
    );

    const incident: VenueIncident = {
      id: incidentId,
      bookingId: booking.id,
      venueId: venue.id,
      venueName: venue.name,
      bookerId: bookingBookerId,
      bookerName: booking.bookerName,
      ownerId: venue.ownerUserId || venue.ownerId,
      ownerName: venue.ownerName,
      type,
      status: 'under_investigation',
      severity: shouldAutoRestrict ? 'critical' : 'high',
      incidentDate: String(req.body?.incidentDate || booking.eventDate),
      description,
      requestedRemedy,
      documentedAdditionalExpense: Math.max(0, Number(req.body?.documentedAdditionalExpense || 0)),
      currency: booking.currency,
      alternativeVenueIds: alternatives.slice(0, 4).map((v) => v.id),
      ownerAutoRestricted: shouldAutoRestrict,
      slaAcknowledgeTarget: nowIso,
      slaOwnerResponseTarget: new Date(nowMs + 2 * 3600 * 1000).toISOString(),
      createdAt: nowIso,
      updatedAt: nowIso,
    };

    db.incidents = db.incidents ?? [];
    db.incidentEvidence = db.incidentEvidence ?? [];
    db.accountRestrictions = db.accountRestrictions ?? [];

    db.incidents.unshift(incident);

    const evidenceItems = Array.isArray(req.body?.evidenceImages) ? req.body.evidenceImages : [];
    for (let i = 0; i < Math.min(4, evidenceItems.length); i++) {
      const item = evidenceItems[i];
      if (item?.imageUrl && typeof item.imageUrl === 'string') {
        const storedUrl = item.imageUrl.startsWith('data:image/')
          ? await uploadBookingProof(req.authUser!.id, item.imageUrl)
          : String(item.imageUrl);
        const ev: IncidentEvidence = {
          id: `evi-${nowMs}-${i}`,
          incidentId,
          uploadedByRole: 'booker',
          uploadedByName: req.authUser!.fullName || booking.bookerName,
          fileName: String(item.fileName || `evidence-${i + 1}.png`),
          imageUrl: storedUrl,
          caption: String(item.caption || 'Booker supporting evidence'),
          createdAt: nowIso,
        };
        db.incidentEvidence.unshift(ev);
      }
    }

    booking.status = 'disputed';
    booking.disputeReason = `Incident ${incidentId} (${type}): ${description.slice(0, 140)}`;

    if (shouldAutoRestrict) {
      const ownerKey = venue.ownerUserId || venue.ownerId;
      for (const v of db.venues) {
        if ((v.ownerUserId || v.ownerId) === ownerKey || v.ownerId === venue.ownerId) {
          v.accountStanding = 'restricted';
          v.restrictionReason = `Temporarily paused pending investigation of ${type.replace(/_/g, ' ')} on ${booking.eventDate} (${incidentId}).`;
        }
      }
      const restriction: AccountRestriction = {
        id: `rst-${nowMs}`,
        ownerId: ownerKey,
        ownerName: venue.ownerName,
        standing: 'restricted',
        reason: `Auto-restricted upon confirmed-booking failure report (${type.replace(/_/g, ' ')}) for ${venue.name}.`,
        incidentId,
        active: true,
        appliedBy: 'Venuza Protection Engine (Option D)',
        appliedAt: nowIso,
      };
      db.accountRestrictions.unshift(restriction);
      db.auditLogs.unshift({
        id: `aud-${nowMs + 1}`,
        actor: 'Protection Engine',
        action: 'OWNER_TEMPORARILY_RESTRICTED',
        target: `${venue.ownerName} (${venue.name})`,
        detail: restriction.reason,
        createdAt: nowIso,
      });
    }

    const ownerRecipient = resolveNotificationRecipientId(venue.ownerUserId || venue.ownerId);
    const bookerRecipient = resolveNotificationRecipientId(bookingBookerId);
    db.notifications.unshift(
      {
        id: `notif-${nowMs + 1}`,
        targetRole: 'booker',
        ...(bookerRecipient ? { recipientUserId: bookerRecipient } : {}),
        title: 'Booking problem received — Investigation active',
        message: `Case ${incidentId} opened for ${venue.name}. ${alternatives.length} comparable venue option(s) matched.`,
        channel: 'In-App',
        read: false,
        createdAt: nowIso,
      },
      {
        id: `notif-${nowMs + 2}`,
        targetRole: 'owner',
        ...(ownerRecipient ? { recipientUserId: ownerRecipient } : {}),
        title: 'URGENT: Official Venue Failure Notice',
        message: `A customer reported ${type.replace(/_/g, ' ')} for confirmed booking ${booking.id} (${booking.eventDate}). Respond within 2 hours.${shouldAutoRestrict ? ' New bookings are temporarily paused during investigation.' : ''}`,
        channel: 'Email',
        read: false,
        createdAt: nowIso,
      },
      {
        id: `notif-${nowMs + 3}`,
        targetRole: 'admin',
        title: 'Urgent Protection Incident Reported',
        message: `${booking.bookerName} reported ${type.replace(/_/g, ' ')} at ${venue.name} (${booking.eventDate}).`,
        channel: 'In-App',
        read: false,
        createdAt: nowIso,
      },
    );
    db.auditLogs.unshift({
      id: `aud-${nowMs}`,
      actor: booking.bookerName,
      action: 'INCIDENT_REPORTED',
      target: `${venue.name} (${incidentId})`,
      detail: `${type}: ${description.slice(0, 120)}`,
      createdAt: nowIso,
    });

    await saveDatabase(db);
    res.status(201).json({ incident, alternatives });
  }));

  // Owner submits written defense & counter-evidence for an open incident
  app.post('/api/incidents/:id/respond', requireRole('owner', 'admin'), asyncRoute(async (req, res) => {
    const db = await loadDatabase();
    const incident = (db.incidents ?? []).find((i) => i.id === req.params.id);
    if (!incident) {
      res.status(404).json({ error: 'Incident not found.' });
      return;
    }
    const venue = db.venues.find((v) => v.id === incident.venueId);
    const isAdmin = req.authUser!.roles.includes('admin');
    const isDemoSeedOwner = !hasSupabaseServerCredentials() && venue?.ownerId === 'owner-demo';
    if (
      !isAdmin &&
      incident.ownerId !== req.authUser!.id &&
      venue?.ownerId !== req.authUser!.id &&
      !isDemoSeedOwner
    ) {
      res.status(403).json({ error: 'You can only respond to incidents involving your venues.' });
      return;
    }

    const responseText = String(req.body?.responseText || '').trim();
    if (responseText.length < 10) {
      res.status(400).json({ error: 'Provide a clear written explanation (at least 10 characters).' });
      return;
    }

    const nowIso = new Date().toISOString();
    incident.ownerResponse = responseText;
    incident.ownerRespondedAt = nowIso;
    incident.status = 'owner_responded';
    incident.updatedAt = nowIso;

    db.incidentEvidence = db.incidentEvidence ?? [];
    const counterEvidence = Array.isArray(req.body?.evidenceImages) ? req.body.evidenceImages : [];
    for (let i = 0; i < Math.min(4, counterEvidence.length); i++) {
      const item = counterEvidence[i];
      if (item?.imageUrl && typeof item.imageUrl === 'string') {
        const storedUrl = item.imageUrl.startsWith('data:image/')
          ? await uploadBookingProof(req.authUser!.id, item.imageUrl)
          : String(item.imageUrl);
        db.incidentEvidence.unshift({
          id: `evi-${Date.now()}-${i}`,
          incidentId: incident.id,
          uploadedByRole: 'owner',
          uploadedByName: req.authUser!.fullName || incident.ownerName,
          fileName: String(item.fileName || `owner-evidence-${i + 1}.png`),
          imageUrl: storedUrl,
          caption: String(item.caption || 'Owner counter-evidence'),
          createdAt: nowIso,
        });
      }
    }

    db.notifications.unshift({
      id: `notif-${Date.now()}`,
      targetRole: 'admin',
      title: 'Owner responded to venue incident',
      message: `${incident.ownerName} submitted response for ${incident.venueName} (${incident.id}).`,
      channel: 'In-App',
      read: false,
      createdAt: nowIso,
    });
    db.auditLogs.unshift({
      id: `aud-${Date.now()}`,
      actor: req.authUser!.fullName || incident.ownerName,
      action: 'OWNER_RESPONDED_TO_INCIDENT',
      target: `${incident.venueName} (${incident.id})`,
      detail: responseText.slice(0, 140),
      createdAt: nowIso,
    });

    await saveDatabase(db);
    res.json(incident);
  }));

  // Admin decides an incident under Option D Combined Protection Policy
  app.post('/api/admin/incidents/:id/decide', requireRole('admin'), asyncRoute(async (req, res) => {
    const db = await loadDatabase();
    const incident = (db.incidents ?? []).find((i) => i.id === req.params.id);
    if (!incident) {
      res.status(404).json({ error: 'Incident not found.' });
      return;
    }
    const booking = db.bookings.find((b) => b.id === incident.bookingId);
    const venue = db.venues.find((v) => v.id === incident.venueId);
    if (!booking || !venue) {
      res.status(404).json({ error: 'Associated booking or venue not found.' });
      return;
    }

    const outcome = req.body?.outcome as 'owner_liable' | 'genuine_emergency' | 'reject_complaint';
    if (!['owner_liable', 'genuine_emergency', 'reject_complaint'].includes(outcome)) {
      res.status(400).json({ error: 'Invalid incident decision outcome.' });
      return;
    }

    const notes = String(req.body?.notes || '').trim();
    const approvedReplacementCost = Math.max(
      0,
      Number(req.body?.approvedReplacementCost ?? incident.documentedAdditionalExpense ?? 0),
    );
    const agreedCompensationFee = Math.max(0, Number(req.body?.agreedCompensationFee || 0));
    const replacementVenueId =
      typeof req.body?.replacementVenueId === 'string' && req.body.replacementVenueId
        ? req.body.replacementVenueId
        : undefined;
    const replacementVenue = replacementVenueId
      ? db.venues.find((v) => v.id === replacementVenueId)
      : undefined;
    const keepOwnerRestricted = Boolean(req.body?.keepOwnerRestricted);
    const strikePoints = Math.max(0, Number(req.body?.strikePoints ?? (outcome === 'owner_liable' ? 2 : 0)));
    const nowMs = Date.now();
    const nowIso = new Date(nowMs).toISOString();

    incident.adminNotes = notes;
    incident.updatedAt = nowIso;
    incident.resolvedAt = nowIso;

    db.refunds = db.refunds ?? [];
    db.compensationClaims = db.compensationClaims ?? [];
    db.ownerViolations = db.ownerViolations ?? [];
    db.accountRestrictions = db.accountRestrictions ?? [];

    if (outcome === 'owner_liable' || outcome === 'genuine_emergency') {
      incident.status = outcome === 'owner_liable' ? 'resolved_owner_liable' : 'resolved_emergency';
      incident.adminDecision =
        outcome === 'owner_liable'
          ? 'Owner Liable — Full Refund + Combined Compensation Assessed'
          : 'Genuine Emergency — Full Refund & Alternative Venue Assistance';

      booking.status = 'refund_pending';
      booking.resolutionNote = notes || incident.adminDecision;

      const refundRecord: RefundRecord = {
        id: `ref-${nowMs}`,
        bookingId: booking.id,
        incidentId: incident.id,
        ownerId: incident.ownerId,
        bookerId: incident.bookerId,
        amount: booking.amount,
        currency: booking.currency,
        status: 'awaiting_owner_payment',
        reason: `${incident.adminDecision}. ${NON_CUSTODIAL_NOTICE}`,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      db.refunds.unshift(refundRecord);

      const totalPayable = booking.amount + approvedReplacementCost + agreedCompensationFee;
      const claim: CompensationClaim = {
        id: `clm-${nowMs}`,
        incidentId: incident.id,
        bookingId: booking.id,
        ownerId: incident.ownerId,
        bookerId: incident.bookerId,
        currency: booking.currency,
        originalAmountRefund: booking.amount,
        documentedReplacementCost: approvedReplacementCost,
        agreedCompensationFee,
        totalPayableByOwner: totalPayable,
        ...(replacementVenue ? { replacementVenueId: replacementVenue.id, replacementVenueName: replacementVenue.name } : {}),
        status: 'awaiting_owner_payment',
        notes:
          notes ||
          'Combined Option D assessment based on verified payment receipt and documented evidence.',
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      db.compensationClaims.unshift(claim);

      if (outcome === 'owner_liable') {
        const violation: OwnerViolation = {
          id: `vio-${nowMs}`,
          ownerId: incident.ownerId,
          ownerName: incident.ownerName,
          venueId: venue.id,
          incidentId: incident.id,
          bookingId: booking.id,
          violationType: incident.type,
          severity: strikePoints >= 2 ? 'critical' : 'major',
          strikePoints,
          summary: notes || `Confirmed failure on paid booking ${booking.id} (${incident.type}).`,
          createdAt: nowIso,
        };
        db.ownerViolations.unshift(violation);
      }
    } else {
      incident.status = 'rejected';
      incident.adminDecision = 'Claim Rejected — Evidence Retained';
      booking.status = booking.checkedInAt ? 'event_in_progress' : 'confirmed';
      booking.resolutionNote = notes || 'Complaint rejected following evidence review.';
    }

    // Manage owner restriction standing
    const ownerKey = venue.ownerUserId || venue.ownerId;
    const nextStanding: OwnerAccountStanding = keepOwnerRestricted
      ? outcome === 'owner_liable'
        ? 'suspended'
        : 'restricted'
      : 'active';

    for (const r of db.accountRestrictions) {
      if (r.active && (r.ownerId === ownerKey || r.ownerId === venue.ownerId)) {
        if (!keepOwnerRestricted) {
          r.active = false;
          r.liftedAt = nowIso;
          r.liftedBy = req.authUser!.fullName || 'Administrator';
        } else {
          r.standing = nextStanding;
        }
      }
    }
    for (const v of db.venues) {
      if ((v.ownerUserId || v.ownerId) === ownerKey || v.ownerId === venue.ownerId) {
        v.accountStanding = nextStanding;
        v.restrictionReason = keepOwnerRestricted
          ? notes || `Account remains ${nextStanding} following incident ${incident.id}.`
          : undefined;
      }
    }

    const bookerRecipient = resolveNotificationRecipientId(incident.bookerId);
    const ownerRecipient = resolveNotificationRecipientId(incident.ownerId);
    db.notifications.unshift(
      {
        id: `notif-${nowMs + 1}`,
        targetRole: 'booker',
        ...(bookerRecipient ? { recipientUserId: bookerRecipient } : {}),
        title: `Incident decision: ${incident.adminDecision}`,
        message: `${venue.name} (${incident.id}): ${notes || incident.adminDecision}`,
        channel: 'Email',
        read: false,
        createdAt: nowIso,
      },
      {
        id: `notif-${nowMs + 2}`,
        targetRole: 'owner',
        ...(ownerRecipient ? { recipientUserId: ownerRecipient } : {}),
        title: `Case ${incident.id} adjudicated`,
        message: `${incident.adminDecision}. Account standing: ${nextStanding.toUpperCase()}.`,
        channel: 'Email',
        read: false,
        createdAt: nowIso,
      },
    );
    db.auditLogs.unshift({
      id: `aud-${nowMs}`,
      actor: 'Administrator',
      action: `INCIDENT_${outcome.toUpperCase()}`,
      target: `${venue.name} (${incident.id})`,
      detail: `${incident.adminDecision}. Restriction standing: ${nextStanding}. ${notes}`,
      createdAt: nowIso,
    });

    await saveDatabase(db);
    res.json({ incident, booking, venue });
  }));

  // Update refund status (Admin) or record owner settlement transfer notice (Owner)
  app.post('/api/refunds/:id/status', requireRole('owner', 'admin'), asyncRoute(async (req, res) => {
    const db = await loadDatabase();
    const refund = (db.refunds ?? []).find((r) => r.id === req.params.id);
    if (!refund) {
      res.status(404).json({ error: 'Refund record not found.' });
      return;
    }

    const isAdmin = req.authUser!.roles.includes('admin');
    const isOwner = refund.ownerId === req.authUser!.id || (!hasSupabaseServerCredentials() && refund.ownerId === 'owner-demo');
    if (!isAdmin && !isOwner) {
      res.status(403).json({ error: 'Not authorized to update this refund.' });
      return;
    }

    const requestedStatus = req.body?.status as RefundStatus;
    const allowedOwnerStatuses: RefundStatus[] = ['processing'];
    const allowedAdminStatuses: RefundStatus[] = [
      'requested',
      'under_review',
      'approved',
      'awaiting_owner_payment',
      'processing',
      'completed',
      'failed',
      'rejected',
    ];

    if (!isAdmin && !allowedOwnerStatuses.includes(requestedStatus)) {
      res.status(403).json({ error: 'Owners can only mark a refund transfer as processing with settlement reference.' });
      return;
    }
    if (!allowedAdminStatuses.includes(requestedStatus)) {
      res.status(400).json({ error: 'Invalid refund status.' });
      return;
    }

    const nowIso = new Date().toISOString();
    refund.status = requestedStatus;
    refund.updatedAt = nowIso;
    if (typeof req.body?.note === 'string' && req.body.note.trim()) {
      refund.ownerSettlementNote = req.body.note.trim();
    }

    const booking = db.bookings.find((b) => b.id === refund.bookingId);
    if (booking) {
      if (requestedStatus === 'completed') booking.status = 'refund_completed';
      else if (['approved', 'awaiting_owner_payment', 'processing'].includes(requestedStatus)) {
        booking.status = 'refund_pending';
      }
    }
    if (requestedStatus === 'completed' && refund.incidentId) {
      const claim = (db.compensationClaims ?? []).find((c) => c.incidentId === refund.incidentId);
      if (claim) {
        claim.status = 'settled';
        claim.updatedAt = nowIso;
      }
    }

    db.auditLogs.unshift({
      id: `aud-${Date.now()}`,
      actor: req.authUser!.fullName || req.authUser!.email,
      action: `REFUND_${requestedStatus.toUpperCase()}`,
      target: `Refund ${refund.id} (${refund.bookingId})`,
      detail: refund.ownerSettlementNote || `Refund transitioned to ${requestedStatus}.`,
      createdAt: nowIso,
    });

    await saveDatabase(db);
    res.json({ refund, booking });
  }));

  // Admin manually updates owner account restriction standing
  app.post('/api/admin/owners/:ownerId/restriction', requireRole('admin'), asyncRoute(async (req, res) => {
    const db = await loadDatabase();
    const targetOwnerId = String(req.params.ownerId);
    const standing = req.body?.standing as OwnerAccountStanding;
    const reason = String(req.body?.reason || '').trim();
    if (!['active', 'restricted', 'suspended'].includes(standing)) {
      res.status(400).json({ error: 'Invalid owner standing.' });
      return;
    }
    if (reason.length < 5) {
      res.status(400).json({ error: 'Provide a clear audit reason.' });
      return;
    }

    const nowIso = new Date().toISOString();
    const matchingVenues = db.venues.filter(
      (v) => v.ownerUserId === targetOwnerId || v.ownerId === targetOwnerId,
    );
    const ownerName = matchingVenues[0]?.ownerName || targetOwnerId;

    for (const v of matchingVenues) {
      v.accountStanding = standing;
      v.restrictionReason = standing === 'active' ? undefined : reason;
    }

    db.accountRestrictions = db.accountRestrictions ?? [];
    for (const r of db.accountRestrictions) {
      if (r.active && r.ownerId === targetOwnerId) {
        r.active = false;
        r.liftedAt = nowIso;
        r.liftedBy = req.authUser!.fullName || 'Administrator';
      }
    }
    if (standing !== 'active') {
      db.accountRestrictions.unshift({
        id: `rst-${Date.now()}`,
        ownerId: targetOwnerId,
        ownerName,
        standing,
        reason,
        active: true,
        appliedBy: req.authUser!.fullName || 'Administrator',
        appliedAt: nowIso,
      });
    }

    db.auditLogs.unshift({
      id: `aud-${Date.now()}`,
      actor: 'Administrator',
      action: `OWNER_STANDING_${standing.toUpperCase()}`,
      target: ownerName,
      detail: reason,
      createdAt: nowIso,
    });

    await saveDatabase(db);
    res.json({ ok: true, ownerId: targetOwnerId, standing });
  }));

  // Verified Booker submits a review
  app.post('/api/reviews', requireRole('booker'), asyncRoute(async (req, res) => {
    const db = await loadDatabase();
    const { venueId, bookingId, bookerName, rating, comment } = req.body;
    const booking = db.bookings.find(
      (b) =>
        b.id === bookingId &&
        b.venueId === venueId &&
        CONFIRMED_ACTIVE_STATUSES.includes(b.status),
    );
    if (!booking) {
      res.status(403).json({ error: 'Only verified bookers with a confirmed booking may submit a review.' });
      return;
    }
    const bookingBookerId = booking.bookerUserId || booking.bookerId;
    if (bookingBookerId !== req.authUser!.id) {
      res.status(403).json({ error: 'You may only review your own confirmed booking.' });
      return;
    }
    const venue = db.venues.find((v) => v.id === venueId);
    if (!venue) {
      res.status(404).json({ error: 'Venue not found.' });
      return;
    }

    const review: VerifiedReview = {
      id: `rev-${Date.now()}`,
      venueId,
      bookingId,
      bookerName: String(bookerName || booking.bookerName),
      rating: Math.min(5, Math.max(1, Math.round(Number(rating || 5)))),
      comment: String(comment || '').trim(),
      eventType: booking.eventType,
      createdAt: new Date().toISOString(),
    };

    db.reviews.unshift(review);
    const venueReviews = db.reviews.filter((r) => r.venueId === venueId);
    venue.reviewCount = venueReviews.length;
    venue.rating = Number(
      (venueReviews.reduce((acc, r) => acc + r.rating, 0) / venueReviews.length).toFixed(2),
    );

    await saveDatabase(db);
    res.status(201).json({ review, venue });
  }));

  // Owner updates subscription tier
  app.post('/api/owner/subscription', requireRole('owner'), asyncRoute(async (req, res) => {
    const plan = req.body?.plan as SubscriptionPlan;
    if (!['standard_trial', 'standard', 'super_package'].includes(plan)) {
      res.status(400).json({ error: 'Invalid subscription plan.' });
      return;
    }

    const db = await loadDatabase();
    const ownerId = req.authUser!.id;
    let sub = db.subscriptions.find((s) => s.ownerId === ownerId);
    if (!sub) {
      sub = {
        ownerId,
        plan,
        trialDaysRemaining: plan === 'standard_trial' ? 14 : 0,
        status: plan === 'standard_trial' ? 'trialing' : 'active',
        nextBillingDate: new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10),
      };
      db.subscriptions.push(sub);
    } else {
      sub.plan = plan;
      sub.status = plan === 'standard_trial' ? 'trialing' : 'active';
      sub.trialDaysRemaining = plan === 'standard_trial' ? 14 : 0;
    }
    await saveDatabase(db);
    res.json(sub);
  }));

  // Mark notifications read
  app.post('/api/notifications/read', asyncRoute(async (req, res) => {
    const db = await loadDatabase();
    const role = typeof req.body?.role === 'string' ? req.body.role : '';
    const isAdmin = req.authUser!.roles.includes('admin');
    db.notifications.forEach((n) => {
      const matchesRecipient =
        n.recipientUserId === req.authUser!.id ||
        n.targetRole === 'all' ||
        (isAdmin && n.targetRole === 'admin');
      if (matchesRecipient && (!role || n.targetRole === role || n.targetRole === 'all')) {
        n.read = true;
      }
    });
    await saveDatabase(db);
    res.json({ ok: true });
  }));

  app.post('/api/payments/initialize', requireRole('booker'), asyncRoute(async (req, res) => {
    const body = req.body;
    const eventDate = typeof body?.eventDate === 'string' ? body.eventDate.trim() : '';
    const eventStartTime = typeof body?.eventStartTime === 'string' && body.eventStartTime.trim() ? body.eventStartTime.trim() : '09:00';
    const eventEndTime = typeof body?.eventEndTime === 'string' && body.eventEndTime.trim() ? body.eventEndTime.trim() : '22:00';
    if (!body?.venueId || !eventDate) {
      res.status(400).json({ error: 'Venue and event date are required.' });
      return;
    }
    if (!ISO_DATE_REGEX.test(eventDate)) {
      res.status(400).json({ error: 'Event date must use YYYY-MM-DD format.' });
      return;
    }
    if (!body?.agreementAccepted) {
      res.status(400).json({ error: 'You must accept the Digital Booking Agreement before initiating payment.' });
      return;
    }
    if (!req.authUser!.email) {
      res.status(400).json({ error: 'Your account needs an email address before payment.' });
      return;
    }

    const bookingId = `bkg-${randomUUID()}`;
    const reference = `VZ-${randomUUID()}`;

    if (!hasSupabaseServerCredentials() || !process.env.PAYSTACK_SECRET_KEY) {
      const db = await loadDatabase();
      const venue = db.venues.find((v) => v.id === String(body.venueId));
      if (!venue) {
        res.status(404).json({ error: 'Selected venue not found.' });
        return;
      }
      if (venue.status !== 'approved') {
        res.status(400).json({ error: 'This venue is not currently available for booking.' });
        return;
      }
      const standingCheck = isOwnerAccountRestricted(db, venue.ownerUserId || venue.ownerId, venue);
      if (standingCheck.restricted) {
        res.status(403).json({
          error: `New bookings for ${venue.name} are temporarily paused during an active protection investigation.`,
        });
        return;
      }

      const conflict = hasScheduleConflict(
        db,
        venue,
        eventDate,
        eventStartTime,
        eventEndTime,
        venue.setupBufferHours ?? 2,
        venue.cleanupBufferHours ?? 2,
      );
      if (conflict.conflict) {
        res.status(409).json({ error: conflict.reason || 'This venue date is already reserved or booked.' });
        return;
      }

      const nowIso = new Date().toISOString();
      const creds = generateCheckinCredentials(bookingId, venue.id, eventDate);
      const newBooking: Booking = {
        id: bookingId,
        venueId: venue.id,
        venueName: venue.name,
        venueCity: venue.city,
        ownerId: venue.ownerId,
        ...(venue.ownerUserId ? { ownerUserId: venue.ownerUserId } : {}),
        bookerId: req.authUser!.id,
        bookerUserId: req.authUser!.id,
        bookerName: req.authUser!.fullName || req.authUser!.email,
        bookerContact: String(body.bookerContact || req.authUser!.phone || req.authUser!.email),
        eventDate,
        eventStartTime,
        eventEndTime,
        setupBufferHours: venue.setupBufferHours ?? 2,
        cleanupBufferHours: venue.cleanupBufferHours ?? 2,
        eventType: String(body.eventType || 'Conferences'),
        guestCount: Math.max(1, Number(body.guestCount || 100)),
        amount: venue.bookingCharge,
        outstandingBalance: 0,
        currency: venue.currency,
        paymentMethod: 'paystack',
        paymentReference: reference,
        proofImage: '',
        proofFileName: '',
        status: 'confirmed',
        agreementId: `agr-${bookingId}`,
        agreementAcceptedAt: nowIso,
        checkinCode: creds.checkinCode,
        qrToken: creds.qrToken,
        createdAt: nowIso,
      };
      newBooking.receipt = buildDigitalReceipt(
        newBooking,
        venue,
        'Verified Payment Gateway Settlement',
        reference,
      );

      db.agreements = db.agreements ?? [];
      db.payments = db.payments ?? [];
      db.paymentEvents = db.paymentEvents ?? [];
      db.agreements.unshift(createBookingAgreementRecord(newBooking, venue));
      const payRec: PaymentRecord = {
        id: `pay-${Date.now()}`,
        bookingId,
        provider: 'Verified Checkout Provider',
        reference,
        providerTransactionId: reference,
        amount: newBooking.amount,
        currency: newBooking.currency,
        verificationSource: 'provider_callback',
        status: 'verified',
        verifiedAt: nowIso,
        createdAt: nowIso,
      };
      db.payments.unshift(payRec);
      db.paymentEvents.unshift({
        id: `pevt-${Date.now()}`,
        paymentId: payRec.id,
        bookingId,
        eventType: 'PAYMENT_VERIFIED_AND_LOCKED',
        payloadSummary: `Digital receipt ${newBooking.receipt.receiptNumber} & event pass ${creds.checkinCode} issued.`,
        createdAt: nowIso,
      });

      venue.bookedDates.push(eventDate);
      venue.bookedDates.sort();
      db.bookings.unshift(newBooking);
      db.notifications.unshift({
        id: `notif-${Date.now()}`,
        targetRole: 'booker',
        recipientUserId: req.authUser!.id,
        title: 'Payment verified & digital receipt issued',
        message: `${venue.name} reserved for ${eventDate} (Receipt: ${newBooking.receipt.receiptNumber}, Check-In: ${creds.checkinCode}).`,
        channel: 'In-App',
        read: false,
        createdAt: nowIso,
      });
      await saveDatabase(db);
      res.status(201).json({
        bookingId,
        reference,
        localConfirmed: true,
        booking: newBooking,
      });
      return;
    }

    const dbCheck = await loadDatabase();
    const targetVenue = dbCheck.venues.find((v) => v.id === String(body.venueId));
    if (targetVenue) {
      const standingCheck = isOwnerAccountRestricted(
        dbCheck,
        targetVenue.ownerUserId || targetVenue.ownerId,
        targetVenue,
      );
      if (standingCheck.restricted) {
        res.status(403).json({
          error: `New bookings for ${targetVenue.name} are temporarily paused during an active protection investigation.`,
        });
        return;
      }
      const conflict = hasScheduleConflict(
        dbCheck,
        targetVenue,
        eventDate,
        eventStartTime,
        eventEndTime,
        targetVenue.setupBufferHours ?? 2,
        targetVenue.cleanupBufferHours ?? 2,
      );
      if (conflict.conflict) {
        res.status(409).json({ error: conflict.reason || 'This venue schedule is already reserved.' });
        return;
      }
    }

    const reservation = await reservePaystackBooking(
      {
        id: bookingId,
        venueId: String(body.venueId),
        bookerId: req.authUser!.id,
        bookerName: req.authUser!.fullName || req.authUser!.email,
        bookerContact: String(body.bookerContact || req.authUser!.phone || req.authUser!.email),
        eventDate,
        eventStartTime,
        eventEndTime,
        eventType: String(body.eventType || 'Conferences'),
        guestCount: Math.max(1, Number(body.guestCount || 100)),
      },
      reference,
    );

    try {
      const callbackUrl = process.env.APP_URL?.startsWith('http')
        ? new URL('/api/payments/callback', process.env.APP_URL).toString()
        : `${req.protocol}://${req.get('host')}/api/payments/callback`;
      const transaction = await initializePaystackTransaction({
        email: req.authUser!.email,
        reference,
        amountMinor: reservation.amount_minor,
        currency: reservation.currency,
        callbackUrl,
        metadata: { bookingId, venueId: String(body.venueId) },
      });
      res.status(201).json({
        bookingId,
        reference: transaction.reference,
        authorizationUrl: transaction.authorization_url,
      });
    } catch (error) {
      await completePaystackBooking({
        reference,
        success: false,
        providerTransactionId: null,
        amountMinor: reservation.amount_minor,
        currency: reservation.currency,
        gatewayResponse: { message: error instanceof Error ? error.message : 'Initialization failed.' },
      });
      throw error;
    }
  }));

  app.use('/api', (req, res) => {
    res.status(404).json({ error: `API endpoint not found: ${req.method} ${req.originalUrl}` });
  });

  app.use((err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    console.error('Venuza request failed:', err);
    const isUniqueConflict =
      typeof err === 'object' &&
      err !== null &&
      'code' in err &&
      err.code === '23505';
    const isProduction =
      process.env.NODE_ENV === 'production' || Boolean(process.env.VERCEL);
    const safeDetail =
      !isProduction && err instanceof Error && err.message
        ? err.message
        : 'Request failed while accessing Venuza data.';
    res
      .status(isUniqueConflict ? 409 : 500)
      .json({
        error: isUniqueConflict
          ? 'A record with the same unique key already exists.'
          : safeDetail,
      });
  });

  return app;
}
