import React, { Component, useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { Canvas } from '@react-three/fiber';
import { AnimatePresence, motion } from 'motion/react';
import {
  ArrowRight,
  Building2,
  CalendarCheck,
  CheckCircle2,
  ChevronDown,
  DoorOpen,
  MapPin,
  ShieldCheck,
  X,
} from 'lucide-react';
import type { AuthUser, UserRole } from '../types/venuza';
import { EventCenterEntranceScene, type SceneControlState } from './EventCenterScene';
import {
  ensureSupabaseClient,
  fetchPublicAuthConfig,
  getSupabaseClient,
} from '../lib/supabase';
import { setStoredLocalToken } from '../utils/api';

// ============================================================================
// EDITABLE CONFIGURATION (Brand Copy, Colors, Particles, Motion)
// ============================================================================
export const WELCOME_CONFIG = {
  brandName: 'VENUZA',
headline: 'Event centres you can verify before you commit.',
  tagline: 'Compare capacity, facilities, and live availability across Accra, Kumasi, Lagos, and London. Book with Mobile Money or bank proof.',
  primaryCta: 'Open the platform',
  guestCta: 'Preview with demo data',
  colors: {
    obsidian: '#0E1110',
    brass: '#C99A5B',
    carpet: '#3A2A1E',
  },
  particles: {
    desktopCount: 110,
    mobileCount: 45,
  },
};

type AuthMode = 'signin' | 'signup';
type EmailMethod = 'password' | 'code';
type GateStage = 'hero' | 'auth' | 'verify' | 'ready';

interface Welcome3DExperienceProps {
  onEnterWorkspace: (user: AuthUser) => void;
  onEnterDemo: (role: UserRole) => void;
  activeUser?: AuthUser | null;
  onReturnToWorkspace?: () => void;
  initialAuthError?: string;
  onClearAuthError?: () => void;
  onOpenTerms?: (onAccept?: () => void) => void;
}

function probeWebGL(): { supported: boolean; isSoftware: boolean } {
  try {
    if (typeof window === 'undefined' || !window.WebGLRenderingContext) {
      return { supported: false, isSoftware: true };
    }
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2') || canvas.getContext('webgl');
    if (!gl) return { supported: false, isSoftware: true };
    const ext = gl.getExtension('WEBGL_debug_renderer_info');
    const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
    const gpu = String(gl.getParameter(param) || '');
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    return {
      supported: true,
      isSoftware: /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu),
    };
  } catch {
    return { supported: false, isSoftware: true };
  }
}

// ErrorBoundary to guarantee graceful static fallback if WebGL fails
class CanvasErrorBoundary extends Component<
  { fallback: React.ReactNode; children: React.ReactNode },
  { hasError: boolean }
> {
  constructor(props: { fallback: React.ReactNode; children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false };
  }
  static getDerivedStateFromError() {
    return { hasError: true };
  }
  render() {
    if (this.state.hasError) return this.props.fallback;
    return this.props.children;
  }
}

// 3D EventCenterEntranceScene imported from ./EventCenterScene.tsx

