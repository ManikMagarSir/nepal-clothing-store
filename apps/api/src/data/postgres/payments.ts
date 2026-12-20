import type {
  OnlinePaymentProvider,
  Order,
  PaymentRecord,
  PaymentVerificationResult,
} from '@store/shared';
import type { PaymentVerificationInput, Store } from '../store';
import { iso, type PgContext } from './context';

interface PaymentRow {
  id: string;
  order_id: string;
  provider: OnlinePaymentProvider;
  amount: string | number;
  currency: string;
  status: PaymentRecord['status'];
  provider_ref: string | null;
  created_at: Date | string;
  updated_at: Date | string;
  verified_at: Date | string | null;
}

function mapPayment(row: PaymentRow): PaymentRecord {
  return {
    id: row.id,
    order_id: row.order_id,
    provider: row.provider,
    amount: Number(row.amount),
    currency: row.currency,
    status: row.status,
    provider_ref: row.provider_ref,
    created_at: iso(row.created_at),
    updated_at: iso(row.updated_at),
    verified_at: row.verified_at === null ? null : iso(row.verified_at),
  };
}

export function postgresPaymentsStore(
  ctx: PgContext,
): Pick<
  Store,
  | 'getOrderForPayment'
  | 'getPaymentByProviderRef'
  | 'createPaymentAttempt'
  | 'attachPaymentReference'
  | 'recordPaymentVerification'
> {
  return {
    async getOrderForPayment(orderId: string): Promise<Order | null> {
      const row = await ctx.one<{ result: Order | null }>(
        'select public.get_order_detail($1::uuid, true) as result',
        [orderId],
      );
      return row?.result ? ctx.decorateMedia(row.result) : null;
    },

    async getPaymentByProviderRef(
      provider: OnlinePaymentProvider,
      providerRef: string,
    ): Promise<PaymentRecord | null> {
      const row = await ctx.one<PaymentRow>(
        'select * from public.payments where provider = $1 and provider_ref = $2',
        [provider, providerRef],
      );
      return row ? mapPayment(row) : null;
    },

    async createPaymentAttempt(orderId, provider, amount, idempotencyKey): Promise<PaymentRecord> {
      const row = await ctx.one<{ result: PaymentRow }>(
        'select public.create_payment_attempt($1::uuid, $2::text, $3::numeric, $4::text) as result',
        [orderId, provider, amount, idempotencyKey],
      );
      return mapPayment(row!.result);
    },

    async attachPaymentReference(paymentId: string, providerRef: string): Promise<PaymentRecord> {
      const row = await ctx.one<{ result: PaymentRow }>(
        'select public.attach_payment_reference($1::uuid, $2::text) as result',
        [paymentId, providerRef],
      );
      return mapPayment(row!.result);
    },

    async recordPaymentVerification(
      input: PaymentVerificationInput,
    ): Promise<PaymentVerificationResult> {
      const row = await ctx.one<{ result: PaymentVerificationResult }>(
        `select public.record_payment_verification(
          $1::text, $2::text, $3::uuid, $4::numeric, $5::text, $6::jsonb
        ) as result`,
        [
          input.provider,
          input.providerRef,
          input.orderId,
          input.amount,
          input.status,
          input.payload ? JSON.stringify(input.payload) : null,
        ],
      );
      return row!.result;
    },
  };
}
