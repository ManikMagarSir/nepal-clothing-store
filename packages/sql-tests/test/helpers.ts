import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';

const here = dirname(fileURLToPath(import.meta.url));
const repoRoot = join(here, '..', '..', '..');
const migrationsDir = join(repoRoot, 'db', 'migrations');
const seedPath = join(repoRoot, 'db', 'seed.sql');

/** Minimal self-hosted PostgreSQL bootstrap: API database roles used by RLS tests. */
const bootstrapSql = `
do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then create role anon nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
  if not exists (select 1 from pg_roles where rolname = 'service_role') then create role service_role nologin bypassrls; end if;
end $$;
`;

export interface TestDb {
  db: PGlite;
  close(): Promise<void>;
}

export async function createTestDb(options: { seed?: boolean } = {}): Promise<TestDb> {
  const db = new PGlite();
  await db.exec(bootstrapSql);
  const files = readdirSync(migrationsDir)
    .filter((name) => name.endsWith('.sql'))
    .sort();
  for (const file of files) {
    await db.exec(readFileSync(join(migrationsDir, file), 'utf8'));
  }
  if (options.seed !== false) {
    await db.exec(readFileSync(seedPath, 'utf8'));
  }
  return {
    db,
    async close() {
      await db.close();
    },
  };
}

/** Run a callback as a given database role with the current app user id setting. */
export async function asRole<T>(
  db: PGlite,
  role: 'anon' | 'authenticated' | 'service_role' | 'postgres',
  claims: { sub?: string },
  fn: () => Promise<T>,
): Promise<T> {
  const prevSub = await db.query<{ sub: string | null }>(
    "select current_setting('app.user_id', true) as sub",
  );
  await db.query("select set_config('app.user_id', $1, false)", [claims.sub ?? '']);
  await db.exec(`set role ${role}`);
  try {
    return await fn();
  } finally {
    await db.exec(`reset role`);
    await db.query("select set_config('app.user_id', $1, false)", [prevSub.rows[0]?.sub ?? '']);
  }
}

export async function asService<T>(db: PGlite, fn: () => Promise<T>): Promise<T> {
  return asRole(db, 'service_role', {}, fn);
}

/** Insert an application user (trigger creates the customer profile) and return its id. */
export async function createUser(
  db: PGlite,
  id: string,
  email: string,
  passwordHash = 'scrypt$test$hash',
): Promise<string> {
  await db.query('insert into public.users (id, email, password_hash) values ($1, $2, $3)', [
    id,
    email.toLowerCase(),
    passwordHash,
  ]);
  return id;
}

export const SAMPLE = {
  variantTshirtBlackM: '30000000-0000-4000-8000-000000000002',
  variantTshirtBlackL: '30000000-0000-4000-8000-000000000003',
  variantOxfordBlueM: '30000000-0000-4000-8000-000000000005',
  productTshirt: '20000000-0000-4000-8000-000000000001',
  productHoodie: '20000000-0000-4000-8000-000000000006',
  productMufflerDraft: '20000000-0000-4000-8000-000000000008',
  categoryMen: '10000000-0000-4000-8000-000000000001',
  categoryMensTshirts: '10000000-0000-4000-8000-000000000005',
};
