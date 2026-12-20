import type { Context } from 'hono';
import { uuidSchema } from '@store/shared';
import type { AuthService, AuthUser, Store } from '../data/store';
import { ApiException, forbidden, unauthorized } from '../lib/errors';
import { getBearerToken, parseWith, type RateLimiter } from '../lib/http';
import type { AppDependencies } from '../deps';

export async function optionalUser(c: Context, auth: AuthService): Promise<AuthUser | null> {
  const token = getBearerToken(c);
  if (!token) return null;
  const user = await auth.verifyToken(token);
  if (!user) throw unauthorized('Your session is invalid or has expired.');
  return user;
}

export async function requireUser(c: Context, auth: AuthService): Promise<AuthUser> {
  const token = getBearerToken(c);
  if (!token) throw unauthorized();
  const user = await auth.verifyToken(token);
  if (!user) throw unauthorized('Your session is invalid or has expired.');
  return user;
}

export async function requireAdmin(
  c: Context,
  deps: Pick<AppDependencies, 'auth' | 'store'>,
): Promise<AuthUser> {
  const user = await requireUser(c, deps.auth);
  const profile = await deps.store.getProfile(user.id);
  if (!profile || profile.role !== 'admin') {
    throw forbidden('Admin access is required.');
  }
  return user;
}

export function uuidParam(c: Context, name: string): string {
  return parseWith(uuidSchema, c.req.param(name));
}

export function enforceRateLimit(limiter: RateLimiter, key: string): void {
  if (!limiter.check(key)) {
    throw new ApiException(
      429,
      'RATE_LIMITED',
      'Too many requests. Please wait a moment and try again.',
    );
  }
}

export async function getProfileOrCreate(store: Store, user: AuthUser) {
  const existing = await store.getProfile(user.id);
  if (existing) return existing;
  return store.updateProfile(user.id, {});
}