// ============================================================================
// MAIN WELCOME COMPONENT: 3D PORTAL + FRAMER MOTION OVERLAYS & ROLE GATE
// ============================================================================
export const Welcome3DExperience: React.FC<Welcome3DExperienceProps> = ({
  onEnterWorkspace,
  onEnterDemo,
  activeUser,
  onReturnToWorkspace,
  initialAuthError = '',
  onClearAuthError,
  onOpenTerms,
}) => {
  const [initialWebgl] = useState(() => probeWebGL());
  const [webglOk, setWebglOk] = useState<boolean>(initialWebgl.supported);
  const isSoftwareGl = initialWebgl.isSoftware;
  const [isMobile, setIsMobile] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth < 768 : false,
  );
  const [reducedMotion, setReducedMotion] = useState<boolean>(() =>
    typeof window !== 'undefined'
      ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
      : false,
  );

  const [gateStage, setGateStage] = useState<GateStage>('hero');
  const [authMode, setAuthMode] = useState<AuthMode>('signin');
  const [emailMethod, setEmailMethod] = useState<EmailMethod>('password');
  const [serverAuthMode, setServerAuthMode] = useState<'supabase' | 'local'>('supabase');
  const [googleConfigured, setGoogleConfigured] = useState<boolean>(false);
  const [supabaseReady, setSupabaseReady] = useState<boolean>(() => Boolean(getSupabaseClient()));
  const [doorsPreviewOpen, setDoorsPreviewOpen] = useState<boolean>(false);

  // Auth form state
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [otp, setOtp] = useState('');
  const [otpVerifyType, setOtpVerifyType] = useState<'email' | 'signup'>('email');
  const [fullName, setFullName] = useState('');
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [formErrors, setFormErrors] = useState<{
    identifier?: string;
    fullName?: string;
    password?: string;
    termsAccepted?: string;
  }>({});
  const [signedUser, setSignedUser] = useState<{ name: string; identifier: string }>({
    name: '',
    identifier: '',
  });
  const [selectedRole, setSelectedRole] = useState<'booker' | 'owner'>('booker');
  const [verifiedUser, setVerifiedUser] = useState<AuthUser | null>(null);
  const [authError, setAuthError] = useState('');
  const [authNotice, setAuthNotice] = useState('');
  const [oauthFallbackUrl, setOauthFallbackUrl] = useState('');
  const [authBusy, setAuthBusy] = useState(false);
  const oauthCleanupRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    return () => {
      oauthCleanupRef.current?.();
      oauthCleanupRef.current = null;
    };
  }, []);

  const controlRef = useRef<SceneControlState>({
    pointerX: 0,
    pointerY: 0,
    scrollNorm: 0,
    doorsOpenFactor: 0.15,
    modalPush: 0,
    reducedMotion: false,
  });

  useEffect(() => {
    controlRef.current.reducedMotion = reducedMotion;
    controlRef.current.doorsOpenFactor = doorsPreviewOpen || gateStage !== 'hero' ? 1 : 0.18;
    controlRef.current.modalPush = gateStage === 'hero' ? 0 : gateStage === 'auth' ? 0.45 : 0.85;
  }, [reducedMotion, doorsPreviewOpen, gateStage]);

  useEffect(() => {
    const onResize = () => setIsMobile(window.innerWidth < 768);
    const onPointerMove = (e: PointerEvent) => {
      controlRef.current.pointerX = (e.clientX / window.innerWidth) * 2 - 1;
      controlRef.current.pointerY = (e.clientY / window.innerHeight) * 2 - 1;
    };
    const onScroll = () => {
      const maxS = Math.max(1, document.documentElement.scrollHeight - window.innerHeight);
      controlRef.current.scrollNorm = Math.min(1, Math.max(0, window.scrollY / maxS));
    };
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const onMotion = () => setReducedMotion(mq.matches);

    window.addEventListener('resize', onResize);
    window.addEventListener('pointermove', onPointerMove, { passive: true });
    window.addEventListener('scroll', onScroll, { passive: true });
    mq.addEventListener('change', onMotion);

    return () => {
      window.removeEventListener('resize', onResize);
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('scroll', onScroll);
      mq.removeEventListener('change', onMotion);
    };
  }, []);

  useEffect(() => {
    let active = true;
    void fetchPublicAuthConfig().then((cfg) => {
      if (!active) return;
      if (cfg && (cfg.authMode === 'local' || cfg.authMode === 'supabase')) {
        setServerAuthMode(cfg.authMode);
      }
      setGoogleConfigured(Boolean(cfg?.googleConfigured));
      setSupabaseReady(Boolean(getSupabaseClient()));
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const googleToken = params.get('google_token');
    if (!googleToken) return;
    setStoredLocalToken(googleToken);
    const url = new URL(window.location.href);
    url.searchParams.delete('google_token');
    window.history.replaceState({}, '', url.toString());
    setAuthNotice('Signed in with Google.');
  }, []);

  const useSupabaseClient = Boolean(supabaseReady && serverAuthMode === 'supabase');

  const completeSupabaseWorkspaceEntry = async (
    accessToken: string,
    fallbackName: string,
    promoteOwner: boolean,
  ) => {
    const profileResponse = await fetch('/api/auth/me', {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    const rawText = await profileResponse.text();
    let profile: Record<string, unknown> = {};
    try {
      profile = rawText ? (JSON.parse(rawText) as Record<string, unknown>) : {};
    } catch {
      profile = {};
    }
    if (!profileResponse.ok) {
      throw new Error(
        typeof profile.error === 'string' ? profile.error : 'Could not load your account profile.',
      );
    }

    let finalProfile = profile;
    if (promoteOwner) {
      const ownerResponse = await fetch('/api/auth/become-owner', {
        method: 'POST',
        headers: { Authorization: `Bearer ${accessToken}` },
      });
      const ownerText = await ownerResponse.text();
      let ownerProfile: Record<string, unknown> = {};
      try {
        ownerProfile = ownerText ? (JSON.parse(ownerText) as Record<string, unknown>) : {};
      } catch {
        ownerProfile = {};
      }
      if (!ownerResponse.ok) {
        throw new Error(
          typeof ownerProfile.error === 'string'
            ? ownerProfile.error
            : 'Could not activate the owner workspace.',
        );
      }
      finalProfile = ownerProfile;
    }

    const email = typeof finalProfile.email === 'string' ? finalProfile.email : '';
    const name =
      (typeof finalProfile.fullName === 'string' && finalProfile.fullName) ||
      fallbackName ||
      email ||
      'Venuza Member';
    const initials = name
      .split(' ')
      .filter(Boolean)
      .slice(0, 2)
      .map((part: string) => part[0].toUpperCase())
      .join('');
    const role = (finalProfile.role as UserRole) || 'booker';
    const roles =
      Array.isArray(finalProfile.roles) && finalProfile.roles.length > 0
        ? (finalProfile.roles as UserRole[])
        : [role];

    const nextUser: AuthUser = {
      id: String(finalProfile.id || ''),
      name,
      identifier: email,
      role,
      roles,
      avatarInitials: initials || 'VZ',
      phone: typeof finalProfile.phone === 'string' ? finalProfile.phone : '',
    };
    setVerifiedUser(nextUser);
    onEnterWorkspace(nextUser);
  };

  const openSignInGate = (mode: AuthMode = 'signin', role: 'booker' | 'owner' = 'booker') => {
    if (activeUser && onReturnToWorkspace) {
      onReturnToWorkspace();
      return;
    }
    setAuthMode(mode);
    setSelectedRole(role);
    setTermsAccepted(false);
    setFormErrors({});
    setAuthError('');
    setAuthNotice('');
    setOauthFallbackUrl('');
    onClearAuthError?.();
    setDoorsPreviewOpen(true);
    setGateStage('auth');
  };

  const recordTermsAgreement = () => {
    try {
      window.localStorage.setItem('venuza_terms_accepted_at', new Date().toISOString());
    } catch {
      // Ignore storage failures in restricted contexts
    }
  };

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const errs: {
      identifier?: string;
      fullName?: string;
      password?: string;
      termsAccepted?: string;
    } = {};
    const cleanId = identifier.trim();
    const isEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanId);

    if (!cleanId) errs.identifier = 'Enter your email address.';
    else if (!isEmail) errs.identifier = 'Provide a valid email address.';

    if (authMode === 'signup' && fullName.trim().length < 2) errs.fullName = 'Enter your full name.';

    if (useSupabaseClient && emailMethod === 'password' && password.length < 6) {
      errs.password = 'Enter at least 6 characters for your password.';
    }

    if (!termsAccepted) {
      errs.termsAccepted = 'Please agree to the Venuza Terms & Conditions to continue.';
    }

    if (Object.keys(errs).length > 0) {
      setFormErrors(errs);
      return;
    }

    recordTermsAgreement();

    const derivedName =
      authMode === 'signup' && fullName.trim()
        ? fullName.trim()
        : cleanId.split('@')[0].replace(/[._]/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());

    const activeSupabase = getSupabaseClient();

    if (!useSupabaseClient || !activeSupabase) {
      if (serverAuthMode === 'supabase') {
        setAuthError(
          'Supabase public credentials (VITE_SUPABASE_URL and VITE_SUPABASE_PUBLISHABLE_KEY / VITE_SUPABASE_ANON_KEY) are missing from this deployment.',
        );
        return;
      }

      setAuthBusy(true);
      setAuthError('');
      setAuthNotice('');
      try {
        const res = await fetch('/api/auth/local-signin', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            email: cleanId,
            fullName: derivedName,
            role: authMode === 'signup' ? selectedRole : 'booker',
          }),
        });
        const raw = await res.text();
        let data: {
          error?: string;
          token?: string;
          user?: {
            id: string;
            email: string;
            fullName?: string;
            role: UserRole;
            roles: UserRole[];
            phone?: string;
          };
        } = {};
        try {
          data = raw ? (JSON.parse(raw) as typeof data) : {};
        } catch {
          data = {};
        }
        if (!res.ok || !data.token || !data.user) {
          throw new Error(data.error || `Could not sign in (HTTP ${res.status}).`);
        }

        setStoredLocalToken(data.token);
        const profile = data.user;
        const name = profile.fullName || derivedName;
        const initials = name
          .split(' ')
          .filter(Boolean)
          .slice(0, 2)
          .map((part: string) => part[0].toUpperCase())
          .join('');
        const nextUser: AuthUser = {
          id: profile.id,
          name,
          identifier: profile.email,
          role: profile.role,
          roles: profile.roles,
          avatarInitials: initials || 'VZ',
          phone: profile.phone || '',
        };
        setVerifiedUser(nextUser);
        onEnterWorkspace(nextUser);
      } catch (error) {
        setAuthError(error instanceof Error ? error.message : 'Could not sign in.');
      } finally {
        setAuthBusy(false);
      }
      return;
    }

    setAuthBusy(true);
    setAuthError('');
    setAuthNotice('');
    try {
      const promoteOwner = authMode === 'signup' && selectedRole === 'owner';

      if (emailMethod === 'password') {
        if (authMode === 'signin') {
          const { data, error } = await activeSupabase.auth.signInWithPassword({
            email: cleanId,
            password,
          });
          if (error) throw error;
          const token = data.session?.access_token;
          if (!token) throw new Error('Sign-in succeeded, but no session token was issued.');
          await completeSupabaseWorkspaceEntry(token, derivedName, false);
          return;
        } else {
          const acceptedAt = new Date().toISOString();
          const { data, error } = await activeSupabase.auth.signUp({
            email: cleanId,
            password,
            options: {
              emailRedirectTo: `${window.location.origin}/`,
              data: { full_name: derivedName, terms_accepted_at: acceptedAt },
            },
          });
          if (error) throw error;
          if (data.session?.access_token) {
            await completeSupabaseWorkspaceEntry(data.session.access_token, derivedName, promoteOwner);
            return;
          }
          setSignedUser({ name: derivedName, identifier: cleanId });
          setOtpVerifyType('signup');
          setAuthNotice('Check your email for a confirmation link or six-digit code.');
          setGateStage('verify');
          return;
        }
      }

      const acceptedAt = new Date().toISOString();
      const { error } = await activeSupabase.auth.signInWithOtp({
        email: cleanId,
        options: {
          shouldCreateUser: true,
          emailRedirectTo: `${window.location.origin}/`,
          data: {
            ...(authMode === 'signup' ? { full_name: derivedName } : {}),
            terms_accepted_at: acceptedAt,
          },
        },
      });
      if (error) throw error;
      setSignedUser({ name: derivedName, identifier: cleanId });
      setOtpVerifyType('email');
      setAuthNotice('Check your email for a six-digit code or sign-in link.');
      setGateStage('verify');
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Could not sign in.';
      setAuthError(
        /rate limit|security purposes/i.test(msg)
          ? `${msg} You can also switch to Password or Google sign-in.`
          : msg,
      );
    } finally {
      setAuthBusy(false);
    }
  };

  const handleGoogleSignIn = async () => {
    if (!termsAccepted) {
      setFormErrors((prev) => ({
        ...prev,
        termsAccepted: 'Please agree to the Venuza Terms & Conditions before continuing with Google.',
      }));
      setAuthError('Please agree to the Venuza Terms & Conditions to continue.');
      document.getElementById('vz-auth-terms')?.focus();
      return;
    }

    recordTermsAgreement();
    setAuthBusy(true);
    setAuthError('');
    setAuthNotice('');
    setOauthFallbackUrl('');

    if (googleConfigured) {
      const promoteOwner = authMode === 'signup' && selectedRole === 'owner';
      if (promoteOwner) {
        window.sessionStorage.setItem('venuza-google-owner-signup', 'true');
      } else {
        window.sessionStorage.removeItem('venuza-google-owner-signup');
      }
      window.sessionStorage.setItem('venuza-google-oauth-pending', 'true');
      const params = new URLSearchParams({
        role: promoteOwner ? 'owner' : 'booker',
        ownerSignup: promoteOwner ? 'true' : 'false',
      });
      window.location.assign(`/api/auth/google/start?${params.toString()}`);
      return;
    }

    const sbClient = getSupabaseClient() ?? (await ensureSupabaseClient());
    if (!sbClient) {
      setAuthError('Supabase browser configuration is missing.');
      setAuthBusy(false);
      return;
    }

    const promoteOwner = authMode === 'signup' && selectedRole === 'owner';
    if (promoteOwner) {
      window.sessionStorage.setItem('venuza-google-owner-signup', 'true');
    } else {
      window.sessionStorage.removeItem('venuza-google-owner-signup');
    }

    const isInIframe = typeof window !== 'undefined' && window.self !== window.top;

    if (!isInIframe) {
      try {
        window.sessionStorage.setItem('venuza-google-oauth-pending', 'true');
        const { error } = await sbClient.auth.signInWithOAuth({
          provider: 'google',
          options: { redirectTo: `${window.location.origin}/` },
        });
        if (error) throw error;
      } catch (error) {
        window.sessionStorage.removeItem('venuza-google-oauth-pending');
        window.sessionStorage.removeItem('venuza-google-owner-signup');
        setAuthError(error instanceof Error ? error.message : 'Could not sign in with Google.');
        setAuthBusy(false);
      }
      return;
    }

    // In embedded iframes (like AI Studio preview), Google blocks iframe redirects (X-Frame-Options: DENY).
    // Open the OAuth provider in a popup synchronized on click and relay callback tokens via postMessage.
    const popup = window.open(
      'about:blank',
      'venuza_google_oauth',
      'width=520,height=680,resizable=yes,scrollbars=yes',
    );

    try {
      const { data, error } = await sbClient.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo: `${window.location.origin}/api/auth/oauth-callback`,
          skipBrowserRedirect: true,
        },
      });
      if (error) throw error;
      if (!data?.url) throw new Error('Could not initialize Google sign-in URL.');

      oauthCleanupRef.current?.();
      let closeWatcher: number | null = null;

      const cleanup = () => {
        window.removeEventListener('message', handleMessage);
        if (closeWatcher !== null) {
          window.clearInterval(closeWatcher);
          closeWatcher = null;
        }
        oauthCleanupRef.current = null;
      };

      const handleMessage = (event: MessageEvent) => {
        if (event.origin !== window.location.origin) return;
        if (event.data?.type !== 'VENUZA_OAUTH_CALLBACK') return;

        cleanup();
        setOauthFallbackUrl('');
        setAuthBusy(true);
        void (async () => {
          try {
            const searchParams = new URLSearchParams(String(event.data.search || '').replace(/^\?/, ''));
            const hashParams = new URLSearchParams(String(event.data.hash || '').replace(/^#/, ''));
            const oauthErr =
              searchParams.get('error_description') ||
              hashParams.get('error_description') ||
              searchParams.get('error') ||
              hashParams.get('error');
            if (oauthErr) throw new Error(oauthErr);

            const code = searchParams.get('code');
            const accessToken = hashParams.get('access_token');
            const refreshToken = hashParams.get('refresh_token');

            let activeToken = accessToken;
            if (code) {
              const { data: exchangeData, error: exchangeError } =
                await sbClient.auth.exchangeCodeForSession(code);
              if (exchangeError) throw exchangeError;
              activeToken = exchangeData.session?.access_token || activeToken;
            } else if (accessToken && refreshToken) {
              const { data: sessionData, error: sessionError } = await sbClient.auth.setSession({
                access_token: accessToken,
                refresh_token: refreshToken,
              });
              if (sessionError) throw sessionError;
              activeToken = sessionData.session?.access_token || activeToken;
            }

            if (!activeToken) {
              const { data: fallbackSession } = await sbClient.auth.getSession();
              activeToken = fallbackSession.session?.access_token || null;
            }
            if (!activeToken) throw new Error('Google sign-in completed, but no session was created.');

            await completeSupabaseWorkspaceEntry(activeToken, '', promoteOwner);
            window.sessionStorage.removeItem('venuza-google-owner-signup');
          } catch (err) {
            window.sessionStorage.removeItem('venuza-google-owner-signup');
            setAuthError(err instanceof Error ? err.message : 'Google sign-in could not complete.');
          } finally {
            setAuthBusy(false);
          }
        })();
      };

      window.addEventListener('message', handleMessage);
      oauthCleanupRef.current = cleanup;

      if (!popup || popup.closed) {
        setOauthFallbackUrl(data.url);
        setAuthError('Popup was blocked by your browser. Click below to open Google sign-in, or use Email.');
        setAuthBusy(false);
        return;
      }

      popup.location.href = data.url;

      closeWatcher = window.setInterval(() => {
        if (popup.closed) {
          cleanup();
          setAuthBusy(false);
        }
      }, 500);
    } catch (error) {
      if (popup && !popup.closed) popup.close();
      oauthCleanupRef.current?.();
      window.sessionStorage.removeItem('venuza-google-owner-signup');
      setAuthError(error instanceof Error ? error.message : 'Could not sign in with Google.');
      setAuthBusy(false);
    }
  };

  const resendOtp = async () => {
    const activeSupabase = getSupabaseClient();
    if (!activeSupabase || !signedUser.identifier) return;
    setAuthBusy(true);
    setAuthError('');
    setAuthNotice('');
    try {
      const { error } =
        otpVerifyType === 'signup'
          ? await activeSupabase.auth.resend({
              type: 'signup',
              email: signedUser.identifier,
              options: { emailRedirectTo: `${window.location.origin}/` },
            })
          : await activeSupabase.auth.signInWithOtp({
              email: signedUser.identifier,
              options: {
                shouldCreateUser: true,
                emailRedirectTo: `${window.location.origin}/`,
              },
            });
      if (error) throw error;
      setAuthNotice('A fresh email code / link has been sent.');
    } catch (error) {
      setAuthError(error instanceof Error ? error.message : 'Could not resend email.');
    } finally {
      setAuthBusy(false);
    }
  };

  const verifyEmailOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    const activeSupabase = getSupabaseClient();
    if (!activeSupabase) return;
    const rawInput = otp.trim();
    if (!/^\d{6}$/.test(rawInput)) {
      setAuthError('Enter the six-digit code from your email (or click the link sent to your inbox).');
      return;
    }

    setAuthBusy(true);
    setAuthError('');
    try {
      const primaryType = otpVerifyType === 'signup' ? 'signup' : 'email';
      let { error } = await activeSupabase.auth.verifyOtp({
        email: signedUser.identifier,
        token: rawInput,
        type: primaryType,
      });
      if (error && primaryType !== 'email') {
        const fallback = await activeSupabase.auth.verifyOtp({
          email: signedUser.identifier,
          token: rawInput,
          type: 'email',
        });
        error = fallback.error;
      } else if (error && primaryType === 'email') {
        const fallback = await activeSupabase.auth.verifyOtp({
          email: signedUser.identifier,
          token: rawInput,
          type: 'signup',
        });
        if (!fallback.error) error = null;
      }
      if (error) throw error;

      const { data: sessionData, error: sessionError } = await activeSupabase.auth.getSession();
      if (sessionError) throw sessionError;
      const token = sessionData.session?.access_token;
      if (!token) throw new Error('Email verified, but no authenticated session was created.');

      await completeSupabaseWorkspaceEntry(
        token,
        signedUser.name,
        authMode === 'signup' && selectedRole === 'owner',
      );
    } catch (error) {
      setAuthError(error instanceof Error ? error.message : 'Could not verify the email code.');
    } finally {
      setAuthBusy(false);
    }
  };

  const enterDashboard = () => {
    if (verifiedUser) onEnterWorkspace(verifiedUser);
  };

  const glassSurface = isSoftwareGl
    ? 'bg-[#141916] border border-[#f2ecdf]/15'
    : 'bg-[#141916]/95 border border-[#f2ecdf]/15';

