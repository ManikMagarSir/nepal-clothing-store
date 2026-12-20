import { createHmac, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import type { AuthService, AuthUser } from '../data/store';

const KEY_LENGTH = 64;

/** Hash a password with scrypt and a random salt. Format: scrypt$<salt hex>$<hash hex>. */
export function hashPassword(password: string): string {
  const salt = randomBytes(16);
  const derived = scryptSync(password, salt, KEY_LENGTH);
  return `scrypt$${salt.toString('hex')}$${derived.toString('hex')}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const parts = stored.split('$');
  if (parts.length !== 3 || parts[0] !== 'scrypt') return false;
  try {
    const salt = Buffer.from(parts[1]!, 'hex');
    const expected = Buffer.from(parts[2]!, 'hex');
    if (salt.length === 0 || expected.length !== KEY_LENGTH) return false;
    const derived = scryptSync(password, salt, expected.length);
    return timingSafeEqual(derived, expected);
  } catch {
    return false;
  }
}

function base64Url(value: string): string {
  return Buffer.from(value, 'utf8').toString('base64url');
}

function sign(secret: string, data: string): string {
  return createHmac('sha256', secret).update(data).digest('base64url');
}

export interface TokenUser {
  id: string;
  email: string | null;
}

/** Issue a stateless HS256 JWT access token. */
export function signToken(secret: string, user: TokenUser, ttlSeconds = 60 * 60 * 24 * 7): string {
  const now = Math.floor(Date.now() / 1000);
  const header = base64Url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const payload = base64Url(
    JSON.stringify({ sub: user.id, email: user.email, iat: now, exp: now + ttlSeconds }),
  );
  return `${header}.${payload}.${sign(secret, `${header}.${payload}`)}`;
}

/** Verify signature and expiry of an HS256 JWT. Returns null for any malformed/invalid token. */
export function verifyToken(secret: string, token: string): AuthUser | null {
  try {
    const parts = token.split('.');
    if (parts.length !== 3) return null;
    const [header, payload, signature] = parts as [string, string, string];
    if (!header || !payload || !signature) return null;
    const expected = Buffer.from(sign(secret, `${header}.${payload}`), 'base64url');
    const actual = Buffer.from(signature, 'base64url');
    if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) return null;
    const decodedHeader: unknown = JSON.parse(Buffer.from(header, 'base64url').toString('utf8'));
    if (
      typeof decodedHeader !== 'object' ||
      decodedHeader === null ||
      (decodedHeader as { alg?: unknown }).alg !== 'HS256'
    ) {
      return null;
    }
    const decoded: unknown = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8'));
    if (typeof decoded !== 'object' || decoded === null) return null;
    const claims = decoded as { sub?: unknown; email?: unknown; exp?: unknown };
    if (typeof claims.sub !== 'string' || claims.sub.length === 0) return null;
    if (typeof claims.exp !== 'number' || claims.exp <= Math.floor(Date.now() / 1000)) return null;
    return { id: claims.sub, email: typeof claims.email === 'string' ? claims.email : null };
  } catch {
    return null;
  }
}

export function createJwtAuth(secret: string): AuthService {
  return {
    async verifyToken(token: string): Promise<AuthUser | null> {
      return verifyToken(secret, token);
    },
  };
}
