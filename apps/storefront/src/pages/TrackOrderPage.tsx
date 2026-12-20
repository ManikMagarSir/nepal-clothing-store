import { useState, type FormEvent } from 'react';
import type { Order } from '@store/shared';
import { apiRequest, getErrorMessage } from '../lib/api';
import { OrderDetails } from '../components/OrderDetails';
import { Alert, LoadingBlock } from '../components/ui';

export function TrackOrderPage() {
  const [orderNumber, setOrderNumber] = useState('');
  const [phone, setPhone] = useState('');
  const [order, setOrder] = useState<Order | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setLoading(true);
    setError(null);
    setOrder(null);
    try {
      const data = await apiRequest<{ order: Order }>(
        `/api/orders/track?order_number=${encodeURIComponent(orderNumber.trim())}&phone=${encodeURIComponent(phone.trim())}`,
      );
      setOrder(data.order);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="container-page py-8 sm:py-10">
      <div className="max-w-xl">
        <h1 className="text-2xl font-bold text-stone-900 sm:text-3xl">Track your order</h1>
        <p className="mt-1 text-sm text-stone-600">
          Enter the order number from your confirmation (for example NC-20260101-000001) and the
          mobile number used at checkout.
        </p>
        <form
          onSubmit={handleSubmit}
          className="card mt-6 grid gap-4 p-5 sm:grid-cols-[1fr_1fr_auto] sm:items-end"
        >
          <div>
            <label htmlFor="track-order-number" className="label">
              Order number
            </label>
            <input
              id="track-order-number"
              className="input"
              required
              placeholder="NC-20260101-000001"
              value={orderNumber}
              onChange={(event) => setOrderNumber(event.target.value)}
            />
          </div>
          <div>
            <label htmlFor="track-phone" className="label">
              Phone number
            </label>
            <input
              id="track-phone"
              className="input"
              type="tel"
              required
              placeholder="98XXXXXXXX"
              value={phone}
              onChange={(event) => setPhone(event.target.value)}
            />
          </div>
          <button type="submit" className="btn-primary" disabled={loading}>
            {loading ? 'Checking…' : 'Track'}
          </button>
        </form>
        {error ? (
          <div className="mt-4">
            <Alert variant="error">{error}</Alert>
          </div>
        ) : null}
      </div>

      {loading ? <LoadingBlock label="Looking up your order…" /> : null}
      {order && !loading ? (
        <div className="mt-8">
          <OrderDetails order={order} showPayButton={false} />
          <p className="mt-3 text-xs text-stone-500">
            For online payments that are still pending, open the payment link from your checkout or
            sign in to your account to retry payment.
          </p>
        </div>
      ) : null}
    </div>
  );
}
