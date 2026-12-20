import { toPaisa } from '@store/shared';
import type {
  ProviderInitiationRequest,
  ProviderInitiationResult,
  ProviderVerificationRequest,
  ProviderVerificationResult,
  PaymentProvider,
} from './types';

export interface EsewaConfig {
  merchantCode: string;
  secretKey: string;
  baseUrl: string;
  returnUrl: string;
}

function amountString(amount: number): string {
  return Number.isInteger(amount) ? String(amount) : amount.toFixed(2);
}

function toBase64(bytes: Uint8Array): string {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

function fromBase64(value: string): string {
  const binary = atob(value);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return new TextDecoder().decode(bytes);
}

/** eSewa ePay v2 HMAC-SHA256 signature: base64(HMAC_SHA256(secret, "field=value,field=value")). */
export async function signEsewaFields(secretKey: string, message: string): Promise<string> {
  const encoder = new TextEncoder();
  const key = await crypto.subtle.importKey(
    'raw',
    encoder.encode(secretKey),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const signature = await crypto.subtle.sign('HMAC', key, encoder.encode(message));
  return toBase64(new Uint8Array(signature));
}

/** Decode the base64 JSON `data` query parameter eSewa sends back to the return URL (untrusted). */
export function decodeEsewaCallbackData(data: string): Record<string, unknown> | null {
  try {
    const parsed: unknown = JSON.parse(fromBase64(data));
    return typeof parsed === 'object' && parsed !== null
      ? (parsed as Record<string, unknown>)
      : null;
  } catch {
    return null;
  }
}

export function createEsewaProvider(
  config: EsewaConfig | undefined,
  fetchImpl: typeof fetch = fetch,
): PaymentProvider {
  return {
    name: 'esewa',
    isConfigured: () => Boolean(config),

    async initiate(request: ProviderInitiationRequest): Promise<ProviderInitiationResult> {
      if (!config) throw new Error('PAYMENT_DISABLED: eSewa is not configured');
      const { order, payment } = request;
      const totalAmount = amountString(order.total);
      const transactionUuid = payment.id;
      const signedFields = 'total_amount,transaction_uuid,product_code';
      const message = `total_amount=${totalAmount},transaction_uuid=${transactionUuid},product_code=${config.merchantCode}`;
      const signature = await signEsewaFields(config.secretKey, message);
      return {
        redirectUrl: `${config.baseUrl}/api/epay/main/v2/form`,
        method: 'POST',
        providerRef: transactionUuid,
        fields: {
          amount: totalAmount,
          tax_amount: '0',
          total_amount: totalAmount,
          transaction_uuid: transactionUuid,
          product_code: config.merchantCode,
          product_service_charge: '0',
          product_delivery_charge: '0',
          success_url: config.returnUrl,
          failure_url: config.returnUrl,
          signed_field_names: signedFields,
          signature,
        },
      };
    },

    async verify(request: ProviderVerificationRequest): Promise<ProviderVerificationResult> {
      if (!config) throw new Error('PAYMENT_DISABLED: eSewa is not configured');
      const { order, payment } = request;
      const transactionUuid = payment.provider_ref ?? payment.id;
      const params = new URLSearchParams({
        product_code: config.merchantCode,
        total_amount: amountString(order.total),
        transaction_uuid: transactionUuid,
      });
      const response = await fetchImpl(
        `${config.baseUrl}/api/epay/transaction/status/?${params.toString()}`,
        { method: 'GET', headers: { Accept: 'application/json' } },
      );
      const text = await response.text();
      let body: Record<string, unknown> = {};
      try {
        const parsed: unknown = JSON.parse(text);
        if (typeof parsed === 'object' && parsed !== null) body = parsed as Record<string, unknown>;
      } catch {
        // handled below
      }
      if (!response.ok) {
        if (response.status >= 400 && response.status < 500) {
          return {
            status: 'failed',
            providerRef: transactionUuid,
            payload: { httpStatus: response.status, response: body },
          };
        }
        throw new Error(`PAYMENT_PROVIDER_ERROR: eSewa status check failed (${response.status})`);
      }

      const returnedUuid = typeof body.transaction_uuid === 'string' ? body.transaction_uuid : null;
      const returnedCode = typeof body.product_code === 'string' ? body.product_code : null;
      if (returnedUuid !== null && returnedUuid !== transactionUuid) {
        throw new Error('PAYMENT_MISMATCH: eSewa transaction reference mismatch');
      }
      if (returnedCode !== null && returnedCode !== config.merchantCode) {
        throw new Error('PAYMENT_MISMATCH: eSewa merchant code mismatch');
      }
      const returnedAmount = Number(body.total_amount);
      if (Number.isFinite(returnedAmount) && toPaisa(returnedAmount) !== toPaisa(order.total)) {
        throw new Error('PAYMENT_MISMATCH: eSewa amount mismatch');
      }

      const providerStatus = typeof body.status === 'string' ? body.status.toUpperCase() : '';
      const status =
        providerStatus === 'COMPLETE'
          ? 'paid'
          : providerStatus === 'PENDING'
            ? 'pending'
            : 'failed';
      return {
        status,
        providerRef: transactionUuid,
        payload: {
          provider: 'esewa',
          status: body.status ?? null,
          ref_id: body.ref_id ?? null,
          transaction_uuid: returnedUuid,
          total_amount: body.total_amount ?? null,
          product_code: returnedCode,
        },
      };
    },
  };
}
