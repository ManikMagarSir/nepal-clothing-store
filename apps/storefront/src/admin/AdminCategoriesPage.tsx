import { useCallback, useEffect, useState, type FormEvent } from 'react';
import type { Category } from '@store/shared';
import { apiRequest, errorDetails, getErrorMessage } from '../lib/api';
import { useAuth } from '../contexts/auth-context';
import { Alert, EmptyState, FieldError, LoadingBlock } from '../components/ui';

function slugify(value: string): string {
  return value
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80);
}

export function AdminCategoriesPage() {
  const { token } = useAuth();
  const [categories, setCategories] = useState<Category[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string[]>>({});
  const [saving, setSaving] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);

  const [name, setName] = useState('');
  const [slug, setSlug] = useState('');
  const [slugEdited, setSlugEdited] = useState(false);
  const [description, setDescription] = useState('');
  const [parentId, setParentId] = useState('');
  const [sortOrder, setSortOrder] = useState('0');
  const [isActive, setIsActive] = useState(true);
  const [imageUrl, setImageUrl] = useState('');

  const load = useCallback(async () => {
    if (!token) return;
    setLoading(true);
    setError(null);
    try {
      const data = await apiRequest<{ items: Category[] }>('/api/admin/categories', { token });
      setCategories(data.items);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    void load();
  }, [load]);

  function resetForm() {
    setEditingId(null);
    setName('');
    setSlug('');
    setSlugEdited(false);
    setDescription('');
    setParentId('');
    setSortOrder('0');
    setIsActive(true);
    setImageUrl('');
    setFieldErrors({});
    setFormError(null);
  }

  function startEdit(category: Category) {
    setEditingId(category.id);
    setName(category.name);
    setSlug(category.slug);
    setSlugEdited(true);
    setDescription(category.description);
    setParentId(category.parent_id ?? '');
    setSortOrder(String(category.sort_order));
    setIsActive(category.is_active);
    setImageUrl(category.image_url ?? '');
    setFieldErrors({});
    setFormError(null);
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (!token) return;
    setSaving(true);
    setFormError(null);
    setFieldErrors({});
    const payload = {
      name: name.trim(),
      slug: slug.trim(),
      description: description.trim(),
      parent_id: parentId || null,
      sort_order: Number(sortOrder) || 0,
      is_active: isActive,
      image_url: imageUrl.trim() || null,
    };
    try {
      if (editingId) {
        await apiRequest(`/api/admin/categories/${editingId}`, {
          method: 'PATCH',
          token,
          body: payload,
        });
      } else {
        await apiRequest('/api/admin/categories', { method: 'POST', token, body: payload });
      }
      resetForm();
      await load();
    } catch (err) {
      setFormError(getErrorMessage(err));
      setFieldErrors(errorDetails(err));
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete(category: Category) {
    if (!token) return;
    if (
      !window.confirm(
        `Delete category “${category.name}”? Products in it will be left without a category.`,
      )
    )
      return;
    try {
      await apiRequest(`/api/admin/categories/${category.id}`, { method: 'DELETE', token });
      if (editingId === category.id) resetForm();
      await load();
    } catch (err) {
      setError(getErrorMessage(err));
    }
  }

  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
      <div className="space-y-4">
        <h2 className="text-xl font-bold text-stone-900">Categories</h2>
        {error ? <Alert variant="error">{error}</Alert> : null}
        {loading ? (
          <LoadingBlock label="Loading categories…" />
        ) : categories.length === 0 ? (
          <EmptyState
            title="No categories yet"
            description="Create a category to organise your products."
          />
        ) : (
          <div className="card overflow-x-auto">
            <table className="min-w-full divide-y divide-stone-200 text-sm">
              <thead className="bg-sand-100 text-left text-xs uppercase tracking-wide text-stone-500">
                <tr>
                  <th className="px-3 py-2">Name</th>
                  <th className="px-3 py-2">Slug</th>
                  <th className="px-3 py-2">Parent</th>
                  <th className="px-3 py-2 text-right">Order</th>
                  <th className="px-3 py-2 text-right">Products</th>
                  <th className="px-3 py-2">Status</th>
                  <th className="px-3 py-2 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-200">
                {categories.map((category) => (
                  <tr key={category.id}>
                    <td className="px-3 py-2 font-medium text-stone-900">{category.name}</td>
                    <td className="px-3 py-2 text-xs text-stone-600">{category.slug}</td>
                    <td className="px-3 py-2 text-stone-600">
                      {categories.find((entry) => entry.id === category.parent_id)?.name ?? '—'}
                    </td>
                    <td className="px-3 py-2 text-right">{category.sort_order}</td>
                    <td className="px-3 py-2 text-right">{category.product_count ?? 0}</td>
                    <td className="px-3 py-2">
                      <span
                        className={`badge ${category.is_active ? 'bg-emerald-100 text-emerald-800' : 'bg-stone-200 text-stone-700'}`}
                      >
                        {category.is_active ? 'Active' : 'Hidden'}
                      </span>
                    </td>
                    <td className="px-3 py-2 text-right">
                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          className="btn-secondary btn-sm"
                          onClick={() => startEdit(category)}
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          className="btn-danger btn-sm"
                          onClick={() => void handleDelete(category)}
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
        )}
      </div>

      <form onSubmit={handleSubmit} className="card h-fit space-y-4 p-5">
        <h3 className="text-base font-semibold text-stone-900">
          {editingId ? 'Edit category' : 'New category'}
        </h3>
        {formError ? <Alert variant="error">{formError}</Alert> : null}
        <div>
          <label htmlFor="cat-name" className="label">
            Name
          </label>
          <input
            id="cat-name"
            className="input"
            required
            value={name}
            onChange={(event) => {
              setName(event.target.value);
              if (!slugEdited) setSlug(slugify(event.target.value));
            }}
          />
          <FieldError messages={fieldErrors.name} />
        </div>
        <div>
          <label htmlFor="cat-slug" className="label">
            Slug
          </label>
          <input
            id="cat-slug"
            className="input"
            required
            value={slug}
            onChange={(event) => {
              setSlug(event.target.value);
              setSlugEdited(true);
            }}
          />
          <FieldError messages={fieldErrors.slug} />
        </div>
        <div>
          <label htmlFor="cat-description" className="label">
            Description
          </label>
          <textarea
            id="cat-description"
            className="input min-h-20"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
          />
          <FieldError messages={fieldErrors.description} />
        </div>
        <div>
          <label htmlFor="cat-parent" className="label">
            Parent category
          </label>
          <select
            id="cat-parent"
            className="input"
            value={parentId}
            onChange={(e) => setParentId(e.target.value)}
          >
            <option value="">None (top level)</option>
            {categories
              .filter((category) => category.id !== editingId)
              .map((category) => (
                <option key={category.id} value={category.id}>
                  {category.name}
                </option>
              ))}
          </select>
          <FieldError messages={fieldErrors.parent_id} />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label htmlFor="cat-sort" className="label">
              Sort order
            </label>
            <input
              id="cat-sort"
              type="number"
              min="0"
              className="input"
              value={sortOrder}
              onChange={(e) => setSortOrder(e.target.value)}
            />
            <FieldError messages={fieldErrors.sort_order} />
          </div>
          <div>
            <label htmlFor="cat-image" className="label">
              Image URL (optional)
            </label>
            <input
              id="cat-image"
              className="input"
              value={imageUrl}
              onChange={(e) => setImageUrl(e.target.value)}
            />
            <FieldError messages={fieldErrors.image_url} />
          </div>
        </div>
        <label className="flex items-center gap-2 text-sm text-stone-700">
          <input
            type="checkbox"
            checked={isActive}
            onChange={(e) => setIsActive(e.target.checked)}
          />
          Visible on storefront
        </label>
        <div className="flex flex-wrap gap-2">
          <button type="submit" className="btn-primary" disabled={saving}>
            {saving ? 'Saving…' : editingId ? 'Save changes' : 'Create category'}
          </button>
          {editingId ? (
            <button type="button" className="btn-secondary" onClick={resetForm}>
              Cancel
            </button>
          ) : null}
        </div>
      </form>
    </div>
  );
}
