import { Hono } from 'hono';
import { loginSchema, registerSchema, type AuthSession } from '@store/shared';
import type { ResolvedDependencies } from '../deps';
import { conflict, unauthorized } from '../lib/errors';
import { getClientIp, parseJsonBody } from '../lib/http';
import { hashPassword, signToken, verifyPassword } from '../services/auth';
import { enforceRateLimit, getProfileOrCreate } from './helpers';

function isDuplicateError(error: unknown): boolean {
  if (typeof error !== 'object' || error === null) return false;
  const record = error as { code?: string; message?: string };
  return record.code === '23505' || (record.message ?? '').includes('duplicate key');
}

export function authRoutes(deps: ResolvedDependencies): Hono {
  const routes = new Hono();

  routes.post('/register', async (c) => {
    enforceRateLimit(deps.limiters.auth, `register:${getClientIp(c)}`);
    const input = await parseJsonBody(c, registerSchema);
    let account;
    try {
      account = await deps.store.createAccount({
        email: input.email,
        password_hash: hashPassword(input.password),
        full_name: input.full_name,
        phone: input.phone,
      });
    } catch (error) {
      if (isDuplicateError(error)) {
        throw conflict('An account with this email already exists.');
      }
      throw error;
    }
    const profile = await getProfileOrCreate(deps.store, { id: account.id, email: account.email });
    const session: AuthSession = {
      token: signToken(deps.jwtSecret, { id: account.id, email: account.email }),
      user: { id: account.id, email: account.email },
      profile,
    };
    return c.json(session, 201);
  });

  routes.post('/login', async (c) => {
    enforceRateLimit(deps.limiters.auth, `login:${getClientIp(c)}`);
    const input = await parseJsonBody(c, loginSchema);
    const account = await deps.store.findAccountByEmail(input.email);
    if (!account || !verifyPassword(input.password, account.password_hash)) {
      throw unauthorized('Invalid email or password.');
    }
    const profile = await getProfileOrCreate(deps.store, { id: account.id, email: account.email });
    const session: AuthSession = {
      token: signToken(deps.jwtSecret, { id: account.id, email: account.email }),
      user: { id: account.id, email: account.email },
      profile,
    };
    return c.json(session);
  });

  return routes;
}
