import type {
  CategoryRef,
  ProductDetail,
  ProductImage,
  ProductSummary,
  ProductVariant,
} from '@store/shared';
import type { MemoryProduct, MemoryState } from './memory-state';

export function memError(prefix: string, message: string): Error {
  return new Error(`${prefix}: ${message}`);
}

export function clone<T>(value: T): T {
  return structuredClone(value);
}

export function nowIso(state: MemoryState): string {
  return state.now();
}

export function sortedImages(state: MemoryState, productId: string): ProductImage[] {
  return state.images
    .filter((image) => image.product_id === productId)
    .sort(
      (a, b) =>
        a.sort_order - b.sort_order ||
        a.created_at.localeCompare(b.created_at) ||
        a.id.localeCompare(b.id),
    );
}

export function primaryImage(state: MemoryState, productId: string): ProductImage | null {
  return sortedImages(state, productId)[0] ?? null;
}

export function productVariants(state: MemoryState, productId: string): ProductVariant[] {
  return state.variants.filter((variant) => variant.product_id === productId);
}

export function categoryRef(state: MemoryState, categoryId: string | null): CategoryRef | null {
  if (!categoryId) return null;
  const category = state.categories.find((entry) => entry.id === categoryId);
  return category ? { id: category.id, name: category.name, slug: category.slug } : null;
}

export function buildSummary(state: MemoryState, product: MemoryProduct): ProductSummary {
  const active = productVariants(state, product.id).filter((variant) => variant.is_active);
  const prices = active.map((variant) => variant.price);
  const totalStock = active.reduce((sum, variant) => sum + variant.stock, 0);
  return {
    id: product.id,
    name: product.name,
    slug: product.slug,
    description: product.description,
    category_id: product.category_id,
    category: categoryRef(state, product.category_id),
    status: product.status,
    is_featured: product.is_featured,
    price_min: prices.length ? Math.min(...prices) : 0,
    price_max: prices.length ? Math.max(...prices) : 0,
    total_stock: totalStock,
    in_stock: totalStock > 0,
    primary_image: primaryImage(state, product.id),
    created_at: product.created_at,
    updated_at: product.updated_at,
  };
}

export function buildDetail(
  state: MemoryState,
  product: MemoryProduct,
  publicOnly: boolean,
): ProductDetail {
  const summary = buildSummary(state, product);
  return {
    ...summary,
    images: sortedImages(state, product.id),
    variants: productVariants(state, product.id)
      .filter((variant) => !publicOnly || variant.is_active)
      .sort(
        (a, b) =>
          a.size.localeCompare(b.size) ||
          a.color.localeCompare(b.color) ||
          a.id.localeCompare(b.id),
      ),
  };
}

export function kathmanduDateString(date: Date): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kathmandu',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date);
  const get = (type: string) => parts.find((part) => part.type === type)?.value ?? '';
  return `${get('year')}${get('month')}${get('day')}`;
}
