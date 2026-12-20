import { describe, expect, it } from 'vitest';
import {
  api,
  createTestContext,
  IDS,
  TOKENS,
  USERS,
  VALID_ADDRESS,
  validCheckoutBody,
} from './support/test-app';

interface OrderBody {
  order: {
    id: string;
    order_number: string;
    user_id: string | null;
    status: string;
    payment_method: string;
    payment_status: string;
    subtotal: number;
    delivery_fee: number;
    total: number;
    tracking_token?: string;
    recipient_phone: string;
    items: Array<{ sku: string; unit_price: number; quantity: number; line_total: number }>;
    status_history: Array<{ from_status: string | null; to_status: string }>;
  };
}

describe('guest COD checkout', () => {
  it('creates an order using server-side prices and returns a tracking token', async () => {
    const { app, state } = createTestContext();
    const response = await api<OrderBody>(app, 'POST', '/api/checkout', {
      body: validCheckoutBody({
        subtotal: 1,
        total: 1,
        delivery_fee: 0,
        status: 'paid',
        items: [{ variant_id: IDS.teeBlackM, quantity: 2, unit_price: 1 }],
      }),
    });
    expect(response.status).toBe(201);
    const order = response.body.order;
    expect(order.order_number).toMatch(/^NC-\d{8}-\d{6}$/);
    expect(order.user_id).toBeNull();
    expect(order.status).toBe('pending');
    expect(order.payment_method).toBe('cod');
    expect(order.payment_status).toBe('pending');
    expect(order.subtotal).toBe(3000);
    expect(order.delivery_fee).toBe(150);
    expect(order.total).toBe(3150);
    expect(order.recipient_phone).toBe('9800000000');
    expect(order.tracking_token).toBeTruthy();
    expect(order.items).toHaveLength(1);
    expect(order.items[0]).toMatchObject({
      sku: 'TEE-BLK-M',
      unit_price: 1500,
      quantity: 2,
      line_total: 3000,
    });
    expect(order.status_history).toEqual([
      expect.objectContaining({ from_status: null, to_status: 'pending' }),
    ]);
    expect(state.variants.find((variant) => variant.id === IDS.teeBlackM)?.stock).toBe(3);
    expect(state.orders).toHaveLength(1);
  });

  it('validates input and returns detailed error shape', async () => {
    const { app, state } = createTestContext();
    const badPhone = await api<{ error: { code: string; details?: Record<string, string[]> } }>(
      app,
      'POST',
      '/api/checkout',
      { body: validCheckoutBody({ recipient_phone: '12345', ward: '40', province: 'Texas' }) },
    );
    expect(badPhone.status).toBe(400);
    expect(badPhone.body.error.code).toBe('VALIDATION_ERROR');
    expect(badPhone.body.error.details?.recipient_phone).toBeDefined();
    expect(badPhone.body.error.details?.ward).toBeDefined();
    expect(badPhone.body.error.details?.province).toBeDefined();

    const empty = await api(app, 'POST', '/api/checkout', {
      body: validCheckoutBody({ items: [] }),
    });
    expect(empty.status).toBe(400);

    const duplicate = await api(app, 'POST', '/api/checkout', {
      body: validCheckoutBody({
        items: [
          { variant_id: IDS.teeBlackM, quantity: 1 },
          { variant_id: IDS.teeBlackM, quantity: 1 },
        ],
      }),
    });
    expect(duplicate.status).toBe(400);

    const malformed = await api(app, 'POST', '/api/checkout', {
      rawBody: '{not json',
      headers: { 'Content-Type': 'application/json' },
    });
    expect(malformed.status).toBe(400);

    const unknownVariant = await api(app, 'POST', '/api/checkout', {
      body: validCheckoutBody({
        items: [{ variant_id: '99999999-9999-4999-8999-999999999999', quantity: 1 }],
      }),
    });
    expect(unknownVariant.status).toBe(400);

    expect(state.orders).toHaveLength(0);
  });

  it('prevents overselling and rejects unavailable or out-of-stock items atomically', async () => {
    const { app, state } = createTestContext();
    const outOfStock = await api<{ error: { code: string } }>(app, 'POST', '/api/checkout', {
      body: validCheckoutBody({ items: [{ variant_id: IDS.teeWhiteM, quantity: 1 }] }),
    });
    expect(outOfStock.status).toBe(409);
    expect(outOfStock.body.error.code).toBe('OUT_OF_STOCK');

    const draft = await api<{ error: { code: string } }>(app, 'POST', '/api/checkout', {
      body: validCheckoutBody({ items: [{ variant_id: IDS.draftVariant, quantity: 1 }] }),
    });
    expect(draft.status).toBe(409);
    expect(draft.body.error.code).toBe('OUT_OF_STOCK');

    const stockBefore = state.variants.find((variant) => variant.id === IDS.teeBlackM)!.stock;
    const partial = await api<{ error: { code: string } }>(app, 'POST', '/api/checkout', {
      body: validCheckoutBody({
        items: [
          { variant_id: IDS.teeBlackM, quantity: 1 },
          { variant_id: IDS.teeBlackL, quantity: 99 },
        ],
      }),
    });
    expect(partial.status).toBe(409);
    expect(partial.body.error.code).toBe('OUT_OF_STOCK');
    expect(state.variants.find((variant) => variant.id === IDS.teeBlackM)!.stock).toBe(stockBefore);
    expect(state.orders).toHaveLength(0);
  });

  it('handles concurrent checkout attempts for the last unit without overselling', async () => {
    const { app, state } = createTestContext();
    state.variants.find((variant) => variant.id === IDS.teeBlackL)!.stock = 1;
    const results = await Promise.all([
      api<OrderBody>(app, 'POST', '/api/checkout', {
        body: validCheckoutBody({ items: [{ variant_id: IDS.teeBlackL, quantity: 1 }] }),
      }),
      api<{ error: { code: string } }>(app, 'POST', '/api/checkout', {
        body: validCheckoutBody({ items: [{ variant_id: IDS.teeBlackL, quantity: 1 }] }),
      }),
    ]);
    const statuses = results.map((result) => result.status).sort();
    expect(statuses).toEqual([201, 409]);
    const failure = results.find((result) => result.status === 409) as {
      body: { error: { code: string } };
    };
    expect(failure.body.error.code).toBe('OUT_OF_STOCK');
    expect(state.variants.find((variant) => variant.id === IDS.teeBlackL)!.stock).toBe(0);
    expect(state.orders).toHaveLength(1);
  });

  it('replays duplicate submissions with the same idempotency key', async () => {
    const { app, state } = createTestContext();
    const body = validCheckoutBody({ idempotency_key: 'checkout-key-0001' });
    const [first, second] = await Promise.all([
      api<OrderBody>(app, 'POST', '/api/checkout', { body }),
      api<OrderBody>(app, 'POST', '/api/checkout', { body }),
    ]);
    expect([first.status, second.status].sort()).toEqual([200, 201]);
    expect(first.body.order.id).toBe(second.body.order.id);
    expect(state.orders).toHaveLength(1);
    expect(state.variants.find((variant) => variant.id === IDS.teeBlackM)!.stock).toBe(3);
  });

  it('respects configurable COD availability, delivery coverage and free delivery threshold', async () => {
    const { app } = createTestContext();
    const adminHeaders = { Authorization: `Bearer ${TOKENS.admin}` };

    const disabledCod = await api(app, 'PATCH', '/api/admin/settings', {
      headers: adminHeaders,
      body: { cod_enabled: false },
    });
    expect(disabledCod.status).toBe(200);
    const codOrder = await api<{ error: { code: string } }>(app, 'POST', '/api/checkout', {
      body: validCheckoutBody(),
    });
    expect(codOrder.status).toBe(400);
    expect(codOrder.body.error.code).toBe('PAYMENT_DISABLED');

    const onlineOrder = await api<{ error: { code: string } }>(app, 'POST', '/api/checkout', {
      body: validCheckoutBody({ payment_method: 'esewa' }),
    });
    expect(onlineOrder.status).toBe(400);
    expect(onlineOrder.body.error.code).toBe('PAYMENT_DISABLED');

    await api(app, 'PATCH', '/api/admin/settings', {
      headers: adminHeaders,
      body: { cod_enabled: true, delivery_districts: ['Pokhara'], free_delivery_threshold: 3000 },
    });
    const unavailable = await api<{ error: { code: string } }>(app, 'POST', '/api/checkout', {
      body: validCheckoutBody(),
    });
    expect(unavailable.status).toBe(400);
    expect(unavailable.body.error.code).toBe('DELIVERY_UNAVAILABLE');

    const eligible = await api<OrderBody>(app, 'POST', '/api/checkout', {
      body: validCheckoutBody({ district: 'Pokhara' }),
    });
    expect(eligible.status).toBe(201);
    expect(eligible.body.order.delivery_fee).toBe(0);
    expect(eligible.body.order.total).toBe(3000);

    const paidDelivery = await api<OrderBody>(app, 'POST', '/api/checkout', {
      body: validCheckoutBody({
        district: 'Pokhara',
        items: [{ variant_id: IDS.teeBlackM, quantity: 1 }],
      }),
    });
    expect(paidDelivery.status).toBe(201);
    expect(paidDelivery.body.order.delivery_fee).toBe(150);
    expect(paidDelivery.body.order.total).toBe(1650);
  });
});

