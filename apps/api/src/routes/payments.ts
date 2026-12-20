import { Hono, type Context } from 'hono';
import {
  paymentCallbackBodySchema,
  paymentInitiateSchema,
  uuidSchema,
  type OnlinePaymentProvider,
  type Order,
  type PaymentInitiation,
  type PaymentRecord,
  type PaymentVerificationResult,
} from '@store/shared';
import type { ResolvedDependencies } from '../deps';
import { ApiException, badRequest, conflict, notFound } from '../lib/errors';
import { getBearerToken, getClientIp, parseJsonBody, parseWith } from '../lib/http';
import { decodeEsewaCallbackData } from '../payments';
import { enforceRateLimit, optionalUser } from './helpers';

function parseProvider(c: Context): OnlinePaymentProvider {
  const provider = c.req.param('provider');
  if (provider === 'esewa' || provider === 'khalti') return provider;
  throw notFound('Payment provider not found.');
}

export function paymentRoutes(deps: ResolvedDependencies): Hono {
  const routes = new Hono();

  routes.post('/:provider/initiate', async (c) => {
    enforceRateLimit(deps.limiters.payments, getClientIp(c));
    const provider = parseProvider(c);
    const user = await optionalUser(c, deps.auth);
    const input = await parseJsonBody(c, paymentInitiateSchema);

    const order = await deps.store.getOrderForPayment(input.order_id);
    if (!order) throw notFound('Order not found.');
    if (order.user_id !== null) {
      if (!user || user.id !== order.user_id) throw notFound('Order not found.');
    } else if (!input.tracking_token || input.tracking_token !== order.tracking_token) {
      throw notFound('Order not found.');
    }
    if (order.status === 'cancelled') throw conflict('This order has been cancelled.');
    if (order.payment_status === 'paid') throw conflict('This order has already been paid.');
    if (order.payment_method !== provider) {
      throw badRequest('This order is not set up for that payment method.');
    }

    const settings = await deps.store.getSettings();
    if (!settings.online_payments_enabled) {
      throw new ApiException(400, 'PAYMENT_DISABLED', 'Online payments are currently unavailable.');
    }
    const providerImpl = deps.providers[provider];
    if (!providerImpl.isConfigured()) {
      throw new ApiException(
        400,
        'PAYMENT_DISABLED',
        'That payment provider is not configured yet.',
      );
    }

    const headerKey = c.req.header('idempotency-key')?.trim();
    if (
      headerKey !== undefined &&
      headerKey !== '' &&
      (headerKey.length < 8 || headerKey.length > 80)
    ) {
      throw badRequest('Idempotency-Key must be between 8 and 80 characters.');
    }
    const idempotencyKey = headerKey && headerKey.length >= 8 ? headerKey : crypto.randomUUID();

    let attempt = await deps.store.createPaymentAttempt(
      order.id,
      provider,
      order.total,
      idempotencyKey,
    );
    if (attempt.status === 'paid') throw conflict('This order has already been paid.');

    const initiateWithProvider = async () => {
      try {
        return await providerImpl.initiate({
          order,
          payment: attempt,
          customer: {
            name: order.recipient_name,
            phone: order.recipient_phone,
            email: user?.email ?? null,
          },
        });
      } catch (error) {
        const message = error instanceof Error ? error.message : '';
        if (message.startsWith('PAYMENT_DISABLED')) {
          throw new ApiException(
            400,
            'PAYMENT_DISABLED',
            'That payment provider is not configured yet.',
          );
        }
        throw new ApiException(
          502,
          'PAYMENT_FAILED',
          'Could not start the payment with the provider. Please try again.',
        );
      }
    };

    if (attempt.provider_ref === null) {
      const result = await initiateWithProvider();
      attempt = await deps.store.attachPaymentReference(attempt.id, result.providerRef);
      const initiation: PaymentInitiation = {
        provider,
        payment_id: attempt.id,
        redirect_url: result.redirectUrl,
        method: result.method,
        ...(result.fields ? { fields: result.fields } : {}),
      };
      return c.json({ initiation }, 201);
    }

    if (provider === 'esewa') {
      // eSewa's transaction_uuid is the payment attempt id, so the same signed form can be replayed safely.
      const result = await initiateWithProvider();
      const initiation: PaymentInitiation = {
        provider,
        payment_id: attempt.id,
        redirect_url: result.redirectUrl,
        method: result.method,
        ...(result.fields ? { fields: result.fields } : {}),
      };
      return c.json({ initiation }, 200);
    }
    throw conflict(
      'This payment attempt was already started. Please check the payment page or try again.',
    );
  });

  routes.post('/:provider/callback', async (c) => {
    enforceRateLimit(deps.limiters.payments, getClientIp(c));
    const provider = parseProvider(c);

    let raw: unknown = {};
    const contentType = c.req.header('content-type') ?? '';
    try {
      if (contentType.includes('application/json')) {
        raw = await c.req.json();
      } else if (contentType.includes('form')) {
        const form = await c.req.formData();
        raw = Object.fromEntries(
          [...form.entries()].map(([key, value]) => [key, typeof value === 'string' ? value : '']),
        );
      }
    } catch {
      raw = {};
    }
    const body = parseWith(paymentCallbackBodySchema, raw);
    const query = c.req.query();
    const callbackData = body.data ?? query.data;
    const callbackPidx = body.pidx ?? body.pid ?? query.pidx ?? query.pid;

    let payment: PaymentRecord | null = null;
    let order: Order | null = null;

    // Identify the payment attempt only by our stored references. Callback status/amount are never trusted.
    if (provider === 'esewa' && callbackData) {
      const decoded = decodeEsewaCallbackData(callbackData);
      const transactionUuid =
        decoded && typeof decoded.transaction_uuid === 'string' ? decoded.transaction_uuid : null;
      if (transactionUuid) {
        payment = await deps.store.getPaymentByProviderRef('esewa', transactionUuid);
        if (payment) order = await deps.store.getOrderForPayment(payment.order_id);
      }
    }
    if (!payment && provider === 'khalti' && callbackPidx) {
      payment = await deps.store.getPaymentByProviderRef('khalti', callbackPidx);
      if (payment) order = await deps.store.getOrderForPayment(payment.order_id);
    }

    // Fallback for return pages without provider payload: authenticated/token-verified order lookup.
    const fallbackOrderId = body.order_id ?? query.order_id;
    const fallbackToken = body.tracking_token ?? query.tracking_token;
    if (!payment && fallbackOrderId && uuidSchema.safeParse(fallbackOrderId).success) {
      if (fallbackToken || getBearerToken(c)) {
        const candidate = await deps.store.getOrderForPayment(fallbackOrderId);
        if (candidate) {
          let authorized = candidate.user_id === null && fallbackToken === candidate.tracking_token;
          if (!authorized && candidate.user_id !== null) {
            try {
              const user = await optionalUser(c, deps.auth);
              authorized = Boolean(user && user.id === candidate.user_id);
            } catch {
              authorized = false;
            }
          }
          if (authorized) {
            order = candidate;
            const candidates = (candidate.payments ?? []).filter(
              (entry) => entry.provider === provider && entry.provider_ref !== null,
            );
            payment =
              body.payment_id !== undefined
                ? (candidates.find((entry) => entry.id === body.payment_id) ?? null)
                : (candidates[candidates.length - 1] ?? null);
          }
        }
      }
    }

    if (!payment || !order) throw notFound('Payment attempt not found.');
    if (payment.provider !== provider) throw notFound('Payment attempt not found.');
    if (payment.status === 'paid') {
      const verification: PaymentVerificationResult = {
        order_id: order.id,
        order_number: order.order_number,
        payment_status: order.payment_status,
        order_status: order.status,
        already_processed: true,
      };
      return c.json({ verification });
    }
    if (!payment.provider_ref) throw conflict('This payment attempt has not been started yet.');

    const providerImpl = deps.providers[provider];
    if (!providerImpl.isConfigured()) {
      throw new ApiException(
        400,
        'PAYMENT_DISABLED',
        'That payment provider is not configured yet.',
      );
    }

    let verificationResult;
    try {
      verificationResult = await providerImpl.verify({ order, payment });
    } catch (error) {
      const message = error instanceof Error ? error.message : '';
      if (message.startsWith('PAYMENT_MISMATCH')) {
        throw new ApiException(400, 'PAYMENT_FAILED', 'Payment details could not be verified.');
      }
      if (message.startsWith('PAYMENT_DISABLED')) {
        throw new ApiException(
          400,
          'PAYMENT_DISABLED',
          'That payment provider is not configured yet.',
        );
      }
      throw new ApiException(
        502,
        'PAYMENT_FAILED',
        'Could not verify the payment with the provider. Please try again.',
      );
    }

    if (verificationResult.status === 'pending') {
      const pending: PaymentVerificationResult = {
        order_id: order.id,
        order_number: order.order_number,
        payment_status: order.payment_status,
        order_status: order.status,
        already_processed: false,
        pending: true,
      };
      return c.json({ verification: pending }, 202);
    }

    const recorded = await deps.store.recordPaymentVerification({
      provider,
      providerRef: verificationResult.providerRef,
      orderId: order.id,
      amount: order.total,
      status: verificationResult.status,
      payload: verificationResult.payload,
    });
    return c.json({ verification: recorded });
  });

  return routes;
}
