import 'dotenv/config';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';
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
} from './server/db';
import {
  activateOwnerRole,
  createLocalSession,
  getAuthenticatedUserProfile,
  hasSupabaseServerCredentials,
  requireAuth,
  requireRole,
} from './server/auth';
import { dispatchExternalNotification } from './server/notifications';
import {
  initializePaystackTransaction,
  isValidPaystackSignature,
  verifyPaystackTransaction,
} from './server/paystack';
import type {
  Booking,
  SubscriptionPlan,
  Venue,
  VerifiedReview,
} from './src/types/venuza';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

interface RequestWithRawBody extends express.Request {
  rawBody?: Buffer;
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
  };
}

function dispatchNotification(input: Parameters<typeof dispatchExternalNotification>[0]): void {
  void dispatchExternalNotification(input).catch((error) => {
    console.error('External notification delivery failed:', error);
  });
}

async function applyVerifiedPaystackPayment(transaction: Awaited<ReturnType<typeof verifyPaystackTransaction>>) {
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
    const booker = bookerId ? await getAuthenticatedUserProfile(bookerId) : null;
    const owner = ownerId ? await getAuthenticatedUserProfile(ownerId) : null;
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

export function createApiApp() {
  const app = express();

  // Support uploaded base64 screenshots/photos safely up to 25mb
  app.use(express.json({
    limit: '25mb',
    verify: (req, _res, buffer) => {
      (req as RequestWithRawBody).rawBody = Buffer.from(buffer);
    },
  }));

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
    const reference = typeof req.query.reference === 'string' ? req.query.reference : '';
    if (!reference) {
      res.redirect('/?payment=failed');
      return;
    }

    const transaction = await verifyPaystackTransaction(reference);
    const result = await applyVerifiedPaystackPayment(transaction);
    const booking = result.booking as Record<string, unknown> | undefined;
    const paymentState = result.refund_required
      ? 'refund-pending'
      : booking?.status === 'confirmed'
        ? 'success'
        : 'failed';
    res.redirect(`/?payment=${paymentState}`);
  }));

  app.get('/api/auth/config', (_req, res) => {
    res.json({
      authMode: hasSupabaseServerCredentials() ? 'supabase' : 'local',
      paystackConfigured: Boolean(process.env.PAYSTACK_SECRET_KEY),
    });
  });

  app.post('/api/auth/local-signin', (req, res) => {
    if (hasSupabaseServerCredentials()) {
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
            window.opener.postMessage(payload, '*');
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

  app.use('/api', requireAuth);

  app.get('/api/auth/me', asyncRoute(async (req, res) => {
    res.json(req.authUser);
  }));

  app.post('/api/auth/become-owner', requireRole('booker', 'owner'), asyncRoute(async (req, res) => {
    const user = await activateOwnerRole(req.authUser!.id);
    res.json(user);
  }));

  // Bootstrap all dynamic data
  app.get('/api/bootstrap', asyncRoute(async (_req, res) => {
    const db = await loadDatabase();
    const scopedDb = scopeDatabaseForUser(db, _req.authUser!);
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
      eventTypes: Array.isArray(body.eventTypes) ? body.eventTypes : ['Conference', 'Wedding & Gala'],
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
      // Double-booking guard: cannot free a date that has a confirmed booking
      const lockedDates = new Set(
        db.bookings
          .filter(
            (b) =>
              b.venueId === venue.id &&
              ['payment_pending', 'payment_uploaded', 'confirmed'].includes(b.status),
          )
          .map((b) => b.eventDate),
      );
      const nextSet = new Set<string>(req.body.bookedDates);
      for (const locked of lockedDates) {
        nextSet.add(locked);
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

  // Booker creates a booking with Proof of Payment (Double-booking check)
  app.post('/api/bookings', requireRole('booker'), asyncRoute(async (req, res) => {
    const db = await loadDatabase();
    const body = req.body;
    const venue = db.venues.find((v) => v.id === body.venueId);
    if (!venue) {
      res.status(404).json({ error: 'Selected venue not found.' });
      return;
    }
    if (!body.eventDate || !body.paymentReference || !body.proofImage) {
      res.status(400).json({ error: 'Event date, payment reference, and proof of payment image are required.' });
      return;
    }

    // Double-booking protection
    if (venue.bookedDates.includes(body.eventDate)) {
      res.status(409).json({ error: 'This date is already booked or locked on the venue calendar.' });
      return;
    }
    const existingPending = db.bookings.some(
      (b) =>
        b.venueId === venue.id &&
        b.eventDate === body.eventDate &&
        (b.status === 'payment_uploaded' || b.status === 'confirmed'),
    );
    if (existingPending) {
      res.status(409).json({
        error: 'Another booker has already uploaded payment proof for this date and is awaiting confirmation.',
      });
      return;
    }

    const proofPath = await uploadBookingProof(req.authUser!.id, String(body.proofImage));
    const newBooking: Booking = {
      id: `bkg-${Date.now()}`,
      venueId: venue.id,
      venueName: venue.name,
      venueCity: venue.city,
      ownerId: venue.ownerId,
      bookerId: req.authUser!.id,
      bookerUserId: req.authUser!.id,
      bookerName: req.authUser!.fullName || req.authUser!.email,
      bookerContact: req.authUser!.phone,
      eventDate: String(body.eventDate),
      eventType: String(body.eventType || 'Conference'),
      guestCount: Number(body.guestCount || 100),
      amount: venue.bookingCharge,
      currency: venue.currency,
      paymentMethod: body.paymentMethod || 'mtn_momo',
      paymentReference: String(body.paymentReference).trim(),
      proofImage: proofPath,
      proofFileName: String(body.proofFileName || 'payment-proof.png'),
      status: 'payment_uploaded',
      createdAt: new Date().toISOString(),
    };

    db.bookings.unshift(newBooking);
    db.notifications.unshift({
      id: `notif-${Date.now()}`,
      targetRole: 'owner',
      title: 'Payment proof awaiting confirmation',
      message: `${newBooking.bookerName} uploaded proof (${newBooking.paymentReference}) for ${venue.name} on ${newBooking.eventDate}.`,
      channel: 'SMS',
      read: false,
      createdAt: new Date().toISOString(),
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
    const owner = await getAuthenticatedUserProfile(String(venue.ownerUserId || venue.ownerId));
    dispatchNotification({
      email: owner.email,
      phone: owner.phone,
      subject: 'New payment proof awaiting confirmation',
      message: `${newBooking.bookerName} uploaded proof (${newBooking.paymentReference}) for ${venue.name} on ${newBooking.eventDate}.`,
      idempotencyKey: `booking-proof-${newBooking.id}`,
    });
    res.status(201).json(newBooking);
  }));

  // Owner confirms payment receipt -> locks date on venue calendar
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

    booking.status = 'confirmed';
    if (!venue.bookedDates.includes(booking.eventDate)) {
      venue.bookedDates.push(booking.eventDate);
      venue.bookedDates.sort();
    }

    db.notifications.unshift({
      id: `notif-${Date.now()}`,
      targetRole: 'booker',
      title: 'Booking confirmed & date locked',
      message: `${venue.name} confirmed receipt of payment (${booking.paymentReference}) for ${booking.eventDate}.`,
      channel: 'Email',
      read: false,
      createdAt: new Date().toISOString(),
    });

    await saveDatabase(db);
    const [booker, owner] = await Promise.all([
      getAuthenticatedUserProfile(String(booking.bookerUserId || booking.bookerId)),
      getAuthenticatedUserProfile(String(booking.ownerUserId || booking.ownerId)),
    ]);
    const confirmationMessage = `${venue.name} confirmed receipt of payment (${booking.paymentReference}) for ${booking.eventDate}.`;
    dispatchNotification({
      email: booker.email,
      phone: booker.phone,
      subject: 'Your Venuza booking is confirmed',
      message: confirmationMessage,
      idempotencyKey: `booking-confirmed-${booking.id}-booker`,
    });
    dispatchNotification({
      email: owner.email,
      phone: owner.phone,
      subject: 'Booking payment confirmed',
      message: confirmationMessage,
      idempotencyKey: `booking-confirmed-${booking.id}-owner`,
    });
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

    db.notifications.unshift({
      id: `notif-${Date.now()}`,
      targetRole: 'owner',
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
    const owner = await getAuthenticatedUserProfile(String(venue.ownerUserId || venue.ownerId));
    const subject =
      decision === 'approved'
        ? 'Your Venuza venue listing was approved'
        : decision === 'changes_requested'
          ? 'Changes requested for your Venuza listing'
          : 'Your Venuza venue listing was rejected';
    dispatchNotification({
      email: owner.email,
      phone: owner.phone,
      subject,
      message: `${venue.name}: ${note || `Decision recorded as ${decision.replace('_', ' ')}.`}`,
      idempotencyKey: `venue-review-${venue.id}-${decision}`,
    });
    res.json(venue);
  }));

  // Admin resolves a payment dispute
  app.post('/api/admin/disputes/:id/resolve', requireRole('admin'), asyncRoute(async (req, res) => {
    const db = await loadDatabase();
    const booking = db.bookings.find((b) => b.id === req.params.id);
    if (!booking) {
      res.status(404).json({ error: 'Booking not found.' });
      return;
    }
    const resolution = req.body.resolution as 'confirmed' | 'rejected';
    const note = String(req.body.note || '').trim();
    const venue = db.venues.find((v) => v.id === booking.venueId);

    booking.status = resolution;
    booking.resolutionNote = note || `Resolved by Admin as ${resolution}.`;

    if (resolution === 'confirmed' && venue && !venue.bookedDates.includes(booking.eventDate)) {
      venue.bookedDates.push(booking.eventDate);
      venue.bookedDates.sort();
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

  // Verified Booker submits a review (only permitted if a confirmed booking exists)
  app.post('/api/reviews', requireRole('booker'), asyncRoute(async (req, res) => {
    const db = await loadDatabase();
    const { venueId, bookingId, bookerName, rating, comment } = req.body;
    const booking = db.bookings.find((b) => b.id === bookingId && b.venueId === venueId && b.status === 'confirmed');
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
    const db = await loadDatabase();
    const ownerId = req.authUser!.id;
    const plan = req.body.plan as SubscriptionPlan;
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
    const role = req.body.role;
    db.notifications.forEach((n) => {
      if (n.recipientUserId === req.authUser!.id && (!role || n.targetRole === role || n.targetRole === 'all')) {
        n.read = true;
      }
    });
    await saveDatabase(db);
    res.json({ ok: true });
  }));

  app.post('/api/payments/initialize', requireRole('booker'), asyncRoute(async (req, res) => {
    const body = req.body;
    if (!body?.venueId || !body?.eventDate) {
      res.status(400).json({ error: 'Venue and event date are required.' });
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
      const eventDate = String(body.eventDate);
      if (venue.bookedDates.includes(eventDate)) {
        res.status(409).json({ error: 'This date is already booked or locked on the venue calendar.' });
        return;
      }
      const pendingConflict = db.bookings.some(
        (b) =>
          b.venueId === venue.id &&
          b.eventDate === eventDate &&
          ['payment_pending', 'payment_uploaded', 'confirmed'].includes(b.status),
      );
      if (pendingConflict) {
        res.status(409).json({ error: 'This date already has an active booking or pending payment.' });
        return;
      }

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
        eventType: String(body.eventType || 'Conferences'),
        guestCount: Math.max(1, Number(body.guestCount || 100)),
        amount: venue.bookingCharge,
        currency: venue.currency,
        paymentMethod: 'paystack',
        paymentReference: reference,
        proofImage: '',
        proofFileName: '',
        status: 'confirmed',
        createdAt: new Date().toISOString(),
      };

      venue.bookedDates.push(eventDate);
      venue.bookedDates.sort();
      db.bookings.unshift(newBooking);
      db.notifications.unshift({
        id: `notif-${Date.now()}`,
        targetRole: 'booker',
        recipientUserId: req.authUser!.id,
        title: 'Booking confirmed & date locked',
        message: `${venue.name} reserved for ${eventDate} (Ref: ${reference}).`,
        channel: 'In-App',
        read: false,
        createdAt: new Date().toISOString(),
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

    const reservation = await reservePaystackBooking(
      {
        id: bookingId,
        venueId: String(body.venueId),
        bookerId: req.authUser!.id,
        bookerName: req.authUser!.fullName || req.authUser!.email,
        bookerContact: req.authUser!.phone,
        eventDate: String(body.eventDate),
        eventType: String(body.eventType || 'Conference'),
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

  app.use((err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    console.error('Venuza request failed:', err);
    const isUniqueConflict =
      typeof err === 'object' &&
      err !== null &&
      'code' in err &&
      err.code === '23505';
    res
      .status(isUniqueConflict ? 409 : 500)
      .json({
        error: isUniqueConflict
          ? 'A record with the same unique key already exists.'
          : 'Request failed while accessing Venuza data.',
      });
  });

  return app;
}

async function startServer() {
  const PORT = Number(process.env.PORT) || 3000;
  const app = createApiApp();

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Venuza server running on http://0.0.0.0:${PORT}`);
  });
}

if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  startServer().catch((err) => {
    console.error('Failed to start Venuza server:', err);
    process.exit(1);
  });
}
