import type { Client, PoolClient } from 'pg';
import { hashPassword } from './auth';

/** Create or promote an admin account. Run only from trusted server-side scripts. */
export async function ensureAdminAccount(
  client: Client | PoolClient,
  input: { email: string; password: string; fullName?: string },
): Promise<{ id: string; created: boolean }> {
  const email = input.email.trim().toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
    throw new Error('ADMIN_EMAIL is not a valid email');
  if (input.password.length < 8) throw new Error('ADMIN_PASSWORD must be at least 8 characters');
  const fullName = input.fullName?.trim() || 'Store Admin';

  const existing = await client.query<{ id: string }>(
    'select id from public.users where email = $1',
    [email],
  );
  let id: string;
  let created = false;
  if (existing.rows[0]) {
    id = existing.rows[0].id;
    await client.query('update public.users set password_hash = $2 where id = $1', [
      id,
      hashPassword(input.password),
    ]);
  } else {
    const inserted = await client.query<{ id: string }>(
      'insert into public.users (email, password_hash) values ($1, $2) returning id',
      [email, hashPassword(input.password)],
    );
    id = inserted.rows[0]!.id;
    created = true;
  }
  await client.query(
    `update public.profiles
     set role = 'admin',
         full_name = case when full_name = '' then $2 else full_name end
     where id = $1`,
    [id, fullName],
  );
  return { id, created };
}
