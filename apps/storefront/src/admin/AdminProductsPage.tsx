import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  PRODUCT_STATUSES,
  formatNpr,
  type Category,
  type Paginated,
  type ProductSummary,
  type ProductStatus,
} from '@store/shared';
import { apiRequest, errorDetails, getErrorMessage } from '../lib/api';
import { useAuth } from '../contexts/auth-context';
import {
  Alert,
  EmptyState,
  FieldError,
  LoadingBlock,
  ProductImage,
  StatusBadge,
} from '../components/ui';

function slugify(value: string): string {
  return value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
}

export function AdminProductsPage() {
  const { token } = useAuth();
  const navigate = useNavigate();
  const [result, setResult] = useState<Paginated<ProductSummary> | null>(null);
  const [categories, setCategories] = useState<Category[]>([]);
  const [statusFilter, setStatusFilter] = useState('');
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showCreate, setShowCreate] = useState(false);

  const [name, setName] = useState('');
  const [slug, setSlug] = useState('');
  const [slugEdited, setSlugEdited] = useState(false);
  const [description, setDescription] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [status, setStatus] = useState<ProductStatus>('draft');
  const [isFeatured, setIsFeatured] = useState(false);
  const [creating, setCreating] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [createFieldErrors, setCreateFieldErrors] = useState<Record<string, string[]>>({});

  const loadProducts = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    setError(null);
    const params = new URLSearchParams();
    if (statusFilter) params.set('status', statusFilter);
    if (search) params.set('q', search);
    params.set('page', String(page));
    params.set('pageSize', '20');
    try {
      const data = await apiRequest<Paginated<ProductSummary>>(
        `/api/admin/products?${params.toString()}`,
        { token },
      );
      setResult(data);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [token, statusFilter, search, page]);

  useEffect(() => {
    void loadProducts();
  }, [loadProducts]);

  useEffect(() => {
    if (!token) return;
    let active = true;
    apiRequest<{ items: Category[] }>('/api/admin/categories', { token })
      .then((data) => {
        if (active) setCategories(data.items);
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [token]);

  async function handleCreate(event: FormEvent) {
    event.preventDefault();
    if (!token) return;
    setCreating(true);
    setCreateError(null);
    setCreateFieldErrors({});
    try {
      const data = await apiRequest<{ product: { id: string } }>('/api/admin/products', {
        method: 'POST',
        token,
        body: {
          name: name.trim(),
          slug: slug.trim(),
          description: description.trim(),
          category_id: categoryId || null,
          status,
          is_featured: isFeatured,
        },
      });
      navigate(`/admin/products/${data.product.id}`);
    } catch (err) {
      setCreateError(getErrorMessage(err));
      setCreateFieldErrors(errorDetails(err));
    } finally {
      setCreating(false);
    }
  }

  async function handleDelete(product: ProductSummary) {
    if (!token) return;
    if (
      !window.confirm(
        `Delete “${product.name}” and all of its variants and images? Past orders keep their snapshots.`,
      )
    )
      return;
    try {
      await apiRequest(`/api/admin/products/${product.id}`, { method: 'DELETE', token });
      await loadProducts();
    } catch (err) {
      setError(getErrorMessage(err));
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-xl font-bold text-stone-900">Products</h2>
        <button
          type="button"
          className="btn-primary btn-sm"
          onClick={() => setShowCreate((open) => !open)}
        >
          {showCreate ? 'Close form' : 'New product'}
        </button>
      </div>

      {showCreate ? (
        <form onSubmit={handleCreate} className="card space-y-4 p-5">
          <h3 className="text-base font-semibold text-stone-900">Create product</h3>
          {createError ? <Alert variant="error">{createError}</Alert> : null}
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="new-product-name" className="label">
                Name
              </label>
              <input
                id="new-product-name"
                className="input"
                required
                value={name}
                onChange={(event) => {
                  setName(event.target.value);
                  if (!slugEdited) setSlug(slugify(event.target.value));
                }}
              />
              <FieldError messages={createFieldErrors.name} />
            </div>
            <div>
              <label htmlFor="new-product-slug" className="label">
                Slug (URL)
              </label>
              <input
                id="new-product-slug"
                className="input"
                required
                value={slug}
                onChange={(event) => {
                  setSlug(event.target.value);
                  setSlugEdited(true);
                }}
              />
              <FieldError messages={createFieldErrors.slug} />
            </div>
            <div className="sm:col-span-2">
              <label htmlFor="new-product-description" className="label">
                Description
              </label>
              <textarea
                id="new-product-description"
                className="input min-h-24"
                value={description}
                onChange={(event) => setDescription(event.target.value)}
              />
              <FieldError messages={createFieldErrors.description} />
            </div>
            <div>
              <label htmlFor="new-product-category" className="label">
                Category
              </label>
              <select
                id="new-product-category"
                className="input"
                value={categoryId}
                onChange={(event) => setCategoryId(event.target.value)}
              >
                <option value="">No category</option>
                {categories.map((category) => (
                  <option key={category.id} value={category.id}>
                    {category.name}
                  </option>
                ))}
              </select>
              <FieldError messages={createFieldErrors.category_id} />
            </div>
            <div>
              <label htmlFor="new-product-status" className="label">
                Status
              </label>
              <select
                id="new-product-status"
                className="input"
                value={status}
                onChange={(event) => setStatus(event.target.value as ProductStatus)}
              >
                {PRODUCT_STATUSES.map((option) => (
                  <option key={option} value={option}>
                    {option}
                  </option>
                ))}
              </select>
              <FieldError messages={createFieldErrors.status} />
            </div>
            <label className="flex items-center gap-2 text-sm text-stone-700">
              <input
                type="checkbox"
                checked={isFeatured}
                onChange={(event) => setIsFeatured(event.target.checked)}
              />
              Feature on homepage
            </label>
          </div>
          <p className="text-xs text-stone-500">
            After creating the product you can add variants (size, colour, price, stock) and upload
            images. Products without an active variant are hidden from the storefront.
          </p>
          <button type="submit" className="btn-primary" disabled={creating}>
            {creating ? 'Creating…' : 'Create and add variants'}
          </button>
        </form>
      ) : null}

      <div className="card flex flex-col gap-3 p-4 sm:flex-row sm:items-end">
        <form
          className="flex flex-1 gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            setPage(1);
            setSearch(searchInput.trim());
          }}
        >
          <div className="flex-1">
            <label htmlFor="admin-product-search" className="label">
              Search
            </label>
            <input
              id="admin-product-search"
              className="input"
              placeholder="Name or slug"
              value={searchInput}
              onChange={(event) => setSearchInput(event.target.value)}
            />
          </div>
          <button type="submit" className="btn-secondary">
            Search
          </button>
        </form>
        <div>
          <label htmlFor="admin-product-status" className="label">
            Status
          </label>
          <select
            id="admin-product-status"
            className="input"
            value={statusFilter}
            onChange={(event) => {
              setPage(1);
              setStatusFilter(event.target.value);
            }}
          >
            <option value="">All statuses</option>
            {PRODUCT_STATUSES.map((option) => (
              <option key={option} value={option}>
                {option}
              </option>
            ))}
          </select>
        </div>
      </div>

      {error ? <Alert variant="error">{error}</Alert> : null}
      {loading ? (
        <LoadingBlock label="Loading products…" />
      ) : !result || result.items.length === 0 ? (
        <EmptyState
          title="No products found"
          description="Adjust the filters or create your first product."
        />
      ) : (
        <>
          <div className="card overflow-x-auto">
            <table className="min-w-full divide-y divide-stone-200 text-sm">
              <thead className="bg-sand-100 text-left text-xs uppercase tracking-wide text-stone-500">
                <tr>
                  <th className="px-3 py-2">Product</th>
                  <th className="px-3 py-2">Category</th>
                  <th className="px-3 py-2">Status</th>
                  <th className="px-3 py-2">Price</th>
                  <th className="px-3 py-2 text-right">Stock</th>
                  <th className="px-3 py-2 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-200">
                {result.items.map((product) => (
                  <tr key={product.id}>
                    <td className="px-3 py-2">
                      <div className="flex items-center gap-3">
                        <ProductImage
                          src={product.primary_image?.url}
                          alt={product.name}
                          className="h-12 w-10 flex-none rounded"
                        />
                        <div>
                          <Link
                            to={`/admin/products/${product.id}`}
                            className="font-medium text-brand-700 hover:underline"
                          >
                            {product.name}
                          </Link>
                          <p className="text-xs text-stone-500">{product.slug}</p>
                        </div>
                      </div>
                    </td>
                    <td className="px-3 py-2">{product.category?.name ?? '—'}</td>
                    <td className="px-3 py-2">
                      <StatusBadge status={product.status} />
                      {product.is_featured ? (
                        <span className="badge ml-1 bg-brand-100 text-brand-800">Featured</span>
                      ) : null}
                    </td>
                    <td className="px-3 py-2">
                      {product.price_min === product.price_max
                        ? formatNpr(product.price_min)
                        : `${formatNpr(product.price_min)} – ${formatNpr(product.price_max)}`}
                    </td>
                    <td
                      className={`px-3 py-2 text-right font-medium ${product.total_stock === 0 ? 'text-red-700' : ''}`}
                    >
                      {product.total_stock}
                    </td>
                    <td className="px-3 py-2 text-right">
                      <div className="flex justify-end gap-2">
                        <Link to={`/admin/products/${product.id}`} className="btn-secondary btn-sm">
                          Edit
                        </Link>
                        <button
                          type="button"
                          className="btn-danger btn-sm"
                          onClick={() => void handleDelete(product)}
                        >
                          Delete
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {result.totalPages > 1 ? (
            <nav
              className="flex items-center justify-center gap-3"
              aria-label="Admin product pages"
            >
              <button
                type="button"
                className="btn-secondary btn-sm"
                disabled={page <= 1}
                onClick={() => setPage(page - 1)}
              >
                Previous
              </button>
              <span className="text-sm text-stone-600">
                Page {result.page} of {result.totalPages} ({result.total} products)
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
