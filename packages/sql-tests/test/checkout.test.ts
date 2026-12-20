import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { asService, createTestDb, SAMPLE, type TestDb } from './helpers';

interface OrderJson {
  id: string;
  order_number: string;
  subtotal: number;
  delivery_fee: number;
  total: number;
  status: string;
  payment_method: string;
  payment_status: string;
  tracking_token?: string;
  recipient_phone: string;
  items: Array<{
    product_name: string;
    sku: string;
    size: string;
    color: string;
    unit_price: number;
    quantity: number;
    line_total: number;
    product_id: string;
    variant_id: string;
  }>;
  status_history: Array<{ from_status: string | null; to_status: string; note: string | null }>;
  payments?: Array<{ status: string; provider_ref: string | null }>;
}

let ctx: TestDb;
beforeEach(async () => {
  ctx = await createTestDb();
});
afterEach(async () => {
  await ctx.close();
});

async function checkout(
  overrides: {
    items?: Array<{ variant_id: string; quantity: number }>;
    phone?: string;
    district?: string;
    method?: string;
    userId?: string | null;
    key?: string | null;
  } = {},
): Promise<{ order: OrderJson; idempotent: boolean }> {
  const items = overrides.items ?? [{ variant_id: SAMPLE.variantTshirtBlackM, quantity: 2 }];
  return asService(ctx.db, async () => {
    const res = await ctx.db.query<{ result: { order: OrderJson; idempotent: boolean } }>(
      'select public.checkout_create_order($1::jsonb, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13) as result',
      [
        JSON.stringify(items),
        'Sita Sharma',
        overrides.phone ?? '9800000000',
        'Bagmati',
        overrides.district ?? 'Kathmandu',
        'Kathmandu Metropolitan City',
        '10',
        'New Road, near Khichapokhari',
        null,
        'Please call before delivery',
        overrides.method ?? 'cod',
        overrides.userId ?? null,
        overrides.key ?? null,
      ],
    );
    return res.rows[0]!.result;
  });
}

async function stockOf(variantId: string): Promise<number> {
  const res = await ctx.db.query<{ stock: number }>(
    'select stock from product_variants where id = $1',
    [variantId],
  );
  return res.rows[0]!.stock;
}

async function countOrders(): Promise<number> {
  const res = await ctx.db.query<{ count: number }>('select count(*)::int as count from orders');
  return res.rows[0]!.count;
}

