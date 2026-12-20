import { toPaisa } from '@store/shared';
import type {
  PaymentProvider,
  ProviderInitiationRequest,
  ProviderInitiationResult,
  ProviderVerificationRequest,
  ProviderVerificationResult,
} from './types';

export interface KhaltiConfig {
  secretKey: string;
  baseUrl: string;
  returnUrl: string;
  websiteUrl: string;
}

interface KhaltiInitiateResponse {
  pidx?: string;
  payment_url?: string;
  detail?: string;
}

interface KhaltiLookupResponse {
  pidx?: string;
  total_amount?: number;
  status?: string;
  transaction_id?: string | null;
  fee?: number;
  refunded?: boolean;
  detail?: string;
}

export function createKhaltiProvider(
  config: KhaltiConfig | undefined,
  fetchImpl: typeof fetch = fetch,
): PaymentProvider {
  async function postJson<T>(
    path: string,
    payload: Record<string, unknown>,
  ): Promise<{ status: number; body: T }> {
    if (!config) throw new Error('PAYMENT_DISABLED: Khalti is not configured');
    const response = await fetchImpl(`${config.baseUrl}${path}`, {
      method: 'POST',
      headers: {
        Authorization: `key ${config.secretKey}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify(payload),
    });
    const text = await response.text();
    let body: unknown = {};
    try {
      body = JSON.parse(text);
    } catch {
      body = {};
    }
    return { status: response.status, body: body as T };
  }

  return {
    name: 'khalti',
    isConfigured: () => Boolean(config),

    async initiate(request: ProviderInitiationRequest): Promise<ProviderInitiationResult> {
      if (!config) throw new Error('PAYMENT_DISABLED: Khalti is not configured');
      const { order, payment, customer } = request;
      const payload: Record<string, unknown> = {
        return_url: config.returnUrl,
        website_url: config.websiteUrl,
        amount: toPaisa(order.total),
        purchase_order_id: `${order.order_number}-${payment.id.slice(0, 8)}`,
        purchase_order_name: `Order ${order.order_number}`,
        customer_info: {
          name: customer.name,
          phone: customer.phone,
          ...(customer.email ? { email: customer.email } : {}),
        },
      };
      const { status, body } = await postJson<KhaltiInitiateResponse>(
        '/api/v2/epayment/initiate/',
        payload,
      );
      if (status < 200 || status >= 300 || !body.pidx || !body.payment_url) {
        throw new Error(`PAYMENT_FAILED: Khalti initiation failed (${status})`);
      }
      return {
        redirectUrl: body.payment_url,
        method: 'GET',
        providerRef: body.pidx,
      };
    },

    async verify(request: ProviderVerificationRequest): Promise<ProviderVerificationResult> {
      if (!config) throw new Error('PAYMENT_DISABLED: Khalti is not configured');
      const { order, payment } = request;
      const pidx = payment.provider_ref;
      if (!pidx) throw new Error('PAYMENT_FAILED: payment reference is missing');
      const { status: httpStatus, body } = await postJson<KhaltiLookupResponse>(
        '/api/v2/epayment/lookup/',
        { pidx },
      );
      if (httpStatus >= 500) {
        throw new Error(`PAYMENT_PROVIDER_ERROR: Khalti lookup failed (${httpStatus})`);
      }
      if (httpStatus >= 400) {
        return {
          status: 'failed',
          providerRef: pidx,
          payload: { provider: 'khalti', httpStatus, detail: body.detail ?? null },
        };
      }
      if (body.pidx !== undefined && body.pidx !== pidx) {
        throw new Error('PAYMENT_MISMATCH: Khalti payment reference mismatch');
      }
      if (body.total_amount !== undefined && Number(body.total_amount) !== toPaisa(order.total)) {
        throw new Error('PAYMENT_MISMATCH: Khalti amount mismatch');
      }
      const providerStatus = body.status ?? '';
      const status =
        providerStatus === 'Completed'
          ? 'paid'
          : providerStatus === 'Pending' || providerStatus === 'Initiated'
            ? 'pending'
            : 'failed';
      return {
        status,
        providerRef: pidx,
        payload: {
          provider: 'khalti',
          pidx: body.pidx ?? pidx,
          status: providerStatus,
          total_amount: body.total_amount ?? null,
          transaction_id: body.transaction_id ?? null,
          refunded: body.refunded ?? false,
        },
      };
    },
  };
}
