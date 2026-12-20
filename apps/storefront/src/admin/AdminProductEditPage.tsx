import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { Link, useParams } from 'react-router-dom';
import {
  PRODUCT_STATUSES,
  formatNpr,
  type Category,
  type ProductDetail,
  type ProductStatus,
  type ProductVariant,
} from '@store/shared';
import { apiRequest, errorDetails, getErrorMessage } from '../lib/api';
import { useAuth } from '../contexts/auth-context';
import { Alert, EmptyState, FieldError, LoadingBlock, ProductImage } from '../components/ui';
import { VariantEditor } from './VariantEditor';

export function AdminProductEditPage() {
  const { id = '' } = useParams();
  const { token } = useAuth();
  const [product, setProduct] = useState<ProductDetail | null>(null);
  const [categories, setCategories] = useState<Category[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [name, setName] = useState('');
  const [slug, setSlug] = useState('');
  const [description, setDescription] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [status, setStatus] = useState<ProductStatus>('draft');
  const [isFeatured, setIsFeatured] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({});

  const [imageFile, setImageFile] = useState<File | null>(null);
  const [imageAlt, setImageAlt] = useState('');
  const [imageSort, setImageSort] = useState('0');
  const [imageUploading, setImageUploading] = useState(false);
  const [imageError, setImageError] = useState<string | null>(null);
  const [imageInputKey, setImageInputKey] = useState(0);

  const [newSku, setNewSku] = useState('');
  const [newSize, setNewSize] = useState('');
  const [newColor, setNewColor] = useState('');
  const [newColorHex, setNewColorHex] = useState('');
  const [newPrice, setNewPrice] = useState('');
  const [newStock, setNewStock] = useState('0');
  const [variantSaving, setVariantSaving] = useState(false);
  const [variantError, setVariantError] = useState<string | null>(null);
  const [variantFieldErrors, setVariantFieldErrors] = useState<Record<string, string[]>>({});

  const loadProduct = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    setError(null);
    try {
      const data = await apiRequest<{ product: ProductDetail }>(
        `/api/admin/products/${encodeURIComponent(id)}`,
        { token },
      );
      const loaded = data.product;
      setProduct(loaded);
      setName(loaded.name);
      setSlug(loaded.slug);
      setDescription(loaded.description);
      setCategoryId(loaded.category_id ?? '');
      setStatus(loaded.status);
      setIsFeatured(loaded.is_featured);
    } catch (err) {
      setError(getErrorMessage(err));
      setProduct(null);
    } finally {
      setLoading(false);
    }
  }, [token, id]);

  useEffect(() => {
    void loadProduct();
  }, [loadProduct]);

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

  async function handleSaveProduct(event: FormEvent) {
    event.preventDefault();
    if (!token || !product) return;
    setSaving(true);
    setSaveError(null);
    setSaveMessage(null);
    setFieldErrors({});
    try {
      const data = await apiRequest<{ product: ProductDetail }>(
        `/api/admin/products/${product.id}`,
        {
          method: 'PATCH',
          token,
          body: {
            name: name.trim(),
            slug: slug.trim(),
            description: description.trim(),
            category_id: categoryId || null,
            status,
            is_featured: isFeatured,
          },
        },
      );
      setProduct(data.product);
      setSaveMessage('Product details saved.');
    } catch (err) {
      setSaveError(getErrorMessage(err));
      setFieldErrors(errorDetails(err));
    } finally {
      setSaving(false);
    }
  }

  async function handleUploadImage(event: FormEvent) {
    event.preventDefault();
    if (!token || !product) return;
    if (!imageFile) {
      setImageError('Choose an image file first.');
      return;
    }
    setImageUploading(true);
    setImageError(null);
    try {
      const formData = new FormData();
      formData.append('file', imageFile);
      formData.append('alt_text', imageAlt.trim());
      formData.append('sort_order', imageSort || '0');
      const data = await apiRequest<{ image: ProductDetail['images'][number] }>(
        `/api/admin/products/${product.id}/images`,
        { method: 'POST', token, formData },
      );
      setProduct((previous) =>
        previous
          ? {
              ...previous,
              images: [...previous.images, data.image],
              primary_image: previous.primary_image ?? data.image,
            }
          : previous,
      );
      setImageFile(null);
      setImageAlt('');
      setImageSort('0');
      setImageInputKey((key) => key + 1);
    } catch (err) {
      setImageError(getErrorMessage(err));
    } finally {
      setImageUploading(false);
    }
  }

  async function handleDeleteImage(imageId: string) {
    if (!token || !product) return;
    if (!window.confirm('Remove this image from the product?')) return;
    setImageError(null);
    try {
      await apiRequest(`/api/admin/products/${product.id}/images/${imageId}`, {
        method: 'DELETE',
        token,
      });
      setProduct((previous) => {
        if (!previous) return previous;
        const images = previous.images.filter((image) => image.id !== imageId);
        return { ...previous, images, primary_image: images[0] ?? null };
      });
    } catch (err) {
      setImageError(getErrorMessage(err));
    }
  }

  async function handleCreateVariant(event: FormEvent) {
    event.preventDefault();
    if (!token || !product) return;
    setVariantSaving(true);
    setVariantError(null);
    setVariantFieldErrors({});
    try {
      const data = await apiRequest<{ variant: ProductVariant }>(
        `/api/admin/products/${product.id}/variants`,
        {
          method: 'POST',
          token,
          body: {
            sku: newSku.trim(),
            size: newSize.trim(),
            color: newColor.trim(),
            color_hex: newColorHex.trim() || null,
            price: Number(newPrice),
            stock: Number(newStock),
            is_active: true,
          },
        },
      );
      setProduct((previous) =>
        previous ? { ...previous, variants: [...previous.variants, data.variant] } : previous,
      );
      setNewSku('');
      setNewSize('');
      setNewColor('');
      setNewColorHex('');
      setNewPrice('');
      setNewStock('0');
    } catch (err) {
      setVariantError(getErrorMessage(err));
      setVariantFieldErrors(errorDetails(err));
    } finally {
      setVariantSaving(false);
    }
  }

  if (loading) return <LoadingBlock label="Loading product…" />;
  if (error || !product) {
    return (
      <EmptyState
        title="Product not available"
        description={error ?? 'This product could not be loaded.'}
      >
        <Link to="/admin/products" className="btn-primary">
          Back to products
        </Link>
      </EmptyState>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <Link to="/admin/products" className="link text-sm">
            ← All products
          </Link>
          <h2 className="mt-1 text-xl font-bold text-stone-900">{product.name}</h2>
        </div>
        <Link to={`/products/${product.slug}`} className="btn-secondary btn-sm">
          View on storefront
        </Link>
      </div>

      <form onSubmit={handleSaveProduct} className="card space-y-4 p-5">
        <h3 className="text-base font-semibold text-stone-900">Product details</h3>
        {saveError ? <Alert variant="error">{saveError}</Alert> : null}
        {saveMessage ? <Alert variant="success">{saveMessage}</Alert> : null}
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="edit-name" className="label">
              Name
            </label>
            <input
              id="edit-name"
              className="input"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
            />
            <FieldError messages={fieldErrors.name} />
          </div>
          <div>
            <label htmlFor="edit-slug" className="label">
              Slug
            </label>
            <input
              id="edit-slug"
              className="input"
              value={slug}
              onChange={(e) => setSlug(e.target.value)}
              required
            />
            <FieldError messages={fieldErrors.slug} />
          </div>
          <div className="sm:col-span-2">
            <label htmlFor="edit-description" className="label">
              Description
            </label>
            <textarea
              id="edit-description"
              className="input min-h-28"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
            />
            <FieldError messages={fieldErrors.description} />
          </div>
          <div>
            <label htmlFor="edit-category" className="label">
              Category
            </label>
            <select
              id="edit-category"
              className="input"
              value={categoryId}
              onChange={(e) => setCategoryId(e.target.value)}
            >
              <option value="">No category</option>
              {categories.map((category) => (
                <option key={category.id} value={category.id}>
                  {category.name}
                </option>
              ))}
            </select>
            <FieldError messages={fieldErrors.category_id} />
          </div>
          <div>
            <label htmlFor="edit-status" className="label">
              Status
            </label>
            <select
              id="edit-status"
              className="input"
              value={status}
              onChange={(e) => setStatus(e.target.value as ProductStatus)}
            >
              {PRODUCT_STATUSES.map((option) => (
                <option key={option} value={option}>
                  {option}
                </option>
              ))}
            </select>
            <FieldError messages={fieldErrors.status} />
          </div>
          <label className="flex items-center gap-2 text-sm text-stone-700">
            <input
              type="checkbox"
              checked={isFeatured}
              onChange={(e) => setIsFeatured(e.target.checked)}
            />
            Feature on homepage
          </label>
        </div>
        <button type="submit" className="btn-primary" disabled={saving}>
          {saving ? 'Saving…' : 'Save product'}
        </button>
      </form>

      <section className="card space-y-4 p-5">
        <h3 className="text-base font-semibold text-stone-900">Images</h3>
        {imageError ? <Alert variant="error">{imageError}</Alert> : null}
        {product.images.length === 0 ? (
          <p className="text-sm text-stone-600">
            No images uploaded yet. The storefront shows a placeholder until an image is added.
          </p>
        ) : (
          <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {product.images.map((image) => (
              <li key={image.id} className="rounded-lg border border-stone-200 p-3">
                <ProductImage
                  src={image.url}
                  alt={image.alt_text || product.name}
                  className="aspect-square w-full rounded-lg"
                />
                <p className="mt-2 text-sm font-medium text-stone-800">
                  {image.alt_text || 'No alt text'}
                </p>
                <p className="text-xs text-stone-500">Sort order: {image.sort_order}</p>
                <button
                  type="button"
                  className="btn-danger btn-sm mt-2"
                  onClick={() => void handleDeleteImage(image.id)}
                >
                  Remove image
                </button>
              </li>
            ))}
          </ul>
        )}
        <form
          onSubmit={handleUploadImage}
          className="grid gap-3 rounded-lg bg-sand-50 p-4 sm:grid-cols-[1fr_1fr_120px_auto] sm:items-end"
        >
          <div>
            <label htmlFor="image-file" className="label">
              Image file (JPEG, PNG, WebP, max 5 MB)
            </label>
            <input
              key={imageInputKey}
              id="image-file"
              type="file"
              accept="image/jpeg,image/png,image/webp"
              className="input"
              onChange={(e) => setImageFile(e.target.files?.[0] ?? null)}
            />
          </div>
          <div>
            <label htmlFor="image-alt" className="label">
              Alt text
            </label>
            <input
              id="image-alt"
              className="input"
              value={imageAlt}
              onChange={(e) => setImageAlt(e.target.value)}
              maxLength={200}
            />
          </div>
          <div>
            <label htmlFor="image-sort" className="label">
              Sort order
            </label>
            <input
              id="image-sort"
              type="number"
              min="0"
              className="input"
              value={imageSort}
              onChange={(e) => setImageSort(e.target.value)}
            />
          </div>
          <button type="submit" className="btn-primary" disabled={imageUploading}>
            {imageUploading ? 'Uploading…' : 'Upload image'}
          </button>
        </form>
      </section>

      <section className="card space-y-4 p-5">
        <div>
          <h3 className="text-base font-semibold text-stone-900">Variants, SKU, price & stock</h3>
          <p className="mt-1 text-xs text-stone-500">
            Each variant owns its SKU, size, colour, price and stock. Saving stock changes here does
            not alter past orders.
          </p>
        </div>
        {product.variants.length === 0 ? (
          <p className="text-sm text-stone-600">
            No variants yet. Add at least one active variant so the product can be sold.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="min-w-full text-sm">
              <thead className="bg-sand-100 text-left text-xs uppercase tracking-wide text-stone-500">
                <tr>
                  <th className="px-2 py-2">SKU</th>
                  <th className="px-2 py-2">Size</th>
                  <th className="px-2 py-2">Colour / Hex</th>
                  <th className="px-2 py-2">Price (NPR)</th>
                  <th className="px-2 py-2">Stock</th>
                  <th className="px-2 py-2 text-center">Active</th>
                  <th className="px-2 py-2" />
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-200">
                {product.variants.map((variant) => (
                  <VariantEditor
                    key={`${variant.id}-${variant.updated_at}`}
                    variant={variant}
                    token={token ?? ''}
                    onSaved={(updated) =>
                      setProduct((previous) =>
                        previous
                          ? {
                              ...previous,
                              variants: previous.variants.map((entry) =>
                                entry.id === updated.id ? updated : entry,
                              ),
                            }
                          : previous,
                      )
                    }
                    onDeleted={(variantId) =>
                      setProduct((previous) =>
                        previous
                          ? {
                              ...previous,
                              variants: previous.variants.filter((entry) => entry.id !== variantId),
                            }
                          : previous,
                      )
                    }
                  />
                ))}
              </tbody>
            </table>
          </div>
        )}
        <form onSubmit={handleCreateVariant} className="rounded-lg bg-sand-50 p-4">
          <h4 className="text-sm font-semibold text-stone-900">Add variant</h4>
          {variantError ? (
            <div className="mt-3">
              <Alert variant="error">{variantError}</Alert>
            </div>
          ) : null}
          <div className="mt-3 grid gap-3 sm:grid-cols-3 lg:grid-cols-7">
            <div>
              <label htmlFor="new-sku" className="label">
                SKU
              </label>
              <input
                id="new-sku"
                className="input"
                required
                value={newSku}
                onChange={(e) => setNewSku(e.target.value)}
                placeholder="TEE-BLK-M"
              />
              <FieldError messages={variantFieldErrors.sku} />
            </div>
            <div>
              <label htmlFor="new-size" className="label">
                Size
              </label>
              <input
                id="new-size"
                className="input"
                required
                value={newSize}
                onChange={(e) => setNewSize(e.target.value)}
                placeholder="M"
              />
              <FieldError messages={variantFieldErrors.size} />
            </div>
            <div>
              <label htmlFor="new-color" className="label">
                Colour
              </label>
              <input
                id="new-color"
                className="input"
                required
                value={newColor}
                onChange={(e) => setNewColor(e.target.value)}
                placeholder="Black"
              />
              <FieldError messages={variantFieldErrors.color} />
            </div>
            <div>
              <label htmlFor="new-hex" className="label">
                Hex (optional)
              </label>
              <input
                id="new-hex"
                className="input"
                value={newColorHex}
                onChange={(e) => setNewColorHex(e.target.value)}
                placeholder="#111827"
              />
              <FieldError messages={variantFieldErrors.color_hex} />
            </div>
            <div>
              <label htmlFor="new-price" className="label">
                Price (NPR)
              </label>
              <input
                id="new-price"
                type="number"
                min="0"
                step="0.01"
                className="input"
                required
                value={newPrice}
                onChange={(e) => setNewPrice(e.target.value)}
              />
              <FieldError messages={variantFieldErrors.price} />
            </div>
            <div>
              <label htmlFor="new-stock" className="label">
                Stock
              </label>
              <input
                id="new-stock"
                type="number"
                min="0"
                step="1"
                className="input"
                required
                value={newStock}
                onChange={(e) => setNewStock(e.target.value)}
              />
              <FieldError messages={variantFieldErrors.stock} />
            </div>
            <div className="flex items-end">
              <button type="submit" className="btn-primary w-full" disabled={variantSaving}>
                {variantSaving ? 'Adding…' : 'Add variant'}
              </button>
            </div>
          </div>
        </form>
        {product.variants.length > 0 ? (
          <p className="text-xs text-stone-500">
            Price range: {formatNpr(product.price_min)} – {formatNpr(product.price_max)}. Active
            stock: {product.total_stock}.
          </p>
        ) : null}
      </section>
    </div>
  );
}
