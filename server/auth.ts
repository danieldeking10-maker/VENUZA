import { createHmac, randomBytes, timingSafeEqual } from 'crypto';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { NextFunction, Request, RequestHandler, Response } from 'express';
import type { UserRole } from '../src/types/venuza.js';
import type { AuthDatabase } from './auth-database.types.js';

export interface AuthenticatedUser {
  id: string;
  email: string;
  fullName: string;
  phone: string;
  role: UserRole;
  roles: UserRole[];
}

declare global {
  namespace Express {
    interface Request {
      authUser?: AuthenticatedUser;
    }
  }
}

let adminClient: SupabaseClient<AuthDatabase> | undefined;

export function getSupabaseUrl(): string | undefined {
  const raw =
    process.env.SUPABASE_URL ||
    process.env.VITE_SUPABASE_URL ||
    process.env.NEXT_PUBLIC_SUPABASE_URL;
  return raw?.trim() || undefined;
}

export function getSupabasePublishableKey(): string | undefined {
  const raw =
    process.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
    process.env.VITE_SUPABASE_ANON_KEY ||
    process.env.VITE_SUPABASE_KEY ||
    process.env.SUPABASE_PUBLISHABLE_KEY ||
    process.env.SUPABASE_ANON_KEY ||
    process.env.SUPABASE_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  return raw?.trim() || undefined;
}

export function hasSupabaseServerCredentials(): boolean {
  return Boolean(getSupabaseUrl() && process.env.SUPABASE_SERVICE_ROLE_KEY?.trim());
}

const EPHEMERAL_DEV_SECRET = randomBytes(32).toString('hex');

function getLocalTokenSecret(): string {
  const explicit = process.env.LOCAL_AUTH_SECRET?.trim();
  if (explicit) return explicit;
  const seed =
    process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() ||
    process.env.GOOGLE_CLIENT_SECRET?.trim();
  if (seed) {
    return createHmac('sha256', 'venuza-session-key-derivation').update(seed).digest('hex');
  }
  return EPHEMERAL_DEV_SECRET;
}

const localUsersById = new Map<string, AuthenticatedUser>([
  [
    'owner-demo',
    {
      id: 'owner-demo',
      email: 'partner@venuza.example',
      fullName: 'Kwame Mensah-Bonsu',
      phone: '+233 24 881 4920',
      role: 'owner',
      roles: ['booker', 'owner', 'admin'],
    },
  ],
]);

function signLocalPayload(payloadB64: string): string {
  return createHmac('sha256', getLocalTokenSecret()).update(payloadB64).digest('base64url');
}

export function signOAuthState(payload: { role: 'booker' | 'owner'; ownerSignup: boolean }): string {
  const body = {
    role: payload.role,
    ownerSignup: payload.ownerSignup,
    nonce: randomBytes(12).toString('hex'),
    exp: Date.now() + 10 * 60 * 1000,
  };
  const bodyB64 = Buffer.from(JSON.stringify(body), 'utf8').toString('base64url');
  const sig = signLocalPayload(`oauth:${bodyB64}`);
  return `${bodyB64}.${sig}`;
}

export function verifyOAuthState(
  state: string,
): { role: 'booker' | 'owner'; ownerSignup: boolean } | null {
  const parts = state.split('.');
  if (parts.length !== 2) return null;
  const [bodyB64, sig] = parts;
  const expectedSig = signLocalPayload(`oauth:${bodyB64}`);
  const actualBuf = Buffer.from(sig, 'utf8');
  const expectedBuf = Buffer.from(expectedSig, 'utf8');
  if (actualBuf.length !== expectedBuf.length || !timingSafeEqual(actualBuf, expectedBuf)) {
    return null;
  }
  try {
    const parsed = JSON.parse(Buffer.from(bodyB64, 'base64url').toString('utf8')) as {
      role?: string;
      ownerSignup?: boolean;
      exp?: number;
    };
    if (!parsed.exp || parsed.exp < Date.now()) return null;
    return {
      role: parsed.role === 'owner' ? 'owner' : 'booker',
      ownerSignup: Boolean(parsed.ownerSignup),
    };
  } catch {
    return null;
  }
}

