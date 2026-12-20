import type { Hono } from 'hono';
import type { StoreSettings } from '@store/shared';
import { createApp } from '../../src/app';
import type { StorageService } from '../../src/data/store';
import type { PaymentConfig } from '../../src/env';
import { createPaymentProviders } from '../../src/payments';
import { createJwtAuth, signToken } from '../../src/services/auth';
import { createMemoryStore } from './memory-store';
import {
  addMemoryUser,
  createMemoryState,
  createMemoryStorage,
  type MemoryState,
  type MemoryStorage,
} from './memory-state';

export const USERS = {
  customerA: {
    id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1',
    email: 'asha@example.com',
    full_name: 'Asha Sharma',
  },
  customerB: {
    id: 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb2',
    email: 'bikash@example.com',
    full_name: 'Bikash Thapa',
  },
  admin: {
    id: 'cccccccc-cccc-4ccc-8ccc-ccccccccccc3',
    email: 'admin@example.com',
    full_name: 'Store Admin',
  },
};

export const TEST_JWT_SECRET = 'test-jwt-secret-at-least-16-chars';

export const TOKENS = {
  customerA: signToken(TEST_JWT_SECRET, { id: USERS.customerA.id, email: USERS.customerA.email }),
  customerB: signToken(TEST_JWT_SECRET, { id: USERS.customerB.id, email: USERS.customerB.email }),
  admin: signToken(TEST_JWT_SECRET, { id: USERS.admin.id, email: USERS.admin.email }),
};

export const IDS = {
  menCategory: '11111111-1111-4111-8111-111111111111',
  womenCategory: '11111111-1111-4111-8111-111111111112',
  teeProduct: '22222222-2222-4222-8222-222222222221',
  hoodieProduct: '22222222-2222-4222-8222-222222222222',
  kurtaProduct: '22222222-2222-4222-8222-222222222223',
  draftProduct: '22222222-2222-4222-8222-222222222224',
  teeBlackM: '33333333-3333-4333-8333-333333333331',
  teeBlackL: '33333333-3333-4333-8333-333333333332',
  teeWhiteM: '33333333-3333-4333-8333-333333333333',
  hoodieGreyM: '33333333-3333-4333-8333-333333333334',
  hoodieGreyL: '33333333-3333-4333-8333-333333333335',
  kurtaIndigoM: '33333333-3333-4333-8333-333333333336',
  draftVariant: '33333333-3333-4333-8333-333333333337',
  teeImage: '44444444-4444-4444-8444-444444444441',
};

export const TEST_PAYMENT_CONFIG: PaymentConfig = {
  esewa: {
    merchantCode: 'EPAYTEST',
    secretKey: 'test-esewa-secret',
    baseUrl: 'https://esewa.test',
    returnUrl: 'http://localhost:5173/payment/esewa/return',
  },
  khalti: {
    secretKey: 'test-khalti-secret',
    baseUrl: 'https://khalti.test',
    returnUrl: 'http://localhost:5173/payment/khalti/return',
    websiteUrl: 'http://localhost:5173',
  },
};

export interface TestContext {
  state: MemoryState;
  storage: MemoryStorage;
  app: Hono;
}

export function createTestContext(
  options: {
    settings?: Partial<StoreSettings>;
    paymentConfig?: PaymentConfig;
    fetchImpl?: typeof fetch;
  } = {},
): TestContext {
  const state = createMemoryState({ settings: options.settings });
  addMemoryUser(state, USERS.customerA);
  addMemoryUser(state, USERS.customerB);
  addMemoryUser(state, { ...USERS.admin, role: 'admin' });
  const store = createMemoryStore(state);
  const auth = createJwtAuth(TEST_JWT_SECRET);
  const storage: StorageService = createMemoryStorage();
  const providers = createPaymentProviders(
    options.paymentConfig ?? {},
    options.fetchImpl ?? (async () => new Response('{}', { status: 500 })),
  );
  const app = createApp({
    store,
    auth,
    storage,
    providers,
    allowedOrigins: ['http://localhost:5173'],
    jwtSecret: TEST_JWT_SECRET,
  });
  return { state, storage: storage as MemoryStorage, app };
}

export interface ApiResponse<T = Record<string, unknown>> {
  status: number;
  body: T;
  headers: Headers;
}

export async function api<T = Record<string, unknown>>(
  app: Hono,
  method: string,
  path: string,
  options: {
    token?: string;
    body?: unknown;
    headers?: Record<string, string>;
    rawBody?: RequestInit['body'];
  } = {},
): Promise<ApiResponse<T>> {
  const headers: Record<string, string> = { ...(options.headers ?? {}) };
  if (options.token) headers.Authorization = `Bearer ${options.token}`;
  let body: RequestInit['body'] = options.rawBody;
  if (options.body !== undefined) {
    headers['Content-Type'] = headers['Content-Type'] ?? 'application/json';
    body = JSON.stringify(options.body);
  }
  const response = await app.request(`http://localhost${path}`, { method, headers, body });
  const text = await response.text();
  let parsed: unknown = null;
  if (text) {
    try {
      parsed = JSON.parse(text);
    } catch {
      parsed = text;
    }
  }
  return { status: response.status, body: parsed as T, headers: response.headers };
}

export const VALID_ADDRESS = {
  recipient_name: 'Sita Sharma',
  recipient_phone: '9800000000',
  province: 'Bagmati',
  district: 'Kathmandu',
  municipality: 'Kathmandu Metropolitan City',
  ward: '10',
  street_address: 'New Road, near Khichapokhari',
  landmark: 'Opposite clock tower',
  notes: 'Call before delivery',
};

export function validCheckoutBody(overrides: Record<string, unknown> = {}) {
  return {
    items: [{ variant_id: IDS.teeBlackM, quantity: 2 }],
    ...VALID_ADDRESS,
    payment_method: 'cod',
    ...overrides,
  };
}
