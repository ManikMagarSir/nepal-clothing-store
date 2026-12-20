import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import {
  ORDER_STATUSES,
  PAYMENT_STATUSES,
  formatKathmanduDateTime,
  formatNpr,
  type OrderSummary,
  type Paginated,
} from '@store/shared';
import { apiRequest, getErrorMessage } from '../lib/api';
import { useAuth } from '../contexts/auth-context';
import { Alert, EmptyState, LoadingBlock, StatusBadge } from '../components/ui';

export function AdminOrdersPage() {
  const { token } = useAuth();
  const [result, setResult] = useState<Paginated<OrderSummary> | null>(null);
  const [status, setStatus] = useState('');
  const [paymentStatus, setPaymentStatus] = useState('');
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    setError(null);
    const params = new URLSearchParams();
    if (status) params.set('status', status);
    if (paymentStatus) params.set('payment_status', paymentStatus);
    if (search) params.set('q', search);
    params.set('page', String(page));
    params.set('pageSize', '20');
    try {
      const data = await apiRequest<Paginated<OrderSummary>>(
        `/api/admin/orders?${params.toString()}`,
        { token },
      );
      setResult(data);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [token, status, paymentStatus, search, page]);

  useEffect(() => {
    void load();
  }, [load]);

  function handleSearch(event: FormEvent) {
    event.preventDefault();
    setPage(1);
    setSearch(searchInput.trim());
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-xl font-bold text-stone-900">Orders</h2>
        <button type="button" className="btn-secondary btn-sm" onClick={() => void load()}>
          Refresh
        </button>
      </div>

      <form
        onSubmit={handleSearch}
        className="card grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-4 lg:items-end"
      >
        <div>
          <label htmlFor="order-search" className="label">
            Search
          </label>
          <input
            id="order-search"
            className="input"
            placeholder="Order number, name or phone"
            value={searchInput}
            onChange={(event) => setSearchInput(event.target.value)}
          />
        </div>
        <div>
          <label htmlFor="order-status-filter" className="label">
            Order status
          </label>
          <select
            id="order-status-filter"
            className="input"
            value={status}
            onChange={(event) => {
              setPage(1);
              setStatus(event.target.value);
            }}
          >
            <option value="">All order statuses</option>
            {ORDER_STATUSES.map((option) => (
              <option key={option} value={option}>
                {option}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="payment-status-filter" className="label">
            Payment status
          </label>
          <select
            id="payment-status-filter"
            className="input"
            value={paymentStatus}
            onChange={(event) => {
              setPage(1);
              setPaymentStatus(event.target.value);
            }}
          >
            <option value="">All payment statuses</option>
            {PAYMENT_STATUSES.map((option) => (
              <option key={option} value={option}>
                {option}
              </option>
            ))}
          </select>
        </div>
        <button type="submit" className="btn-primary">
          Apply
        </button>
      </form>

      {error ? <Alert variant="error">{error}</Alert> : null}
      {loading ? (
        <LoadingBlock label="Loading orders…" />
      ) : !result || result.items.length === 0 ? (
        <EmptyState
          title="No orders found"
          description="Try changing the filters or search terms."
        />
      ) : (
        <>
          <div className="card overflow-x-auto">
            <table className="min-w-full divide-y divide-stone-200 text-sm">
              <thead className="bg-sand-100 text-left text-xs uppercase tracking-wide text-stone-500">
                <tr>
                  <th className="px-3 py-2">Order</th>
                  <th className="px-3 py-2">Customer</th>
                  <th className="px-3 py-2">Items</th>
                  <th className="px-3 py-2 text-right">Total</th>
                  <th className="px-3 py-2">Payment</th>
                  <th className="px-3 py-2">Order status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-200">
                {result.items.map((order) => (
                  <tr key={order.id}>
                    <td className="px-3 py-2">
                      <Link
                        to={`/admin/orders/${order.id}`}
                        className="font-medium text-brand-700 hover:underline"
                      >
                        {order.order_number}
                      </Link>
                      <p className="text-xs text-stone-500">
                        {formatKathmanduDateTime(order.created_at)}
                      </p>
                    </td>
                    <td className="px-3 py-2">
                      {order.recipient_name}
                      <p className="text-xs text-stone-500">
                        {order.recipient_phone} · {order.delivery_district}
                      </p>
                    </td>
                    <td className="px-3 py-2">{order.item_count}</td>
                    <td className="px-3 py-2 text-right font-semibold">{formatNpr(order.total)}</td>
                    <td className="px-3 py-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="text-xs uppercase text-stone-500">
                          {order.payment_method}
                        </span>
                        <StatusBadge status={order.payment_status} />
                      </div>
                    </td>
                    <td className="px-3 py-2">
                      <StatusBadge status={order.status} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {result.totalPages > 1 ? (
            <nav className="flex items-center justify-center gap-3" aria-label="Admin order pages">
              <button
                type="button"
                className="btn-secondary btn-sm"
                disabled={page <= 1}
                onClick={() => setPage(page - 1)}
              >
                Previous
              </button>
              <span className="text-sm text-stone-600">
                Page {result.page} of {result.totalPages} ({result.total} orders)
              </span>
              <button
                type="button"
                className="btn-secondary btn-sm"
                disabled={page >= result.totalPages}
                onClick={() => setPage(page + 1)}
              >
                Next
              </button>
            </nav>
          ) : null}
        </>
      )}
    </div>
  );
}