const staticFallback = (
    <div
      className="flex h-full w-full items-center justify-center bg-[#0e1110]"
      aria-busy="true"
      aria-label="Loading VENUZA experience"
    >
      <div className="h-72 w-72 border-2 border-[#e2542c]/40" />
    </div>
  );

  return (
    <div className="relative min-h-screen bg-[#0e1110] text-white">
      {/* ==================================================================== */}
      {/* FIXED 3D EVENT CENTRE GRAND ENTRANCE CANVAS                          */}
      {/* ==================================================================== */}
      <div className="fixed inset-0 z-0">
        {webglOk ? (
          <CanvasErrorBoundary fallback={staticFallback}>
            <Canvas
              shadows={isSoftwareGl ? false : 'soft'}
              dpr={isSoftwareGl ? 1 : [1, 2]}
              camera={{ position: [0, 2.05, 9.8], fov: 44, near: 0.1, far: 90 }}
              gl={{
                antialias: !isSoftwareGl,
                powerPreference: 'high-performance',
                toneMapping: THREE.ACESFilmicToneMapping,
                toneMappingExposure: 1.08,
              }}
              onCreated={({ gl }) => {
                gl.domElement.addEventListener('webglcontextlost', (e) => {
                  e.preventDefault();
                  setWebglOk(false);
                });
              }}
            >
              <EventCenterEntranceScene
                controlRef={controlRef}
                isSoftwareGl={isSoftwareGl}
                isMobile={isMobile}
              />
            </Canvas>
          </CanvasErrorBoundary>
        ) : (
          staticFallback
        )}
      </div>

      {/* ==================================================================== */}
      {/* TOP NAVIGATION BAR (3-Zone Contract)                                 */}
      {/* ==================================================================== */}
      <header
        className={`fixed top-0 left-0 right-0 z-30 border-b border-[#f2ecdf]/15 ${
          isSoftwareGl ? 'bg-[#0e1110]/95' : 'bg-[#0e1110]/90'
        }`}
      >
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-8 px-4 sm:px-8 py-3.5">
          <button
            type="button"
            onClick={() => {
              setGateStage('hero');
              setDoorsPreviewOpen(false);
            }}
            className="inline-flex items-center gap-2.5 font-display text-lg sm:text-xl font-bold tracking-[0.22em] text-white hover:text-[#e2542c] transition-colors whitespace-nowrap shrink-0"
          >
            <img
              src="/venuza-favicon.jpg"
              alt=""
              aria-hidden="true"
              className="h-9 w-9 rounded-full border border-white/15 object-cover"
            />
            {WELCOME_CONFIG.brandName}
          </button>

          {gateStage === 'hero' && (
            <nav aria-label="Welcome navigation" className="hidden md:flex items-center gap-7 text-sm font-medium text-[#c9c4b6]">
              <a href="#entrance-booker" className="hover:text-[#f2ecdf] transition-colors whitespace-nowrap shrink-0">
                Bookers
              </a>
              <a href="#entrance-owner" className="hover:text-[#f2ecdf] transition-colors whitespace-nowrap shrink-0">
                Centre Owners
              </a>
              <a href="#entrance-verification" className="hover:text-[#f2ecdf] transition-colors whitespace-nowrap shrink-0">
                Verification
              </a>
              <a href="#entrance-plans" className="hover:text-[#f2ecdf] transition-colors whitespace-nowrap shrink-0">
                Plans
              </a>
            </nav>
          )}

          <div className="shrink-0">
            {gateStage === 'hero' ? (
              <button
                type="button"
                onClick={() => openSignInGate('signin')}
                className="min-h-[40px] rounded-xl bg-[#e2542c] px-4 py-2 text-xs sm:text-sm font-semibold text-[#12140f] hover:bg-[#f06b45] transition-colors whitespace-nowrap shrink-0"
              >
                {activeUser ? 'Return to Workspace' : WELCOME_CONFIG.primaryCta}
              </button>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setGateStage('hero');
                  setDoorsPreviewOpen(false);
                }}
                className="min-h-[40px] rounded-xl border border-[#f2ecdf]/20 px-4 py-2 text-xs sm:text-sm font-medium text-[#f2ecdf] hover:border-[#e2542c] transition-colors whitespace-nowrap shrink-0"
              >
                Back to Entrance
              </button>
            )}
          </div>
        </div>
      </header>

    {gateStage === 'hero' && (
        <main className="relative z-10">
          <section className="relative flex min-h-[100svh] flex-col justify-between px-4 pt-28 pb-12 sm:px-8 mx-auto max-w-7xl">
            <div className="grid grid-cols-1 gap-12 pt-8 lg:grid-cols-12 lg:gap-16">
              <motion.div
                initial={reducedMotion ? false : { opacity: 0, y: 24 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.6, ease: [0.16, 1, 0.3, 1] }}
                className="lg:col-span-7"
              >
                <h1 className="font-display text-4xl font-medium text-[#f2ecdf] sm:text-6xl lg:text-7xl">
                  {WELCOME_CONFIG.headline}
                </h1>
                <p className="mt-6 max-w-xl text-base leading-relaxed text-[#c9c4b6] sm:text-lg">
                  {WELCOME_CONFIG.tagline}
                </p>

                {initialAuthError && (
                  <div
                    role="alert"
                    className="mb-6 flex items-start justify-between gap-4 border border-[#e98b7a]/40 bg-[#2a1713] px-4 py-3 text-sm text-[#f2b8a8]"
                  >
                    <span>{initialAuthError}</span>
                    <button
                      type="button"
                      onClick={() => onClearAuthError?.()}
                      aria-label="Dismiss sign-in error"
                      className="shrink-0 text-[#f2b8a8] hover:text-[#f2ecdf]"
                    >
                      <X className="h-4 w-4" />
                    </button>
                  </div>
                )}

                <div className="mt-8 flex flex-col gap-3 sm:flex-row">
                  <button
                    type="button"
                    onMouseEnter={() => setDoorsPreviewOpen(true)}
                    onMouseLeave={() => setDoorsPreviewOpen(false)}
                    onClick={() => openSignInGate('signin')}
                    className="inline-flex min-h-[48px] items-center justify-center gap-2 bg-[#e2542c] px-6 py-3 text-sm font-semibold text-[#12140f] transition-colors hover:bg-[#f06b45] sm:px-7"
                  >
                    <DoorOpen className="h-4 w-4" />
                    <span>{activeUser ? 'Enter your workspace' : WELCOME_CONFIG.primaryCta}</span>
                  </button>
                  {!activeUser && (
                    <button
                      type="button"
                      onClick={() => openSignInGate('signin')}
                      className="inline-flex min-h-[48px] items-center justify-center gap-2.5 border border-[#f2ecdf]/25 px-6 py-3 text-sm font-semibold text-[#f2ecdf] transition-colors hover:border-[#e2542c] hover:text-white"
                    >
                      <svg aria-hidden="true" viewBox="0 0 24 24" className="h-5 w-5 shrink-0">
                        <path fill="#EA4335" d="M12 5c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 1.09 14.97 0 12 0 7.31 0 3.26 2.69 1.28 6.61l3.66 2.84C5.81 6.86 8.66 5 12 5Z" />
                        <path fill="#4285F4" d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58l3.71 2.88c2.17-2 3.71-4.94 3.71-8.7Z" />
                        <path fill="#FBBC05" d="M4.94 14.55A7.2 7.2 0 0 1 4.56 12c0-.89.15-1.75.38-2.55L1.28 6.61A11.99 11.99 0 0 0 0 12c0 1.93.46 3.75 1.28 5.39l3.66-2.84Z" />
                        <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.71-2.88c-1.08.72-2.45 1.16-4.22 1.16-3.34 0-6.19-1.86-7.06-4.52l-3.66 2.84C3.26 21.31 7.31 24 12 24Z" />
                      </svg>
                      <span>Sign in with Google</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => onEnterDemo('booker')}
                    className="inline-flex min-h-[48px] items-center justify-center gap-2 border border-[#f2ecdf]/25 px-6 py-3 text-sm font-medium text-[#f2ecdf] transition-colors hover:border-[#e2542c]"
                  >
                    <span>{WELCOME_CONFIG.guestCta}</span>
                    <ArrowRight className="h-4 w-4" />
                  </button>
                </div>
              </motion.div>

              <motion.aside
                initial={reducedMotion ? false : { opacity: 0, y: 20 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.6, delay: 0.12, ease: [0.16, 1, 0.3, 1] }}
                className="lg:col-span-4 lg:col-start-9 lg:self-end"
              >
                <div className="border-t border-[#f2ecdf]/20 pt-5">
                  <p className="text-sm font-medium text-[#f2ecdf]">The record before a date is released.</p>
                  <dl className="mt-4 space-y-4 text-sm">
                    <div className="border-t border-[#f2ecdf]/10 pt-4 first:border-t-0 first:pt-0">
                      <dt className="font-medium text-[#f2ecdf]">Live dates</dt>
                      <dd className="mt-1 text-[#c9c4b6]">
                        Selectable dates stay open. Booked and pending dates stay locked.
                      </dd>
                    </div>
                    <div className="border-t border-[#f2ecdf]/10 pt-4">
                      <dt className="font-medium text-[#f2ecdf]">Payment proof</dt>
                      <dd className="mt-1 text-[#c9c4b6]">
                        Owners review Mobile Money or bank evidence before a booking is confirmed.
                      </dd>
                    </div>
                    <div className="border-t border-[#f2ecdf]/10 pt-4">
                      <dt className="font-medium text-[#f2ecdf]">Verified listings</dt>
                      <dd className="mt-1 text-[#c9c4b6]">
                        Bot checks and admin review happen before a centre appears in search.
                      </dd>
                    </div>
                  </dl>
                  <div className="mt-6 flex items-start gap-3 border-t border-[#f2ecdf]/20 pt-5 text-sm text-[#c9c4b6]">
                    <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-[#e2542c]" />
                    <span>
                      Dates are held once payment is confirmed. Start a dispute from the same record if something changes.
                    </span>
                  </div>
                </div>
              </motion.aside>
            </div>

            <div className="mt-16 grid grid-cols-1 gap-6 border-t border-[#f2ecdf]/15 pt-6 sm:grid-cols-3">
              <div>
                <CalendarCheck className="h-5 w-5 text-[#e2542c]" />
                <p className="mt-3 text-sm font-medium text-[#f2ecdf]">Live availability</p>
                <p className="mt-1 text-sm text-[#c9c4b6]">
                  Free, booked, and pending dates are shown before you enter payment details.
                </p>
              </div>
              <div>
                <Building2 className="h-5 w-5 text-[#e2542c]" />
                <p className="mt-3 text-sm font-medium text-[#f2ecdf]">Owner confirmation</p>
                <p className="mt-1 text-sm text-[#c9c4b6]">
                  A centre owner reviews the request and decides before the date is locked.
                </p>
              </div>
              <div>
                <MapPin className="h-5 w-5 text-[#e2542c]" />
                <p className="mt-3 text-sm font-medium text-[#f2ecdf]">Exact location</p>
                <p className="mt-1 text-sm text-[#c9c4b6]">
                  Addresses, coordinates, and verified reviews are visible before you commit.
                </p>
              </div>
            </div>

            <a
              href="#entrance-booker"
              className="mt-8 inline-flex items-center gap-2 text-sm text-[#c9c4b6] transition-colors hover:text-[#f2ecdf]"
            >
              Scroll to the walkthrough
              <ChevronDown className="h-4 w-4" />
            </a>
          </section>

          <div className="mx-auto max-w-6xl space-y-16 px-4 pb-24 sm:px-8">
            <section
              id="entrance-booker"
              className="grid grid-cols-1 gap-8 border-t border-[#f2ecdf]/15 pt-10 lg:grid-cols-12"
            >
              <div className="lg:col-span-5">
                <h2 className="font-display text-3xl sm:text-4xl">Find a date, then confirm it.</h2>
                <p className="mt-4 max-w-md text-[#c9c4b6]">
                  Browse by country, region, and city. Inspect interior and exterior views, compare facilities, and
                  see which dates are free before you upload payment proof.
                </p>
                <button
                  type="button"
                  onClick={() => onEnterDemo('booker')}
                  className="mt-6 inline-flex min-h-[44px] items-center justify-center gap-2 bg-[#e2542c] px-5 py-2.5 text-sm font-semibold text-[#12140f] transition-colors hover:bg-[#f06b45]"
                >
                  Open the booker feed
                  <ArrowRight className="h-4 w-4" />
                </button>
              </div>
              <div className="border-t border-[#f2ecdf]/15 pt-8 lg:col-span-6 lg:col-start-7 lg:border-l lg:border-t-0 lg:pl-10 lg:pt-0">
                <p className="text-sm leading-relaxed text-[#c9c4b6]">
                  Reviews are published only by bookers with a confirmed reservation. The venue calendar shows
                  every hold, so you can see what is still available rather than guessing from a listing page.
                </p>
                <dl className="mt-6 grid grid-cols-2 gap-x-6 gap-y-4 text-sm">
                  <div>
                    <dt className="text-[#a39e90]">Capacity</dt>
                    <dd className="mt-1 font-medium text-[#f2ecdf]">Published per centre</dd>
                  </div>
                  <div>
                    <dt className="text-[#a39e90]">Facilities</dt>
                    <dd className="mt-1 font-medium text-[#f2ecdf]">Listed before booking</dd>
                  </div>
                  <div>
                    <dt className="text-[#a39e90]">Dates</dt>
                    <dd className="mt-1 font-medium text-[#f2ecdf]">Free, booked, pending</dd>
                  </div>
                  <div>
                    <dt className="text-[#a39e90]">Reviews</dt>
                    <dd className="mt-1 font-medium text-[#f2ecdf]">Confirmed bookings only</dd>
                  </div>
                </dl>
              </div>
            </section>

            <section
              id="entrance-owner"
              className="grid grid-cols-1 gap-8 border-t border-[#f2ecdf]/15 pt-10 lg:grid-cols-12"
            >
              <div className="lg:col-span-5">
                <h2 className="font-display text-3xl sm:text-4xl">List a centre, then keep it current.</h2>
                <p className="mt-4 max-w-md text-[#c9c4b6]">
                  Registration collects your settlement details and facilities. You control rates, calendar
                  dates, and the evidence bookers see.
                </p>
                <button
                  type="button"
                  onClick={() => onEnterDemo('owner')}
                  className="mt-6 inline-flex min-h-[44px] items-center justify-center gap-2 border border-[#f2ecdf]/25 px-5 py-2.5 text-sm font-semibold text-[#f2ecdf] transition-colors hover:border-[#e2542c]"
                >
                  Open the owner dashboard
                  <ArrowRight className="h-4 w-4" />
                </button>
              </div>
              <div className="border-t border-[#f2ecdf]/15 pt-8 lg:col-span-6 lg:col-start-7 lg:border-l lg:border-t-0 lg:pl-10 lg:pt-0">
                <p className="text-sm leading-relaxed text-[#c9c4b6]">
                  Confirm a payment and the date locks. If a booking goes wrong, open a dispute from the same
                  record and keep the audit trail with it.
                </p>
                <ul className="mt-6 space-y-3 text-sm">
                  <li className="flex items-start gap-3">
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#e2542c]" />
                    <span>Registration and verification status in one place.</span>
                  </li>
                  <li className="flex items-start gap-3">
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#e2542c]" />
                    <span>Daily rates and calendar dates updated without leaving the dashboard.</span>
                  </li>
                  <li className="flex items-start gap-3">
                    <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#e2542c]" />
                    <span>Payment proofs and disputes tracked from the same booking record.</span>
                  </li>
                </ul>
              </div>
            </section>

            <section id="entrance-verification" className="border-t border-[#f2ecdf]/15 pt-10">
              <h2 className="font-display text-3xl sm:text-4xl">Two checks before a date is released.</h2>
              <div className="mt-8 grid gap-x-10 gap-y-8 md:grid-cols-3">
                <div>
                  <CalendarCheck className="h-6 w-6 text-[#e2542c]" />
                  <h3 className="mt-4 font-display text-xl">Availability</h3>
                  <p className="mt-2 text-sm text-[#c9c4b6]">
                    Free, booked, and pending dates are visible on the venue calendar, not just on the listing.
                  </p>
                </div>
                <div>
                  <ShieldCheck className="h-6 w-6 text-[#e2542c]" />
                  <h3 className="mt-4 font-display text-xl">Verification</h3>
                  <p className="mt-2 text-sm text-[#c9c4b6]">
                    Every new centre goes through bot checks and admin review before it is listed.
                  </p>
                </div>
                <div>
                  <MapPin className="h-6 w-6 text-[#e2542c]" />
                  <h3 className="mt-4 font-display text-xl">Location</h3>
                  <p className="mt-2 text-sm text-[#c9c4b6]">
                    Street addresses, coordinates, and verified reviews are visible before you commit.
                  </p>
                </div>
              </div>
            </section>

            <section
              id="entrance-plans"
              className="flex flex-col gap-8 border-t border-[#f2ecdf]/15 pt-10 md:flex-row md:items-end md:justify-between"
            >
              <div className="max-w-2xl">
                <h2 className="font-display text-3xl sm:text-4xl">Start with a trial. Keep what works.</h2>
                <p className="mt-4 text-[#c9c4b6]">
                  New listings include a 14-day trial. The standard plan takes 10% of booking fees after that; the
                  Super Package adds featured placement. Terms are stated before you publish.
                </p>
              </div>
              <button
                type="button"
                onClick={() => openSignInGate('signup', 'owner')}
                className="inline-flex min-h-[48px] shrink-0 items-center justify-center gap-2 bg-[#e2542c] px-6 py-3 text-sm font-semibold text-[#12140f] transition-colors hover:bg-[#f06b45]"
              >
                Create a venue listing
                <ArrowRight className="h-4 w-4" />
              </button>
            </section>

            <footer className="flex flex-col gap-3 border-t border-[#f2ecdf]/15 pt-6 text-sm text-[#a39e90] sm:flex-row sm:items-center sm:justify-between">
              <span>© 2026 VENUZA. Event centres in four countries.</span>
              <div className="flex flex-wrap items-center gap-5">
                <a href="#entrance-booker" className="transition-colors hover:text-[#f2ecdf]">
                  Bookers
                </a>
                <a href="#entrance-owner" className="transition-colors hover:text-[#f2ecdf]">
                  Owners
                </a>
                <button
                  type="button"
                  onClick={() => onOpenTerms?.()}
                  className="underline underline-offset-4 transition-colors hover:text-[#f2ecdf]"
                >
                  Terms & Conditions
                </button>
              </div>
            </footer>
          </div>
</main>
      )}

      {/* ==================================================================== */}
      {/* INTERACTIVE SIGN-IN & ROLE GATE MODALS (FRAMER MOTION)               */}
      {/* ==================================================================== */}
      <AnimatePresence mode="wait">
        {gateStage === 'auth' && (
          <motion.main
            key="auth-modal"
            initial={reducedMotion ? false : { opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="relative z-20 flex min-h-screen items-center justify-center px-4 pt-20 pb-10"
          >
            <motion.div
              initial={reducedMotion ? false : { y: 26, scale: 0.96, opacity: 0 }}
              animate={{ y: 0, scale: 1, opacity: 1 }}
              exit={{ y: -20, scale: 0.96, opacity: 0 }}
              transition={{ type: 'spring', stiffness: 260, damping: 24 }}
              className={`w-full max-w-md rounded-2xl p-6 sm:p-8 ${glassSurface}`}
            >
              <div className="flex items-start justify-between gap-4 mb-5">
                <div>
                  <p className="text-sm font-medium text-[#e2542c]">
                    {authMode === 'signin' ? 'Welcome inside' : 'Create your Venuza pass'}
                  </p>
                  <h2 className="font-display text-2xl font-bold text-white mt-1">
                    {authMode === 'signin' ? 'Sign In to Venuza' : 'Create Account'}
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setGateStage('hero');
                    setDoorsPreviewOpen(false);
                  }}
                  aria-label="Close sign in"
                  className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-slate-400 hover:text-white"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>

              <div className="mb-5 grid grid-cols-2 gap-1 rounded-xl bg-white/5 p-1">
                <button
                  type="button"
                  onClick={() => {
                    setAuthMode('signin');
                    setFormErrors({});
                  }}
                  className={`min-h-[40px] rounded-lg text-xs font-semibold transition-colors ${
                    authMode === 'signin' ? 'bg-[#e2542c] text-[#0e1110]' : 'text-slate-300'
                  }`}
                >
                  Sign In
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAuthMode('signup');
                    setFormErrors({});
                  }}
                  className={`min-h-[40px] rounded-lg text-xs font-semibold transition-colors ${
                    authMode === 'signup' ? 'bg-[#e2542c] text-[#0e1110]' : 'text-slate-300'
                  }`}
                >
                  Create Account
                </button>
              </div>

              <button
                type="button"
                onClick={handleGoogleSignIn}
                disabled={authBusy || !useSupabaseClient}
                aria-describedby={!useSupabaseClient ? 'vz-google-config-notice' : undefined}
                className="flex min-h-[48px] w-full items-center justify-center gap-3 rounded-xl border border-white/15 bg-white px-5 py-3 text-sm font-semibold text-slate-900 transition-colors hover:bg-slate-100 disabled:cursor-not-allowed disabled:opacity-60"
              >
                <svg aria-hidden="true" viewBox="0 0 24 24" className="h-5 w-5 shrink-0">
                  <path fill="#EA4335" d="M12 5c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 1.09 14.97 0 12 0 7.31 0 3.26 2.69 1.28 6.61l3.66 2.84C5.81 6.86 8.66 5 12 5Z" />
                  <path fill="#4285F4" d="M23.49 12.27c0-.79-.07-1.54-.19-2.27H12v4.51h6.47c-.29 1.48-1.14 2.73-2.4 3.58l3.71 2.88c2.17-2 3.71-4.94 3.71-8.7Z" />
                  <path fill="#FBBC05" d="M4.94 14.55A7.2 7.2 0 0 1 4.56 12c0-.89.15-1.75.38-2.55L1.28 6.61A11.99 11.99 0 0 0 0 12c0 1.93.46 3.75 1.28 5.39l3.66-2.84Z" />
                  <path fill="#34A853" d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.71-2.88c-1.08.72-2.45 1.16-4.22 1.16-3.34 0-6.19-1.86-7.06-4.52l-3.66 2.84C3.26 21.31 7.31 24 12 24Z" />
                </svg>
                Continue with Google
              </button>

              {!useSupabaseClient && (
                <p
                  id="vz-google-config-notice"
                  role="status"
                  className="mt-2 rounded-xl border border-amber-400/20 bg-amber-400/5 px-3 py-2 text-xs leading-relaxed text-amber-100/80"
                >
                  Google sign-in is unavailable until Supabase is configured for this deployment.
                  Add the Vite Supabase URL and publishable key, plus the server Supabase URL and
                  service-role key, in Vercel, then redeploy.
                </p>
              )}

              {useSupabaseClient && (
                <>
                  {oauthFallbackUrl && (
                    <a
                      href={oauthFallbackUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="mt-2.5 flex min-h-[44px] w-full items-center justify-center rounded-xl border border-[#e2542c]/40 bg-[#e2542c]/15 px-4 text-xs font-semibold text-[#f06b45] hover:bg-[#e2542c]/25"
                    >
                      Open Google Sign-In in New Tab
                    </a>
                  )}

                  <div className="my-4 flex items-center gap-3 text-xs text-[#a39e90]">
                    <span className="h-px flex-1 bg-white/10" />
                    or continue with email
                    <span className="h-px flex-1 bg-white/10" />
                  </div>

                  <div className="mb-4 grid grid-cols-2 gap-1 rounded-xl border border-white/10 bg-[#0e1110]/60 p-1">
                    <button
                      type="button"
                      disabled={authBusy}
                      onClick={() => {
                        setEmailMethod('password');
                        setFormErrors({});
                        setAuthError('');
                      }}
                      className={`min-h-[36px] rounded-lg text-xs font-medium transition-colors ${
                        emailMethod === 'password'
                          ? 'bg-white/15 text-white'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      Password
                    </button>
                    <button
                      type="button"
                      disabled={authBusy}
                      onClick={() => {
                        setEmailMethod('code');
                        setFormErrors({});
                        setAuthError('');
                      }}
                      className={`min-h-[36px] rounded-lg text-xs font-medium transition-colors ${
                        emailMethod === 'code'
                          ? 'bg-white/15 text-white'
                          : 'text-slate-400 hover:text-slate-200'
                      }`}
                    >
                      Email Code / Link
                    </button>
                  </div>
                </>
              )}

              <form onSubmit={handleAuthSubmit} noValidate className="space-y-4">
                {authMode === 'signup' && (
                  <div className="relative">
                    <input
                      id="vz-fullname"
                      type="text"
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder=" "
                      className="peer w-full rounded-xl border border-white/15 bg-[#0e1110]/85 px-4 pt-6 pb-2.5 text-sm text-white placeholder-transparent focus:border-[#e2542c] focus:outline-none"
                    />
                    <label
                      htmlFor="vz-fullname"
                      className="pointer-events-none absolute left-4 top-2 text-[11px] font-medium text-[#e2542c] transition-all peer-placeholder-shown:top-4 peer-placeholder-shown:text-sm peer-placeholder-shown:text-slate-400 peer-focus:top-2 peer-focus:text-[11px] peer-focus:text-[#e2542c]"
                    >
                      Full name
                    </label>
                    {formErrors.fullName && (
                      <p className="mt-1 text-xs text-red-400">{formErrors.fullName}</p>
                    )}
                  </div>
                )}

                <div className="relative">
                  <input
                    id="vz-id"
                    type="email"
                    value={identifier}
                    onChange={(e) => setIdentifier(e.target.value)}
                    disabled={authBusy}
                    placeholder=" "
                    className="peer w-full rounded-xl border border-white/15 bg-[#0e1110]/85 px-4 pt-6 pb-2.5 text-sm text-white placeholder-transparent focus:border-[#e2542c] focus:outline-none"
                  />
                  <label
                    htmlFor="vz-id"
                    className="pointer-events-none absolute left-4 top-2 text-[11px] font-medium text-[#e2542c] transition-all peer-placeholder-shown:top-4 peer-placeholder-shown:text-sm peer-placeholder-shown:text-slate-400 peer-focus:top-2 peer-focus:text-[11px] peer-focus:text-[#e2542c]"
                  >
                    Email address
                  </label>
                  {formErrors.identifier && (
                    <p className="mt-1 text-xs text-red-400">{formErrors.identifier}</p>
                  )}
                </div>

                {useSupabaseClient && emailMethod === 'password' && (
                  <div className="relative">
                    <input
                      id="vz-password"
                      type="password"
                      autoComplete={authMode === 'signup' ? 'new-password' : 'current-password'}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      disabled={authBusy}
                      placeholder=" "
                      className="peer w-full rounded-xl border border-white/15 bg-[#0e1110]/85 px-4 pt-6 pb-2.5 text-sm text-white placeholder-transparent focus:border-[#e2542c] focus:outline-none"
                    />
                    <label
                      htmlFor="vz-password"
                      className="pointer-events-none absolute left-4 top-2 text-[11px] font-medium text-[#e2542c] transition-all peer-placeholder-shown:top-4 peer-placeholder-shown:text-sm peer-placeholder-shown:text-slate-400 peer-focus:top-2 peer-focus:text-[11px] peer-focus:text-[#e2542c]"
                    >
                      Password
                    </label>
                    {formErrors.password && (
                      <p className="mt-1 text-xs text-red-400">{formErrors.password}</p>
                    )}
                  </div>
                )}

                {authMode === 'signup' && (
                  <div className="space-y-2">
                    <p className="text-xs text-slate-400">Choose your starting workspace</p>
                    <div className="grid grid-cols-2 gap-2">
                      {(['booker', 'owner'] as const).map((role) => (
                        <button
                          key={role}
                          type="button"
                          disabled={authBusy}
                          onClick={() => setSelectedRole(role)}
                          className={`min-h-[40px] rounded-xl border text-xs font-semibold ${
                            selectedRole === role
                              ? 'border-[#e2542c] bg-[#e2542c]/15 text-[#f06b45]'
                              : 'border-white/10 bg-white/5 text-slate-300'
                          }`}
                        >
                          {role === 'booker' ? 'Booker' : 'Venue owner'}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {authError && <p role="alert" className="text-xs text-red-300">{authError}</p>}

                <div
                  className={`rounded-xl border p-3 transition-colors ${
                    formErrors.termsAccepted
                      ? 'border-red-400/60 bg-red-500/10'
                      : 'border-white/10 bg-[#0e1110]/60'
                  }`}
                >
                  <label
                    htmlFor="vz-auth-terms"
                    className="flex items-start gap-2.5 cursor-pointer select-none min-h-[28px]"
                  >
                    <input
                      id="vz-auth-terms"
                      type="checkbox"
                      checked={termsAccepted}
                      disabled={authBusy}
                      onChange={(e) => {
                        setTermsAccepted(e.target.checked);
                        if (e.target.checked) {
                          setFormErrors((prev) => ({ ...prev, termsAccepted: undefined }));
                          setAuthError('');
                        }
                      }}
                      className="mt-0.5 h-4 w-4 shrink-0 rounded border-white/30 bg-[#0e1110] accent-[#e2542c] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#e2542c]"
                    />
                    <span className="text-xs text-slate-300 leading-relaxed">
                      I agree to the{' '}
                      <button
                        type="button"
                        onClick={(ev) => {
                          ev.preventDefault();
                          ev.stopPropagation();
                          onOpenTerms?.(() => {
                            setTermsAccepted(true);
                            setFormErrors((prev) => ({ ...prev, termsAccepted: undefined }));
                            setAuthError('');
                          });
                        }}
                        className="text-[#e2542c] hover:text-[#f06b45] underline underline-offset-2 font-medium"
                      >
                        Venuza Terms & Conditions
                      </button>
                      .
                    </span>
                  </label>
                  {formErrors.termsAccepted && (
                    <p role="alert" className="mt-1.5 text-xs text-red-300">
                      {formErrors.termsAccepted}
                    </p>
                  )}
                </div>

                <button
                  type="submit"
                  disabled={authBusy}
                  className="w-full min-h-[48px] rounded-xl bg-[#e2542c] px-5 py-3 text-sm font-semibold text-[#0e1110] hover:bg-[#f06b45] transition-colors disabled:opacity-60"
                >
                  {authBusy
                    ? useSupabaseClient && emailMethod === 'code'
                      ? 'Sending code…'
                      : 'Signing in…'
                    : useSupabaseClient && emailMethod === 'code'
                      ? 'Email me a sign-in code'
                      : authMode === 'signin'
                        ? 'Sign In to Venuza'
                        : 'Create Account & Continue'}
                </button>
              </form>
            </motion.div>
          </motion.main>
        )}

        {gateStage === 'verify' && (
          <motion.main
            key="verify-modal"
            initial={reducedMotion ? false : { opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            className="relative z-20 flex min-h-screen items-center justify-center px-4 pt-20 pb-12"
          >
            <div className={`w-full max-w-md rounded-2xl p-8 ${glassSurface}`}>
              <div className="text-center">
                <p className="text-sm font-medium text-[#e2542c]">
                  Verify your email
                </p>
                <h2 className="mt-2 font-display text-2xl font-bold text-white">
                  Enter your six-digit code
                </h2>
                <p className="mt-2 text-sm text-slate-300">
                  {authNotice || `We sent a sign-in code or link to ${signedUser.identifier}.`}
                </p>
              </div>
              <form onSubmit={verifyEmailOtp} className="mt-6 space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => setGateStage('auth')}
                    className="text-xs text-slate-400 hover:text-white"
                  >
                    Change email or method
                  </button>
                  <button
                    type="button"
                    disabled={authBusy}
                    onClick={() => void resendOtp()}
                    className="text-xs font-medium text-[#e2542c] hover:text-[#f06b45] disabled:opacity-50"
                  >
                    Resend email
                  </button>
                </div>
                <input
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={6}
                  value={otp}
                  onChange={(event) => setOtp(event.target.value.replace(/\D/g, ''))}
                  aria-label="Six-digit email code"
                  className="w-full rounded-xl border border-white/15 bg-[#0e1110]/85 px-4 py-3 text-center font-mono-num text-xl tracking-[0.5em] text-white focus:border-[#e2542c] focus:outline-none"
                />
                {authError && <p role="alert" className="text-xs text-red-300">{authError}</p>}
                <button
                  type="submit"
                  disabled={authBusy}
                  className="w-full min-h-[48px] rounded-xl bg-[#e2542c] px-5 py-3 text-sm font-semibold text-[#0e1110] hover:bg-[#f06b45] disabled:opacity-60"
                >
                  {authBusy ? 'Verifying…' : 'Verify and continue'}
                </button>
              </form>
            </div>
          </motion.main>
        )}

        {gateStage === 'ready' && (
          <motion.main
            key="ready-modal"
            initial={reducedMotion ? false : { opacity: 0, scale: 0.97 }}
            animate={{ opacity: 1, scale: 1 }}
            className="relative z-20 flex min-h-screen items-center justify-center px-4 pt-20 pb-10"
          >
            <div className={`w-full max-w-md rounded-2xl p-8 text-center ${glassSurface}`}>
              <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-[#e2542c]/15 text-[#e2542c]">
                <CheckCircle2 className="h-8 w-8" />
              </div>
              <h2 className="font-display text-2xl font-bold text-white">
                {verifiedUser?.role === 'booker'
                  ? 'Continue to Booker dashboard'
                  : verifiedUser?.role === 'owner'
                    ? 'Continue to Owner dashboard'
                    : 'Continue to Admin console'}
              </h2>
              <p className="mt-2 text-sm text-slate-300">
                The doors are open — step into your Venuza workspace.
              </p>
              <div className="mt-6 flex flex-col gap-3">
                <button
                  type="button"
                  onClick={enterDashboard}
                  className="w-full min-h-[48px] inline-flex items-center justify-center gap-2 rounded-xl bg-[#e2542c] px-6 py-3 text-sm font-semibold text-[#0e1110] hover:bg-[#f06b45]"
                >
                  <span>Enter Workspace</span>
                  <ArrowRight className="h-4 w-4" />
                </button>
              </div>
            </div>
          </motion.main>
        )}
      </AnimatePresence>
    </div>
  );
};