describe('order tracking and account orders', () => {
  it('tracks guest orders with order number and phone or token, without leaking the token', async () => {
    const { app, state } = createTestContext();
    const created = await api<OrderBody>(app, 'POST', '/api/checkout', {
      body: validCheckoutBody(),
    });
    const order = created.body.order;

    const byPhone = await api<OrderBody>(
      app,
      'GET',
      `/api/orders/track?order_number=${encodeURIComponent(order.order_number.toLowerCase())}&phone=${encodeURIComponent('+977 980-000-0000')}`,
    );
    expect(byPhone.status).toBe(200);
    expect(byPhone.body.order.id).toBe(order.id);
    expect(byPhone.body.order.tracking_token).toBeUndefined();

    const byToken = await api<OrderBody>(
      app,
      'GET',
      `/api/orders/track?order_number=${order.order_number}&token=${order.tracking_token}`,
    );
    expect(byToken.status).toBe(200);
    expect(byToken.body.order.id).toBe(order.id);

    const wrongPhone = await api(
      app,
      'GET',
      `/api/orders/track?order_number=${order.order_number}&phone=9811111111`,
    );
    expect(wrongPhone.status).toBe(404);

    const badFormat = await api(
      app,
      'GET',
      '/api/orders/track?order_number=12345&phone=9800000000',
    );
    expect(badFormat.status).toBe(400);

    // Rate limit kicks in after 20 tracking lookups per minute per IP.
    let limited = false;
    for (let i = 0; i < 25; i += 1) {
      const response = await api(
        app,
        'GET',
        `/api/orders/track?order_number=${order.order_number}&phone=9811111111`,
      );
      if (response.status === 429) {
        limited = true;
        break;
      }
    }
    expect(limited).toBe(true);
    expect(state.orders).toHaveLength(1);
  });

  it('links authenticated checkouts to the user and enforces order ownership', async () => {
    const { app } = createTestContext();
    const created = await api<OrderBody>(app, 'POST', '/api/checkout', {
      token: TOKENS.customerA,
      body: validCheckoutBody(),
    });
    expect(created.status).toBe(201);
    expect(created.body.order.user_id).toBe(USERS.customerA.id);

    const mine = await api<{ items: Array<{ id: string; item_count: number }> }>(
      app,
      'GET',
      '/api/orders',
      {
        token: TOKENS.customerA,
      },
    );
    expect(mine.status).toBe(200);
    expect(mine.body.items).toHaveLength(1);
    expect(mine.body.items[0]).toMatchObject({ id: created.body.order.id, item_count: 2 });

    const detail = await api<OrderBody>(app, 'GET', `/api/orders/${created.body.order.id}`, {
      token: TOKENS.customerA,
    });
    expect(detail.status).toBe(200);
    expect(detail.body.order.id).toBe(created.body.order.id);
    expect(detail.body.order.tracking_token).toBeUndefined();

    const other = await api(app, 'GET', `/api/orders/${created.body.order.id}`, {
      token: TOKENS.customerB,
    });
    expect(other.status).toBe(404);

    const otherList = await api<{ items: unknown[] }>(app, 'GET', '/api/orders', {
      token: TOKENS.customerB,
    });
    expect(otherList.body.items).toEqual([]);

    expect((await api(app, 'GET', '/api/orders')).status).toBe(401);
    expect((await api(app, 'GET', '/api/orders', { token: 'token-invalid' })).status).toBe(401);
    expect(
      (
        await api(app, 'POST', '/api/checkout', {
          token: 'token-bogus',
          body: validCheckoutBody({ ...VALID_ADDRESS }),
        })
      ).status,
    ).toBe(401);
  });
});
