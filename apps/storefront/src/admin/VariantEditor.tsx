import { useState } from 'react';
import type { ProductVariant } from '@store/shared';
import { apiRequest, getErrorMessage } from '../lib/api';

export function VariantEditor({
  variant,
  token,
  onSaved,
  onDeleted,
}: {
  variant: ProductVariant;
  token: string;
  onSaved(variant: ProductVariant): void;
  onDeleted(id: string): void;
}) {
  const [sku, setSku] = useState(variant.sku);
  const [size, setSize] = useState(variant.size);
  const [color, setColor] = useState(variant.color);
  const [colorHex, setColorHex] = useState(variant.color_hex ?? '');
  const [price, setPrice] = useState(String(variant.price));
  const [stock, setStock] = useState(String(variant.stock));
  const [isActive, setIsActive] = useState(variant.is_active);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  async function save() {
    setSaving(true);
    setError(null);
    setSaved(false);
    try {
      const data = await apiRequest<{ variant: ProductVariant }>(
        `/api/admin/variants/${variant.id}`,
        {
          method: 'PATCH',
          token,
          body: {
            sku: sku.trim(),
            size: size.trim(),
            color: color.trim(),
            color_hex: colorHex.trim() || null,
            price: Number(price),
            stock: Number(stock),
            is_active: isActive,
          },
        },
      );
      onSaved(data.variant);
      setSaved(true);
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setSaving(false);
    }
  }

  async function remove() {
    if (!window.confirm(`Delete variant ${variant.sku}? Past order snapshots are preserved.`))
      return;
    setSaving(true);
    setError(null);
    try {
      await apiRequest(`/api/admin/variants/${variant.id}`, { method: 'DELETE', token });
      onDeleted(variant.id);
    } catch (err) {
      setError(getErrorMessage(err));
      setSaving(false);
    }
  }

  return (
    <tr>
      <td className="px-2 py-2">
        <input
          aria-label="SKU"
          className="input min-w-28 py-1.5"
          value={sku}
          onChange={(e) => setSku(e.target.value)}
        />
      </td>
      <td className="px-2 py-2">
        <input
          aria-label="Size"
          className="input w-20 py-1.5"
          value={size}
          onChange={(e) => setSize(e.target.value)}
        />
      </td>
      <td className="px-2 py-2">
        <div className="flex items-center gap-1">
          <input
            aria-label="Colour"
            className="input w-24 py-1.5"
            value={color}
            onChange={(e) => setColor(e.target.value)}
          />
          <input
            aria-label="Colour hex"
            className="input w-24 py-1.5"
            placeholder="#000000"
            value={colorHex}
            onChange={(e) => setColorHex(e.target.value)}
          />
        </div>
      </td>
      <td className="px-2 py-2">
        <input
          aria-label="Price (NPR)"
          className="input w-24 py-1.5"
          type="number"
          min="0"
          step="0.01"
          value={price}
          onChange={(e) => setPrice(e.target.value)}
        />
      </td>
      <td className="px-2 py-2">
        <input
          aria-label="Stock"
          className="input w-20 py-1.5"
          type="number"
          min="0"
          step="1"
          value={stock}
          onChange={(e) => setStock(e.target.value)}
        />
      </td>
      <td className="px-2 py-2 text-center">
        <input
          aria-label="Active"
          type="checkbox"
          checked={isActive}
          onChange={(e) => setIsActive(e.target.checked)}
        />
      </td>
      <td className="px-2 py-2">
        <div className="flex flex-col items-end gap-1">
          <div className="flex gap-1.5">
            <button
              type="button"
              className="btn-primary btn-sm"
              onClick={() => void save()}
              disabled={saving}
            >
              {saving ? 'Saving…' : 'Save'}
            </button>
            <button
              type="button"
              className="btn-danger btn-sm"
              onClick={() => void remove()}
              disabled={saving}
            >
              Delete
            </button>
          </div>
          {saved ? <span className="text-xs text-emerald-700">Saved</span> : null}
          {error ? <span className="max-w-48 text-right text-xs text-red-700">{error}</span> : null}
        </div>
      </td>
    </tr>
  );
}
