import { useEffect, useState, type FormEvent } from 'react';
import { useSearchParams } from 'react-router-dom';
import type { Category, Paginated, ProductSummary } from '@store/shared';
import { apiRequest, getErrorMessage } from '../lib/api';
import { ProductCard } from '../components/ProductCard';
import { Alert, EmptyState, LoadingBlock } from '../components/ui';

const SORT_OPTIONS = [
  { value: 'newest', label: 'Newest first' },
  { value: 'price_asc', label: 'Price: low to high' },
  { value: 'price_desc', label: 'Price: high to low' },
  { value: 'name_asc', label: 'Name: A to Z' },
];

export function ProductsPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const q = searchParams.get('q') ?? '';
  const category = searchParams.get('category') ?? '';
  const sort = searchParams.get('sort') ?? 'newest';
  const page = Math.max(1, Number(searchParams.get('page') ?? '1') || 1);

  const [searchInput, setSearchInput] = useState(q);
  const [categories, setCategories] = useState<Category[]>([]);
  const [result, setResult] = useState<Paginated<ProductSummary> | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setSearchInput(q);
  }, [q]);

  useEffect(() => {
    let active = true;
    apiRequest<{ items: Category[] }>('/api/categories')
      .then((data) => {
        if (active) setCategories(data.items);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    let active = true;
    async function load() {
      setLoading(true);
      setError(null);
      const params = new URLSearchParams();
      if (q) params.set('q', q);
      if (category) params.set('category', category);
      params.set('sort', sort);
      params.set('page', String(page));
      params.set('pageSize', '12');
      try {
        const data = await apiRequest<Paginated<ProductSummary>>(
          `/api/products?${params.toString()}`,
        );
        if (active) setResult(data);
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
  }, [q, category, sort, page]);

  function updateParams(changes: Record<string, string | null>) {
    const next = new URLSearchParams(searchParams);
    for (const [key, value] of Object.entries(changes)) {
      if (value === null || value === '') next.delete(key);
      else next.set(key, value);
    }
    setSearchParams(next);
  }

  function handleSearch(event: FormEvent) {
    event.preventDefault();
    updateParams({ q: searchInput.trim() || null, page: null });
  }

  const activeCategory = categories.find((entry) => entry.slug === category);

  return (
    <div className="container-page py-8 sm:py-10">
      <header className="mb-6">
        <h1 className="text-2xl font-bold text-stone-900 sm:text-3xl">
          {activeCategory ? activeCategory.name : 'Shop all clothing'}
        </h1>
        <p className="mt-1 text-sm text-stone-600">
          {activeCategory?.description ||
            'Browse every available piece. Sizes, colours and stock are shown on each product page.'}
        </p>
      </header>

      <div className="grid gap-8 lg:grid-cols-[240px_1fr]">
        <aside className="space-y-6">
          <form onSubmit={handleSearch} role="search" className="space-y-2">
            <label htmlFor="product-search" className="label">
              Search products
            </label>
            <div className="flex gap-2">
              <input
                id="product-search"
                type="search"
                value={searchInput}
                onChange={(event) => setSearchInput(event.target.value)}
                placeholder="e.g. kurta, hoodie"
                className="input"
              />
              <button type="submit" className="btn-secondary btn-sm">
                Go
              </button>
            </div>
          </form>

          <div>
            <h2 className="label">Categories</h2>
            <div className="flex flex-wrap gap-2 lg:flex-col lg:items-start">
              <button
                type="button"
                onClick={() => updateParams({ category: null, page: null })}
                className={`rounded-full px-3 py-1.5 text-sm font-medium lg:w-full lg:text-left ${
                  category === ''
                    ? 'bg-brand-700 text-white'
                    : 'bg-white text-stone-700 hover:bg-stone-100'
                }`}
                aria-pressed={category === ''}
              >
                All categories
              </button>
              {categories.map((entry) => (
                <button
                  key={entry.id}
                  type="button"
                  onClick={() => updateParams({ category: entry.slug, page: null })}
                  className={`rounded-full px-3 py-1.5 text-sm font-medium lg:w-full lg:text-left ${
                    category === entry.slug
                      ? 'bg-brand-700 text-white'
                      : 'bg-white text-stone-700 hover:bg-stone-100'
                  }`}
                  aria-pressed={category === entry.slug}
                >
                  {entry.name} ({entry.product_count ?? 0})
                </button>
              ))}
            </div>
          </div>

          <div>
            <label htmlFor="sort-select" className="label">
              Sort by
            </label>
            <select
              id="sort-select"
              className="input"
              value={sort}
              onChange={(event) => updateParams({ sort: event.target.value, page: null })}
            >
              {SORT_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </div>
        </aside>

        <section aria-live="polite">
          {error ? (
            <Alert variant="error" title="Could not load products">
              {error}
            </Alert>
          ) : loading ? (
            <LoadingBlock label="Loading products…" />
          ) : !result || result.items.length === 0 ? (
            <EmptyState
              title="No products found"
              description="Try a different search term or clear the filters to see everything in the store."
            >
              <button
                type="button"
                className="btn-secondary"
                onClick={() => setSearchParams(new URLSearchParams())}
              >
                Clear filters
              </button>
            </EmptyState>
          ) : (
            <>
              <div className="mb-4 flex flex-wrap items-center justify-between gap-2 text-sm text-stone-600">
                <p>
                  Showing {result.items.length} of {result.total} product
                  {result.total === 1 ? '' : 's'}
                  {q ? ` for “${q}”` : ''}
                </p>
                {(q || category) && (
                  <button
                    type="button"
                    className="link text-sm"
                    onClick={() => updateParams({ q: null, category: null, page: null })}
                  >
                    Clear search and category
                  </button>
                )}
              </div>
              <div className="grid grid-cols-2 gap-4 sm:gap-6 lg:grid-cols-3">
                {result.items.map((product) => (
                  <ProductCard key={product.id} product={product} />
                ))}
              </div>
              {result.totalPages > 1 ? (
                <nav
                  className="mt-8 flex items-center justify-center gap-3"
                  aria-label="Product pages"
                >
                  <button
                    type="button"
                    className="btn-secondary btn-sm"
                    disabled={page <= 1}
                    onClick={() => updateParams({ page: String(page - 1) })}
                  >
                    Previous
                  </button>
                  <span className="text-sm text-stone-600">
                    Page {result.page} of {result.totalPages}
                  </span>
                  <button
                    type="button"
                    className="btn-secondary btn-sm"
                    disabled={page >= result.totalPages}
                    onClick={() => updateParams({ page: String(page + 1) })}
                  >
                    Next
                  </button>
                </nav>
              ) : null}
            </>
          )}
        </section>
      </div>
    </div>
  );
}
