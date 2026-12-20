import { Client } from 'pg';
import { ensureAdminAccount } from '../src/services/admin-bootstrap';

async function main(): Promise<void> {
  const databaseUrl = process.env.DATABASE_URL;
  const email = process.env.ADMIN_EMAIL;
  const password = process.env.ADMIN_PASSWORD;
  if (!databaseUrl) throw new Error('DATABASE_URL is required');
  if (!email || !password) throw new Error('ADMIN_EMAIL and ADMIN_PASSWORD are required');
  const client = new Client({ connectionString: databaseUrl });
  await client.connect();
  try {
    const result = await ensureAdminAccount(client, {
      email,
      password,
      fullName: process.env.ADMIN_NAME,
    });
    console.info(
      `${result.created ? 'Created' : 'Promoted'} admin account ${email} (${result.id})`,
    );
  } finally {
    await client.end();
  }
}

main().catch((error) => {
  console.error('Admin creation failed:', error);
  process.exitCode = 1;
});