export function createLocalSession(input: {
  email: string;
  fullName?: string;
  role?: 'booker' | 'owner';
}): { token: string; user: AuthenticatedUser } {
  const email = input.email.trim().toLowerCase();
  const idHash = createHmac('sha256', 'venuza-user-id').update(email).digest('hex').slice(0, 16);
  const userId = `local-${idHash}`;
  const existing = localUsersById.get(userId);

  const requestedRole: UserRole = input.role === 'owner' ? 'owner' : 'booker';
  const derivedName =
    input.fullName?.trim() ||
    existing?.fullName ||
    email
      .split('@')[0]
      .replace(/[._-]+/g, ' ')
      .replace(/\b\w/g, (c) => c.toUpperCase());

  const isAdminEmail = email === 'danielankrah1010@gmail.com';

  const mergedRoles = Array.from(
    new Set<UserRole>([
      ...(existing?.roles ?? ['booker']),
      ...(requestedRole === 'owner' ? (['booker', 'owner'] as UserRole[]) : (['booker'] as UserRole[])),
      ...(isAdminEmail ? (['admin'] as UserRole[]) : []),
    ]),
  );

  const user: AuthenticatedUser = {
    id: userId,
    email,
    fullName: derivedName,
    phone: existing?.phone || '',
    role: isAdminEmail ? 'admin' : requestedRole === 'owner' ? 'owner' : existing?.role || 'booker',
    roles: mergedRoles,
  };
  localUsersById.set(userId, user);

  const payload = {
    sub: user.id,
    email: user.email,
    fullName: user.fullName,
    role: user.role,
    roles: user.roles,
    exp: Date.now() + 7 * 24 * 60 * 60 * 1000,
  };
  const payloadB64 = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = signLocalPayload(payloadB64);
  return { token: `vzlocal.${payloadB64}.${sig}`, user };
}

function verifyLocalSessionToken(token: string): AuthenticatedUser | null {
  const parts = token.split('.');
  if (parts.length !== 3 || parts[0] !== 'vzlocal') return null;

  const [, payloadB64, sig] = parts;
  const expectedSig = signLocalPayload(payloadB64);
  const actualBuf = Buffer.from(sig, 'utf8');
  const expectedBuf = Buffer.from(expectedSig, 'utf8');
  if (actualBuf.length !== expectedBuf.length || !timingSafeEqual(actualBuf, expectedBuf)) {
    return null;
  }

  try {
    const parsed = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8')) as {
      sub?: string;
      email?: string;
      fullName?: string;
      role?: UserRole;
      roles?: UserRole[];
      exp?: number;
    };
    if (!parsed.sub || !parsed.exp || parsed.exp < Date.now()) return null;

    const existing = localUsersById.get(parsed.sub);
    if (existing) return existing;

    const restored: AuthenticatedUser = {
      id: parsed.sub,
      email: parsed.email || '',
      fullName: parsed.fullName || 'Venuza Member',
      phone: '',
      role: parsed.role || 'booker',
      roles: Array.isArray(parsed.roles) && parsed.roles.length > 0 ? parsed.roles : ['booker'],
    };
    localUsersById.set(restored.id, restored);
    return restored;
  } catch {
    return null;
  }
}

function isMissingSchemaTableError(
  error: { code?: string; message?: string } | null | undefined,
): boolean {
  if (!error) return false;
  return (
    error.code === 'PGRST205' ||
    error.code === '42P01' ||
    /schema cache|Could not find the table|relation .* does not exist/i.test(error.message || '')
  );
}

