import { createContext, useContext } from 'react';
import type { ProductDetail, ProductVariant } from '@store/shared';
import type { CartLine } from '../lib/cart';

export interface CartContextValue {
  lines: CartLine[];
  loading: boolean;
  count: number;
  subtotal: number;
  notice: string | null;
  clearNotice(): void;
  addItem(product: ProductDetail, variant: ProductVariant, quantity: number): Promise<void>;
  setQuantity(variantId: string, quantity: number): Promise<void>;
  removeItem(variantId: string): Promise<void>;
  refresh(): Promise<void>;
  clearAfterCheckout(): Promise<void>;
}

export const CartContext = createContext<CartContextValue | null>(null);

export function useCart(): CartContextValue {
  const context = useContext(CartContext);
  if (!context) throw new Error('useCart must be used within CartProvider');
  return context;
}
