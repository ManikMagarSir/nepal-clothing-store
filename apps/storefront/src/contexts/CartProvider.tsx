import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { CartItem, ProductDetail, ProductVariant } from '@store/shared';
import { apiRequest, getErrorMessage } from '../lib/api';
import {
  addGuestLine,
  cartItemCount,
  cartSubtotal,
  loadGuestCart,
  removeGuestLine,
  saveGuestCart,
  updateGuestLine,
  type CartLine,
} from '../lib/cart';
import { useAuth } from './auth-context';
import { CartContext, type CartContextValue } from './cart-context';

function mapServerItems(items: CartItem[]): CartLine[] {
  return items.map((item) => ({
    serverItemId: item.id,
    variant_id: item.variant_id,
    quantity: item.quantity,
    productSlug: item.variant.product.slug,
    productName: item.variant.product.name,
    size: item.variant.size,
    color: item.variant.color,
    sku: item.variant.sku,
    price: item.variant.price,
    stock: item.variant.stock,
    image_url: item.image?.url ?? null,
  }));
}

function lineFromProduct(
  product: ProductDetail,
  variant: ProductVariant,
  quantity: number,
): CartLine {
  return {
    variant_id: variant.id,
    quantity,
    productSlug: product.slug,
    productName: product.name,
    size: variant.size,
    color: variant.color,
    sku: variant.sku,
    price: variant.price,
    stock: variant.stock,
    image_url: product.primary_image?.url ?? null,
  };
}

export function CartProvider({ children }: { children: ReactNode }) {
  const { token } = useAuth();
  const [lines, setLines] = useState<CartLine[]>([]);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState<string | null>(null);
  const mergedForToken = useRef<string | null>(null);

  const fetchServerCart = useCallback(async (accessToken: string): Promise<CartLine[]> => {
    const data = await apiRequest<{ items: CartItem[] }>('/api/cart', { token: accessToken });
    return mapServerItems(data.items);
  }, []);

  useEffect(() => {
    let active = true;
    async function init() {
      setLoading(true);
      try {
        if (token) {
          const guest = loadGuestCart();
          // Guard against duplicate merges when React StrictMode re-runs effects in development.
          if (guest.length > 0 && mergedForToken.current !== token) {
            mergedForToken.current = token;
            for (const line of guest) {
              try {
                await apiRequest('/api/cart/items', {
                  method: 'POST',
                  token,
                  body: { variant_id: line.variant_id, quantity: line.quantity },
                });
              } catch {
                // Skip items that became unavailable while the customer was signed out.
              }
            }
            saveGuestCart([]);
          }
          const serverLines = await fetchServerCart(token);
          if (active) setLines(serverLines);
        } else {
          mergedForToken.current = null;
          const guest = loadGuestCart();
          if (active) setLines(guest);
        }
      } catch (error) {
        if (active) {
          setNotice(getErrorMessage(error));
          if (!token) setLines(loadGuestCart());
        }
      } finally {
        if (active) setLoading(false);
      }
    }
    void init();
    return () => {
      active = false;
    };
  }, [token, fetchServerCart]);

  const refresh = useCallback(async () => {
    if (token) {
      try {
        setLines(await fetchServerCart(token));
      } catch (error) {
        setNotice(getErrorMessage(error));
      }
      return;
    }
    const guest = loadGuestCart();
    if (guest.length === 0) {
      setLines([]);
      return;
    }
    const slugs = Array.from(new Set(guest.map((line) => line.productSlug)));
    const products = new Map<string, ProductDetail>();
    await Promise.all(
      slugs.map(async (slug) => {
        try {
          const data = await apiRequest<{ product: ProductDetail }>(
            `/api/products/${encodeURIComponent(slug)}`,
          );
          products.set(slug, data.product);
        } catch {
          // Missing/inactive product: line will be dropped below.
        }
      }),
    );
    let removed = false;
    const next: CartLine[] = [];
    for (const line of guest) {
      const product = products.get(line.productSlug);
      const variant = product?.variants.find((entry) => entry.id === line.variant_id);
      if (!product || !variant || !variant.is_active || variant.stock <= 0) {
        removed = true;
        continue;
      }
      next.push({
        ...line,
        productName: product.name,
        price: variant.price,
        stock: variant.stock,
        size: variant.size,
        color: variant.color,
        sku: variant.sku,
        image_url: product.primary_image?.url ?? line.image_url,
        quantity: Math.min(line.quantity, variant.stock),
      });
    }
    saveGuestCart(next);
    setLines(next);
    if (removed) setNotice('Some items were removed because they are no longer available.');
  }, [token, fetchServerCart]);

  const addItem = useCallback(
    async (product: ProductDetail, variant: ProductVariant, quantity: number) => {
      setNotice(null);
      if (token) {
        await apiRequest('/api/cart/items', {
          method: 'POST',
          token,
          body: { variant_id: variant.id, quantity },
        });
        setLines(await fetchServerCart(token));
        return;
      }
      setLines((previous) => {
        const next = addGuestLine(previous, lineFromProduct(product, variant, quantity));
        saveGuestCart(next);
        return next;
      });
    },
    [token, fetchServerCart],
  );

  const setQuantity = useCallback(
    async (variantId: string, quantity: number) => {
      setNotice(null);
      if (token) {
        const existing = lines.find((line) => line.variant_id === variantId);
        if (!existing?.serverItemId) return;
        await apiRequest(`/api/cart/items/${existing.serverItemId}`, {
          method: 'PATCH',
          token,
          body: { quantity },
        });
        setLines(await fetchServerCart(token));
        return;
      }
      setLines((previous) => {
        const next = updateGuestLine(previous, variantId, quantity);
        saveGuestCart(next);
        return next;
      });
    },
    [token, lines, fetchServerCart],
  );

  const removeItem = useCallback(
    async (variantId: string) => {
      setNotice(null);
      if (token) {
        const existing = lines.find((line) => line.variant_id === variantId);
        if (!existing?.serverItemId) return;
        await apiRequest(`/api/cart/items/${existing.serverItemId}`, { method: 'DELETE', token });
        setLines(await fetchServerCart(token));
        return;
      }
      setLines((previous) => {
        const next = removeGuestLine(previous, variantId);
        saveGuestCart(next);
        return next;
      });
    },
    [token, lines, fetchServerCart],
  );

  const clearAfterCheckout = useCallback(async () => {
    if (token) {
      try {
        setLines(await fetchServerCart(token));
      } catch {
        setLines([]);
      }
      return;
    }
    saveGuestCart([]);
    setLines([]);
  }, [token, fetchServerCart]);

  const value = useMemo<CartContextValue>(
    () => ({
      lines,
      loading,
      count: cartItemCount(lines),
      subtotal: cartSubtotal(lines),
      notice,
      clearNotice: () => setNotice(null),
      addItem,
      setQuantity,
      removeItem,
      refresh,
      clearAfterCheckout,
    }),
    [lines, loading, notice, addItem, setQuantity, removeItem, refresh, clearAfterCheckout],
  );

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}
