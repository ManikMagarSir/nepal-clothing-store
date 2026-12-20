import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import { ORDER_TRANSITIONS, type Order, type OrderStatus } from '@store/shared';
import { apiRequest, errorDetails, getErrorMessage } from '../lib/api';
import { useAuth } from '../contexts/auth-context';
import { OrderDetails } from '../components/OrderDetails';
import { Alert, EmptyState, FieldError, LoadingBlock } from '../components/ui';

export function AdminOrderDetailPage() {
  const { id = '' } = useParams();
  const { token } = useAuth();
  const [order, setOrder] = useState<Order | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [nextStatus, setNextStatus] = useState<OrderStatus | ''>('');
  const [note, setNote] = useState('');
  const [updating, setUpdating] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [actionSuccess, setActionSuccess] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({});

  const load = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    setError(null);
    try {
      const data = await apiRequest<{ order: Order }>(
        `/api/admin/orders/${encodeURIComponent(id)}`,
        { token },
      );
      setOrder(data.order);
      const allowed = ORDER_TRANSITIONS[data.order.status];
      setNextStatus(allowed[0] ?? '');
    } catch (err) {
      setError(getErrorMessage(err));
      setOrder(null);
    } finally {
      setLoading(false);
    }
  }, [token, id]);

  useEffect(() => {
    void load();
  }, [load]);

  async function handleStatusUpdate(event: FormEvent) {
    event.preventDefault();
    if (!token || !order || !nextStatus) return;
    if (
      nextStatus === 'cancelled' &&
      !window.confirm('Cancel this order and return its items to stock?')
    )
      return;
    setUpdating(true);
    setActionError(null);
    setActionSuccess(null);
    setFieldErrors({});
    try {
      const data = await apiRequest<{ order: Order }>(`/api/admin/orders/${order.id}/status`, {
        method: 'PATCH',
        token,
        body: { status: nextStatus, note: note.trim() || null },
      });
      setOrder(data.order);
      setNote('');
      const allowed = ORDER_TRANSITIONS[data.order.status];
      setNextStatus(allowed[0] ?? '');
      setActionSuccess(`Order status updated to ${data.order.status}.`);
    } catch (err) {
      setActionError(getErrorMessage(err));
      setFieldErrors(errorDetails(err));
    } finally {
      setUpdating(false);
    }
  }

  async function handleConfirmCod() {
    if (!token || !order) return;
    if (!window.confirm('Confirm that cash has been collected for this delivered order?')) return;
    setUpdating(true);
    setActionError(null);
    setActionSuccess(null);
    try {
      const data = await apiRequest<{ order: Order }>(`/api/admin/orders/${order.id}/confirm-cod`, {
        method: 'POST',
        token,
      });
      setOrder(data.order);
      setActionSuccess('Cash collection confirmed. Payment marked as paid.');
    } catch (err) {
      setActionError(getErrorMessage(err));
    } finally {
      setUpdating(false);
    }
  }

  if (loading) return <LoadingBlock label="Loading order…" />;
  if (error || !order) {
    return (
      <EmptyState
        title="Order not available"
        description={error ?? 'This order could not be loaded.'}
      >
        <Link to="/admin/orders" className="btn-primary">
          Back to orders
        </Link>
      </EmptyState>
    );
  }

  const allowed = ORDER_TRANSITIONS[order.status];
  const canConfirmCod =
    order.payment_method === 'cod' &&
    order.status === 'delivered' &&
    order.payment_status === 'pending';

  return (
    <div className="space-y-6">
      <Link to="/admin/orders" className="link text-sm">
        ← All orders
      </Link>
      {actionError ? <Alert variant="error">{actionError}</Alert> : null}
      {actionSuccess ? <Alert variant="success">{actionSuccess}</Alert> : null}

      <section className="card p-5">
        <h2 className="text-base font-semibold text-stone-900">Manage order</h2>
        {allowed.length === 0 ? (
          <p className="mt-2 text-sm text-stone-600">
            No further order status changes are available from “{order.status}”.
          </p>
        ) : (
          <form
            onSubmit={handleStatusUpdate}
            className="mt-4 grid gap-4 sm:grid-cols-[200px_1fr_auto] sm:items-end"
          >
            <div>
              <label htmlFor="next-status" className="label">
                New status
              </label>
              <select
                id="next-status"
                className="input"
                value={nextStatus}
                onChange={(event) => setNextStatus(event.target.value as OrderStatus)}
              >
                {allowed.map((status) => (
                  <option key={status} value={status}>
                    {status}
                  </option>
                ))}
              </select>
              <FieldError messages={fieldErrors.status} />
            </div>
            <div>
              <label htmlFor="status-note" className="label">
                Note (optional)
              </label>
              <input
                id="status-note"
                className="input"
                maxLength={500}
                placeholder="e.g. Courier picked up the parcel"
                value={note}
                onChange={(event) => setNote(event.target.value)}
              />
              <FieldError messages={fieldErrors.note} />
            </div>
            <button type="submit" className="btn-primary" disabled={updating || !nextStatus}>
              {updating ? 'Updating…' : 'Update status'}
            </button>
          </form>
        )}
        {allowed.includes('cancelled') ? (
          <p className="mt-2 text-xs text-stone-500">
            Cancelling an order returns its items to stock exactly once.
          </p>
        ) : null}
        {canConfirmCod ? (
          <div className="mt-4 border-t border-stone-200 pt-4">
            <button
              type="button"
              className="btn-primary"
              onClick={() => void handleConfirmCod()}
              disabled={updating}
            >
              Confirm cash collected (mark paid)
            </button>
            <p className="mt-1 text-xs text-stone-500">
              Only confirm after you have received the cash for this delivered order.
            </p>
          </div>
        ) : null}
      </section>

      <OrderDetails order={order} showPayButton={false} />
    </div>
  );
}
