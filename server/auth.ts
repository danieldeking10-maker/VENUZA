import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { NextFunction, Request, RequestHandler, Response } from 'express';
import type { UserRole } from '../src/types/venuza';
import type { AuthDatabase } from './auth-database.types';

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

function getAdminClient() {
  if (!adminClient) {
    const url = process.env.SUPABASE_URL;
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!url || !key) {
      throw new Error('Supabase server credentials are required for authenticated API requests.');
    }
    adminClient = createClient<AuthDatabase>(url, key, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  }
  return adminClient;
}

export async function activateOwnerRole(userId: string): Promise<AuthenticatedUser> {
  const { data: profile, error: profileError } = await getAdminClient()
    .from('profiles')
    .select('id, email, full_name, phone, role, roles')
    .eq('id', userId)
    .single();
  if (profileError) throw new Error(`Could not load user profile: ${profileError.message}`);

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
  const { data: profile, error } = await getAdminClient()
    .from('profiles')
    .select('id, email, full_name, phone, role, roles')
    .eq('id', userId)
    .single();
  if (error) throw new Error(`Could not load user profile: ${error.message}`);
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
    if (profileError) throw new Error(`Could not load user profile: ${profileError.message}`);
    if (!profile) {
      res.status(403).json({ error: 'Your account profile is not ready yet.' });
      return;
    }

    req.authUser = {
      id: profile.id,
      email: profile.email || userResult.user.email || '',
      fullName: profile.full_name || '',
      phone: profile.phone || '',
      role: profile.role,
      roles: profile.roles,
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
