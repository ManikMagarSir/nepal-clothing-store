import { describe, expect, it } from 'vitest';
import {
  api,
  createTestContext,
  TEST_PAYMENT_CONFIG,
  TOKENS,
  validCheckoutBody,
} from './support/test-app';

interface OrderBody {
  order: {
    id: string;
    order_number: string;
    total: number;
    payment_method: string;
    payment_status: string;
    status: string;
    tracking_token?: string;
  };
}
interface InitiationBody {
  initiation: {
    provider: string;
    payment_id: string;
    redirect_url: string;
    method: 'GET' | 'POST';
    fields?: Record<string, string>;
  };
}
interface VerificationBody {
  verification: {
    order_id: string;
    order_number: string;
    payment_status: string;
    order_status: string;
    already_processed: boolean;
    pending?: boolean;
  };
}

interface FetchCall {
  url: string;
  method: string;
  headers: Headers;
  body: unknown;
}

function createPaymentFetch() {
  const calls: FetchCall[] = [];
  let khaltiCounter = 0;
  const providerState: {
    khaltiInitiateStatus: number;
    khaltiLookup: (body: { pidx?: string }) => { status: number; body: unknown };
    esewaStatus: (url: URL) => { status: number; body: unknown };
  } = {
    khaltiInitiateStatus: 200,
    khaltiLookup: () => ({ status: 200, body: {} }),
    esewaStatus: () => ({ status: 200, body: {} }),
  };
  const fetchImpl = (async (input: string | URL | Request, init?: RequestInit) => {
    const url =
      typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    const method = init?.method ?? 'GET';
    const headers = new Headers(init?.headers);
    let body: unknown = null;
    if (typeof init?.body === 'string') {
      try {
        body = JSON.parse(init.body);
      } catch {
        body = init.body;
      }
    }
    calls.push({ url, method, headers, body });

    if (url.endsWith('/api/v2/epayment/initiate/')) {
      if (providerState.khaltiInitiateStatus !== 200) {
        return new Response(JSON.stringify({ detail: 'error' }), {
          status: providerState.khaltiInitiateStatus,
        });
      }
      khaltiCounter += 1;
      const pidx = `khalti-pidx-${khaltiCounter}`;
      return new Response(
        JSON.stringify({
          pidx,
          payment_url: `https://pay.khalti.test/?pidx=${pidx}`,
          expires_at: '2026-01-15T12:00:00+05:45',
          expires_in: 1800,
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    }
    if (url.endsWith('/api/v2/epayment/lookup/')) {
      const result = providerState.khaltiLookup((body ?? {}) as { pidx?: string });
      return new Response(JSON.stringify(result.body), {
        status: result.status,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    if (url.startsWith('https://esewa.test/api/epay/transaction/status/')) {
      const result = providerState.esewaStatus(new URL(url));
      return new Response(JSON.stringify(result.body), {
        status: result.status,
        headers: { 'Content-Type': 'application/json' },
      });
    }
    return new Response('{}', { status: 404 });
  }) as typeof fetch;
  return { fetchImpl, calls, provider: providerState };
}

function paymentContext() {
  const payment = createPaymentFetch();
  const ctx = createTestContext({
    settings: { online_payments_enabled: true },
    paymentConfig: TEST_PAYMENT_CONFIG,
    fetchImpl: payment.fetchImpl,
  });
  return { ...ctx, ...payment };
}

async function createOnlineOrder(
  app: ReturnType<typeof createTestContext>['app'],
  method: 'esewa' | 'khalti' | 'cod',
  token?: string,
) {
  return api<OrderBody>(app, 'POST', '/api/checkout', {
    ...(token ? { token } : {}),
    body: validCheckoutBody({ payment_method: method }),
  });
}

describe('online payment initiation', () => {
  it('initiates a Khalti payment for the order owner with a verified amount in paisa', async () => {
    const { app, calls, state } = paymentContext();
    const created = await createOnlineOrder(app, 'khalti');
    const order = created.body.order;
    expect(created.status).toBe(201);
    expect(order.payment_status).toBe('pending');

    // Guest must prove access with the tracking token.
    const noToken = await api(app, 'POST', '/api/payments/khalti/initiate', {
      body: { order_id: order.id },
    });
    expect(noToken.status).toBe(404);
    const wrongToken = await api(app, 'POST', '/api/payments/khalti/initiate', {
      body: { order_id: order.id, tracking_token: '99999999-9999-4999-8999-999999999999' },
    });
    expect(wrongToken.status).toBe(404);

    const initiated = await api<InitiationBody>(app, 'POST', '/api/payments/khalti/initiate', {
      body: { order_id: order.id, tracking_token: order.tracking_token },
    });
    expect(initiated.status).toBe(201);
    expect(initiated.body.initiation).toMatchObject({
      provider: 'khalti',
      redirect_url: 'https://pay.khalti.test/?pidx=khalti-pidx-1',
      method: 'GET',
    });
    expect(initiated.body.initiation.fields).toBeUndefined();

    const initiateCall = calls.find((call) => call.url.endsWith('/epayment/initiate/'))!;
    expect(initiateCall.headers.get('authorization')).toBe('key test-khalti-secret');
    expect(initiateCall.body).toMatchObject({
      amount: 315000,
      return_url: 'http://localhost:5173/payment/khalti/return',
      website_url: 'http://localhost:5173',
      purchase_order_name: `Order ${order.order_number}`,
      customer_info: { name: 'Sita Sharma', phone: '9800000000' },
    });
    expect((initiateCall.body as { purchase_order_id: string }).purchase_order_id).toContain(
      order.order_number,
    );

    const stored = state.payments.find(
      (payment) => payment.id === initiated.body.initiation.payment_id,
    );
    expect(stored).toMatchObject({
      status: 'pending',
      provider_ref: 'khalti-pidx-1',
      provider: 'khalti',
    });
    expect(stored?.amount).toBe(3150);

    // The same Idempotency-Key cannot start the already-attached Khalti attempt again.
    const replay = await api(app, 'POST', '/api/payments/khalti/initiate', {
      headers: { 'Idempotency-Key': 'idem-key-12345' },
      body: { order_id: order.id, tracking_token: order.tracking_token },
    });
    expect(replay.status).toBe(201);
    const replay2 = await api(app, 'POST', '/api/payments/khalti/initiate', {
      headers: { 'Idempotency-Key': 'idem-key-12345' },
      body: { order_id: order.id, tracking_token: order.tracking_token },
    });
    expect(replay2.status).toBe(409);
  });

  it('enforces order ownership for authenticated users', async () => {
    const { app } = paymentContext();
    const created = await createOnlineOrder(app, 'khalti', TOKENS.customerA);
    const order = created.body.order;
    expect(order.tracking_token).toBeTruthy();

    const otherUser = await api(app, 'POST', '/api/payments/khalti/initiate', {
      token: TOKENS.customerB,
      body: { order_id: order.id },
    });
    expect(otherUser.status).toBe(404);

    const owner = await api<InitiationBody>(app, 'POST', '/api/payments/khalti/initiate', {
      token: TOKENS.customerA,
      body: { order_id: order.id },
    });
    expect(owner.status).toBe(201);
    expect(owner.body.initiation.provider).toBe('khalti');
  });

  it('initiates eSewa with a signed form and replays the same form idempotently', async () => {
    const { app, calls } = paymentContext();
    const created = await createOnlineOrder(app, 'esewa');
    const order = created.body.order;

    const initiated = await api<InitiationBody>(app, 'POST', '/api/payments/esewa/initiate', {
      headers: { 'Idempotency-Key': 'esewa-idem-key-1' },
      body: { order_id: order.id, tracking_token: order.tracking_token },
    });
    expect(initiated.status).toBe(201);
    const initiation = initiated.body.initiation;
    expect(initiation.provider).toBe('esewa');
    expect(initiation.redirect_url).toBe('https://esewa.test/api/epay/main/v2/form');
    expect(initiation.method).toBe('POST');
    const fields = initiation.fields!;
    expect(fields).toMatchObject({
      amount: '3150',
      total_amount: '3150',
      tax_amount: '0',
      transaction_uuid: initiation.payment_id,
      product_code: 'EPAYTEST',
      product_service_charge: '0',
      product_delivery_charge: '0',
      success_url: 'http://localhost:5173/payment/esewa/return',
      failure_url: 'http://localhost:5173/payment/esewa/return',
      signed_field_names: 'total_amount,transaction_uuid,product_code',
    });

    const encoder = new TextEncoder();
    const key = await crypto.subtle.importKey(
      'raw',
      encoder.encode('test-esewa-secret'),
      { name: 'HMAC', hash: 'SHA-256' },
      false,
      ['sign'],
    );
    const signedMessage = `total_amount=3150,transaction_uuid=${initiation.payment_id},product_code=EPAYTEST`;
    const signatureBytes = new Uint8Array(
      await crypto.subtle.sign('HMAC', key, encoder.encode(signedMessage)),
    );
    let binary = '';
    for (const byte of signatureBytes) binary += String.fromCharCode(byte);
    const expectedSignature = btoa(binary);
    expect(fields.signature).toBe(expectedSignature);

    const replay = await api<InitiationBody>(app, 'POST', '/api/payments/esewa/initiate', {
      headers: { 'Idempotency-Key': 'esewa-idem-key-1' },
      body: { order_id: order.id, tracking_token: order.tracking_token },
    });
    expect(replay.status).toBe(200);
    expect(replay.body.initiation.payment_id).toBe(initiation.payment_id);
    expect(replay.body.initiation.fields?.signature).toBe(expectedSignature);
    expect(calls.filter((call) => call.url.includes('esewa.test'))).toHaveLength(0);
  });

  it('rejects initiation for disabled, mismatched, cancelled or unsupported orders', async () => {
    const disabled = createTestContext({
      settings: { online_payments_enabled: true },
      paymentConfig: {},
    });
    const order = (await createOnlineOrder(disabled.app, 'esewa')).body.order;
    const notConfigured = await api<{ error: { code: string } }>(
      disabled.app,
      'POST',
      '/api/payments/esewa/initiate',
      {
        body: { order_id: order.id, tracking_token: order.tracking_token },
      },
    );
    expect(notConfigured.status).toBe(400);
    expect(notConfigured.body.error.code).toBe('PAYMENT_DISABLED');

    const { app, state } = paymentContext();
    const codOrder = (await createOnlineOrder(app, 'cod')).body.order;
    const wrongMethod = await api(app, 'POST', '/api/payments/esewa/initiate', {
      body: { order_id: codOrder.id, tracking_token: codOrder.tracking_token },
    });
    expect(wrongMethod.status).toBe(400);

    const esewaOrder = (await createOnlineOrder(app, 'esewa')).body.order;
    const wrongProvider = await api(app, 'POST', '/api/payments/khalti/initiate', {
      body: { order_id: esewaOrder.id, tracking_token: esewaOrder.tracking_token },
    });
    expect(wrongProvider.status).toBe(400);

    const shortKey = await api(app, 'POST', '/api/payments/esewa/initiate', {
      headers: { 'Idempotency-Key': 'short' },
      body: { order_id: esewaOrder.id, tracking_token: esewaOrder.tracking_token },
    });
    expect(shortKey.status).toBe(400);

    await api(app, 'PATCH', `/api/admin/orders/${esewaOrder.id}/status`, {
      token: TOKENS.admin,
      body: { status: 'cancelled' },
    });
    const cancelled = await api(app, 'POST', '/api/payments/esewa/initiate', {
      body: { order_id: esewaOrder.id, tracking_token: esewaOrder.tracking_token },
    });
    expect(cancelled.status).toBe(409);
    expect(state.orders.find((entry) => entry.id === esewaOrder.id)?.status).toBe('cancelled');
  });
});

describe('payment verification callbacks', () => {
  it('verifies Khalti payments server-to-server and processes replays idempotently', async () => {
    const { app, calls, state, provider } = paymentContext();
    const order = (await createOnlineOrder(app, 'khalti')).body.order;
    const initiated = await api<InitiationBody>(app, 'POST', '/api/payments/khalti/initiate', {
      body: { order_id: order.id, tracking_token: order.tracking_token },
    });
    const paymentId = initiated.body.initiation.payment_id;

    // Untrusted callback claims success, but provider lookup says Pending -> order stays pending.
    provider.khaltiLookup = () => ({
      status: 200,
      body: {
        pidx: 'khalti-pidx-1',
        total_amount: 315000,
        status: 'Pending',
        transaction_id: null,
        fee: 0,
        refunded: false,
      },
    });
    const pending = await api<VerificationBody>(app, 'POST', '/api/payments/khalti/callback', {
      body: { pidx: 'khalti-pidx-1', status: 'Completed', amount: 315000 },
    });
    expect(pending.status).toBe(202);
    expect(pending.body.verification).toMatchObject({ payment_status: 'pending', pending: true });
    expect(state.orders[0]!.payment_status).toBe('pending');

    // Provider says Completed with matching amount -> paid.
    provider.khaltiLookup = (body) => ({
      status: 200,
      body: {
        pidx: body.pidx,
        total_amount: 315000,
        status: 'Completed',
        transaction_id: 'khalti-txn-1',
        fee: 0,
        refunded: false,
      },
    });
    const lookupCallsBefore = calls.filter((call) => call.url.endsWith('/epayment/lookup/')).length;
    const paid = await api<VerificationBody>(app, 'POST', '/api/payments/khalti/callback', {
      body: { pidx: 'khalti-pidx-1', status: 'Completed' },
    });
    expect(paid.status).toBe(200);
    expect(paid.body.verification).toMatchObject({
      order_id: order.id,
      order_number: order.order_number,
      payment_status: 'paid',
      order_status: 'pending',
      already_processed: false,
    });
    const lookupCallsAfter = calls.filter((call) => call.url.endsWith('/epayment/lookup/')).length;
    expect(lookupCallsAfter).toBe(lookupCallsBefore + 1);
    const lookupCall = calls.filter((call) => call.url.endsWith('/epayment/lookup/')).at(-1)!;
    expect(lookupCall.headers.get('authorization')).toBe('key test-khalti-secret');
    expect(lookupCall.body).toEqual({ pidx: 'khalti-pidx-1' });
    expect(state.orders[0]).toMatchObject({ payment_status: 'paid', status: 'pending' });
    expect(state.payments.find((payment) => payment.id === paymentId)?.status).toBe('paid');

    // Replay is idempotent and does not call the provider again.
    const replay = await api<VerificationBody>(app, 'POST', '/api/payments/khalti/callback', {
      body: { pidx: 'khalti-pidx-1', status: 'Completed' },
    });
    expect(replay.status).toBe(200);
    expect(replay.body.verification).toMatchObject({
      payment_status: 'paid',
      already_processed: true,
    });
    expect(calls.filter((call) => call.url.endsWith('/epayment/lookup/')).length).toBe(
      lookupCallsAfter,
    );

    const paidOrderInitiate = await api(app, 'POST', '/api/payments/khalti/initiate', {
      body: { order_id: order.id, tracking_token: order.tracking_token },
    });
    expect(paidOrderInitiate.status).toBe(409);
  });

  it('rejects Khalti amount mismatches and records failures/upstream errors safely', async () => {
    const { app, state, provider } = paymentContext();
    const order = (await createOnlineOrder(app, 'khalti')).body.order;
    await api(app, 'POST', '/api/payments/khalti/initiate', {
      body: { order_id: order.id, tracking_token: order.tracking_token },
    });

    provider.khaltiLookup = () => ({
      status: 200,
      body: {
        pidx: 'khalti-pidx-1',
        total_amount: 314999,
        status: 'Completed',
        transaction_id: 'txn',
        fee: 0,
        refunded: false,
      },
    });
    const mismatch = await api<{ error: { code: string } }>(
      app,
      'POST',
      '/api/payments/khalti/callback',
      {
        body: { pidx: 'khalti-pidx-1' },
      },
    );
    expect(mismatch.status).toBe(400);
    expect(mismatch.body.error.code).toBe('PAYMENT_FAILED');
    expect(state.orders[0]!.payment_status).toBe('pending');

    provider.khaltiLookup = () => ({ status: 500, body: { detail: 'oops' } });
    const upstream = await api<{ error: { code: string } }>(
      app,
      'POST',
      '/api/payments/khalti/callback',
      {
        body: { pidx: 'khalti-pidx-1' },
      },
    );
    expect(upstream.status).toBe(502);
    expect(state.orders[0]!.payment_status).toBe('pending');

    provider.khaltiLookup = () => ({
      status: 200,
      body: {
        pidx: 'khalti-pidx-1',
        total_amount: 315000,
        status: 'User canceled',
        transaction_id: null,
        fee: 0,
        refunded: false,
      },
    });
    const failed = await api<VerificationBody>(app, 'POST', '/api/payments/khalti/callback', {
      body: { pidx: 'khalti-pidx-1' },
    });
    expect(failed.status).toBe(200);
    expect(failed.body.verification).toMatchObject({
      payment_status: 'failed',
      already_processed: false,
    });
    expect(state.orders[0]).toMatchObject({ payment_status: 'failed', status: 'pending' });

    const unknown = await api(app, 'POST', '/api/payments/khalti/callback', {
      body: { pidx: 'unknown-pidx' },
    });
    expect(unknown.status).toBe(404);
  });

  it('verifies eSewa payments via the status API, not callback data', async () => {
    const { app, calls, state, provider } = paymentContext();
    const order = (await createOnlineOrder(app, 'esewa')).body.order;
    const initiated = await api<InitiationBody>(app, 'POST', '/api/payments/esewa/initiate', {
      body: { order_id: order.id, tracking_token: order.tracking_token },
    });
    const paymentId = initiated.body.initiation.payment_id;
    const forgedCallback = btoa(
      JSON.stringify({ transaction_uuid: paymentId, status: 'COMPLETE', total_amount: 1 }),
    );

    provider.esewaStatus = (url) => {
      expect(url.searchParams.get('product_code')).toBe('EPAYTEST');
      expect(url.searchParams.get('total_amount')).toBe('3150');
      expect(url.searchParams.get('transaction_uuid')).toBe(paymentId);
      return {
        status: 200,
        body: {
          product_code: 'EPAYTEST',
          transaction_uuid: paymentId,
          total_amount: 3150,
          status: 'COMPLETE',
          ref_id: 'ESEWA-REF-123',
        },
      };
    };
    const paid = await api<VerificationBody>(app, 'POST', '/api/payments/esewa/callback', {
      body: { data: forgedCallback },
    });
    expect(paid.status).toBe(200);
    expect(paid.body.verification).toMatchObject({
      payment_status: 'paid',
      already_processed: false,
    });
    expect(state.payments[0]).toMatchObject({ status: 'paid', provider_ref: paymentId });
    const storedPayment = state.payments[0]!;
    expect(storedPayment.provider_payload).toMatchObject({
      status: 'COMPLETE',
      ref_id: 'ESEWA-REF-123',
    });
    expect(
      calls.some(
        (call) => call.method === 'GET' && call.url.includes('/api/epay/transaction/status/'),
      ),
    ).toBe(true);

    const replay = await api<VerificationBody>(app, 'POST', '/api/payments/esewa/callback', {
      body: { data: forgedCallback },
    });
    expect(replay.status).toBe(200);
    expect(replay.body.verification).toMatchObject({
      payment_status: 'paid',
      already_processed: true,
    });

    // Fallback verification using order id + tracking token (e.g. return page without data).
    const secondOrder = (await createOnlineOrder(app, 'esewa')).body.order;
    await api(app, 'POST', '/api/payments/esewa/initiate', {
      body: { order_id: secondOrder.id, tracking_token: secondOrder.tracking_token },
    });
    const secondPaymentId = state.payments.find((p) => p.order_id === secondOrder.id)!.id;
    provider.esewaStatus = () => ({
      status: 200,
      body: {
        product_code: 'EPAYTEST',
        transaction_uuid: secondPaymentId,
        total_amount: 3150,
        status: 'PENDING',
      },
    });
    const pending = await api<VerificationBody>(app, 'POST', '/api/payments/esewa/callback', {
      body: { order_id: secondOrder.id, tracking_token: secondOrder.tracking_token },
    });
    expect(pending.status).toBe(202);
    expect(pending.body.verification.pending).toBe(true);
  });

  it('rejects mismatched eSewa verification responses and unknown callbacks', async () => {
    const { app, state, provider } = paymentContext();
    const order = (await createOnlineOrder(app, 'esewa')).body.order;
    const initiated = await api<InitiationBody>(app, 'POST', '/api/payments/esewa/initiate', {
      body: { order_id: order.id, tracking_token: order.tracking_token },
    });
    const paymentId = initiated.body.initiation.payment_id;
    const data = btoa(JSON.stringify({ transaction_uuid: paymentId }));

    provider.esewaStatus = () => ({
      status: 200,
      body: {
        product_code: 'EPAYTEST',
        transaction_uuid: paymentId,
        total_amount: 1,
        status: 'COMPLETE',
      },
    });
    const mismatch = await api<{ error: { code: string } }>(
      app,
      'POST',
      '/api/payments/esewa/callback',
      {
        body: { data },
      },
    );
    expect(mismatch.status).toBe(400);
    expect(mismatch.body.error.code).toBe('PAYMENT_FAILED');
    expect(state.orders[0]!.payment_status).toBe('pending');

    provider.esewaStatus = () => ({
      status: 200,
      body: {
        product_code: 'WRONG',
        transaction_uuid: paymentId,
        total_amount: 3150,
        status: 'COMPLETE',
      },
    });
    const wrongMerchant = await api(app, 'POST', '/api/payments/esewa/callback', {
      body: { data },
    });
    expect(wrongMerchant.status).toBe(400);

    const invalidData = await api(app, 'POST', '/api/payments/esewa/callback', {
      body: { data: 'not-base64-json' },
    });
    expect(invalidData.status).toBe(404);
    expect((await api(app, 'POST', '/api/payments/unknown/callback', { body: {} })).status).toBe(
      404,
    );
  });
});