function buildAuthUserFromSupabaseUser(authUser: {
  id: string;
  email?: string;
  user_metadata?: Record<string, unknown>;
  app_metadata?: Record<string, unknown>;
}): AuthenticatedUser {
  const existing = localUsersById.get(authUser.id);
  const email = authUser.email || existing?.email || '';
  const metaFullName =
    typeof authUser.user_metadata?.full_name === 'string'
      ? authUser.user_metadata.full_name
      : typeof authUser.user_metadata?.name === 'string'
        ? authUser.user_metadata.name
        : '';
  const appRoles = Array.isArray(authUser.app_metadata?.roles)
    ? (authUser.app_metadata.roles as UserRole[])
    : null;
  const appRole =
    typeof authUser.app_metadata?.role === 'string'
      ? (authUser.app_metadata.role as UserRole)
      : null;
const isAdminEmail = email.toLowerCase() === 'danielankrah1010@gmail.com';
  const roles: UserRole[] =
    appRoles && appRoles.length > 0
      ? appRoles
      : existing?.roles && existing.roles.length > 0
        ? existing.roles
        : appRole
          ? Array.from(new Set<UserRole>(['booker', appRole]))
          : ['booker'];
  const finalRoles = isAdminEmail
    ? Array.from(new Set<UserRole>([...roles, 'admin']))
    : roles;
  const role: UserRole = isAdminEmail ? 'admin' : appRole || existing?.role || finalRoles[0] || 'booker';
  const hydrated: AuthenticatedUser = {
    id: authUser.id,
    email,
    fullName:
      existing?.fullName ||
      metaFullName ||
      email
        .split('@')[0]
        .replace(/[._-]+/g, ' ')
        .replace(/\b\w/g, (c) => c.toUpperCase()) ||
      'Venuza Member',
    phone: existing?.phone || '',
    role,
roles: finalRoles,
  };
  return hydrated;
}