describe('checkout_create_order', () => {
  it('calculates totals from database prices and creates immutable snapshots', async () => {
    const userId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
    await ctx.db.query(
      "insert into public.users (id, email, password_hash) values ($1, 'sita@example.com', 'hash')",
      [userId],
    );
    const result = await checkout({
      items: [
        { variant_id: SAMPLE.variantTshirtBlackM, quantity: 2 },
        { variant_id: SAMPLE.variantOxfordBlueM, quantity: 1 },
      ],
      userId,
    });
    expect(result.idempotent).toBe(false);
    const order = result.order;
    expect(order.order_number).toMatch(/^NC-\d{8}-\d{6}$/);
    expect(Number(order.subtotal)).toBe(4800);
    expect(Number(order.delivery_fee)).toBe(150);
    expect(Number(order.total)).toBe(4950);
    expect(order.status).toBe('pending');
    expect(order.payment_method).toBe('cod');
    expect(order.payment_status).toBe('pending');
    expect(order.tracking_token).toBeTruthy();
    expect(order.items).toHaveLength(2);

    const first = order.items.find((item) => item.sku === 'TSHIRT-BLK-M')!;
    expect(first).toMatchObject({
      product_name: 'Classic Cotton Crew T-Shirt',
      sku: 'TSHIRT-BLK-M',
      size: 'M',
      color: 'Black',
      quantity: 2,
      product_id: SAMPLE.productTshirt,
      variant_id: SAMPLE.variantTshirtBlackM,
    });
    expect(Number(first.unit_price)).toBe(1200);
    expect(Number(first.line_total)).toBe(2400);
    expect(order.status_history).toHaveLength(1);
    expect(order.status_history[0]).toMatchObject({ from_status: null, to_status: 'pending' });

    expect(await stockOf(SAMPLE.variantTshirtBlackM)).toBe(28);
    expect(await stockOf(SAMPLE.variantOxfordBlueM)).toBe(11);

    // Snapshots survive later catalogue edits.
    await ctx.db.query('update product_variants set price = 9999 where id = $1', [
      SAMPLE.variantTshirtBlackM,
    ]);
    const detail = await asService(ctx.db, async () => {
      const res = await ctx.db.query<{ result: OrderJson }>(
        'select public.get_order_detail($1) as result',
        [order.id],
      );
      return res.rows[0]!.result;
    });
    expect(Number(detail.items.find((i) => i.sku === 'TSHIRT-BLK-M')!.unit_price)).toBe(1200);
  });

  it('replays idempotent requests without double-decrementing stock', async () => {
    const first = await checkout({ key: 'checkout-key-12345678' });
    const second = await checkout({ key: 'checkout-key-12345678' });
    expect(second.idempotent).toBe(true);
    expect(second.order.id).toBe(first.order.id);
    expect(await countOrders()).toBe(1);
    expect(await stockOf(SAMPLE.variantTshirtBlackM)).toBe(28);
  });

  it('rejects insufficient stock atomically without partial stock changes', async () => {
    const before = await stockOf(SAMPLE.variantTshirtBlackM);
    await expect(
      checkout({
        items: [
          { variant_id: SAMPLE.variantTshirtBlackM, quantity: 1 },
          { variant_id: SAMPLE.variantTshirtBlackL, quantity: 999 },
        ],
      }),
    ).rejects.toThrow(/VALIDATION_ERROR/);

    await expect(
      checkout({
        items: [
          { variant_id: SAMPLE.variantTshirtBlackM, quantity: 1 },
          { variant_id: SAMPLE.variantOxfordBlueM, quantity: 13 },
        ],
      }),
    ).rejects.toThrow(/OUT_OF_STOCK/);

    expect(await countOrders()).toBe(0);
    expect(await stockOf(SAMPLE.variantTshirtBlackM)).toBe(before);
    expect(await stockOf(SAMPLE.variantOxfordBlueM)).toBe(12);
  });

  it('rejects draft products and inactive variants', async () => {
    await expect(
      checkout({
        items: [{ variant_id: '30000000-0000-4000-8000-000000000021', quantity: 1 }],
      }),
    ).rejects.toThrow(/OUT_OF_STOCK/);

    await ctx.db.query('update product_variants set is_active = false where id = $1', [
      SAMPLE.variantTshirtBlackM,
    ]);
    await expect(checkout()).rejects.toThrow(/OUT_OF_STOCK/);
    expect(await countOrders()).toBe(0);
  });

  it('honours configurable COD, online payments, delivery coverage and free delivery threshold', async () => {
    await ctx.db.query('update store_settings set cod_enabled = false where id = 1');
    await expect(checkout()).rejects.toThrow(/PAYMENT_DISABLED/);

    await ctx.db.query(
      'update store_settings set cod_enabled = true, online_payments_enabled = false where id = 1',
    );
    await expect(checkout({ method: 'esewa' })).rejects.toThrow(/PAYMENT_DISABLED/);

    await ctx.db.query(
      "update store_settings set delivery_districts = array['Pokhara'] where id = 1",
    );
    await expect(checkout()).rejects.toThrow(/DELIVERY_UNAVAILABLE/);

    await ctx.db.query(
      'update store_settings set delivery_districts = null, free_delivery_threshold = 2000, delivery_fee = 175 where id = 1',
    );
    const free = await checkout({
      items: [{ variant_id: SAMPLE.variantTshirtBlackM, quantity: 2 }],
    });
    expect(Number(free.order.delivery_fee)).toBe(0);
    expect(Number(free.order.total)).toBe(2400);

    const paidDelivery = await checkout({
      items: [{ variant_id: SAMPLE.variantTshirtBlackM, quantity: 1 }],
    });
    expect(Number(paidDelivery.order.delivery_fee)).toBe(175);
    expect(Number(paidDelivery.order.total)).toBe(1375);
  });

  it('keeps order snapshots immutable and intact when catalogue products or variants are deleted', async () => {
    const { order } = await checkout();
    await ctx.db.query('delete from products where id = $1', [SAMPLE.productTshirt]);
    const stored = await ctx.db.query<{
      product_id: string;
      variant_id: string;
      product_name: string;
      sku: string;
      unit_price: string;
    }>(
      'select product_id, variant_id, product_name, sku, unit_price from order_items where order_id = $1',
      [order.id],
    );
    expect(stored.rows).toHaveLength(1);
    expect(stored.rows[0]).toMatchObject({
      product_id: SAMPLE.productTshirt,
      variant_id: SAMPLE.variantTshirtBlackM,
      product_name: 'Classic Cotton Crew T-Shirt',
      sku: 'TSHIRT-BLK-M',
    });
    // Updating a snapshot directly is still forbidden.
    await expect(
      ctx.db.query("update order_items set product_name = 'Tampered' where order_id = $1", [
        order.id,
      ]),
    ).rejects.toThrow(/immutable/);
  });

  it('clears only ordered variants from a signed-in customer cart', async () => {
    const userId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
    await ctx.db.query(
      "insert into public.users (id, email, password_hash) values ($1, 'cart@example.com', 'hash')",
      [userId],
    );
    const cart = await ctx.db.query<{ id: string }>(
      'insert into carts (user_id) values ($1) returning id',
      [userId],
    );
    const cartId = cart.rows[0]!.id;
    await ctx.db.query(
      'insert into cart_items (cart_id, variant_id, quantity) values ($1, $2, 1), ($1, $3, 2)',
      [cartId, SAMPLE.variantTshirtBlackM, SAMPLE.variantOxfordBlueM],
    );
    await checkout({ userId, items: [{ variant_id: SAMPLE.variantTshirtBlackM, quantity: 1 }] });
    const remaining = await ctx.db.query<{ variant_id: string; quantity: number }>(
      'select variant_id, quantity from cart_items where cart_id = $1',
      [cartId],
    );
    expect(remaining.rows).toEqual([{ variant_id: SAMPLE.variantOxfordBlueM, quantity: 2 }]);
  });

  it('tracks orders only with the matching phone or token', async () => {
    const { order } = await checkout();
    const lookup = async (phone: string | null, token: string | null) => {
      return asService(ctx.db, async () => {
        const res = await ctx.db.query<{ result: OrderJson | null }>(
          'select public.track_order($1, $2, $3::uuid) as result',
          [order.order_number.toLowerCase(), phone, token],
        );
        return res.rows[0]!.result;
      });
    };
    const byPhone = await lookup('9800000000', null);
    expect(byPhone?.id).toBe(order.id);
    expect(byPhone?.tracking_token).toBeUndefined();
    expect(await lookup('9811111111', null)).toBeNull();
    expect(await lookup(null, order.tracking_token!)).not.toBeNull();
    expect(await lookup(null, '99999999-9999-4999-8999-999999999999')).toBeNull();
  });
});

