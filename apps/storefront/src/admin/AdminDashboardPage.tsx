import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { formatKathmanduDateTime, formatNpr, type DashboardSummary } from '@store/shared';
import { apiRequest, getErrorMessage } from '../lib/api';
import { useAuth } from '../contexts/auth-context';
import { Alert, LoadingBlock, StatusBadge } from '../components/ui';

export function AdminDashboardPage() {
  const { token } = useAuth();
  const [dashboard, setDashboard] = useState<DashboardSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    setError(null);
    try {
      const data = await apiRequest<{ dashboard: DashboardSummary }>('/api/admin/dashboard', {
        token,
      });
      setDashboard(data.dashboard);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    void load();
  }, [load]);

  if (loading) return <LoadingBlock label="Loading dashboard…" />;
  if (error)
    return (
      <Alert variant="error" title="Could not load dashboard">
        {error}
      </Alert>
    );
  if (!dashboard) return null;

  const cards = [
    { label: 'Total orders', value: String(dashboard.total_orders) },
    { label: 'Pending orders', value: String(dashboard.pending_orders) },
    { label: 'Orders today (Nepal time)', value: String(dashboard.orders_today) },
    { label: 'Paid revenue', value: formatNpr(dashboard.revenue_paid) },
    { label: 'Active products', value: String(dashboard.active_products) },
  ];

  return (
    <div className="space-y-8">
      <div className="flex justify-end">
        <button type="button" className="btn-secondary btn-sm" onClick={() => void load()}>
          Refresh
        </button>
      </div>
      <section
        className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-5"
        aria-label="Store summary"
      >
        {cards.map((card) => (
          <div key={card.label} className="card p-4">
            <p className="text-xs font-medium uppercase tracking-wide text-stone-500">
              {card.label}
            </p>
            <p className="mt-2 text-2xl font-bold text-stone-900">{card.value}</p>
          </div>
        ))}
      </section>

      <div className="grid gap-8 lg:grid-cols-2">
        <section>
          <h2 className="text-lg font-semibold text-stone-900">Recent orders</h2>
          {dashboard.recent_orders.length === 0 ? (
            <p className="mt-3 text-sm text-stone-600">No orders yet.</p>
          ) : (
            <div className="card mt-3 overflow-x-auto">
              <table className="min-w-full divide-y divide-stone-200 text-sm">
                <thead className="bg-sand-100 text-left text-xs uppercase tracking-wide text-stone-500">
                  <tr>
                    <th className="px-3 py-2">Order</th>
                    <th className="px-3 py-2">Customer</th>
                    <th className="px-3 py-2">Total</th>
                    <th className="px-3 py-2">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-200">
                  {dashboard.recent_orders.map((order) => (
                    <tr key={order.id}>
                      <td className="px-3 py-2">
                        <Link to={`/admin/orders/${order.id}`} className="link">
                          {order.order_number}
                        </Link>
                        <p className="text-xs text-stone-500">
                          {formatKathmanduDateTime(order.created_at)}
                        </p>
                      </td>
                      <td className="px-3 py-2">
                        {order.recipient_name}
                        <p className="text-xs text-stone-500">{order.recipient_phone}</p>
                      </td>
                      <td className="px-3 py-2 font-medium">{formatNpr(order.total)}</td>
                      <td className="px-3 py-2">
                        <StatusBadge status={order.status} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section>
          <h2 className="text-lg font-semibold text-stone-900">Low stock (5 or fewer)</h2>
          {dashboard.low_stock_variants.length === 0 ? (
            <p className="mt-3 text-sm text-stone-600">
              All active variants have healthy stock levels.
            </p>
          ) : (
            <div className="card mt-3 overflow-x-auto">
              <table className="min-w-full divide-y divide-stone-200 text-sm">
                <thead className="bg-sand-100 text-left text-xs uppercase tracking-wide text-stone-500">
                  <tr>
                    <th className="px-3 py-2">Product</th>
                    <th className="px-3 py-2">Variant</th>
                    <th className="px-3 py-2">SKU</th>
                    <th className="px-3 py-2 text-right">Stock</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-200">
                  {dashboard.low_stock_variants.map((variant) => (
                    <tr key={variant.variant_id}>
                      <td className="px-3 py-2">{variant.product_name}</td>
                      <td className="px-3 py-2">
                        {variant.size} / {variant.color}
                      </td>
                      <td className="px-3 py-2 text-xs text-stone-500">{variant.sku}</td>
                      <td
                        className={`px-3 py-2 text-right font-semibold ${variant.stock === 0 ? 'text-red-700' : 'text-amber-700'}`}
                      >
                        {variant.stock}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
