import { describe, expect, it } from 'vitest';
import {
  CART_STORAGE_KEY,
  addGuestLine,
  cartItemCount,
  cartSubtotal,
  loadGuestCart,
  removeGuestLine,
  saveGuestCart,
  updateGuestLine,
  type CartLine,
} from './cart';

function makeStorage(initial: Record<string, string> = {}) {
  const data = new Map(Object.entries(initial));
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => {
      data.set(key, value);
    },
  };
}

const tee: CartLine = {
  variant_id: 'v1',
  quantity: 1,
  productSlug: 'classic-tee',
  productName: 'Classic Tee',
  size: 'M',
  color: 'Black',
  sku: 'TEE-BLK-M',
  price: 1500,
  stock: 3,
  image_url: null,
};

describe('guest cart storage helpers', () => {
  it('round-trips valid lines and ignores corrupt storage', () => {
    const storage = makeStorage();
    saveGuestCart([tee], storage);
    expect(loadGuestCart(storage)).toEqual([tee]);
    expect(loadGuestCart(makeStorage({ [CART_STORAGE_KEY]: 'not json' }))).toEqual([]);
    expect(
      loadGuestCart(makeStorage({ [CART_STORAGE_KEY]: JSON.stringify([{ bad: true }]) })),
    ).toEqual([]);
  });

  it('merges quantities and clamps to stock and max quantity', () => {
    const added = addGuestLine([], { ...tee, quantity: 2 });
    expect(added[0]?.quantity).toBe(2);
    const merged = addGuestLine(added, { ...tee, quantity: 2 });
    expect(merged[0]?.quantity).toBe(3);
    const clamped = addGuestLine(merged, { ...tee, quantity: 5 });
    expect(clamped[0]?.quantity).toBe(3);
    const updated = updateGuestLine(merged, 'v1', 99);
    expect(updated[0]?.quantity).toBe(3);
    expect(updateGuestLine(merged, 'v1', 0)[0]?.quantity).toBe(1);
  });

  it('removes lines and computes paise-exact totals', () => {
    const lines = [tee, { ...tee, variant_id: 'v2', price: 199.99, quantity: 3 }];
    expect(removeGuestLine(lines, 'v1')).toHaveLength(1);
    expect(cartItemCount(lines)).toBe(4);
    expect(cartSubtotal(lines)).toBe(2099.97);
  });
});
