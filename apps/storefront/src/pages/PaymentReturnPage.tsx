import { useCallback, useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import type { PaymentVerificationResult } from '@store/shared';
import { apiRequest, getErrorMessage } from '../lib/api';
import { clearPendingPayment, loadPendingPayment } from '../lib/payments';
import { Alert, LoadingBlock } from '../components/ui';

type PageState =
  | { kind: 'verifying' }
  | { kind: 'paid'; verification: PaymentVerificationResult }
  | { kind: 'failed'; verification: PaymentVerificationResult }
  | { kind: 'pending'; verification: PaymentVerificationResult }
  | { kind: 'error'; message: string };

export function PaymentReturnPage({ provider }: { provider: 'esewa' | 'khalti' }) {
  const [searchParams] = useSearchParams();
  const [state, setState] = useState<PageState>({ kind: 'verifying' });
  const [orderNumber, setOrderNumber] = useState<string | null>(null);
  const [trackingToken, setTrackingToken] = useState<string | null>(null);

  const verify = useCallback(async () => {
    setState({ kind: 'verifying' });
    const pending = loadPendingPayment();
    const body: Record<string, string> = {};
    if (provider === 'esewa') {
      const data = searchParams.get('data');
      if (data) body.data = data;
    } else {
      const pidx = searchParams.get('pidx') ?? searchParams.get('pid');
      if (pidx) body.pidx = pidx;
    }
    if (pending) {
      setOrderNumber(pending.order_number);
      setTrackingToken(pending.tracking_token);
      body.order_id = pending.order_id;
      body.tracking_token = pending.tracking_token;
    }
    try {
      const data = await apiRequest<{ verification: PaymentVerificationResult }>(
        `/api/payments/${provider}/callback`,
        { method: 'POST', body },
      );
      const verification = data.verification;
      setOrderNumber(verification.order_number);
      if (verification.payment_status === 'paid') {
        clearPendingPayment();
        setState({ kind: 'paid', verification });
      } else if (verification.pending) {
        setState({ kind: 'pending', verification });
      } else {
        setState({ kind: 'failed', verification });
      }
    } catch (error) {
      setState({ kind: 'error', message: getErrorMessage(error) });
    }
  }, [provider, searchParams]);

  useEffect(() => {
    void verify();
  }, [verify]);

  const orderLink = orderNumber
    ? `/order/${encodeURIComponent(orderNumber)}${trackingToken ? `?token=${encodeURIComponent(trackingToken)}` : ''}`
    : '/track';

  return (
    <div className="container-page py-12">
      <div className="mx-auto max-w-lg">
        <div className="card p-6 sm:p-8">
          <p className="text-xs font-semibold uppercase tracking-wide text-brand-700">
            {provider === 'esewa' ? 'eSewa payment' : 'Khalti payment'}
          </p>
          {state.kind === 'verifying' ? (
            <>
              <h1 className="mt-1 text-xl font-bold text-stone-900">Verifying your payment…</h1>
              <LoadingBlock label="Checking the payment status directly with the provider." />
            </>
          ) : null}

          {state.kind === 'paid' ? (
            <>
              <h1 className="mt-1 text-2xl font-bold text-emerald-700">Payment successful</h1>
              <p className="mt-2 text-sm text-stone-700">
                We verified your payment of your order{' '}
                <strong>{state.verification.order_number}</strong> with{' '}
                {provider === 'esewa' ? 'eSewa' : 'Khalti'}. Your order is now marked as paid.
              </p>
              <div className="mt-6 flex flex-wrap gap-3">
                <Link to={orderLink} className="btn-primary">
                  View order
                </Link>
                <Link to="/products" className="btn-secondary">
                  Continue shopping
                </Link>
              </div>
            </>
          ) : null}

          {state.kind === 'failed' ? (
            <>
              <h1 className="mt-1 text-2xl font-bold text-red-700">Payment was not completed</h1>
              <p className="mt-2 text-sm text-stone-700">
                The payment for order <strong>{state.verification.order_number}</strong> was not
                completed, so it has not been marked as paid. Your order is still recorded and you
                can try paying again from the order page.
              </p>
              <div className="mt-6 flex flex-wrap gap-3">
                <Link to={orderLink} className="btn-primary">
                  Return to order
                </Link>
                <Link to="/track" className="btn-secondary">
                  Track order
                </Link>
              </div>
            </>
          ) : null}

          {state.kind === 'pending' ? (
            <>
              <h1 className="mt-1 text-2xl font-bold text-amber-700">Payment pending</h1>
              <p className="mt-2 text-sm text-stone-700">
                The provider has not confirmed the payment yet. If money was deducted, please wait a
                moment and check again. Your order is not marked as paid until the provider confirms
                it.
              </p>
              <div className="mt-6 flex flex-wrap gap-3">
                <button type="button" className="btn-primary" onClick={() => void verify()}>
                  Check again
                </button>
                <Link to={orderLink} className="btn-secondary">
                  View order
                </Link>
              </div>
            </>
          ) : null}

          {state.kind === 'error' ? (
            <>
              <h1 className="mt-1 text-2xl font-bold text-stone-900">
                We couldn&apos;t confirm the payment
              </h1>
              <div className="mt-4">
                <Alert variant="error">{state.message}</Alert>
              </div>
              <p className="mt-3 text-sm text-stone-600">
                If you completed a payment, do not pay again immediately. Check your order status or
                contact the store with your order number.
              </p>
              <div className="mt-6 flex flex-wrap gap-3">
                <button type="button" className="btn-primary" onClick={() => void verify()}>
                  Try again
                </button>
                <Link to={orderLink} className="btn-secondary">
                  View order
                </Link>
                <Link to="/track" className="btn-secondary">
                  Track order
                </Link>
              </div>
            </>
          ) : null}
        </div>
      </div>
    </div>
  );
}
