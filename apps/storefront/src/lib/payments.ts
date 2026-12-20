import type { Order, PaymentInitiation } from '@store/shared';
import { apiRequest } from './api';

export const PENDING_PAYMENT_KEY = 'nepal-clothing-store-pending-payment';

export interface PendingPayment {
  order_id: string;
  order_number: string;
  tracking_token: string;
  provider: 'esewa' | 'khalti';
}

export function savePendingPayment(pending: PendingPayment): void {
  try {
    sessionStorage.setItem(PENDING_PAYMENT_KEY, JSON.stringify(pending));
  } catch {
    // Session storage may be unavailable; the return page also accepts provider parameters.
  }
}

export function loadPendingPayment(): PendingPayment | null {
  try {
    const raw = sessionStorage.getItem(PENDING_PAYMENT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<PendingPayment>;
    if (
      typeof parsed.order_id === 'string' &&
      typeof parsed.order_number === 'string' &&
      typeof parsed.tracking_token === 'string' &&
      (parsed.provider === 'esewa' || parsed.provider === 'khalti')
    ) {
      return parsed as PendingPayment;
    }
    return null;
  } catch {
    return null;
  }
}

export function clearPendingPayment(): void {
  try {
    sessionStorage.removeItem(PENDING_PAYMENT_KEY);
  } catch {
    // ignore
  }
}

/** Navigate the browser to the provider: GET redirect or auto-submitted POST form (eSewa). */
export function redirectToProvider(initiation: PaymentInitiation): void {
  if (initiation.method === 'GET') {
    window.location.assign(initiation.redirect_url);
    return;
  }
  const form = document.createElement('form');
  form.method = 'POST';
  form.action = initiation.redirect_url;
  form.style.display = 'none';
  for (const [name, value] of Object.entries(initiation.fields ?? {})) {
    const input = document.createElement('input');
    input.type = 'hidden';
    input.name = name;
    input.value = value;
    form.appendChild(input);
  }
  document.body.appendChild(form);
  form.submit();
}

/** Create/attach a payment attempt server-side and redirect to the provider. */
export async function startOnlinePayment(
  provider: 'esewa' | 'khalti',
  order: Order,
  token: string | null,
): Promise<void> {
  const data = await apiRequest<{ initiation: PaymentInitiation }>(
    `/api/payments/${provider}/initiate`,
    {
      method: 'POST',
      token,
      headers: { 'Idempotency-Key': crypto.randomUUID() },
      body: { order_id: order.id, tracking_token: order.tracking_token },
    },
  );
  if (order.tracking_token) {
    savePendingPayment({
      order_id: order.id,
      order_number: order.order_number,
      tracking_token: order.tracking_token,
      provider,
    });
  }
  redirectToProvider(data.initiation);
}
