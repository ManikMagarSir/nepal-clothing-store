import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { formatNpr } from '@store/shared';
import { getErrorMessage } from '../lib/api';
import { useCart } from '../contexts/cart-context';
import { Alert, EmptyState, LoadingBlock, ProductImage } from '../components/ui';

export function CartPage() {
  const cart = useCart();
  const [initialLoading, setInitialLoading] = useState(true);
  const [actionError, setActionError] = useState<string | null>(null);
  const [busyVariant, setBusyVariant] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    cart
      .refresh()
      .catch(() => undefined)
      .finally(() => {
        if (active) setInitialLoading(false);
      });
    return () => {
      active = false;
    };
    // Refresh once on mount; cart.refresh is stable per auth token.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function changeQuantity(variantId: string, quantity: number) {
    setBusyVariant(variantId);
    setActionError(null);
    try {
      await cart.setQuantity(variantId, quantity);
    } catch (error) {
      setActionError(getErrorMessage(error));
    } finally {
      setBusyVariant(null);
    }
  }

  async function remove(variantId: string) {
    setBusyVariant(variantId);
    setActionError(null);
    try {
      await cart.removeItem(variantId);
    } catch (error) {
      setActionError(getErrorMessage(error));
    } finally {
      setBusyVariant(null);
    }
  }

  if (initialLoading || (cart.loading && cart.lines.length === 0)) {
    return (
      <div className="container-page py-10">
        <LoadingBlock label="Loading your cart…" />
      </div>
    );
  }

  return (
    <div className="container-page py-8">
      <h1 className="text-2xl font-bold text-stone-900 sm:text-3xl">Your cart</h1>
      <p className="mt-1 text-sm text-stone-600">
        Prices, stock and delivery fee are confirmed again on the server when you place your order.
      </p>

      <div className="mt-6 space-y-4">
        {cart.notice ? (
          <Alert variant="info">
            <div className="flex items-start justify-between gap-3">
              <span>{cart.notice}</span>
              <button
                type="button"
                className="text-xs font-semibold underline"
                onClick={cart.clearNotice}
              >
                Dismiss
              </button>
            </div>
          </Alert>
        ) : null}
        {actionError ? <Alert variant="error">{actionError}</Alert> : null}
      </div>

      {cart.lines.length === 0 ? (
        <div className="mt-8">
          <EmptyState
            title="Your cart is empty"
            description="Explore the collection and add something you like."
          >
            <Link to="/products" className="btn-primary">
              Start shopping
            </Link>
          </EmptyState>
        </div>
      ) : (
        <div className="mt-6 grid gap-8 lg:grid-cols-[1fr_340px]">
          <section aria-label="Cart items" className="card divide-y divide-stone-200">
            {cart.lines.map((line) => {
              const busy = busyVariant === line.variant_id;
              const outOfStock = line.stock <= 0;
              return (
                <article key={line.variant_id} className="flex gap-4 p-4 sm:p-5">
                  <Link to={`/products/${line.productSlug}`} className="flex-none">
                    <ProductImage
                      src={line.image_url}
                      alt={line.productName}
                      className="h-24 w-20 rounded-lg"
                    />
                  </Link>
                  <div className="flex flex-1 flex-col gap-3 sm:flex-row sm:justify-between">
                    <div>
                      <Link
                        to={`/products/${line.productSlug}`}
                        className="font-semibold text-stone-900 hover:text-brand-700"
                      >
                        {line.productName}
                      </Link>
                      <p className="mt-1 text-sm text-stone-600">
                        Size {line.size} · {line.color}
                      </p>
                      <p className="text-xs text-stone-500">SKU {line.sku}</p>
                      <p className="mt-1 text-sm font-medium text-stone-900">
                        {formatNpr(line.price)} each
                      </p>
                      {outOfStock ? (
                        <p className="mt-1 text-xs font-medium text-red-700">
                          Out of stock – please remove this item.
                        </p>
                      ) : line.quantity > line.stock ? (
                        <p className="mt-1 text-xs font-medium text-amber-700">
                          Only {line.stock} available. Please reduce the quantity.
                        </p>
                      ) : null}
                    </div>
                    <div className="flex flex-col items-start gap-2 sm:items-end">
                      <div className="flex items-center gap-2">
                        <label htmlFor={`qty-${line.variant_id}`} className="sr-only">
                          Quantity for {line.productName}
                        </label>
                        <input
                          id={`qty-${line.variant_id}`}
                          type="number"
                          min={1}
                          max={Math.max(1, Math.min(line.stock, 99))}
                          value={line.quantity}
                          disabled={busy || outOfStock || line.stock <= 1}
                          onChange={(event) => {
                            const next = Number(event.target.value);
                            if (Number.isInteger(next) && next >= 1)
                              void changeQuantity(line.variant_id, next);
                          }}
                          className="input w-20 py-1.5 text-center"
                        />
                        <button
                          type="button"
                          className="text-xs font-medium text-red-700 underline disabled:opacity-50"
                          onClick={() => void remove(line.variant_id)}
                          disabled={busy}
                        >
                          Remove
                        </button>
                      </div>
                      <p className="text-base font-bold text-stone-900">
                        {formatNpr(line.price * line.quantity)}
                      </p>
                    </div>
                  </div>
                </article>
              );
            })}
          </section>

          <aside className="card h-fit p-5">
            <h2 className="text-base font-semibold text-stone-900">Order summary</h2>
            <dl className="mt-4 space-y-2 text-sm">
              <div className="flex justify-between">
                <dt className="text-stone-600">
                  Subtotal ({cart.count} item{cart.count === 1 ? '' : 's'})
                </dt>
                <dd className="font-semibold text-stone-900">{formatNpr(cart.subtotal)}</dd>
              </div>
              <div className="flex justify-between">
                <dt className="text-stone-600">Delivery fee</dt>
                <dd className="text-stone-600">Calculated at checkout</dd>
              </div>
            </dl>
            <p className="mt-3 text-xs text-stone-500">
              Delivery fee and the final total are shown before you confirm your order.
            </p>
            <Link
              to="/checkout"
              className={`btn-primary mt-5 w-full ${cart.lines.some((line) => line.stock <= 0 || line.quantity > line.stock) ? 'pointer-events-none opacity-50' : ''}`}
              aria-disabled={cart.lines.some(
                (line) => line.stock <= 0 || line.quantity > line.stock,
              )}
              onClick={(event) => {
                if (cart.lines.some((line) => line.stock <= 0 || line.quantity > line.stock))
                  event.preventDefault();
              }}
            >
              Proceed to checkout
            </Link>
            <Link to="/products" className="btn-secondary mt-3 w-full">
              Continue shopping
            </Link>
          </aside>
        </div>
      )}
    </div>
  );
}
