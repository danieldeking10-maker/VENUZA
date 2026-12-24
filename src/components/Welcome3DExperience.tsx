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
  Star,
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
  headline: 'Step Inside Extraordinary Venues',
  tagline: 'Find the right venue for conferences, shows, weddings, and grand galas.',
  primaryCta: 'Sign In / Get Started',
  guestCta: 'Preview the Demo',
  colors: {
    obsidian: '#0B0F19',
    gold: '#F5C04A',
    goldBright: '#FFD166',
    carpet: '#4C1125',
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
      setSupabaseReady(Boolean(getSupabaseClient()));
    });
    return () => {
      active = false;
    };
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
    ? 'bg-[#0e1326] border border-[var(--line-strong)]'
    : 'bg-[#0e1326]/95 border border-[var(--line-strong)]';

  const staticFallback = (
    <div className="h-full w-full flex items-center justify-center bg-[var(--bg)]">
      <div className="w-72 h-72 rounded-t-full border border-[var(--line-strong)] bg-[var(--surface)]" />
    </div>
  );

  return (
    <div className="relative min-h-screen bg-[#0B0F19] text-white">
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
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-[#0a0b1e]/45"
        />
      </div>

      {/* ==================================================================== */}
      {/* TOP NAVIGATION BAR (3-Zone Contract)                                 */}
      {/* ==================================================================== */}
      <header className="fixed top-0 left-0 right-0 z-30 border-b border-[var(--line)] bg-[var(--bg)]/95">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-8 px-4 sm:px-8 h-16">
          <button
            type="button"
            onClick={() => {
              setGateStage('hero');
              setDoorsPreviewOpen(false);
            }}
            className="inline-flex items-center gap-2.5 min-h-[44px] font-display text-xl font-bold tracking-[0.14em] text-[var(--text)] hover:text-[var(--accent)] transition-colors whitespace-nowrap shrink-0"
          >
            <img
              src="/venuza-favicon.jpg"
              alt=""
              width={36}
              height={36}
              aria-hidden="true"
              className="h-9 w-9 rounded-full border border-white/15 object-cover"
            />
            {WELCOME_CONFIG.brandName}
          </button>

          {gateStage === 'hero' && (
            <nav aria-label="Welcome navigation" className="hidden md:flex items-center gap-7 text-sm font-medium text-[var(--text-soft)]">
              <a href="#entrance-booker" className="min-h-[44px] inline-flex items-center hover:text-[var(--text)] transition-colors whitespace-nowrap shrink-0">
                Bookers
              </a>
              <a href="#entrance-owner" className="min-h-[44px] inline-flex items-center hover:text-[var(--text)] transition-colors whitespace-nowrap shrink-0">
                Centre Owners
              </a>
              <a href="#entrance-verification" className="min-h-[44px] inline-flex items-center hover:text-[var(--text)] transition-colors whitespace-nowrap shrink-0">
                Verification
              </a>
              <a href="#entrance-plans" className="min-h-[44px] inline-flex items-center hover:text-[var(--text)] transition-colors whitespace-nowrap shrink-0">
                Plans
              </a>
            </nav>
          )}

          <div className="shrink-0">
            {gateStage === 'hero' ? (
              <button
                type="button"
                onClick={() => openSignInGate('signin')}
                className="min-h-[44px] rounded-lg bg-[var(--accent)] px-4 py-2 text-xs sm:text-sm font-semibold text-[var(--accent-ink)] hover:bg-[var(--accent-hover)] transition-colors whitespace-nowrap shrink-0"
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
                className="min-h-[44px] rounded-lg border border-[var(--line-strong)] px-4 py-2 text-xs sm:text-sm font-medium text-[var(--text)] hover:border-[var(--text-soft)] transition-colors whitespace-nowrap shrink-0"
              >
                Back to Entrance
              </button>
            )}
          </div>
        </div>
      </header>

      {/* ==================================================================== */}
      {/* HERO OVERLAY & SCROLLABLE ARCHITECTURAL SHOWCASE                     */}
      {/* ==================================================================== */}
      {gateStage === 'hero' && (
        <main className="relative z-10">
          <section className="relative flex min-h-screen flex-col justify-between pt-24 pb-12 px-4 sm:px-8 mx-auto max-w-7xl">
            {/* Floating Preview Cards flanking the Grand Entrance */}
            <div className="hidden lg:flex items-start justify-between gap-6 pt-4 pointer-events-none">
              <motion.div
                initial={reducedMotion ? false : { opacity: 0, x: -16 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ duration: 0.35, delay: 0.15 }}
                className={`pointer-events-auto w-64 rounded-xl p-4 ${glassSurface}`}
              >
                <p className="text-xs text-[var(--text-muted)]">Accra featured hall</p>
                <p className="font-display text-xl font-semibold text-[var(--text)] mt-1">Aurum Grand Dome</p>
                <p className="mt-1 text-xs text-[var(--text-soft)] flex items-center gap-3">
                  <span className="font-mono-num">1,200 cap</span>
                  <span className="inline-flex items-center gap-1 text-[var(--text)]">
                    <Star className="h-3.5 w-3.5 fill-[var(--accent)] text-[var(--accent)]" /> 4.9
                  </span>
                </p>
              </motion.div>

              <motion.div
                initial={reducedMotion ? false : { opacity: 0, x: 16 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ duration: 0.35, delay: 0.22 }}
                className={`pointer-events-auto w-64 rounded-xl p-4 ${glassSurface}`}
              >
                <p className="text-xs text-[var(--text-muted)]">Date protection</p>
                <p className="font-display text-xl font-semibold text-[var(--text)] mt-1">
                  Live calendar &amp; verified receipts
                </p>
                <p className="mt-1 text-xs text-[var(--text-soft)]">
                  Confirmed dates lock automatically after payment verification.
                </p>
              </motion.div>
            </div>

            {/* Center-Bottom Hero Headline & Entrance CTAs */}
            <motion.div
              initial={reducedMotion ? false : { opacity: 0, y: 16 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.38, ease: [0.16, 1, 0.3, 1] }}
              className="mt-auto mx-auto max-w-3xl text-center"
            >
              <h1 className="font-display text-5xl sm:text-6xl font-semibold tracking-tight text-[var(--text)] text-balance leading-[1.04]">
                {WELCOME_CONFIG.headline}
              </h1>
              <p className="mt-4 text-base sm:text-lg text-[var(--text-soft)] max-w-xl mx-auto">
                {WELCOME_CONFIG.tagline} Conferences, shows, weddings, and grand galas with locked dates and direct payment receipts.
              </p>

              {initialAuthError && (
                <div
                  role="alert"
                  className="mb-4 mt-4 flex items-center justify-between gap-3 rounded-xl border border-red-400/35 bg-red-950/90 px-4 py-3 text-left text-xs text-red-200"
                >
                  <span>{initialAuthError}</span>
                  <button
                    type="button"
                    onClick={() => onClearAuthError?.()}
                    aria-label="Dismiss sign-in error"
                    className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center text-red-300 hover:text-white"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>
              )}

              <div className="mt-7 flex flex-col sm:flex-row items-center justify-center gap-3.5">
                <button
                  type="button"
                  onMouseEnter={() => setDoorsPreviewOpen(true)}
                  onMouseLeave={() => setDoorsPreviewOpen(false)}
                  onClick={() => openSignInGate('signin')}
                  className="w-full sm:w-auto min-h-[48px] inline-flex items-center justify-center gap-2 rounded-lg bg-[var(--accent)] px-7 py-3 text-sm sm:text-base font-semibold text-[var(--accent-ink)] hover:bg-[var(--accent-hover)] active:scale-[0.98] transition-colors transition-transform whitespace-nowrap shrink-0"
                >
                  <DoorOpen className="h-4 w-4" />
                  <span>{activeUser ? 'Enter Your Workspace' : WELCOME_CONFIG.primaryCta}</span>
                </button>
                {!activeUser && (
                  <button
                    type="button"
                    onClick={() => openSignInGate('signin')}
                    className="w-full sm:w-auto min-h-[48px] inline-flex items-center justify-center gap-2.5 rounded-lg border border-white/20 bg-white px-6 py-3 text-sm sm:text-base font-semibold text-slate-900 hover:bg-slate-100 active:scale-[0.98] transition-colors transition-transform whitespace-nowrap shrink-0"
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
                  className="w-full sm:w-auto min-h-[48px] inline-flex items-center justify-center gap-2 rounded-lg border border-[var(--line-strong)] bg-[var(--surface)] px-6 py-3 text-sm sm:text-base font-medium text-[var(--text)] hover:border-[var(--text-soft)] transition-colors whitespace-nowrap shrink-0"
                >
                  <span>{WELCOME_CONFIG.guestCta}</span>
                  <ArrowRight className="h-4 w-4" />
                </button>
              </div>

              <a
                href="#entrance-booker"
                className="mt-7 min-h-[44px] inline-flex flex-col items-center justify-center gap-1 text-xs text-[var(--text-soft)] hover:text-[var(--text)] transition-colors"
              >
                <span>Scroll to walk inside</span>
                <ChevronDown className="h-4 w-4" />
              </a>
            </motion.div>
          </section>

          {/* Scrollable Walkthrough Chapters paired with 3D Door Walk-In */}
          <div className="mx-auto max-w-6xl px-4 sm:px-8 pb-24 space-y-12">
            <motion.section
              id="entrance-booker"
              initial={reducedMotion ? false : { opacity: 0, y: 24 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.3 }}
              transition={{ duration: 0.5 }}
              className="grid grid-cols-1 lg:grid-cols-12 gap-6"
            >
              <div className={`lg:col-span-6 rounded-xl p-6 sm:p-8 ${glassSurface}`}>
                <h2 className="font-display text-3xl font-semibold text-[var(--text)]">
                  Filter by country, region, and event type
                </h2>
                <p className="mt-3 text-base text-[var(--text-soft)] leading-relaxed">
                  Browse verified venues across Accra, Kumasi, Lagos, and London. Inspect interior and
                  exterior views, check open green dates versus locked red booked dates, and verify payment directly.
                </p>
                <button
                  type="button"
                  onClick={() => onEnterDemo('booker')}
                  className="mt-5 min-h-[44px] rounded-lg bg-[var(--accent)] px-5 py-2.5 text-sm font-semibold text-[var(--accent-ink)] hover:bg-[var(--accent-hover)]"
                >
                  Open Booker Feed
                </button>
              </div>
            </motion.section>

            <motion.section
              id="entrance-owner"
              initial={reducedMotion ? false : { opacity: 0, y: 16 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, amount: 0.3 }}
              transition={{ duration: 0.35 }}
              className="grid grid-cols-1 lg:grid-cols-12 gap-6"
            >
              <div className={`lg:col-start-7 lg:col-span-6 rounded-xl p-6 sm:p-8 ${glassSurface}`}>
                <h2 className="font-display text-3xl font-semibold text-[var(--text)]">
                  List your venue and lock bookings live
                </h2>
                <p className="mt-3 text-base text-[var(--text-soft)] leading-relaxed">
                  Register with your MoMo or bank settlement details, review verification checks,
                  update daily rates, and prevent double-bookings across your calendar.
                </p>
                <button
                  type="button"
                  onClick={() => onEnterDemo('owner')}
                  className="mt-5 min-h-[44px] rounded-lg border border-[var(--line-strong)] bg-[var(--surface-raised)] px-5 py-2.5 text-sm font-semibold text-[var(--text)] hover:border-[var(--text-soft)]"
                >
                  Open Owner Dashboard
                </button>
              </div>
            </motion.section>

            <section id="entrance-verification" className="grid grid-cols-1 md:grid-cols-12 gap-5">
              <div className={`md:col-span-5 rounded-xl p-6 ${glassSurface}`}>
                <CalendarCheck className="h-5 w-5 text-[var(--text-soft)] mb-3" />
                <h3 className="font-display text-2xl font-semibold text-[var(--text)]">Green vs. red availability</h3>
                <p className="mt-2 text-sm text-[var(--text-soft)]">
                  Color-coded calendars separate open dates from permanently locked confirmed bookings.
                </p>
              </div>
              <div className={`md:col-span-4 rounded-xl p-6 ${glassSurface}`}>
                <ShieldCheck className="h-5 w-5 text-[var(--text-soft)] mb-3" />
                <h3 className="font-display text-2xl font-semibold text-[var(--text)]">Direct payment verification</h3>
                <p className="mt-2 text-sm text-[var(--text-soft)]">
                  Every listing undergoes review, and receipts issue only after independent payment confirmation.
                </p>
              </div>
              <div className={`md:col-span-3 rounded-xl p-6 ${glassSurface}`}>
                <MapPin className="h-5 w-5 text-[var(--text-soft)] mb-3" />
                <h3 className="font-display text-2xl font-semibold text-[var(--text)]">Exact location pins</h3>
                <p className="mt-2 text-sm text-[var(--text-soft)]">
                  Check street addresses, map pins, and verified reviews before booking.
                </p>
              </div>
            </section>

            <section
              id="entrance-plans"
              className={`rounded-xl p-6 sm:p-10 flex flex-col md:flex-row items-start md:items-center justify-between gap-6 ${glassSurface}`}
            >
              <div>
                <h2 className="font-display text-3xl font-semibold text-[var(--text)]">
                  14-day free trial for every new venue
                </h2>
                <p className="text-base text-[var(--text-soft)] mt-2 max-w-xl">
                  Standard and Super packages start at 10% monthly booking fee after the trial, with 15-month savings available on the Super plan.
                </p>
              </div>
              <button
                type="button"
                onClick={() => openSignInGate('signin')}
                className="min-h-[48px] rounded-lg bg-[var(--accent)] px-6 py-3 text-sm font-semibold text-[var(--accent-ink)] hover:bg-[var(--accent-hover)] whitespace-nowrap shrink-0"
              >
                {WELCOME_CONFIG.primaryCta}
              </button>
            </section>

            <footer className="pt-6 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-[var(--text-muted)]">
              <span>© 2026 Venuza Event Centres. All rights reserved.</span>
              <div className="flex items-center gap-4">
                <a href="#entrance-booker" className="min-h-[44px] inline-flex items-center hover:text-[var(--text)] transition-colors">
                  Bookers
                </a>
                <a href="#entrance-owner" className="min-h-[44px] inline-flex items-center hover:text-[var(--text)] transition-colors">
                  Owners
                </a>
                <button
                  type="button"
                  onClick={() => onOpenTerms?.()}
                  className="min-h-[44px] inline-flex items-center text-[var(--text-soft)] hover:text-[var(--text)] underline underline-offset-4 transition-colors"
                >
                  Terms &amp; Conditions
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
                  <h2 className="font-display text-3xl font-semibold text-[var(--text)]">
                    {authMode === 'signin' ? 'Sign in to Venuza' : 'Create your account'}
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setGateStage('hero');
                    setDoorsPreviewOpen(false);
                  }}
                  aria-label="Close sign in"
                  className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-lg text-[var(--text-muted)] hover:text-[var(--text)]"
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
                  className={`min-h-[44px] rounded-lg text-xs font-semibold transition-colors ${
                    authMode === 'signin' ? 'bg-[#f5c04a] text-[#0a0b1e]' : 'text-slate-300'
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
                  className={`min-h-[44px] rounded-lg text-xs font-semibold transition-colors ${
                    authMode === 'signup' ? 'bg-[#f5c04a] text-[#0a0b1e]' : 'text-slate-300'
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
                      className="mt-2.5 flex min-h-[44px] w-full items-center justify-center rounded-xl border border-[#F59E0B]/40 bg-[#F59E0B]/15 px-4 text-xs font-semibold text-[#FBBF24] hover:bg-[#F59E0B]/25"
                    >
                      Open Google Sign-In in New Tab
                    </a>
                  )}

                  <div className="my-4 flex items-center gap-3 text-xs text-[var(--text-muted)]">
                    <span className="h-px flex-1 bg-white/10" />
                    or continue with email
                    <span className="h-px flex-1 bg-white/10" />
                  </div>

                  <div className="mb-4 grid grid-cols-2 gap-1 rounded-lg border border-[var(--line)] bg-[var(--bg)] p-1">
                    <button
                      type="button"
                      disabled={authBusy}
                      onClick={() => {
                        setEmailMethod('password');
                        setFormErrors({});
                        setAuthError('');
                      }}
                      className={`min-h-[44px] rounded-md text-xs font-medium transition-colors ${
                        emailMethod === 'password'
                          ? 'bg-[var(--surface-raised)] text-[var(--text)]'
                          : 'text-[var(--text-muted)] hover:text-[var(--text)]'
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
                      className={`min-h-[44px] rounded-md text-xs font-medium transition-colors ${
                        emailMethod === 'code'
                          ? 'bg-[var(--surface-raised)] text-[var(--text)]'
                          : 'text-[var(--text-muted)] hover:text-[var(--text)]'
                      }`}
                    >
                      Email Code / Link
                    </button>
                  </div>
                </>
              )}

              <form onSubmit={handleAuthSubmit} noValidate className="space-y-4">
                {authMode === 'signup' && (
                  <div className="space-y-1.5">
                    <label htmlFor="vz-fullname" className="block text-xs font-medium text-[var(--text-soft)]">
                      Full name
                    </label>
                    <input
                      id="vz-fullname"
                      type="text"
                      autoComplete="name"
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="Ama Mensah"
                      className="vz-input w-full min-h-[44px] px-4 py-2.5 text-sm"
                    />
                    {formErrors.fullName && (
                      <p className="mt-1 text-xs text-red-400">{formErrors.fullName}</p>
                    )}
                  </div>
                )}

                <div className="space-y-1.5">
                  <label htmlFor="vz-id" className="block text-xs font-medium text-[var(--text-soft)]">
                    Email address
                  </label>
                  <input
                    id="vz-id"
                    type="email"
                    autoComplete="email"
                    value={identifier}
                    onChange={(e) => setIdentifier(e.target.value)}
                    disabled={authBusy}
                    placeholder="you@example.com"
                    className="vz-input w-full min-h-[44px] px-4 py-2.5 text-sm"
                  />
                  {formErrors.identifier && (
                    <p className="mt-1 text-xs text-red-400">{formErrors.identifier}</p>
                  )}
                </div>

                {useSupabaseClient && emailMethod === 'password' && (
                  <div className="space-y-1.5">
                    <label htmlFor="vz-password" className="block text-xs font-medium text-[var(--text-soft)]">
                      Password
                    </label>
                    <input
                      id="vz-password"
                      type="password"
                      autoComplete={authMode === 'signup' ? 'new-password' : 'current-password'}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      disabled={authBusy}
                      placeholder="••••••••"
                      className="vz-input w-full min-h-[44px] px-4 py-2.5 text-sm"
                    />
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
                          className={`min-h-[44px] rounded-xl border text-xs font-semibold ${
                            selectedRole === role
                              ? 'border-[#f5c04a] bg-[#f5c04a]/15 text-[#f5c04a]'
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
                      : 'border-white/10 bg-[#0B0F19]/60'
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
                      className="mt-0.5 h-4 w-4 shrink-0 rounded border-white/30 bg-[#0B0F19] accent-[#F59E0B] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F59E0B]"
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
                        className="text-[#F59E0B] hover:text-[#FBBF24] underline underline-offset-2 font-medium"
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
                  className="w-full min-h-[48px] rounded-xl bg-[#F59E0B] px-5 py-3 text-sm font-semibold text-[#0B0F19] hover:bg-[#FBBF24] transition-colors disabled:opacity-60"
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
            <div className={`w-full max-w-md rounded-xl p-8 ${glassSurface}`}>
              <div className="text-center">
                <h2 className="font-display text-3xl font-semibold text-[var(--text)]">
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
                    className="text-xs font-medium text-[#F59E0B] hover:text-[#FBBF24] disabled:opacity-50"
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
                  className="vz-input w-full min-h-[48px] px-4 py-3 text-center font-mono-num text-xl tracking-[0.5em]"
                />
                {authError && <p role="alert" className="text-xs text-red-300">{authError}</p>}
                <button
                  type="submit"
                  disabled={authBusy}
                  className="w-full min-h-[48px] rounded-xl bg-[#F59E0B] px-5 py-3 text-sm font-semibold text-[#0B0F19] hover:bg-[#FBBF24] disabled:opacity-60"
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
              <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-[#F59E0B]/15 text-[#F59E0B]">
                <CheckCircle2 className="h-8 w-8" />
              </div>
              <h2 className="font-display text-2xl font-bold text-white">
                {verifiedUser?.role === 'booker'
                  ? 'Continue to Booker dashboard'
                  : verifiedUser?.role === 'owner'
                    ? 'Continue to Owner dashboard'
                    : 'Continue to Admin console'}
              </h2>
              <p className="mt-2 text-sm text-[var(--text-soft)]">
                Your account is verified. Continue into your Venuza workspace.
              </p>
              <div className="mt-6 flex flex-col gap-3">
                <button
                  type="button"
                  onClick={enterDashboard}
                  className="w-full min-h-[48px] inline-flex items-center justify-center gap-2 rounded-xl bg-[#F59E0B] px-6 py-3 text-sm font-semibold text-[#0B0F19] hover:bg-[#FBBF24]"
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