function getAdminClient() {
  if (!adminClient) {
    const url = getSupabaseUrl();
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
    if (!url || !key) {
      throw new Error('Supabase server credentials are required for authenticated API requests.');
    }
    adminClient = createClient<AuthDatabase>(url, key, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  }
  return adminClient;
}

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function isUuid(value: string): boolean {
  return UUID_REGEX.test(value.trim());
}

export async function activateOwnerRole(userId: string): Promise<AuthenticatedUser> {
  if (!hasSupabaseServerCredentials() || !isUuid(userId)) {
    const existing = localUsersById.get(userId);
    const updated: AuthenticatedUser = existing
      ? {
          ...existing,
          role: 'owner',
          roles: Array.from(new Set<UserRole>([...existing.roles, 'booker', 'owner'])),
        }
      : {
          id: userId,
          email: '',
          fullName: 'Venue Partner',
          phone: '',
          role: 'owner',
          roles: ['booker', 'owner'],
        };
    localUsersById.set(userId, updated);
    return updated;
  }

  const { data: profile, error: profileError } = await getAdminClient()
    .from('profiles')
    .select('id, email, full_name, phone, role, roles')
    .eq('id', userId)
    .maybeSingle();
  if (profileError || !profile) {
    if (!profileError || isMissingSchemaTableError(profileError)) {
      const { data: userLookup } = await getAdminClient().auth.admin.getUserById(userId);
      const baseUser = userLookup?.user
        ? buildAuthUserFromSupabaseUser(userLookup.user)
        : (localUsersById.get(userId) ?? {
            id: userId,
            email: '',
            fullName: 'Venue Partner',
            phone: '',
            role: 'booker' as UserRole,
            roles: ['booker'] as UserRole[],
          });
      const roles = Array.from(new Set<UserRole>([...baseUser.roles, 'booker', 'owner']));
      if (!profileError && !profile) {
        const { data: upserted } = await getAdminClient()
          .from('profiles')
          .upsert(
            {
              id: userId,
              email: baseUser.email,
              full_name: baseUser.fullName,
              role: 'owner',
roles,
            },
            { onConflict: 'id' },
          )
          .select('id, email, full_name, phone, role, roles')
          .maybeSingle();
        if (upserted) {
          return {
            id: upserted.id,
            email: upserted.email,
            fullName: upserted.full_name || '',
            phone: upserted.phone || '',
            role: upserted.role,
            roles: upserted.roles,
          };
        }
      }
      if (userLookup?.user) {
        await getAdminClient().auth.admin.updateUserById(userId, {
          app_metadata: { ...(userLookup.user.app_metadata ?? {}), role: 'owner', roles },
        });
      }
      const updated: AuthenticatedUser = { ...baseUser, role: 'owner', roles };
      localUsersById.set(userId, updated);
      return updated;
    }
    throw new Error(`Could not load user profile: ${profileError.message}`);
  }

  const existingRoles = (profile.roles as UserRole[] | null) ?? [profile.role as UserRole];
  const roles = Array.from(new Set<UserRole>([...existingRoles, 'booker', 'owner']));
  const { data: updated, error: updateError } = await getAdminClient()
    .from('profiles')
    .update({ role: 'owner', roles })
    .eq('id', userId)
    .select('id, email, full_name, phone, role, roles')
    .single();
  if (updateError) throw new Error(`Could not activate owner workspace: ${updateError.message}`);

  return {
    id: updated.id,
    email: updated.email,
    fullName: updated.full_name || '',
    phone: updated.phone || '',
    role: updated.role,
    roles: updated.roles,
  };
}

export async function getAuthenticatedUserProfile(userId: string): Promise<AuthenticatedUser> {
  if (!hasSupabaseServerCredentials() || !isUuid(userId)) {
    return (
      localUsersById.get(userId) ?? {
        id: userId,
        email: '',
        fullName: 'Venuza Member',
        phone: '',
        role: 'booker',
        roles: ['booker'],
      }
    );
  }

  const { data: profile, error } = await getAdminClient()
    .from('profiles')
    .select('id, email, full_name, phone, role, roles')
    .eq('id', userId)
    .maybeSingle();
  if (error || !profile) {
    if (!error || isMissingSchemaTableError(error)) {
      const { data: userLookup } = await getAdminClient().auth.admin.getUserById(userId);
      if (userLookup?.user) {
        return buildAuthUserFromSupabaseUser(userLookup.user);
      }
      return (
        localUsersById.get(userId) ?? {
          id: userId,
          email: '',
          fullName: 'Venuza Member',
          phone: '',
          role: 'booker',
          roles: ['booker'],
        }
      );
    }
    throw new Error(`Could not load user profile: ${error.message}`);
  }
  return {
    id: profile.id,
    email: profile.email,
    fullName: profile.full_name || '',
    phone: profile.phone || '',
    role: profile.role,
    roles: profile.roles,
  };
}

export const requireAuth: RequestHandler = (
  req: Request,
  res: Response,
  next: NextFunction,
) => {
  const authorization = req.header('authorization') || '';
  const token = authorization.match(/^Bearer\s+(.+)$/i)?.[1];
  if (!token) {
    res.status(401).json({ error: 'Sign in to continue.' });
    return;
  }

  if (token.startsWith('vzlocal.')) {
    const localUser = verifyLocalSessionToken(token);
    if (localUser) {
      req.authUser = localUser;
      next();
      return;
    }
    res.status(401).json({ error: 'Your session is invalid or expired. Sign in again.' });
    return;
  }

  if (!hasSupabaseServerCredentials()) {
    const localUser = verifyLocalSessionToken(token);
    if (localUser) {
      req.authUser = localUser;
      next();
      return;
    }

    const fallbackUrl = getSupabaseUrl();
    const fallbackKey = getSupabasePublishableKey();
    if (!fallbackUrl || !fallbackKey) {
      res.status(401).json({ error: 'Your session is invalid or expired. Sign in again.' });
      return;
    }

    void (async () => {
      const publicClient = createClient<AuthDatabase>(fallbackUrl, fallbackKey, {
        auth: { persistSession: false, autoRefreshToken: false },
      });
      const { data: userResult, error: userError } = await publicClient.auth.getUser(token);
      if (userError || !userResult.user) {
        res.status(401).json({ error: 'Your session is invalid or expired. Sign in again.' });
        return;
      }
      const existing = localUsersById.get(userResult.user.id);
      const email = userResult.user.email || existing?.email || '';
      const metaFullName =
        typeof userResult.user.user_metadata?.full_name === 'string'
          ? userResult.user.user_metadata.full_name
          : typeof userResult.user.user_metadata?.name === 'string'
            ? userResult.user.user_metadata.name
            : '';
      const hydrated: AuthenticatedUser = existing ?? {
        id: userResult.user.id,
        email,
        fullName:
          metaFullName ||
          email
            .split('@')[0]
            .replace(/[._-]+/g, ' ')
            .replace(/\b\w/g, (c) => c.toUpperCase()) ||
          'Venuza Member',
        phone: '',
        role: 'booker',
        roles: ['booker'],
      };
      localUsersById.set(hydrated.id, hydrated);
      req.authUser = hydrated;
      next();
    })().catch(next);
    return;
  }

  void (async () => {
    const supabase = getAdminClient();
    const { data: userResult, error: userError } = await supabase.auth.getUser(token);
    if (userError || !userResult.user) {
      res.status(401).json({ error: 'Your session is invalid or expired. Sign in again.' });
      return;
    }

    const { data: profile, error: profileError } = await supabase
      .from('profiles')
      .select('id, email, full_name, phone, role, roles')
      .eq('id', userResult.user.id)
      .maybeSingle();
    if (profileError) {
      if (isMissingSchemaTableError(profileError)) {
        req.authUser = buildAuthUserFromSupabaseUser(userResult.user);
        next();
        return;
      }
      throw new Error(`Could not load user profile: ${profileError.message}`);
    }

    let readyProfile = profile;
    if (!readyProfile) {
      const fullName =
        typeof userResult.user.user_metadata?.full_name === 'string'
          ? userResult.user.user_metadata.full_name
          : typeof userResult.user.user_metadata?.name === 'string'
            ? userResult.user.user_metadata.name
            : '';
      const { error: createError } = await supabase
        .from('profiles')
        .upsert({
          id: userResult.user.id,
          email: userResult.user.email || '',
          full_name: fullName,
          role: 'booker',
          roles: ['booker'],
        }, { onConflict: 'id', ignoreDuplicates: true });
      if (createError) {
        if (isMissingSchemaTableError(createError)) {
          req.authUser = buildAuthUserFromSupabaseUser(userResult.user);
          next();
          return;
        }
        throw new Error(`Could not create user profile: ${createError.message}`);
      }

      const { data: retriedProfile, error: retryError } = await supabase
        .from('profiles')
        .select('id, email, full_name, phone, role, roles')
        .eq('id', userResult.user.id)
        .single();
      if (retryError) throw new Error(`Could not load the created user profile: ${retryError.message}`);
      readyProfile = retriedProfile;
    }

    const normalizedRoles =
      Array.isArray(readyProfile.roles) && readyProfile.roles.length > 0
        ? readyProfile.roles
        : [readyProfile.role || 'booker'];

    req.authUser = {
      id: readyProfile.id,
      email: readyProfile.email || userResult.user.email || '',
      fullName: readyProfile.full_name || '',
      phone: readyProfile.phone || '',
      role: readyProfile.role || 'booker',
      roles: normalizedRoles,
    };
    next();
  })().catch(next);
};

export function requireRole(...roles: UserRole[]): RequestHandler {
  return (req, res, next) => {
    if (!req.authUser) {
      res.status(401).json({ error: 'Sign in to continue.' });
      return;
    }
    if (!roles.some((role) => req.authUser?.roles.includes(role) || req.authUser?.role === role)) {
      res.status(403).json({ error: 'You do not have permission to perform this action.' });
      return;
    }
    next();
  };
}
