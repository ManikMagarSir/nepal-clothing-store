import { describe, expect, it } from 'vitest';
import { hashPassword, signToken, verifyPassword, verifyToken } from '../src/services/auth';
import { api, createTestContext, TEST_JWT_SECRET } from './support/test-app';

interface Session {
  token: string;
  user: { id: string; email: string };
  profile: { full_name: string; phone: string; role: string };
}

describe('password hashing and JWT', () => {
  it('hashes with scrypt, verifies correctly and rejects bad passwords', () => {
    const hash = hashPassword('correct horse battery staple');
    expect(hash.startsWith('scrypt$')).toBe(true);
    expect(hash).not.toContain('correct horse');
    expect(verifyPassword('correct horse battery staple', hash)).toBe(true);
    expect(verifyPassword('wrong password', hash)).toBe(false);
    expect(verifyPassword('anything', 'not-a-hash')).toBe(false);
    expect(verifyPassword('anything', 'scrypt$zz$zz')).toBe(false);
  });

  it('signs and verifies tokens and rejects tampering or expiry', () => {
    const token = signToken(TEST_JWT_SECRET, { id: 'user-1', email: 'a@example.com' });
    expect(verifyToken(TEST_JWT_SECRET, token)).toEqual({ id: 'user-1', email: 'a@example.com' });
    expect(verifyToken('another-secret-at-least-16', token)).toBeNull();
    const [header, payload, signature] = token.split('.');
    expect(verifyToken(TEST_JWT_SECRET, `${header}.${payload}.x${signature}`)).toBeNull();
    expect(verifyToken(TEST_JWT_SECRET, 'not-a-token')).toBeNull();
    const expired = signToken(TEST_JWT_SECRET, { id: 'user-1', email: null }, -10);
    expect(verifyToken(TEST_JWT_SECRET, expired)).toBeNull();
  });
});

describe('self-hosted auth API', () => {
  it('registers a customer, normalises fields and returns a usable session', async () => {
    const { app } = createTestContext();
    const registered = await api<Session>(app, 'POST', '/api/auth/register', {
      body: {
        email: '  New.Customer@Example.com ',
        password: 'strong-password-123',
        full_name: 'New Customer',
        phone: '+977 981-234-5678',
        role: 'admin',
      },
    });
    expect(registered.status).toBe(201);
    expect(registered.body.user.email).toBe('new.customer@example.com');
    expect(registered.body.profile).toMatchObject({
      full_name: 'New Customer',
      phone: '9812345678',
      role: 'customer',
    });
    expect(registered.body.token.split('.')).toHaveLength(3);
    expect(JSON.stringify(registered.body)).not.toContain('strong-password-123');

    const me = await api<{ profile: { email: string; role: string } }>(app, 'GET', '/api/me', {
      token: registered.body.token,
    });
    expect(me.status).toBe(200);
    expect(me.body.profile).toMatchObject({ email: 'new.customer@example.com', role: 'customer' });

    const adminAttempt = await api(app, 'GET', '/api/admin/dashboard', {
      token: registered.body.token,
    });
    expect(adminAttempt.status).toBe(403);
  });

  it('validates registration input and rejects duplicate emails', async () => {
    const { app } = createTestContext();
    const body = { email: 'dupe@example.com', password: 'password-1234', full_name: 'Dupe User' };
    expect((await api(app, 'POST', '/api/auth/register', { body })).status).toBe(201);
    const duplicate = await api<{ error: { code: string; message: string } }>(
      app,
      'POST',
      '/api/auth/register',
      { body: { ...body, email: 'DUPE@example.com' } },
    );
    expect(duplicate.status).toBe(409);
    expect(duplicate.body.error.code).toBe('CONFLICT');

    const shortPassword = await api(app, 'POST', '/api/auth/register', {
      body: { ...body, email: 'other@example.com', password: 'short' },
    });
    expect(shortPassword.status).toBe(400);
    const badEmail = await api(app, 'POST', '/api/auth/register', {
      body: { ...body, email: 'not-an-email' },
    });
    expect(badEmail.status).toBe(400);
  });

  it('logs in with correct credentials and rejects wrong passwords or unknown emails generically', async () => {
    const { app } = createTestContext();
    await api(app, 'POST', '/api/auth/register', {
      body: { email: 'login@example.com', password: 'password-1234', full_name: 'Login User' },
    });
    const login = await api<Session>(app, 'POST', '/api/auth/login', {
      body: { email: 'LOGIN@example.com', password: 'password-1234' },
    });
    expect(login.status).toBe(200);
    expect(login.body.user.email).toBe('login@example.com');
    expect(login.body.profile.role).toBe('customer');

    const wrongPassword = await api<{ error: { code: string; message: string } }>(
      app,
      'POST',
      '/api/auth/login',
      { body: { email: 'login@example.com', password: 'wrong-password' } },
    );
    expect(wrongPassword.status).toBe(401);
    expect(wrongPassword.body.error.code).toBe('UNAUTHORIZED');

    const unknown = await api<{ error: { message: string } }>(app, 'POST', '/api/auth/login', {
      body: { email: 'nobody@example.com', password: 'wrong-password' },
    });
    expect(unknown.status).toBe(401);
    expect(unknown.body.error.message).toBe(wrongPassword.body.error.message);

    const tampered = await api(app, 'GET', '/api/me', { token: `${login.body.token}x` });
    expect(tampered.status).toBe(401);
  });

  it('rate limits repeated login attempts', async () => {
    const { app } = createTestContext();
    let limited = false;
    for (let i = 0; i < 25; i += 1) {
      const response = await api(app, 'POST', '/api/auth/login', {
        body: { email: 'nobody@example.com', password: 'wrong-password' },
      });
      if (response.status === 429) {
        limited = true;
        break;
      }
    }
    expect(limited).toBe(true);
  });
});
