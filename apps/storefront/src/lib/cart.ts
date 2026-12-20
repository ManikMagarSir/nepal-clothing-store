import { MAX_CART_QUANTITY, fromPaisa, toPaisa } from '@store/shared';

export interface CartLine {
  variant_id: string;
  quantity: number;
  productSlug: string;
  productName: string;
  size: string;
  color: string;
  sku: string;
  price: number;
  stock: number;
  image_url: string | null;
  /** Present when the line comes from the signed-in customer's saved server cart. */
  serverItemId?: string;
}

export const CART_STORAGE_KEY = 'nepal-clothing-store-cart-v1';

type StorageLike = Pick<Storage, 'getItem' | 'setItem'>;

function isCartLine(value: unknown): value is CartLine {
  if (typeof value !== 'object' || value === null) return false;
  const line = value as Record<string, unknown>;
  return (
    typeof line.variant_id === 'string' &&
    typeof line.quantity === 'number' &&
    Number.isInteger(line.quantity) &&
    line.quantity >= 1 &&
    typeof line.productSlug === 'string' &&
    typeof line.productName === 'string' &&
    typeof line.size === 'string' &&
    typeof line.color === 'string' &&
    typeof line.sku === 'string' &&
    typeof line.price === 'number' &&
    typeof line.stock === 'number' &&
    (line.image_url === null || typeof line.image_url === 'string')
  );
}

function defaultStorage(): StorageLike | null {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
}

export function loadGuestCart(storage: StorageLike | null = defaultStorage()): CartLine[] {
  if (!storage) return [];
  try {
    const raw = storage.getItem(CART_STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(isCartLine).map((line) => ({
      ...line,
      quantity: Math.min(Math.max(1, line.quantity), MAX_CART_QUANTITY),
      serverItemId: undefined,
    }));
  } catch {
    return [];
  }
}

export function saveGuestCart(
  lines: CartLine[],
  storage: StorageLike | null = defaultStorage(),
): void {
  if (!storage) return;
  try {
    storage.setItem(
      CART_STORAGE_KEY,
      JSON.stringify(lines.map(({ serverItemId: _ignored, ...line }) => line)),
    );
  } catch {
    // Storage may be unavailable (private mode/quota); the in-memory cart still works.
  }
}

export function addGuestLine(lines: CartLine[], incoming: CartLine): CartLine[] {
  const maxQuantity = Math.min(MAX_CART_QUANTITY, Math.max(1, incoming.stock));
  const existing = lines.find((line) => line.variant_id === incoming.variant_id);
  if (existing) {
    return lines.map((line) =>
      line.variant_id === incoming.variant_id
        ? {
            ...incoming,
            quantity: Math.min(line.quantity + incoming.quantity, maxQuantity),
          }
        : line,
    );
  }
  return [...lines, { ...incoming, quantity: Math.min(incoming.quantity, maxQuantity) }];
}

export function updateGuestLine(
  lines: CartLine[],
  variantId: string,
  quantity: number,
): CartLine[] {
  return lines.map((line) => {
    if (line.variant_id !== variantId) return line;
    const maxQuantity = Math.min(MAX_CART_QUANTITY, Math.max(1, line.stock));
    return { ...line, quantity: Math.min(Math.max(1, Math.floor(quantity)), maxQuantity) };
  });
}

export function removeGuestLine(lines: CartLine[], variantId: string): CartLine[] {
  return lines.filter((line) => line.variant_id !== variantId);
}

export function cartSubtotal(lines: CartLine[]): number {
  return fromPaisa(lines.reduce((sum, line) => sum + toPaisa(line.price) * line.quantity, 0));
}

export function cartItemCount(lines: CartLine[]): number {
  return lines.reduce((sum, line) => sum + line.quantity, 0);
}
