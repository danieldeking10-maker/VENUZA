import React, { lazy, Suspense, useCallback, useEffect, useMemo, useState } from 'react';
import {
  Bell,
  Building2,
  Calendar,
  Compass,
  CreditCard,
  FileCheck,
  Layers,
  LogOut,
  PlusCircle,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  UserCircle2,
  X,
} from 'lucide-react';
import type {
  AuthUser,
  CurrencyCode,
  OwnerAccountStanding,
  PaymentMethod,
  RefundStatus,
  SubscriptionPlan,
  UserRole,
  VenueImages,
  VenuzaDatabase,
} from './types/venuza';
import type { ReportProblemPayload } from './components/ProtectionModals';
import demoDatabase from '../data/venuza-db.json';
import {
  apiFetch,
  extractApiError,
  getStoredLocalToken,
  parseJsonSafe,
  setStoredLocalToken,
} from './utils/api';
import { ensureSupabaseClient, getSupabaseClient } from './lib/supabase';
import { BookerView } from './components/BookerView';
import { OwnerView, type OwnerSubTab } from './components/OwnerView';
import { AdminView, type AdminSubTab } from './components/AdminView';
import { TermsModal, TermsPage } from './components/TermsAndConditions';
import { SplashScreen } from './components/SplashScreen';

const DEMO_READ_ONLY_MESSAGE = 'This demo preview is read-only. Sign in to make changes.';
const Welcome3DExperience = lazy(async () => {
  const module = await import('./components/Welcome3DExperience');
  return { default: module.Welcome3DExperience };
});

