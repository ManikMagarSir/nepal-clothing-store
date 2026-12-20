import { formatKathmanduDateTime, formatNpr, type Order } from '@store/shared';
import { Alert, ProductImage, StatusBadge } from './ui';

export function OrderDetails({
  order,
  onPayNow,
  paying = false,
  payError,
  showPayButton = true,
}: {
  order: Order;
  onPayNow?: () => void;
  paying?: boolean;
  payError?: string | null;
  showPayButton?: boolean;
}) {
  const canPayOnline =
    showPayButton &&
    order.payment_method !== 'cod' &&
    order.payment_status !== 'paid' &&
    order.status !== 'cancelled' &&
    Boolean(onPayNow);

  return (
    <div className="space-y-6">
      <section className="card p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-xl font-bold text-stone-900">Order {order.order_number}</h2>
            <p className="mt-1 text-sm text-stone-500">
              Placed {formatKathmanduDateTime(order.created_at)} (Nepal time)
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <StatusBadge status={order.status} label={`Order: ${order.status}`} />
            <StatusBadge status={order.payment_status} label={`Payment: ${order.payment_status}`} />
          </div>
        </div>
        <dl className="mt-4 grid gap-3 text-sm sm:grid-cols-3">
          <div>
            <dt className="text-stone-500">Payment method</dt>
            <dd className="font-medium text-stone-900">
              {order.payment_method === 'cod'
                ? 'Cash on delivery'
                : order.payment_method === 'esewa'
                  ? 'eSewa'
                  : 'Khalti'}
            </dd>
          </div>
          <div>
            <dt className="text-stone-500">Recipient</dt>
            <dd className="font-medium text-stone-900">
              {order.recipient_name} · {order.recipient_phone}
            </dd>
          </div>
          <div>
            <dt className="text-stone-500">Delivery to</dt>
            <dd className="font-medium text-stone-900">
              {order.delivery_street}, Ward {order.delivery_ward}, {order.delivery_municipality},{' '}
              {order.delivery_district}, {order.delivery_province}
            </dd>
          </div>
        </dl>
        {order.delivery_landmark || order.delivery_notes ? (
          <p className="mt-3 text-sm text-stone-600">
            {order.delivery_landmark ? `Landmark: ${order.delivery_landmark}. ` : ''}
            {order.delivery_notes ? `Notes: ${order.delivery_notes}` : ''}
          </p>
        ) : null}
        {order.payment_method === 'cod' && order.payment_status === 'pending' ? (
          <p className="mt-4 rounded-lg bg-sand-100 px-4 py-2 text-sm text-stone-700">
            Please keep {formatNpr(order.total)} ready in cash. Payment is marked as paid only after
            delivery is completed and the store confirms collection.
          </p>
        ) : null}
        {canPayOnline ? (
          <div className="mt-4 space-y-2">
            {payError ? <Alert variant="error">{payError}</Alert> : null}
            <button type="button" className="btn-primary" onClick={onPayNow} disabled={paying}>
              {paying ? 'Starting payment…' : `Pay ${formatNpr(order.total)} now`}
            </button>
          </div>
        ) : null}
      </section>

      <section className="card overflow-hidden">
        <h3 className="border-b border-stone-200 px-5 py-4 text-base font-semibold text-stone-900">
          Items
        </h3>
        <ul className="divide-y divide-stone-200">
          {order.items.map((item) => (
            <li key={item.id} className="flex gap-4 p-4 sm:p-5">
              <ProductImage
                src={item.image_url}
                alt={item.product_name}
                className="h-20 w-16 flex-none rounded-lg"
              />
              <div className="flex flex-1 flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="font-medium text-stone-900">{item.product_name}</p>
                  <p className="mt-0.5 text-sm text-stone-600">
                    Size {item.size} · {item.color} · SKU {item.sku}
                  </p>
                  <p className="mt-0.5 text-sm text-stone-600">
                    {item.quantity} × {formatNpr(item.unit_price)}
                  </p>
                </div>
                <p className="font-semibold text-stone-900">{formatNpr(item.line_total)}</p>
              </div>
            </li>
          ))}
        </ul>
        <dl className="space-y-2 border-t border-stone-200 px-5 py-4 text-sm">
          <div className="flex justify-between">
            <dt className="text-stone-600">Subtotal</dt>
            <dd className="font-medium">{formatNpr(order.subtotal)}</dd>
          </div>
          <div className="flex justify-between">
            <dt className="text-stone-600">Delivery fee</dt>
            <dd className="font-medium">
              {order.delivery_fee === 0 ? 'Free' : formatNpr(order.delivery_fee)}
            </dd>
          </div>
          <div className="flex justify-between border-t border-stone-200 pt-2 text-base font-bold">
            <dt>Total</dt>
            <dd>{formatNpr(order.total)}</dd>
          </div>
        </dl>
      </section>

      {order.status_history && order.status_history.length > 0 ? (
        <section className="card p-5 sm:p-6">
          <h3 className="text-base font-semibold text-stone-900">Status history</h3>
          <ol className="mt-4 space-y-4 border-l-2 border-stone-200 pl-4">
            {order.status_history.map((entry) => (
              <li key={entry.id}>
                <p className="text-sm font-medium text-stone-900">
                  {entry.to_status.charAt(0).toUpperCase() + entry.to_status.slice(1)}
                </p>
                <p className="text-xs text-stone-500">
                  {formatKathmanduDateTime(entry.created_at)} (Nepal time)
                </p>
                {entry.note ? <p className="mt-1 text-sm text-stone-600">{entry.note}</p> : null}
              </li>
            ))}
          </ol>
        </section>
      ) : null}

      {order.payments && order.payments.length > 0 ? (
        <section className="card p-5 sm:p-6">
          <h3 className="text-base font-semibold text-stone-900">Payment attempts</h3>
          <ul className="mt-3 space-y-2 text-sm">
            {order.payments.map((payment) => (
              <li
                key={payment.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-stone-50 px-3 py-2"
              >
                <span>
                  {payment.provider === 'esewa' ? 'eSewa' : 'Khalti'} · {formatNpr(payment.amount)}
                </span>
                <StatusBadge status={payment.status} />
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}
