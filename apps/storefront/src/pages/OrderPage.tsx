import { useCallback, useEffect, useState } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import type { Order, OrderSummary } from '@store/shared';
import { apiRequest, getErrorMessage } from '../lib/api';
import { startOnlinePayment } from '../lib/payments';
import { useAuth } from '../contexts/auth-context';
import { OrderDetails } from '../components/OrderDetails';
import { EmptyState, LoadingBlock } from '../components/ui';

export function OrderPage() {
  const { orderNumber = '' } = useParams();
  const [searchParams] = useSearchParams();
  const tokenParam = searchParams.get('token') ?? '';
  const payErrorParam = searchParams.get('pay_error');
  const { token: authToken } = useAuth();

  const [order, setOrder] = useState<Order | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [paying, setPaying] = useState(false);
  const [payError, setPayError] = useState<string | null>(
    payErrorParam
      ? 'Your order was placed, but the payment could not be started. You can try again below.'
      : null,
  );

  const loadOrder = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      if (tokenParam) {
        const data = await apiRequest<{ order: Order }>(
          `/api/orders/track?order_number=${encodeURIComponent(orderNumber)}&token=${encodeURIComponent(tokenParam)}`,
        );
        setOrder(data.order);
      } else if (authToken) {
        const list = await apiRequest<{ items: OrderSummary[] }>('/api/orders', {
          token: authToken,
        });
        const summary = list.items.find((item) => item.order_number === orderNumber.toUpperCase());
        if (!summary) {
          setError('We could not find that order in your account.');
          setOrder(null);
        } else {
          const detail = await apiRequest<{ order: Order }>(`/api/orders/${summary.id}`, {
            token: authToken,
          });
          setOrder(detail.order);
        }
      } else {
        setError('Open the confirmation link from your order or sign in to view it.');
      }
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [orderNumber, tokenParam, authToken]);

  useEffect(() => {
    void loadOrder();
  }, [loadOrder]);

  async function handlePayNow() {
    if (!order || order.payment_method === 'cod') return;
    setPaying(true);
    setPayError(null);
    try {
      await startOnlinePayment(
        order.payment_method,
        { ...order, tracking_token: tokenParam || order.tracking_token },
        authToken,
      );
    } catch (err) {
      setPayError(getErrorMessage(err));
      setPaying(false);
    }
  }

  if (loading) {
    return (
      <div className="container-page py-10">
        <LoadingBlock label="Loading order…" />
      </div>
    );
  }

  if (!order) {
    return (
      <div className="container-page py-10">
        <EmptyState
          title="Order not available"
          description={error ?? 'We could not load this order.'}
        >
          <div className="flex flex-wrap justify-center gap-3">
            <Link to="/track" className="btn-primary">
              Track an order
            </Link>
            <Link to="/products" className="btn-secondary">
              Continue shopping
            </Link>
          </div>
        </EmptyState>
      </div>
    );
  }

  return (
    <div className="container-page py-8">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-sm font-semibold uppercase tracking-wide text-brand-700">
            Order confirmation
          </p>
          <h1 className="mt-1 text-2xl font-bold text-stone-900 sm:text-3xl">
            Thank you for your order!
          </h1>
          <p className="mt-1 text-sm text-stone-600">
            Save your order number <span className="font-semibold">{order.order_number}</span> and
            the phone number you used to track it later.
          </p>
        </div>
        <button type="button" className="btn-secondary btn-sm" onClick={() => void loadOrder()}>
          Refresh status
        </button>
      </div>
      <OrderDetails
        order={order}
        onPayNow={() => void handlePayNow()}
        paying={paying}
        payError={payError}
      />
      <div className="mt-6 flex flex-wrap gap-3">
        <Link to="/products" className="btn-secondary">
          Continue shopping
        </Link>
        <Link to="/track" className="btn-secondary">
          Track another order
        </Link>
        {authToken ? (
          <Link to="/account" className="btn-secondary">
            View my orders
          </Link>
        ) : null}
      </div>
    </div>
  );
}
