import { existsSync } from 'node:fs';
import { readdir, readFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client } from 'pg';
import { ensureAdminAccount } from '../src/services/admin-bootstrap';

const here = dirname(fileURLToPath(import.meta.url));

function findDbDir(): string {
  const candidates = [
    process.env.DB_DIR,
    resolve(here, '../../../db'),
    resolve(process.cwd(), '../../db'),
    resolve(process.cwd(), 'db'),
    '/app/db',
  ].filter((value): value is string => Boolean(value));
  for (const candidate of candidates) {
    if (existsSync(join(candidate, 'migrations'))) return candidate;
  }
  throw new Error(`Could not locate db/migrations directory (tried: ${candidates.join(', ')})`);
}

async function main(): Promise<void> {
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) throw new Error('DATABASE_URL is required');
  const dbDir = findDbDir();
  const client = new Client({ connectionString: databaseUrl });
  await client.connect();
  try {
    await client.query(`
      create table if not exists public.schema_migrations (
        version text primary key,
        applied_at timestamptz not null default now()
      )
    `);
    const files = (await readdir(join(dbDir, 'migrations')))
      .filter((name) => name.endsWith('.sql'))
      .sort();
    for (const file of files) {
      const already = await client.query(
        'select 1 from public.schema_migrations where version = $1',
        [file],
      );
      if (already.rows[0]) {
        console.info(`skip migration ${file}`);
        continue;
      }
      const sql = await readFile(join(dbDir, 'migrations', file), 'utf8');
      await client.query('begin');
      try {
        await client.query(sql);
        await client.query('insert into public.schema_migrations (version) values ($1)', [file]);
        await client.query('commit');
        console.info(`applied migration ${file}`);
      } catch (error) {
        await client.query('rollback');
        throw error;
      }
    }

    if (process.env.SEED_DEMO_DATA !== 'false') {
      const seedPath = join(dbDir, 'seed.sql');
      if (existsSync(seedPath)) {
        const seedSql = await readFile(seedPath, 'utf8');
        await client.query(seedSql);
        console.info('applied sample catalogue seed (set SEED_DEMO_DATA=false to skip)');
      }
    }

    if (process.env.ADMIN_EMAIL && process.env.ADMIN_PASSWORD) {
      const admin = await ensureAdminAccount(client, {
        email: process.env.ADMIN_EMAIL,
        password: process.env.ADMIN_PASSWORD,
        fullName: process.env.ADMIN_NAME,
      });
      console.info(
        `${admin.created ? 'created' : 'updated'} admin account ${process.env.ADMIN_EMAIL}`,
      );
    }
  } finally {
    await client.end();
  }
}

main().catch((error) => {
  console.error('Migration failed:', error);
  process.exitCode = 1;
});
