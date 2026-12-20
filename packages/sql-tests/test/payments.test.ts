import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { asRole, asService, createTestDb, SAMPLE, type TestDb } from './helpers';

let ctx: TestDb;
beforeEach(async () => {
  ctx = await createTestDb();
  await ctx.db.query('update store_settings set online_payments_enabled = true where id = 1');
});
afterEach(async () => {
  await ctx.close();
});

async function createOnlineOrder(method: 'esewa' | 'khalti' | 'cod' = 'esewa') {
  return asService(ctx.db, async () => {
    const res = await ctx.db.query<{
      result: { order: { id: string; total: number; order_number: string } };
    }>(
      'select public.checkout_create_order($1::jsonb, $2, $3, $4, $5, $6, $7, $8, null, null, $9, null, null) as result',
      [
        JSON.stringify([{ variant_id: SAMPLE.variantTshirtBlackM, quantity: 2 }]),
        'Sita Sharma',
        '9800000000',
        'Bagmati',
        'Kathmandu',
        'Kathmandu',
        '10',
        'New Road',
        method,
      ],
    );
    return res.rows[0]!.result.order;
  });
}

interface PaymentJson {
  id: string;
  status: string;
  provider_ref: string | null;
  amount: number;
}

describe('online payment verification functions', () => {
  it('creates an attempt, attaches a provider reference and records verified payment idempotently', async () => {
    const order = await createOnlineOrder('esewa');
    const payment = await asService(ctx.db, async () => {
      const res = await ctx.db.query<{ result: PaymentJson }>(
        'select public.create_payment_attempt($1, $2, $3, $4) as result',
        [order.id, 'esewa', order.total, 'pay-key-1'],
      );
      return res.rows[0]!.result;
    });
    expect(payment.status).toBe('pending');
    expect(Number(payment.amount)).toBe(Number(order.total));

    // Replaying the same initiation key returns the same attempt.
    const replayAttempt = await asService(ctx.db, async () => {
      const res = await ctx.db.query<{ result: PaymentJson }>(
        'select public.create_payment_attempt($1, $2, $3, $4) as result',
        [order.id, 'esewa', order.total, 'pay-key-1'],
      );
      return res.rows[0]!.result;
    });
    expect(replayAttempt.id).toBe(payment.id);

    const attached = await asService(ctx.db, async () => {
      const res = await ctx.db.query<{ result: PaymentJson }>(
        'select public.attach_payment_reference($1, $2) as result',
        [payment.id, 'TX-ESEWA-0001'],
      );
      return res.rows[0]!.result;
    });
    expect(attached.provider_ref).toBe('TX-ESEWA-0001');

    const verify = async (status: string, amount = Number(order.total), ref = 'TX-ESEWA-0001') =>
      asService(ctx.db, async () => {
        const res = await ctx.db.query<{ result: Record<string, unknown> }>(
          'select public.record_payment_verification($1, $2, $3, $4, $5, null) as result',
          ['esewa', ref, order.id, amount, status],
        );
        return res.rows[0]!.result;
      });

    // Wrong amount is rejected before changing anything.
    await expect(verify('paid', 1)).rejects.toThrow(/PAYMENT_MISMATCH/);

    const paid = await verify('paid');
    expect(paid).toMatchObject({
      order_id: order.id,
      payment_status: 'paid',
      order_status: 'pending',
      already_processed: false,
    });

    const replay = await verify('paid');
    expect(replay).toMatchObject({ payment_status: 'paid', already_processed: true });

    // Late failure replay must not downgrade a paid payment.
    const lateFailure = await verify('failed');
    expect(lateFailure).toMatchObject({ payment_status: 'paid', already_processed: true });

    const dbOrder = await ctx.db.query<{ payment_status: string; status: string }>(
      'select payment_status, status from orders where id = $1',
      [order.id],
    );
    expect(dbOrder.rows[0]).toEqual({ payment_status: 'paid', status: 'pending' });

    const payments = await ctx.db.query<{ status: string; verified_at: string | null }>(
      'select status, verified_at from payments where id = $1',
      [payment.id],
    );
    expect(payments.rows[0]?.status).toBe('paid');
    expect(payments.rows[0]?.verified_at).not.toBeNull();
  });

  it('records failed verification and allows a later retry to succeed', async () => {
    const order = await createOnlineOrder('khalti');
    const first = await asService(ctx.db, async () => {
      const res = await ctx.db.query<{ result: PaymentJson }>(
        'select public.create_payment_attempt($1, $2, $3, $4) as result',
        [order.id, 'khalti', order.total, 'pay-key-fail'],
      );
      await ctx.db.query('select public.attach_payment_reference($1, $2)', [
        res.rows[0]!.result.id,
        'KHALTI-PID-1',
      ]);
      return res.rows[0]!.result;
    });
    const failed = await asService(ctx.db, async () => {
      const res = await ctx.db.query<{ result: Record<string, unknown> }>(
        'select public.record_payment_verification($1, $2, $3, $4, $5, null) as result',
        ['khalti', 'KHALTI-PID-1', order.id, order.total, 'failed'],
      );
      return res.rows[0]!.result;
    });
    expect(failed).toMatchObject({ payment_status: 'failed', already_processed: false });

    const failedReplay = await asService(ctx.db, async () => {
      const res = await ctx.db.query<{ result: Record<string, unknown> }>(
        'select public.record_payment_verification($1, $2, $3, $4, $5, null) as result',
        ['khalti', 'KHALTI-PID-1', order.id, order.total, 'failed'],
      );
      return res.rows[0]!.result;
    });
    expect(failedReplay).toMatchObject({ already_processed: true });

    // A second attempt with the same provider reference is rejected while pending provider ref uniqueness holds.
    const second = await asService(ctx.db, async () => {
      const res = await ctx.db.query<{ result: PaymentJson }>(
        'select public.create_payment_attempt($1, $2, $3, $4) as result',
        [order.id, 'khalti', order.total, 'pay-key-retry'],
      );
      return res.rows[0]!.result;
    });
    expect(second.id).not.toBe(first.id);
    await expect(
      asService(ctx.db, async () => {
        await ctx.db.query('select public.attach_payment_reference($1, $2)', [
          second.id,
          'KHALTI-PID-1',
        ]);
      }),
    ).rejects.toThrow(/DUPLICATE/);

    await asService(ctx.db, async () => {
      await ctx.db.query('select public.attach_payment_reference($1, $2)', [
        second.id,
        'KHALTI-PID-2',
      ]);
    });
    const paid = await asService(ctx.db, async () => {
      const res = await ctx.db.query<{ result: Record<string, unknown> }>(
        'select public.record_payment_verification($1, $2, $3, $4, $5, null) as result',
        ['khalti', 'KHALTI-PID-2', order.id, order.total, 'paid'],
      );
      return res.rows[0]!.result;
    });
    expect(paid).toMatchObject({ payment_status: 'paid', already_processed: false });

    // Cannot start another attempt for a paid order.
    await expect(
      asService(ctx.db, async () => {
        await ctx.db.query('select public.create_payment_attempt($1, $2, $3, $4)', [
          order.id,
          'khalti',
          order.total,
          'pay-key-third',
        ]);
      }),
    ).rejects.toThrow(/CONFLICT/);
  });

  it('validates provider, amount and order state when creating attempts', async () => {
    const codOrder = await createOnlineOrder('cod');
    await expect(
      asService(ctx.db, async () => {
        await ctx.db.query('select public.create_payment_attempt($1, $2, $3, $4)', [
          codOrder.id,
          'esewa',
          codOrder.total,
          'pay-key-wrong-provider',
        ]);
      }),
    ).rejects.toThrow(/INVALID_PAYMENT/);

    const online = await createOnlineOrder('esewa');
    await expect(
      asService(ctx.db, async () => {
        await ctx.db.query('select public.create_payment_attempt($1, $2, $3, $4)', [
          online.id,
          'esewa',
          Number(online.total) - 1,
          'pay-key-wrong-amount',
        ]);
      }),
    ).rejects.toThrow(/PAYMENT_MISMATCH/);

    await ctx.db.query('update store_settings set online_payments_enabled = false where id = 1');
    await expect(
      asService(ctx.db, async () => {
        await ctx.db.query('select public.create_payment_attempt($1, $2, $3, $4)', [
          online.id,
          'esewa',
          online.total,
          'pay-key-disabled',
        ]);
      }),
    ).rejects.toThrow(/PAYMENT_DISABLED/);

    // Cancelled orders cannot be paid.
    await ctx.db.query('update store_settings set online_payments_enabled = true where id = 1');
    await asService(ctx.db, async () => {
      await ctx.db.query('select public.admin_update_order_status($1, $2, null, null)', [
        online.id,
        'cancelled',
      ]);
    });
    await expect(
      asService(ctx.db, async () => {
        await ctx.db.query('select public.create_payment_attempt($1, $2, $3, $4)', [
          online.id,
          'esewa',
          online.total,
          'pay-key-cancelled',
        ]);
      }),
    ).rejects.toThrow(/CANCELLED_ORDER/);
  });

  it('restricts payment RPCs to the service role', async () => {
    const order = await createOnlineOrder('esewa');
    await asRole(ctx.db, 'authenticated', {}, async () => {
      await expect(
        ctx.db.query('select public.create_payment_attempt($1, $2, $3, $4)', [
          order.id,
          'esewa',
          order.total,
          'pay-key-unauth',
        ]),
      ).rejects.toThrow();
    });
  });
});