export default function App() {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [showSplash, setShowSplash] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    const params = new URLSearchParams(window.location.search);
    const hash = window.location.hash;
    let oauthPending = false;
    try {
      oauthPending = window.sessionStorage.getItem('venuza-google-oauth-pending') === 'true';
    } catch {
      oauthPending = false;
    }
    return !(
      oauthPending ||
      window.location.pathname === '/terms' ||
      params.has('oauth') ||
      params.has('code') ||
      params.has('error') ||
      params.has('payment') ||
      params.has('reference') ||
      params.has('google_token') ||
      params.get('auth') === 'failed' ||
      hash.includes('google_token=') ||
      hash.includes('access_token=') ||
      hash.includes('error=')
    );
  });
  const [mountWelcomeScene, setMountWelcomeScene] = useState<boolean>(() => !showSplash);
  const [showWelcome3D, setShowWelcome3D] = useState<boolean>(true);
  const [db, setDb] = useState<VenuzaDatabase | null>(null);
  const [loadingDb, setLoadingDb] = useState<boolean>(true);
  const [loadingAuth, setLoadingAuth] = useState<boolean>(true);
  const [apiError, setApiError] = useState<string>('');
  const [actionFeedback, setActionFeedback] = useState<{
    type: 'success' | 'warning' | 'error';
    text: string;
  } | null>(null);
  const [demoActionMessage, setDemoActionMessage] = useState<string>('');
  const [termsModal, setTermsModal] = useState<{ open: boolean; onAccept?: () => void }>({
    open: false,
  });
  const openTermsModal = useCallback((onAccept?: () => void) => {
    setTermsModal({ open: true, onAccept });
  }, []);
  const closeTermsModal = useCallback(() => {
    setTermsModal({ open: false });
  }, []);
  const [isTermsRoute, setIsTermsRoute] = useState<boolean>(() =>
    typeof window !== 'undefined' && window.location.pathname === '/terms',
  );
  const [isNotFoundRoute, setIsNotFoundRoute] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    const p = window.location.pathname;
    return p !== '/' && p !== '/index.html' && p !== '/terms';
  });

  const blockDemoMutation = () => {
    if (!user?.isDemo) return false;
    setDemoActionMessage(DEMO_READ_ONLY_MESSAGE);
    return true;
  };

  // Role sub-navigation states
  const [bookerTab, setBookerTab] = useState<'explore' | 'bookings'>('explore');
  const [ownerTab, setOwnerTab] = useState<OwnerSubTab>('centres');
  const [adminTab, setAdminTab] = useState<AdminSubTab>('approvals');
  const [notifOpen, setNotifOpen] = useState<boolean>(false);

  const fetchDatabase = useCallback(async () => {
    if (user?.isDemo) {
      setDb(demoDatabase as VenuzaDatabase);
      setApiError('');
      setLoadingDb(false);
      return;
    }

    try {
      const res = await apiFetch('/api/bootstrap');
      if (!res.ok) {
        const errPayload = await parseJsonSafe(res);
        throw new Error(extractApiError(res, errPayload, 'Failed to load Venuza database.'));
      }
      const data = await parseJsonSafe<VenuzaDatabase>(res);
      if (!data) throw new Error('Received an invalid response from the Venuza server.');
      setDb(data);
      setApiError('');
    } catch (err) {
      setApiError(err instanceof Error ? err.message : 'Unable to reach Venuza backend.');
    } finally {
      setLoadingDb(false);
    }
  }, [user]);

  const userRef = React.useRef<AuthUser | null>(null);
  useEffect(() => {
    userRef.current = user;
  }, [user]);

  const inFlightHydrationRef = React.useRef<{
    token: string;
    promise: Promise<AuthUser>;
  } | null>(null);

  const hydrateFromAccessToken = useCallback(
    async (accessToken: string, promoteOwner = false): Promise<AuthUser> => {
      if (inFlightHydrationRef.current?.token === accessToken) {
        return inFlightHydrationRef.current.promise;
      }

      const promise = (async (): Promise<AuthUser> => {
        let response = await fetch('/api/auth/me', {
          headers: { Authorization: `Bearer ${accessToken}` },
        });
        const rawText = await response.text();
        let profile: Record<string, unknown> = {};
        try {
          profile = rawText ? (JSON.parse(rawText) as Record<string, unknown>) : {};
        } catch {
          profile = {};
        }
        if (!response.ok) {
          const err = new Error(
            typeof profile.error === 'string'
              ? profile.error
              : `Could not restore your sign-in session (HTTP ${response.status}).`,
          );
          Object.assign(err, { status: response.status });
          throw err;
        }

        if (promoteOwner) {
          response = await fetch('/api/auth/become-owner', {
            method: 'POST',
            headers: { Authorization: `Bearer ${accessToken}` },
          });
          const ownerText = await response.text();
          let ownerProfile: Record<string, unknown> = {};
          try {
            ownerProfile = ownerText ? (JSON.parse(ownerText) as Record<string, unknown>) : {};
          } catch {
            ownerProfile = {};
          }
          if (!response.ok) {
            const err = new Error(
              typeof ownerProfile.error === 'string'
                ? ownerProfile.error
                : `Could not activate the owner workspace (HTTP ${response.status}).`,
            );
            Object.assign(err, { status: response.status });
            throw err;
          }
          profile = ownerProfile;
        }

        const email = typeof profile.email === 'string' ? profile.email : '';
        const name = (typeof profile.fullName === 'string' && profile.fullName) || email || 'Venuza Member';
        const role = (profile.role as UserRole) || 'booker';
        const roles =
          Array.isArray(profile.roles) && profile.roles.length > 0
            ? (profile.roles as UserRole[])
            : [role];
        return {
          id: String(profile.id || ''),
          name,
          identifier: email,
          role,
          roles,
          avatarInitials:
            name
              .split(' ')
              .filter(Boolean)
              .slice(0, 2)
              .map((part: string) => part[0].toUpperCase())
              .join('') || 'VZ',
          phone: typeof profile.phone === 'string' ? profile.phone : '',
        };
      })();

      inFlightHydrationRef.current = { token: accessToken, promise };
      try {
        return await promise;
      } finally {
        if (inFlightHydrationRef.current?.token === accessToken) {
          inFlightHydrationRef.current = null;
        }
      }
    },
    [],
  );

  useEffect(() => {
    if (showWelcome3D && !mountWelcomeScene) {
      setMountWelcomeScene(true);
    }
  }, [showWelcome3D, mountWelcomeScene]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const url = new URL(window.location.href);
    const paymentState = url.searchParams.get('payment');
    if (!paymentState) return;

    if (paymentState === 'success') {
      setActionFeedback({
        type: 'success',
        text: 'Payment confirmed! Your venue booking and event date are now locked.',
      });
      setBookerTab('bookings');
    } else if (paymentState === 'refund-pending') {
      setActionFeedback({
        type: 'warning',
        text: 'Your late payment was flagged for refund review because the venue date had already been released.',
      });
      setBookerTab('bookings');
    } else {
      setActionFeedback({
        type: 'error',
        text: 'Payment was not completed. Please review your booking details and try again.',
      });
    }

    url.searchParams.delete('payment');
    url.searchParams.delete('trxref');
    url.searchParams.delete('reference');
    const cleanSearch = url.searchParams.toString();
    window.history.replaceState(
      {},
      '',
      `${url.pathname}${cleanSearch ? `?${cleanSearch}` : ''}${url.hash}`,
    );
  }, []);

  useEffect(() => {
    let active = true;
    let unsubscribe: (() => void) | null = null;

    const clearOAuthSessionFlags = () => {
      try {
        window.sessionStorage.removeItem('venuza-google-oauth-pending');
        window.sessionStorage.removeItem('venuza-google-owner-signup');
      } catch {
        // Ignore storage errors
      }
    };

    const restoreLocalSession = async () => {
      const localToken = getStoredLocalToken();
      if (!localToken) return false;
      try {
        const restored = await hydrateFromAccessToken(localToken, false);
        if (active) {
          setUser(restored);
          setShowWelcome3D(false);
        }
        return true;
      } catch {
        setStoredLocalToken(null);
        return false;
      }
    };

    void (async () => {
      const currentUrl = new URL(window.location.href);
      const searchParams = currentUrl.searchParams;
      const hashParams = new URLSearchParams(currentUrl.hash.replace(/^#/, ''));
      const directGoogleToken = hashParams.get('google_token') || searchParams.get('google_token');
      if (directGoogleToken) {
        setStoredLocalToken(directGoogleToken);
        hashParams.delete('google_token');
        searchParams.delete('google_token');
        const remainingHash = hashParams.toString();
        const remainingSearch = searchParams.toString();
        window.history.replaceState(
          {},
          '',
          `${currentUrl.pathname}${remainingSearch ? `?${remainingSearch}` : ''}${remainingHash ? `#${remainingHash}` : ''}`,
        );
        clearOAuthSessionFlags();
        await restoreLocalSession();
        if (active) setLoadingAuth(false);
        return;
      }

      if (searchParams.get('auth') === 'failed') {
        searchParams.delete('auth');
        const remainingSearch = searchParams.toString();
        window.history.replaceState(
          {},
          '',
          `${currentUrl.pathname}${remainingSearch ? `?${remainingSearch}` : ''}${currentUrl.hash}`,
        );
        clearOAuthSessionFlags();
        if (active) {
          setApiError('Google sign-in could not be completed. Please try again.');
          setLoadingAuth(false);
        }
        return;
      }

      const urlOAuthError =
        searchParams.get('error_description') ||
        hashParams.get('error_description') ||
        searchParams.get('error') ||
        hashParams.get('error');

      if (urlOAuthError) {
        searchParams.delete('error');
        searchParams.delete('error_description');
        searchParams.delete('error_code');
        searchParams.delete('oauth');
        const cleanedHashParams = new URLSearchParams(hashParams);
        cleanedHashParams.delete('error');
        cleanedHashParams.delete('error_description');
        cleanedHashParams.delete('error_code');
        const remainingHash = cleanedHashParams.toString();
        const remainingSearch = searchParams.toString();
        window.history.replaceState(
          {},
          '',
          `${currentUrl.pathname}${remainingSearch ? `?${remainingSearch}` : ''}${remainingHash ? `#${remainingHash}` : ''}`,
        );
        clearOAuthSessionFlags();
        if (active) {
          setApiError(urlOAuthError);
          setLoadingAuth(false);
        }
        return;
      }

      const client = await ensureSupabaseClient();
      if (!active) return;

      if (!client) {
        clearOAuthSessionFlags();
        await restoreLocalSession();
        if (active) setLoadingAuth(false);
        return;
      }

      const { data: authListener } = client.auth.onAuthStateChange((event, session) => {
        if (!active) return;
        if (event === 'SIGNED_OUT') {
          setUser(null);
          setDb(null);
          setShowWelcome3D(true);
          setLoadingDb(false);
          return;
        }
        if ((event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED') && session?.access_token && !userRef.current) {
          let startOwner = false;
          try {
            startOwner = window.sessionStorage.getItem('venuza-google-owner-signup') === 'true';
          } catch {
            startOwner = false;
          }
          void hydrateFromAccessToken(session.access_token, startOwner)
            .then((hydrated) => {
              if (!active) return;
              clearOAuthSessionFlags();
              setApiError('');
              setUser(hydrated);
              setShowWelcome3D(false);
            })
            .catch((err) => {
              if (!active) return;
              setApiError(
                err instanceof Error ? err.message : 'Could not load your Venuza profile.',
              );
            });
        }
      });
      unsubscribe = () => authListener.subscription.unsubscribe();

      let startOwnerWorkspace = false;
      try {
        startOwnerWorkspace =
          window.sessionStorage.getItem('venuza-google-owner-signup') === 'true';
      } catch {
        startOwnerWorkspace = false;
      }

      try {
        const { data, error } = await client.auth.getSession();
        if (error) throw error;
        if (data.session?.access_token) {
          const hydrated = await hydrateFromAccessToken(
            data.session.access_token,
            startOwnerWorkspace,
          );
          if (active) {
            setApiError('');
            setUser(hydrated);
            setShowWelcome3D(false);
          }
        } else {
          await restoreLocalSession();
        }
      } catch (error) {
        if (active) {
          setApiError(
            error instanceof Error ? error.message : 'Could not restore your sign-in session.',
          );
          const status =
            typeof error === 'object' && error !== null && 'status' in error
              ? Number((error as { status?: unknown }).status)
              : undefined;
          if (status === 401) {
            await client.auth.signOut();
          }
        }
      } finally {
        const postAuthUrl = new URL(window.location.href);
        if (
          postAuthUrl.searchParams.has('oauth') ||
          postAuthUrl.searchParams.has('code') ||
          postAuthUrl.hash.includes('access_token=')
        ) {
          postAuthUrl.searchParams.delete('oauth');
          postAuthUrl.searchParams.delete('code');
          const cleanHash = postAuthUrl.hash.includes('access_token=') ? '' : postAuthUrl.hash;
          const cleanSearch = postAuthUrl.searchParams.toString();
          window.history.replaceState(
            {},
            '',
            `${postAuthUrl.pathname}${cleanSearch ? `?${cleanSearch}` : ''}${cleanHash}`,
          );
        }
        clearOAuthSessionFlags();
        if (active) setLoadingAuth(false);
      }
    })();

    return () => {
      active = false;
      unsubscribe?.();
    };
  }, [hydrateFromAccessToken]);

  useEffect(() => {
    if (user) {
      fetchDatabase();
    } else if (!loadingAuth) {
      setLoadingDb(false);
    }
  }, [user, loadingAuth, fetchDatabase]);

  const handleEnterWorkspace = (enteredUser: AuthUser) => {
    setUser(enteredUser);
    setShowWelcome3D(false);
    window.scrollTo({ top: 0 });
  };

  const handleEnterDemo = (role: UserRole) => {
    setApiError('');
    setDemoActionMessage('');
    if (role === 'owner') setOwnerTab('centres');
    handleEnterWorkspace({
      id: 'owner-demo',
      name: 'Venuza Demo',
      identifier: 'demo@venuza.example',
      role,
      roles: ['booker', 'owner', 'admin'],
      avatarInitials: 'VD',
      isDemo: true,
    });
  };

  const switchRole = (role: UserRole) => {
    if (!user?.roles?.includes(role)) return;
    setUser((prev) => (prev ? { ...prev, role } : null));
    setNotifOpen(false);
  };

  const handleBecomeOwner = async () => {
    setActionFeedback(null);
    try {
      const res = await apiFetch('/api/auth/become-owner', { method: 'POST' });
      const data = await parseJsonSafe<{ role?: UserRole; roles?: UserRole[]; error?: string }>(res);
      if (!res.ok || !data?.role || !data?.roles) {
        throw new Error(extractApiError(res, data, 'Could not activate the owner workspace.'));
      }
      setUser((prev) => (prev ? { ...prev, role: data.role!, roles: data.roles! } : prev));
      setOwnerTab('register');
    } catch (error) {
      setActionFeedback({
        type: 'error',
        text: error instanceof Error ? error.message : 'Could not activate the owner workspace.',
      });
    }
  };

  const handleSignOut = async () => {
    setStoredLocalToken(null);
    const client = getSupabaseClient();
    if (client && !user?.isDemo) {
      const { error } = await client.auth.signOut();
      if (error) {
        setActionFeedback({ type: 'error', text: error.message });
      }
    }
    setUser(null);
    setDb(null);
    setActionFeedback(null);
    setNotifOpen(false);
    setShowWelcome3D(true);
    setLoadingDb(false);
  };
  // ============================================================================
  // DATABASE MUTATION HANDLERS
  // ============================================================================
  const handleCreateBooking = async (payload: {
    venueId: string;
    bookerContact: string;
    eventDate: string;
    eventStartTime: string;
    eventEndTime: string;
    eventType: string;
    guestCount: number;
    agreementAccepted: boolean;
  }) => {
    if (blockDemoMutation()) {
      return { ok: false, error: DEMO_READ_ONLY_MESSAGE };
    }
    try {
      const res = await apiFetch('/api/payments/initialize', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await parseJsonSafe<{
        authorizationUrl?: string;
        localConfirmed?: boolean;
        error?: string;
      }>(res);
      if (!res.ok) return { ok: false, error: extractApiError(res, data, 'Booking failed.') };
      if (data?.authorizationUrl) {
        window.location.assign(data.authorizationUrl);
        return { ok: true };
      }
      if (data?.localConfirmed) {
        await fetchDatabase();
        return { ok: true, localConfirmed: true };
      }
      return { ok: false, error: 'Payment initialization did not return a checkout URL.' };
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : 'Booking failed.' };
    }
  };

  const handleCreateManualBooking = async (payload: {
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
  }) => {
    if (blockDemoMutation()) return { ok: false, error: DEMO_READ_ONLY_MESSAGE };
    try {
      const res = await apiFetch('/api/bookings', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await parseJsonSafe(res);
      if (!res.ok) return { ok: false, error: extractApiError(res, data, 'Could not submit payment proof.') };
      await fetchDatabase();
      return { ok: true };
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : 'Could not submit payment proof.' };
    }
  };

  const handleCheckInBooking = async (bookingId: string, code: string) => {
    if (blockDemoMutation()) return { ok: false, error: DEMO_READ_ONLY_MESSAGE };
    try {
      const res = await apiFetch(`/api/bookings/${bookingId}/checkin`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code }),
      });
      const data = await parseJsonSafe(res);
      if (!res.ok) return { ok: false, error: extractApiError(res, data, 'Check-in verification failed.') };
      await fetchDatabase();
      return { ok: true };
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : 'Check-in verification failed.' };
    }
  };

  const handleConfirmCompletion = async (
    bookingId: string,
    confirmedCleanly: boolean,
    notes: string,
  ) => {
    if (blockDemoMutation()) return { ok: false, error: DEMO_READ_ONLY_MESSAGE };
    try {
      const res = await apiFetch(`/api/bookings/${bookingId}/completion`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          role: user?.role === 'owner' ? 'owner' : 'booker',
          confirmedCleanly,
          notes,
        }),
      });
      const data = await parseJsonSafe(res);
      if (!res.ok) return { ok: false, error: extractApiError(res, data, 'Could not record event completion.') };
      await fetchDatabase();
      return { ok: true };
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : 'Could not record event completion.' };
    }
  };

  const handleAmendBooking = async (payload: {
    bookingId: string;
    action: 'reschedule' | 'cancel';
    reason: string;
    eventDate?: string;
    eventStartTime?: string;
    eventEndTime?: string;
  }) => {
    if (blockDemoMutation()) return { ok: false, error: DEMO_READ_ONLY_MESSAGE };
    try {
      const res = await apiFetch(`/api/bookings/${payload.bookingId}/amend`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await parseJsonSafe(res);
      if (!res.ok) return { ok: false, error: extractApiError(res, data, 'Could not amend booking.') };
      await fetchDatabase();
      return { ok: true };
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : 'Could not amend booking.' };
    }
  };

  const handleReportIncident = async (payload: ReportProblemPayload) => {
    if (blockDemoMutation()) return { ok: false, error: DEMO_READ_ONLY_MESSAGE };
    try {
      const res = await apiFetch('/api/incidents', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await parseJsonSafe<{ alternatives?: unknown[]; error?: string }>(res);
      if (!res.ok) return { ok: false, error: extractApiError(res, data, 'Could not report incident.') };
      await fetchDatabase();
      return { ok: true, alternativesCount: Array.isArray(data?.alternatives) ? data.alternatives.length : 0 };
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : 'Could not report incident.' };
    }
  };

  const handleRespondIncident = async (payload: {
    incidentId: string;
    responseText: string;
    evidenceImages?: Array<{ fileName: string; imageUrl: string; caption: string }>;
  }) => {
    if (blockDemoMutation()) return { ok: false, error: DEMO_READ_ONLY_MESSAGE };
    try {
      const res = await apiFetch(`/api/incidents/${payload.incidentId}/respond`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          responseText: payload.responseText,
          evidenceImages: payload.evidenceImages,
        }),
      });
      const data = await parseJsonSafe(res);
      if (!res.ok) return { ok: false, error: extractApiError(res, data, 'Could not submit response.') };
      await fetchDatabase();
      return { ok: true };
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : 'Could not submit response.' };
    }
  };

  const handleDecideIncident = async (payload: {
    incidentId: string;
    outcome: 'owner_liable' | 'genuine_emergency' | 'reject_complaint';
    notes: string;
    approvedReplacementCost?: number;
    agreedCompensationFee?: number;
    replacementVenueId?: string;
    keepOwnerRestricted?: boolean;
    strikePoints?: number;
  }) => {
    if (blockDemoMutation()) return { ok: false, error: DEMO_READ_ONLY_MESSAGE };
    try {
      const res = await apiFetch(`/api/admin/incidents/${payload.incidentId}/decide`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await parseJsonSafe(res);
      if (!res.ok) return { ok: false, error: extractApiError(res, data, 'Could not adjudicate incident.') };
      await fetchDatabase();
      return { ok: true };
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : 'Could not adjudicate incident.' };
    }
  };

  const handleUpdateRefundStatus = async (
    refundId: string,
    status: RefundStatus,
    note?: string,
  ) => {
    if (blockDemoMutation()) return { ok: false, error: DEMO_READ_ONLY_MESSAGE };
    try {
      const res = await apiFetch(`/api/refunds/${refundId}/status`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status, note }),
      });
      const data = await parseJsonSafe(res);
      if (!res.ok) return { ok: false, error: extractApiError(res, data, 'Could not update refund status.') };
      await fetchDatabase();
      return { ok: true };
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : 'Could not update refund status.' };
    }
  };

  const handleUpdateOwnerRestriction = async (
    ownerId: string,
    standing: OwnerAccountStanding,
    reason: string,
  ) => {
    if (blockDemoMutation()) return { ok: false, error: DEMO_READ_ONLY_MESSAGE };
    try {
      const res = await apiFetch(`/api/admin/owners/${ownerId}/restriction`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ standing, reason }),
      });
      const data = await parseJsonSafe(res);
      if (!res.ok) return { ok: false, error: extractApiError(res, data, 'Could not update owner standing.') };
      await fetchDatabase();
      return { ok: true };
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : 'Could not update owner standing.' };
    }
  };

  const handleSubmitReview = async (payload: {
    venueId: string;
    bookingId: string;
    bookerName: string;
    rating: number;
    comment: string;
  }) => {
    if (blockDemoMutation()) {
      return { ok: false, error: DEMO_READ_ONLY_MESSAGE };
    }
    try {
      const res = await apiFetch('/api/reviews', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await parseJsonSafe(res);
      if (!res.ok) return { ok: false, error: extractApiError(res, data, 'Could not submit review.') };
      await fetchDatabase();
      return { ok: true };
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : 'Could not submit review.' };
    }
  };

  const handleCreateVenue = async (payload: Record<string, unknown>) => {
    if (blockDemoMutation()) {
      return { ok: false, error: DEMO_READ_ONLY_MESSAGE };
    }
    try {
      const res = await apiFetch('/api/venues', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await parseJsonSafe(res);
      if (!res.ok || !data) {
        return { ok: false, error: extractApiError(res, data, 'Venue registration failed.') };
      }
      await fetchDatabase();
      return { ok: true, venue: data as unknown as VenuzaDatabase['venues'][number] };
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : 'Venue registration failed.' };
    }
  };

  const handleUpdateVenue = async (
    venueId: string,
    payload: {
      bookingCharge?: number;
      currency?: CurrencyCode;
      bookedDates?: string[];
      images?: VenueImages;
    },
  ) => {
    if (blockDemoMutation()) {
      return { ok: false, error: DEMO_READ_ONLY_MESSAGE };
    }
    try {
      const res = await apiFetch(`/api/venues/${venueId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const data = await parseJsonSafe(res);
      if (!res.ok) return { ok: false, error: extractApiError(res, data, 'Update failed.') };
      await fetchDatabase();
      return { ok: true };
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : 'Update failed.' };
    }
  };

  const handleConfirmBooking = async (bookingId: string) => {
    if (blockDemoMutation()) {
      return { ok: false, error: DEMO_READ_ONLY_MESSAGE };
    }
    try {
      const res = await apiFetch(`/api/bookings/${bookingId}/confirm`, { method: 'POST' });
      const data = await parseJsonSafe(res);
      if (!res.ok) return { ok: false, error: extractApiError(res, data, 'Confirmation failed.') };
      await fetchDatabase();
      return { ok: true };
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : 'Confirmation failed.' };
    }
  };

  const handleDisputeBooking = async (bookingId: string, reason: string) => {
    if (blockDemoMutation()) {
      return { ok: false, error: DEMO_READ_ONLY_MESSAGE };
    }
    try {
      const res = await apiFetch(`/api/bookings/${bookingId}/dispute`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reason }),
      });
      const data = await parseJsonSafe(res);
      if (!res.ok) return { ok: false, error: extractApiError(res, data, 'Dispute failed.') };
      await fetchDatabase();
      return { ok: true };
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : 'Dispute failed.' };
    }
  };

  const handleReviewVenue = async (
    venueId: string,
    decision: 'approved' | 'changes_requested' | 'rejected',
    note: string,
  ) => {
    if (blockDemoMutation()) return { ok: false, error: DEMO_READ_ONLY_MESSAGE };
    try {
      const res = await apiFetch(`/api/admin/venues/${venueId}/review`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ decision, note }),
      });
      const data = await parseJsonSafe(res);
      if (!res.ok) return { ok: false, error: extractApiError(res, data, 'Could not review venue.') };
      await fetchDatabase();
      return { ok: true };
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : 'Could not review venue.' };
    }
  };

  const handleResolveDispute = async (
    bookingId: string,
    resolution: 'confirmed' | 'rejected',
    note: string,
  ) => {
    if (blockDemoMutation()) return { ok: false, error: DEMO_READ_ONLY_MESSAGE };
    try {
      const res = await apiFetch(`/api/admin/disputes/${bookingId}/resolve`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ resolution, note }),
      });
      const data = await parseJsonSafe(res);
      if (!res.ok) return { ok: false, error: extractApiError(res, data, 'Could not resolve dispute.') };
      await fetchDatabase();
      return { ok: true };
    } catch (error) {
      return { ok: false, error: error instanceof Error ? error.message : 'Could not resolve dispute.' };
    }
  };

  const handleUpdateSubscription = async (plan: SubscriptionPlan) => {
    if (blockDemoMutation()) return { ok: false, error: DEMO_READ_ONLY_MESSAGE };
    try {
      const res = await apiFetch('/api/owner/subscription', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ plan }),
      });
      const data = await parseJsonSafe(res);
      if (!res.ok) {
        return { ok: false, error: extractApiError(res, data, 'Could not update subscription plan.') };
      }
      await fetchDatabase();
      return { ok: true };
    } catch (error) {
      return {
        ok: false,
        error: error instanceof Error ? error.message : 'Could not update subscription plan.',
      };
    }
  };

  const markNotificationsRead = async () => {
    if (!user) return;
    if (blockDemoMutation()) return;
    try {
      const res = await apiFetch('/api/notifications/read', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ role: user.role }),
      });
      if (res.ok) await fetchDatabase();
    } catch {
      // Ignore silent read sync error
    }
  };

  const roleNotifications = useMemo(() => {
    if (!db || !user) return [];
    return db.notifications.filter((n) => n.targetRole === user.role || n.targetRole === 'all');
  }, [db, user]);

  const unreadCount = useMemo(
    () => roleNotifications.filter((n) => !n.read).length,
    [roleNotifications],
  );

  if (isTermsRoute) {
    return (
      <TermsPage
        onBack={() => {
          setIsTermsRoute(false);
          window.history.replaceState({}, '', '/');
        }}
      />
    );
  }

  if (isNotFoundRoute) {
    return (
      <main className="min-h-screen bg-[var(--bg)] text-[var(--text)] flex items-center justify-center px-6">
        <div className="max-w-md w-full space-y-5">
          <h1 className="font-display text-4xl font-semibold text-[var(--text)]">
            Page not found
          </h1>
          <p className="text-base text-[var(--text-soft)]">
            The address you opened does not exist in Venuza. Return to the main directory to browse verified event centres or manage bookings.
          </p>
          <button
            type="button"
            onClick={() => {
              setIsNotFoundRoute(false);
              window.history.replaceState({}, '', '/');
            }}
            className="min-h-[44px] rounded-xl bg-[var(--accent)] px-6 text-sm font-semibold text-[var(--accent-ink)] hover:bg-[var(--accent-hover)] transition-colors"
          >
            Back to Venuza
          </button>
        </div>
      </main>
    );
  }

  if (!user && loadingAuth && !showSplash) {
    return (
      <div className="min-h-screen bg-[var(--bg)] flex flex-col items-center justify-center gap-3 text-[var(--text-soft)]">
        <p className="text-sm font-semibold text-[var(--text)]">Restoring your Venuza session</p>
        <p className="text-xs text-[var(--text-muted)]">Checking account verification.</p>
      </div>
    );
  }

  // ============================================================================
  // WELCOME 3D EXPERIENCE
  // ============================================================================
  if (showWelcome3D || !user) {
    return (
      <div className="min-h-screen bg-[#0e1110]">
        {showSplash && (
          <SplashScreen
            onExiting={() => setMountWelcomeScene(true)}
            onComplete={() => {
              setMountWelcomeScene(true);
              setShowSplash(false);
            }}
          />
        )}
        {mountWelcomeScene && (
          <Suspense
            fallback={
              <div
                className="min-h-screen bg-[#0e1110]"
                aria-busy="true"
                aria-label="Loading Venuza experience"
              />
            }
          >
            <Welcome3DExperience
              onEnterWorkspace={handleEnterWorkspace}
              onEnterDemo={handleEnterDemo}
              activeUser={user}
              onReturnToWorkspace={() => setShowWelcome3D(false)}
              initialAuthError={apiError}
              onClearAuthError={() => setApiError('')}
              onOpenTerms={openTermsModal}
            />
          </Suspense>
        )}
        <TermsModal
          open={termsModal.open}
          onClose={closeTermsModal}
          onAccept={termsModal.onAccept}
        />
      </div>
    );
  }

  // ============================================================================
  // ACTIVE WORKSPACE SHELL (DESKTOP + MOBILE TOUCH APP)
  // ============================================================================
  const activeRole = user.role;
  const ownerSubscription = db?.subscriptions.find((s) => s.ownerId === user.id) ||
    db?.subscriptions[0] || {
      ownerId: user.id,
      plan: 'standard_trial' as const,
      trialDaysRemaining: 14,
      status: 'trialing' as const,
      nextBillingDate: '',
    };

  return (
    <div className="min-h-screen bg-[#0e1110] text-white flex flex-col">
      {showSplash && (
        <SplashScreen
          onExiting={() => setMountWelcomeScene(true)}
          onComplete={() => {
            setMountWelcomeScene(true);
            setShowSplash(false);
          }}
        />
      )}
      {/* 3-Zone Top Bar Contract */}
      <header className="sticky top-0 z-30 border-b border-white/10 bg-[#0e1110]/95">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-8 px-4 sm:px-8 h-14 sm:h-16">
          {/* Zone 1: Brand Wordmark */}
          <button
            type="button"
            onClick={() => setShowWelcome3D(true)}
            className="inline-flex items-center gap-2.5 font-display text-lg font-bold tracking-[0.2em] text-white hover:text-[#e2542c] transition-colors whitespace-nowrap shrink-0"
          >
            <img
              src="/venuza-favicon.jpg"
              alt=""
              width={36}
              height={36}
              aria-hidden="true"
              className="h-9 w-9 rounded border border-white/15 object-cover"
            />
            <span>VENUZA</span>
          </button>

          {/* Zone 2: Clean Single-Line Nav Links */}
          <nav aria-label="Primary navigation" className="hidden md:flex items-center gap-7 text-sm font-medium">
            {activeRole === 'booker' && (
              <>
                <button
                  type="button"
                  aria-current={bookerTab === 'explore' ? 'page' : undefined}
                  onClick={() => setBookerTab('explore')}
                  className={`min-h-[44px] transition-colors whitespace-nowrap shrink-0 ${
                    bookerTab === 'explore'
                      ? 'text-[#e2542c] underline underline-offset-8'
                      : 'text-[#c9c4b6] hover:text-white'
                  }`}
                >
                  Explore Centres
                </button>
                <button
                  type="button"
                  aria-current={bookerTab === 'bookings' ? 'page' : undefined}
                  onClick={() => setBookerTab('bookings')}
                  className={`min-h-[44px] transition-colors whitespace-nowrap shrink-0 ${
                    bookerTab === 'bookings'
                      ? 'text-[#e2542c] underline underline-offset-8'
                      : 'text-[#c9c4b6] hover:text-white'
                  }`}
                >
                  My Bookings
                </button>
              </>
            )}

            {activeRole === 'owner' && (
              <>
                <button
                  type="button"
                  aria-current={ownerTab === 'centres' ? 'page' : undefined}
                  onClick={() => setOwnerTab('centres')}
                  className={`min-h-[44px] transition-colors whitespace-nowrap shrink-0 ${
                    ownerTab === 'centres'
                      ? 'text-[#e2542c] underline underline-offset-8'
                      : 'text-[#c9c4b6] hover:text-white'
                  }`}
                >
                  My Centres
                </button>
                <button
                  type="button"
                  aria-current={ownerTab === 'calendar' ? 'page' : undefined}
                  onClick={() => setOwnerTab('calendar')}
                  className={`min-h-[44px] transition-colors whitespace-nowrap shrink-0 ${
                    ownerTab === 'calendar'
                      ? 'text-[#e2542c] underline underline-offset-8'
                      : 'text-[#c9c4b6] hover:text-white'
                  }`}
                >
                  Calendar
                </button>
                <button
                  type="button"
                  aria-current={ownerTab === 'bookings' ? 'page' : undefined}
                  onClick={() => setOwnerTab('bookings')}
                  className={`min-h-[44px] transition-colors whitespace-nowrap shrink-0 ${
                    ownerTab === 'bookings'
                      ? 'text-[#e2542c] underline underline-offset-8'
                      : 'text-[#c9c4b6] hover:text-white'
                  }`}
                >
                  Proofs &amp; Check-In
                </button>
                <button
                  type="button"
                  aria-current={ownerTab === 'incidents' ? 'page' : undefined}
                  onClick={() => setOwnerTab('incidents')}
                  className={`min-h-[44px] transition-colors whitespace-nowrap shrink-0 ${
                    ownerTab === 'incidents'
                      ? 'text-[var(--text)] underline decoration-[var(--accent)] decoration-2 underline-offset-8'
                      : 'text-[var(--text-soft)] hover:text-[var(--text)]'
                  }`}
                >
                  Protection
                </button>
                <button
                  type="button"
                  aria-current={ownerTab === 'subscription' ? 'page' : undefined}
                  onClick={() => setOwnerTab('subscription')}
                  className={`min-h-[44px] transition-colors whitespace-nowrap shrink-0 ${
                    ownerTab === 'subscription'
                      ? 'text-[var(--text)] underline decoration-[var(--accent)] decoration-2 underline-offset-8'
                      : 'text-[var(--text-soft)] hover:text-[var(--text)]'
                  }`}
                >
                  Plan &amp; Billing
                </button>
              </>
            )}

            {activeRole === 'admin' && (
              <>
                <button
                  type="button"
                  aria-current={adminTab === 'approvals' ? 'page' : undefined}
                  onClick={() => setAdminTab('approvals')}
                  className={`min-h-[44px] transition-colors whitespace-nowrap shrink-0 ${
                    adminTab === 'approvals'
                      ? 'text-[#e2542c] underline underline-offset-8'
                      : 'text-[#c9c4b6] hover:text-white'
                  }`}
                >
                  Approvals
                </button>
                <button
                  type="button"
                  aria-current={adminTab === 'incidents' ? 'page' : undefined}
                  onClick={() => setAdminTab('incidents')}
                  className={`min-h-[44px] transition-colors whitespace-nowrap shrink-0 ${
                    adminTab === 'incidents'
                      ? 'text-[var(--text)] underline decoration-[var(--accent)] decoration-2 underline-offset-8'
                      : 'text-[var(--text-soft)] hover:text-[var(--text)]'
                  }`}
                >
                  Incidents
                </button>
                <button
                  type="button"
                  aria-current={adminTab === 'disputes' ? 'page' : undefined}
                  onClick={() => setAdminTab('disputes')}
                  className={`min-h-[44px] transition-colors whitespace-nowrap shrink-0 ${
                    adminTab === 'disputes'
                      ? 'text-[#e2542c] underline underline-offset-8'
                      : 'text-[#c9c4b6] hover:text-white'
                  }`}
                >
                  Disputes
                </button>
                <button
                  type="button"
                  aria-current={adminTab === 'restrictions' ? 'page' : undefined}
                  onClick={() => setAdminTab('restrictions')}
                  className={`min-h-[44px] transition-colors whitespace-nowrap shrink-0 ${
                    adminTab === 'restrictions'
                      ? 'text-[var(--text)] underline decoration-[var(--accent)] decoration-2 underline-offset-8'
                      : 'text-[var(--text-soft)] hover:text-[var(--text)]'
                  }`}
                >
                  Standings
                </button>
                <button
                  type="button"
                  aria-current={adminTab === 'listings' ? 'page' : undefined}
                  onClick={() => setAdminTab('listings')}
                  className={`min-h-[44px] transition-colors whitespace-nowrap shrink-0 ${
                    adminTab === 'listings'
                      ? 'text-[#e2542c] underline underline-offset-8'
                      : 'text-[#c9c4b6] hover:text-white'
                  }`}
                >
                  Listings
                </button>
                <button
                  type="button"
                  aria-current={adminTab === 'audit' ? 'page' : undefined}
                  onClick={() => setAdminTab('audit')}
                  className={`min-h-[44px] transition-colors whitespace-nowrap shrink-0 ${
                    adminTab === 'audit'
                      ? 'text-[#e2542c] underline underline-offset-8'
                      : 'text-[#c9c4b6] hover:text-white'
                  }`}
                >
                  Audit Log
                </button>
              </>
            )}
          </nav>

          {/* Zone 3: Single Primary Contextual Action */}
          <div className="shrink-0">
            {activeRole === 'booker' ? (
              <button
                type="button"
                onClick={() => {
                  if (user.roles?.includes('owner')) {
                    switchRole('owner');
                    setOwnerTab('register');
                  } else {
                    void handleBecomeOwner();
                  }
                }}
                className="min-h-[40px] rounded-xl bg-[#e2542c] px-4 py-2 text-xs sm:text-sm font-semibold text-[#0e1110] hover:bg-[#f06b45] transition-colors whitespace-nowrap shrink-0"
              >
                List a Venue
              </button>
            ) : activeRole === 'owner' ? (
              <button
                type="button"
                onClick={() => setOwnerTab('register')}
                className="min-h-[40px] rounded-xl bg-[#e2542c] px-4 py-2 text-xs sm:text-sm font-semibold text-[#0e1110] hover:bg-[#f06b45] transition-colors whitespace-nowrap shrink-0"
              >
                Register Centre
              </button>
            ) : (
              <button
                type="button"
                onClick={() => switchRole('booker')}
                className="min-h-[40px] rounded-xl border border-white/20 px-4 py-2 text-xs sm:text-sm font-semibold text-white hover:border-[#e2542c] transition-colors whitespace-nowrap shrink-0"
              >
                View Live Site
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Workspace Control Toolbar (Role Switcher, Notifications, 3D Stage Link) */}
      <div className="border-b border-white/10 bg-[#141916]">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 sm:px-8 py-2.5">
          <div className="flex items-center gap-1 rounded-xl bg-[#0e1110] p-1 border border-white/10">
            {(
              [
                { id: 'booker', label: 'Booker' },
                { id: 'owner', label: 'Centre Owner' },
                ...(user.roles?.includes('admin') ? ([{ id: 'admin', label: 'Admin' }] as const) : []),
              ] as const
            ).map((r) => (
              <button
                key={r.id}
                type="button"
                aria-pressed={activeRole === r.id}
                onClick={() => {
                  if (r.id === 'owner' && !user.roles?.includes('owner')) {
                    void handleBecomeOwner();
                  } else {
                    switchRole(r.id);
                  }
                }}
                className={`min-h-[44px] rounded-md px-3 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 ${
                  activeRole === r.id
                    ? 'bg-[#e2542c] text-[#0e1110]'
                    : 'text-[#c9c4b6] hover:text-white'
                }`}
              >
                {r.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-3">
            {user.isDemo && (
              <span className="hidden sm:inline border-l-2 border-[#e2542c] pl-2 text-xs text-[#e3b562]">
                Demo read only
              </span>
            )}
            <button
              type="button"
              onClick={() => {
                setNotifOpen((v) => !v);
                if (!notifOpen && unreadCount > 0) {
                  markNotificationsRead();
                }
              }}
              className="relative min-h-[38px] inline-flex items-center gap-2 rounded-xl border border-white/10 bg-[#0e1110] px-3 text-xs font-medium text-[#c9c4b6] hover:text-white"
            >
              <Bell className="h-4 w-4 text-[#e2542c]" />
              <span>Alerts</span>
              {unreadCount > 0 && (
                <span className="font-mono-num text-[11px] font-bold text-[#e2542c]">
                  ({unreadCount})
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => setShowWelcome3D(true)}
              className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-[#0e1110] px-3 text-xs font-medium text-[#c9c4b6] hover:text-[#e2542c]"
            >
              <Sparkles className="h-3.5 w-3.5 text-[#e2542c]" />
              <span className="hidden sm:inline">3D Welcome</span>
            </button>

            <div className="hidden sm:flex items-center gap-2 text-xs text-[#c9c4b6]">
              <UserCircle2 className="h-4 w-4 text-[#e2542c]" />
              <span className="truncate max-w-[140px]">{user.name}</span>
            </div>

            <button
              type="button"
              onClick={() => void handleSignOut()}
              aria-label={user.isDemo ? 'Exit demo' : 'Sign out'}
              className="min-h-[38px] inline-flex items-center gap-1.5 rounded-xl border border-white/10 bg-[#0e1110] px-3 text-xs font-medium text-[#c9c4b6] hover:border-red-400/50 hover:text-red-300"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">{user.isDemo ? 'Exit Demo' : 'Sign Out'}</span>
            </button>
          </div>
        </div>
      </div>

      {/* Notifications Drawer */}
      {notifOpen && (
        <div className="mx-auto w-full max-w-7xl px-4 sm:px-8 pt-4">
          <div className="rounded-2xl border border-[#e2542c]/30 bg-[#161c18] p-4 space-y-3">
            <div className="flex items-center justify-between">
              <p className="text-sm font-medium text-[#e2542c]">
                Notifications ({activeRole})
              </p>
              <button
                type="button"
                onClick={() => setNotifOpen(false)}
                aria-label="Close notifications"
                className="min-h-[32px] min-w-[32px] flex items-center justify-center rounded-lg text-[#a39e90] hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            {roleNotifications.length === 0 ? (
              <p className="text-xs text-[#a39e90]">No notifications for this workspace yet.</p>
            ) : (
              <div className="space-y-2">
                {roleNotifications.slice(0, 5).map((n) => (
                  <div key={n.id} className="rounded-lg bg-[var(--well)] px-3.5 py-2.5 flex items-start justify-between gap-4 text-xs">
                    <div>
                      <p className="font-semibold text-[var(--text)]">
                        {n.title}{' '}
                        <span className="font-normal text-[#a39e90]">· {n.channel}</span>
                      </p>
                      <p className="text-[#c9c4b6] mt-0.5">{n.message}</p>
                    </div>
                    <span className="font-mono-num text-[11px] text-[#a39e90] shrink-0">
                      {new Date(n.createdAt).toLocaleDateString()}
                    </span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}

      {user.isDemo && (
        <div className="mx-auto w-full max-w-7xl px-4 sm:px-8 pt-3">
          <div className="rounded-xl border border-[#e2542c]/20 bg-[#e2542c]/5 px-4 py-3 text-xs text-[#c9c4b6]">
            Sample venues, reviews, and bookings with illustrative photography. Changes are not saved.
          </div>
        </div>
      )}
      {user.isDemo && demoActionMessage && (
        <div role="alert" className="mx-auto w-full max-w-7xl px-4 sm:px-8 pt-3">
          <div className="flex items-center justify-between gap-4 rounded-xl border border-red-400/25 bg-red-400/10 px-4 py-3 text-xs text-red-200">
            <span>{demoActionMessage}</span>
            <button type="button" onClick={() => setDemoActionMessage('')} aria-label="Dismiss message">
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}
      {actionFeedback && (
        <div role="alert" className="mx-auto w-full max-w-7xl px-4 sm:px-8 pt-3">
          <div
            className={`flex items-center justify-between gap-4 rounded-xl border px-4 py-3 text-xs ${
              actionFeedback.type === 'success'
                ? 'border-emerald-400/35 bg-emerald-500/15 text-emerald-200'
                : actionFeedback.type === 'warning'
                  ? 'border-amber-400/35 bg-amber-500/15 text-amber-200'
                  : 'border-red-400/35 bg-red-500/15 text-red-200'
            }`}
          >
            <span>{actionFeedback.text}</span>
            <button
              type="button"
              onClick={() => setActionFeedback(null)}
              aria-label="Dismiss notification banner"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}

      {/* Main Content */}
      <main className="flex-1">
        {loadingDb ? (
          <div className="mx-auto max-w-6xl px-4 sm:px-8 py-12 grid grid-cols-1 md:grid-cols-3 gap-6">
            {[1, 2, 3].map((n) => (
              <div
                key={n}
                aria-hidden="true"
                className="h-80 rounded-xl border border-[var(--line)] bg-[var(--surface)]"
              />
            ))}
          </div>
        ) : apiError || !db ? (
          <div className="mx-auto max-w-xl px-4 py-16 text-center">
            <p className="text-sm text-red-300">{apiError || 'Unable to load database.'}</p>
            <button
              type="button"
              onClick={fetchDatabase}
              className="mt-4 min-h-[44px] rounded-xl bg-[#e2542c] px-5 text-sm font-semibold text-[#0e1110]"
            >
              Retry Connection
            </button>
          </div>
        ) : activeRole === 'booker' ? (
          <BookerView
            user={user}
            venues={db.venues}
            bookings={db.bookings}
            reviews={db.reviews}
            incidents={db.incidents}
            refunds={db.refunds}
            compensationClaims={db.compensationClaims}
            activeSubTab={bookerTab}
            onNavigateExplore={() => setBookerTab('explore')}
            onCreateBooking={handleCreateBooking}
            onCreateManualBooking={handleCreateManualBooking}
            onConfirmCompletion={handleConfirmCompletion}
            onReportIncident={handleReportIncident}
            onSubmitReview={handleSubmitReview}
            onOpenTerms={openTermsModal}
          />
        ) : activeRole === 'owner' ? (
          <OwnerView
            user={user}
            venues={db.venues}
            bookings={db.bookings}
            subscription={ownerSubscription}
            incidents={db.incidents}
            incidentEvidence={db.incidentEvidence}
            refunds={db.refunds}
            compensationClaims={db.compensationClaims}
            ownerViolations={db.ownerViolations}
            accountRestrictions={db.accountRestrictions}
            activeSubTab={ownerTab}
            onChangeSubTab={setOwnerTab}
            onCreateVenue={handleCreateVenue}
            onUpdateVenue={handleUpdateVenue}
            onConfirmBooking={handleConfirmBooking}
            onDisputeBooking={handleDisputeBooking}
            onCheckInBooking={handleCheckInBooking}
            onConfirmCompletion={handleConfirmCompletion}
            onAmendBooking={handleAmendBooking}
            onRespondIncident={handleRespondIncident}
            onUpdateRefundStatus={handleUpdateRefundStatus}
            onUpdateSubscription={handleUpdateSubscription}
            onOpenTerms={openTermsModal}
          />
        ) : (
          <AdminView
            venues={db.venues}
            bookings={db.bookings}
            auditLogs={db.auditLogs}
            subscriptions={db.subscriptions}
            incidents={db.incidents}
            incidentEvidence={db.incidentEvidence}
            refunds={db.refunds}
            compensationClaims={db.compensationClaims}
            ownerViolations={db.ownerViolations}
            accountRestrictions={db.accountRestrictions}
            activeSubTab={adminTab}
            onReviewVenue={handleReviewVenue}
            onResolveDispute={handleResolveDispute}
            onDecideIncident={handleDecideIncident}
            onUpdateRefundStatus={handleUpdateRefundStatus}
            onUpdateOwnerRestriction={handleUpdateOwnerRestriction}
          />
        )}
      </main>

      <footer className="border-t border-white/10 bg-[#0e1110] pb-20 md:pb-6">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 sm:px-8 py-4 text-xs text-[#a39e90]">
          <span>© 2026 Venuza Event Centres</span>
          <div className="flex items-center gap-4">
            <button
              type="button"
              onClick={() => openTermsModal()}
              className="text-[#c9c4b6] hover:text-[#e2542c] underline underline-offset-4 transition-colors"
            >
              Terms &amp; Conditions
            </button>
          </div>
        </div>
      </footer>

      <TermsModal
        open={termsModal.open}
        onClose={closeTermsModal}
        onAccept={termsModal.onAccept}
      />

      {/* Mobile Fixed Bottom Tab Bar */}
      <nav
        aria-label="Mobile navigation"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 border-t border-white/10 bg-[#0e1110]/95"
      >
        {activeRole === 'booker' && (
          <div className="grid grid-cols-3 h-16 items-center">
            <button
              type="button"
              aria-current={bookerTab === 'explore' ? 'page' : undefined}
              onClick={() => setBookerTab('explore')}
              className={`flex flex-col items-center justify-center min-h-[44px] text-[11px] font-medium ${
                bookerTab === 'explore' ? 'text-[#e2542c]' : 'text-[#a39e90]'
              }`}
            >
              <Compass className="h-5 w-5 mb-0.5" />
              <span>Explore</span>
            </button>
            <button
              type="button"
              aria-current={bookerTab === 'bookings' ? 'page' : undefined}
              onClick={() => setBookerTab('bookings')}
              className={`flex flex-col items-center justify-center min-h-[44px] text-[11px] font-medium ${
                bookerTab === 'bookings' ? 'text-[#e2542c]' : 'text-[#a39e90]'
              }`}
            >
              <Calendar className="h-5 w-5 mb-0.5" />
              <span>Bookings</span>
            </button>
            <button
              type="button"
              onClick={() => {
                if (user.roles?.includes('owner')) {
                  switchRole('owner');
                } else {
                  void handleBecomeOwner();
                }
              }}
              className="flex flex-col items-center justify-center min-h-[44px] text-[11px] font-medium text-[#a39e90]"
            >
              <Building2 className="h-5 w-5 mb-0.5" />
              <span>Owner</span>
            </button>
          </div>
        )}

        {activeRole === 'owner' && (
          <div className="grid grid-cols-5 h-16 items-center">
            <button
              type="button"
              aria-current={ownerTab === 'centres' ? 'page' : undefined}
              onClick={() => setOwnerTab('centres')}
              className={`flex flex-col items-center justify-center min-h-[44px] text-[10px] font-medium ${
                ownerTab === 'centres' ? 'text-[#e2542c]' : 'text-[#a39e90]'
              }`}
            >
              <Building2 className="h-5 w-5 mb-0.5" />
              <span>Halls</span>
            </button>
            <button
              type="button"
              aria-current={ownerTab === 'calendar' ? 'page' : undefined}
              onClick={() => setOwnerTab('calendar')}
              className={`flex flex-col items-center justify-center min-h-[44px] text-[10px] font-medium ${
                ownerTab === 'calendar' ? 'text-[#e2542c]' : 'text-[#a39e90]'
              }`}
            >
              <Calendar className="h-5 w-5 mb-0.5" />
              <span>Dates</span>
            </button>
            <button
              type="button"
              aria-current={ownerTab === 'bookings' ? 'page' : undefined}
              onClick={() => setOwnerTab('bookings')}
              className={`flex flex-col items-center justify-center min-h-[44px] text-[10px] font-medium ${
                ownerTab === 'bookings' ? 'text-[#e2542c]' : 'text-[#a39e90]'
              }`}
            >
              <FileCheck className="h-5 w-5 mb-0.5" />
              <span>Proofs</span>
            </button>
            <button
              type="button"
              aria-current={ownerTab === 'incidents' ? 'page' : undefined}
              onClick={() => setOwnerTab('incidents')}
              className={`flex flex-col items-center justify-center min-h-[44px] text-xs font-medium ${
                ownerTab === 'incidents' ? 'text-[var(--accent)]' : 'text-[var(--text-muted)]'
              }`}
            >
              <ShieldAlert className="h-5 w-5 mb-0.5" />
              <span>Cases</span>
            </button>
            <button
              type="button"
              aria-current={ownerTab === 'subscription' ? 'page' : undefined}
              onClick={() => setOwnerTab('subscription')}
              className={`flex flex-col items-center justify-center min-h-[44px] text-[10px] font-medium ${
                ownerTab === 'subscription' ? 'text-[#e2542c]' : 'text-[#a39e90]'
              }`}
            >
              <CreditCard className="h-5 w-5 mb-0.5" />
              <span>Plan</span>
            </button>
          </div>
        )}

        {activeRole === 'admin' && (
          <div className="grid grid-cols-6 h-16 items-center">
            <button
              type="button"
              aria-current={adminTab === 'approvals' ? 'page' : undefined}
              onClick={() => setAdminTab('approvals')}
              className={`flex flex-col items-center justify-center min-h-[44px] text-[10px] font-medium ${
                adminTab === 'approvals' ? 'text-[#e2542c]' : 'text-[#a39e90]'
              }`}
            >
              <ShieldCheck className="h-5 w-5 mb-0.5" />
              <span>OK</span>
            </button>
            <button
              type="button"
              aria-current={adminTab === 'incidents' ? 'page' : undefined}
              onClick={() => setAdminTab('incidents')}
              className={`flex flex-col items-center justify-center min-h-[44px] text-xs font-medium ${
                adminTab === 'incidents' ? 'text-[var(--accent)]' : 'text-[var(--text-muted)]'
              }`}
            >
              <ShieldAlert className="h-5 w-5 mb-0.5" />
              <span>Cases</span>
            </button>
            <button
              type="button"
              aria-current={adminTab === 'disputes' ? 'page' : undefined}
              onClick={() => setAdminTab('disputes')}
              className={`flex flex-col items-center justify-center min-h-[44px] text-xs font-medium ${
                adminTab === 'disputes' ? 'text-[var(--accent)]' : 'text-[var(--text-muted)]'
              }`}
            >
              <FileCheck className="h-5 w-5 mb-0.5" />
              <span>Claims</span>
            </button>
            <button
              type="button"
              aria-current={adminTab === 'restrictions' ? 'page' : undefined}
              onClick={() => setAdminTab('restrictions')}
              className={`flex flex-col items-center justify-center min-h-[44px] text-xs font-medium ${
                adminTab === 'restrictions' ? 'text-[var(--accent)]' : 'text-[var(--text-muted)]'
              }`}
            >
              <ShieldCheck className="h-5 w-5 mb-0.5" />
              <span>Status</span>
            </button>
            <button
              type="button"
              aria-current={adminTab === 'listings' ? 'page' : undefined}
              onClick={() => setAdminTab('listings')}
              className={`flex flex-col items-center justify-center min-h-[44px] text-[10px] font-medium ${
                adminTab === 'listings' ? 'text-[#e2542c]' : 'text-[#a39e90]'
              }`}
            >
              <Building2 className="h-5 w-5 mb-0.5" />
              <span>List</span>
            </button>
            <button
              type="button"
              aria-current={adminTab === 'audit' ? 'page' : undefined}
              onClick={() => setAdminTab('audit')}
              className={`flex flex-col items-center justify-center min-h-[44px] text-[10px] font-medium ${
                adminTab === 'audit' ? 'text-[#e2542c]' : 'text-[#a39e90]'
              }`}
            >
              <PlusCircle className="h-5 w-5 mb-0.5" />
              <span>Log</span>
            </button>
          </div>
        )}
      </nav>
    </div>
  );
}