describe('admin order lifecycle', () => {
  async function updateStatus(orderId: string, status: string) {
    return asService(ctx.db, async () => {
      const res = await ctx.db.query<{ result: OrderJson }>(
        'select public.admin_update_order_status($1, $2, $3, null) as result',
        [orderId, status, `Moved to ${status}`],
      );
      return res.rows[0]!.result;
    });
  }

  it('enforces transitions and restores stock exactly once on cancellation', async () => {
    const { order } = await checkout();
    expect(await stockOf(SAMPLE.variantTshirtBlackM)).toBe(28);

    await expect(updateStatus(order.id, 'shipped')).rejects.toThrow(/INVALID_TRANSITION/);
    const confirmed = await updateStatus(order.id, 'confirmed');
    expect(confirmed.status).toBe('confirmed');
    await expect(updateStatus(order.id, 'pending')).rejects.toThrow(/INVALID_TRANSITION/);

    const cancelled = await updateStatus(order.id, 'cancelled');
    expect(cancelled.status).toBe('cancelled');
    expect(await stockOf(SAMPLE.variantTshirtBlackM)).toBe(30);
    await expect(updateStatus(order.id, 'cancelled')).rejects.toThrow(/INVALID_TRANSITION/);
    await expect(updateStatus(order.id, 'confirmed')).rejects.toThrow(/INVALID_TRANSITION/);
    expect(await stockOf(SAMPLE.variantTshirtBlackM)).toBe(30);

    const history = await ctx.db.query<{ count: number }>(
      'select count(*)::int as count from order_status_history where order_id = $1',
      [order.id],
    );
    expect(history.rows[0]?.count).toBe(3);
  });

  it('confirms COD collection only after delivery and is idempotent', async () => {
    const { order } = await checkout();
    const confirmCod = async () =>
      asService(ctx.db, async () => {
        const res = await ctx.db.query<{ result: OrderJson }>(
          'select public.admin_confirm_cod_payment($1, null) as result',
          [order.id],
        );
        return res.rows[0]!.result;
      });

    await expect(confirmCod()).rejects.toThrow(/INVALID_TRANSITION/);
    await updateStatus(order.id, 'confirmed');
    await updateStatus(order.id, 'processing');
    await updateStatus(order.id, 'shipped');
    await updateStatus(order.id, 'delivered');
    const paid = await confirmCod();
    expect(paid.payment_status).toBe('paid');
    expect(paid.status).toBe('delivered');
    const replay = await confirmCod();
    expect(replay.payment_status).toBe('paid');
  });

  it('keeps order and payment status separate for online methods', async () => {
    await ctx.db.query('update store_settings set online_payments_enabled = true where id = 1');
    const { order } = await checkout({ method: 'khalti' });
    expect(order.payment_method).toBe('khalti');
    expect(order.payment_status).toBe('pending');
    expect(order.status).toBe('pending');
    await expect(
      asService(ctx.db, async () => {
        await ctx.db.query('select public.admin_confirm_cod_payment($1, null)', [order.id]);
      }),
    ).rejects.toThrow(/VALIDATION_ERROR/);
  });
});
