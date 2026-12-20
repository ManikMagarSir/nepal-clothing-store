import { Pool, type QueryResultRow } from 'pg';

export interface PgContext {
  pool: Pool;
  publicMediaUrl(path: string): string;
  decorateMedia<T>(value: T): T;
  query<T extends QueryResultRow = QueryResultRow>(sql: string, params?: unknown[]): Promise<T[]>;
  one<T extends QueryResultRow = QueryResultRow>(
    sql: string,
    params?: unknown[],
  ): Promise<T | null>;
}

type JsonRecord = Record<string, unknown>;

function isRecord(value: unknown): value is JsonRecord {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

export function iso(value: unknown): string {
  if (value instanceof Date) return value.toISOString();
  return typeof value === 'string' ? value : String(value);
}

export function createPgContext(
  databaseUrl: string,
  mediaBaseUrl: string,
  existingPool?: Pool,
): PgContext {
  const base = mediaBaseUrl.replace(/\/$/, '');
  const pool = existingPool ?? new Pool({ connectionString: databaseUrl, max: 10 });
  const publicMediaUrl = (path: string): string =>
    `${base}/${path
      .split('/')
      .map(encodeURIComponent)
      .join('/')}`;

  const decorate = (value: unknown): unknown => {
    if (Array.isArray(value)) return value.map(decorate);
    if (!isRecord(value)) return value;
    const out: JsonRecord = {};
    for (const [key, child] of Object.entries(value)) out[key] = decorate(child);
    if (typeof out.storage_path === 'string' && out.storage_path.length > 0) {
      out.url = publicMediaUrl(out.storage_path);
    }
    if (
      typeof out.image_url === 'string' &&
      out.image_url.length > 0 &&
      !/^(https?:\/\/|\/)/i.test(out.image_url)
    ) {
      out.image_url = publicMediaUrl(out.image_url);
    }
    if (
      typeof out.first_item_image === 'string' &&
      out.first_item_image.length > 0 &&
      !/^(https?:\/\/|\/)/i.test(out.first_item_image)
    ) {
      out.first_item_image = publicMediaUrl(out.first_item_image);
    }
    return out;
  };

  return {
    pool,
    publicMediaUrl,
    decorateMedia<T>(value: T): T {
      return decorate(value) as T;
    },
    async query<T extends QueryResultRow = QueryResultRow>(
      sql: string,
      params: unknown[] = [],
    ): Promise<T[]> {
      const result = await pool.query<T>(sql, params);
      return result.rows;
    },
    async one<T extends QueryResultRow = QueryResultRow>(
      sql: string,
      params: unknown[] = [],
    ): Promise<T | null> {
      const result = await pool.query<T>(sql, params);
      return result.rows[0] ?? null;
    },
  };
}

export function notFoundError(message: string): Error {
  const error = new Error(`NOT_FOUND: ${message}`) as Error & { code?: string };
  error.code = 'PGRST116';
  return error;
}

export const SETTINGS_COLUMNS = [
  'store_name',
  'delivery_fee',
  'free_delivery_threshold',
  'cod_enabled',
  'online_payments_enabled',
  'delivery_districts',
  'delivery_note',
  'returns_policy',
  'privacy_policy',
  'support_phone',
  'support_email',
] as const;
