/**
 * Local demo API server: runs the real Hono app with the in-memory Store used by tests.
 * Data lives only in this process and resets on restart. Never used in production.
 */
import { serve } from '@hono/node-server';
import { createApp } from '../src/app';
import { createPaymentProviders } from '../src/payments';
import { createJwtAuth, hashPassword } from '../src/services/auth';
import { createMemoryStore } from '../test/support/memory-store';
import {
  addMemoryUser,
  createMemoryState,
  createMemoryStorage,
} from '../test/support/memory-state';
import { IDS, USERS } from '../test/support/test-app';

const port = Number(process.env.PORT ?? 8787);
const jwtSecret = process.env.JWT_SECRET ?? 'local-demo-jwt-secret-not-for-production';
const demoPassword = 'demo1234';
const now = new Date().toISOString();

const state = createMemoryState({
  settings: {
    store_name: 'Nepal Clothing Store',
    delivery_note:
      'Local demo: delivery inside Kathmandu Valley usually takes 2–3 working days. The delivery fee and final total are always shown before you confirm your order.',
    returns_policy:
      'Local demo policy: unused items with tags attached can be returned or exchanged within 7 days of delivery. Contact support with your order number.',
    privacy_policy:
      'Local demo policy: we collect your name, phone number and delivery address only to process and deliver your order. No card details are stored by this store.',
    support_phone: '+977 9800000000',
    support_email: 'support@demo.local',
  },
});

state.images = [
  {
    id: IDS.teeImage,
    product_id: IDS.teeProduct,
    storage_path: 'demo/tee.svg',
    url: '/demo/tee.svg',
    alt_text: 'Classic Cotton Tee illustration',
    sort_order: 0,
    created_at: now,
  },
  {
    id: '44444444-4444-4444-8444-444444444442',
    product_id: IDS.hoodieProduct,
    storage_path: 'demo/hoodie.svg',
    url: '/demo/hoodie.svg',
    alt_text: 'Himalayan Hoodie illustration',
    sort_order: 0,
    created_at: now,
  },
  {
    id: '44444444-4444-4444-8444-444444444443',
    product_id: IDS.kurtaProduct,
    storage_path: 'demo/kurta.svg',
    url: '/demo/kurta.svg',
    alt_text: 'Cotton Kurta illustration',
    sort_order: 0,
    created_at: now,
  },
];

const passwordHash = hashPassword(demoPassword);
addMemoryUser(state, { ...USERS.customerA, password_hash: passwordHash });
addMemoryUser(state, { ...USERS.customerB, password_hash: passwordHash });
addMemoryUser(state, { ...USERS.admin, role: 'admin', password_hash: passwordHash });

const app = createApp({
  store: createMemoryStore(state),
  auth: createJwtAuth(jwtSecret),
  storage: createMemoryStorage(),
  providers: createPaymentProviders({}),
  allowedOrigins: ['http://localhost:5173', 'http://127.0.0.1:5173', 'http://localhost:8080'],
  jwtSecret,
});

const server = serve({ fetch: app.fetch, port }, (info) => {
  console.info(`\nNepal Clothing Store demo API running at http://localhost:${info.port}`);
  console.info('  Storefront: http://localhost:5173 (run both with: pnpm demo)');
  console.info(`  Demo customer: ${USERS.customerA.email} / ${demoPassword}`);
  console.info(`  Demo admin:    ${USERS.admin.email} / ${demoPassword}`);
  console.info('  Data is in memory only and resets when this process stops.\n');
});

process.on('SIGINT', () => {
  server.close(() => process.exit(0));
});
process.on('SIGTERM', () => {
  server.close(() => process.exit(0));
});
