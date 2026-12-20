import { useCallback, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import type { Order } from '@store/shared';
import { apiRequest, getErrorMessage } from '../lib/api';
import { startOnlinePayment } from '../lib/payments';
import { useAuth } from '../contexts/auth-context';
import { OrderDetails } from '../components/OrderDetails';
import { EmptyState, LoadingBlock } from '../components/ui';

export function AccountOrderPage() {
  const { id = '' } = useParams();
  const { token, user, loading: authLoading, configured } = useAuth();
  const [order, setOrder] = useState<Order | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [paying, setPaying] = useState(false);
  const [payError, setPayError] = useState<string | null>(null);

  const loadOrder = useCallback(async () => {
    if (!token) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const data = await apiRequest<{ order: Order }>(`/api/orders/${encodeURIComponent(id)}`, {
        token,
      });
      setOrder(data.order);
    } catch (err) {
      setError(getErrorMessage(err));
      setOrder(null);
    } finally {
      setLoading(false);
    }
  }, [token, id]);

  useEffect(() => {
    void loadOrder();
  }, [loadOrder]);

  async function handlePayNow() {
    if (!order || !token || order.payment_method === 'cod') return;
    setPaying(true);
    setPayError(null);
    try {
      await startOnlinePayment(order.payment_method, order, token);
    } catch (err) {
      setPayError(getErrorMessage(err));
      setPaying(false);
    }
  }

  if (authLoading) {
    return (
      <div className="container-page py-10">
        <LoadingBlock label="Loading order…" />
      </div>
    );
  }

  if (!user || !token) {
    return (
      <div className="container-page py-10">
        <EmptyState
          title="Sign in to view this order"
          description={
            configured
              ? 'Order details are only available to the account that placed the order.'
              : 'Customer accounts are not configured in this environment.'
          }
        >
          <Link
            to={`/login?redirect=${encodeURIComponent(`/account/orders/${id}`)}`}
            className="btn-primary"
          >
            Sign in
          </Link>
        </EmptyState>
      </div>
    );
  }

  if (loading) {
    return (
      <div className="container-page py-10">
        <LoadingBlock label="Loading order…" />
      </div>
    );
  }

  if (error || !order) {
    return (
      <div className="container-page py-10">
        <EmptyState
          title="Order not found"
          description={error ?? 'This order is not available in your account.'}
        >
          <Link to="/account" className="btn-primary">
            Back to my account
          </Link>
        </EmptyState>
      </div>
    );
  }

  return (
    <div className="container-page py-8">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <Link to="/account" className="link text-sm">
          ← Back to my account
        </Link>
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
    </div>
  );
}
