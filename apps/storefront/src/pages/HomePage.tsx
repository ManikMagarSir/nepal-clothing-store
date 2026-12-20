import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import type { Category, ProductSummary } from '@store/shared';
import { apiRequest, getErrorMessage } from '../lib/api';
import { useSettings } from '../contexts/settings-context';
import { ProductCard } from '../components/ProductCard';
import { Alert, LoadingBlock } from '../components/ui';

export function HomePage() {
  const { settings } = useSettings();
  const [featured, setFeatured] = useState<ProductSummary[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    async function load() {
      setLoading(true);
      setError(null);
      try {
        const [productsResponse, categoriesResponse] = await Promise.all([
          apiRequest<{ items: ProductSummary[] }>('/api/products?featured=true&pageSize=8'),
          apiRequest<{ items: Category[] }>('/api/categories'),
        ]);
        if (!active) return;
        setFeatured(productsResponse.items);
        setCategories(categoriesResponse.items);
      } catch (err) {
        if (active) setError(getErrorMessage(err));
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, []);

  return (
    <div>
      <section className="bg-gradient-to-br from-brand-800 via-brand-700 to-stone-900 text-white">
        <div className="container-page grid gap-10 py-16 sm:py-24 lg:grid-cols-2 lg:items-center">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-brand-100">
              {settings?.store_name || 'Nepal Clothing Store'}
            </p>
            <h1 className="mt-4 text-3xl font-extrabold leading-tight sm:text-5xl">
              Everyday clothing, made for Nepal.
            </h1>
            <p className="mt-4 max-w-lg text-base text-brand-50 sm:text-lg">
              Browse tees, shirts, kurtas and warm layers with clear NPR prices, size and colour
              options, and stock shown before you buy.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Link to="/products" className="btn bg-white text-brand-800 hover:bg-brand-50">
                Shop the collection
              </Link>
              <Link to="/track" className="btn border border-white/40 text-white hover:bg-white/10">
                Track an order
              </Link>
            </div>
            <ul className="mt-8 flex flex-wrap gap-x-6 gap-y-2 text-sm text-brand-50">
              <li>✓ Prices in NPR</li>
              {settings?.cod_enabled ? <li>✓ Cash on delivery</li> : null}
              <li>✓ Guest checkout available</li>
            </ul>
          </div>
          <div className="hidden justify-end lg:flex">
            <div className="w-full max-w-sm rounded-2xl border border-white/15 bg-white/10 p-6 backdrop-blur">
              <h2 className="text-lg font-semibold">Ordering is simple</h2>
              <ol className="mt-4 space-y-3 text-sm text-brand-50">
                <li>1. Pick your size and colour and add to cart.</li>
                <li>2. Enter your phone and Nepal delivery address.</li>
                <li>3. Review the delivery fee and final total before confirming.</li>
                <li>4. Pay cash on delivery or choose an enabled online wallet.</li>
              </ol>
              {settings?.delivery_note ? (
                <p className="mt-5 border-t border-white/20 pt-4 text-xs text-brand-100">
                  {settings.delivery_note}
                </p>
              ) : null}
            </div>
          </div>
        </div>
      </section>

      <div className="container-page space-y-14 py-12">
        {error ? (
          <Alert variant="error" title="We couldn't load the store right now">
            {error}
          </Alert>
        ) : null}

        <section aria-labelledby="categories-heading">
          <div className="flex items-end justify-between gap-4">
            <div>
              <h2 id="categories-heading" className="text-2xl font-bold text-stone-900">
                Shop by category
              </h2>
              <p className="mt-1 text-sm text-stone-600">
                Find the right fit for everyone in the family.
              </p>
            </div>
            <Link to="/products" className="link text-sm">
              View all
            </Link>
          </div>
          {loading ? (
            <div className="mt-6 grid grid-cols-2 gap-4 sm:grid-cols-4">
              {Array.from({ length: 4 }).map((_, index) => (
                <div key={index} className="skeleton h-24" />
              ))}
            </div>
          ) : (
            <div className="mt-6 grid grid-cols-2 gap-4 sm:grid-cols-4">
              {categories.map((category) => (
                <Link
                  key={category.id}
                  to={`/products?category=${encodeURIComponent(category.slug)}`}
                  className="card flex flex-col justify-between p-5 transition hover:border-brand-300 hover:shadow-md"
                >
                  <span className="font-semibold text-stone-900">{category.name}</span>
                  <span className="mt-2 text-xs text-stone-500">
                    {category.product_count ?? 0} product
                    {(category.product_count ?? 0) === 1 ? '' : 's'}
                  </span>
                </Link>
              ))}
            </div>
          )}
        </section>

        <section aria-labelledby="featured-heading">
          <div className="flex items-end justify-between gap-4">
            <div>
              <h2 id="featured-heading" className="text-2xl font-bold text-stone-900">
                Featured pieces
              </h2>
              <p className="mt-1 text-sm text-stone-600">
                Customer favourites from the current collection.
              </p>
            </div>
            <Link to="/products" className="link text-sm">
              Browse all products
            </Link>
          </div>
          {loading ? (
            <LoadingBlock label="Loading featured products…" />
          ) : featured.length === 0 ? (
            <p className="mt-6 rounded-xl border border-dashed border-stone-300 p-8 text-center text-sm text-stone-600">
              New pieces are on the way.{' '}
              <Link to="/products" className="link">
                View the full collection
              </Link>
              .
            </p>
          ) : (
            <div className="mt-6 grid grid-cols-2 gap-4 sm:gap-6 lg:grid-cols-4">
              {featured.map((product) => (
                <ProductCard key={product.id} product={product} />
              ))}
            </div>
          )}
        </section>

        <section className="card grid gap-6 p-6 sm:grid-cols-3 sm:p-8">
          <div>
            <h2 className="text-base font-semibold text-stone-900">Delivery you can plan for</h2>
            <p className="mt-2 text-sm text-stone-600">
              {settings?.delivery_note ||
                'Delivery fee and final total are always shown before you confirm an order.'}
            </p>
            <Link to="/policies#delivery" className="link mt-3 inline-block text-sm">
              Delivery details
            </Link>
          </div>
          <div>
            <h2 className="text-base font-semibold text-stone-900">Clear stock and sizing</h2>
            <p className="mt-2 text-sm text-stone-600">
              Every size and colour has its own stock count, so you can see what is available before
              adding to cart.
            </p>
          </div>
          <div>
            <h2 className="text-base font-semibold text-stone-900">Order tracking</h2>
            <p className="mt-2 text-sm text-stone-600">
              Track any order with your order number and phone number, even without an account.
            </p>
            <Link to="/track" className="link mt-3 inline-block text-sm">
              Track my order
            </Link>
          </div>
        </section>
      </div>
    </div>
  );
}
