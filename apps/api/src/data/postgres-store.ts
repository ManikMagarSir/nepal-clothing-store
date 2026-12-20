import { Pool } from 'pg';
import type { Store } from './store';
import { createPgContext } from './postgres/context';
import { postgresCatalogStore } from './postgres/catalog';
import { postgresCartStore } from './postgres/cart';
import { postgresOrdersStore } from './postgres/orders';
import { postgresAccountStore } from './postgres/account';
import { postgresPaymentsStore } from './postgres/payments';

/** Production Store backed by self-hosted PostgreSQL (pg Pool + SQL functions). */
export function createPostgresStore(options: {
  databaseUrl: string;
  mediaBaseUrl: string;
  pool?: Pool;
}): Store {
  const ctx = createPgContext(options.databaseUrl, options.mediaBaseUrl, options.pool);
  return {
    ...postgresCatalogStore(ctx),
    ...postgresCartStore(ctx),
    ...postgresOrdersStore(ctx),
    ...postgresAccountStore(ctx),
    ...postgresPaymentsStore(ctx),
  };
}
