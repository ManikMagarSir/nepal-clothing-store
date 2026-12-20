import {
  MAX_CART_QUANTITY,
  type CartItem,
  type CartItemInput,
  type ProductImage,
  type ProductStatus,
} from '@store/shared';
import type { Store } from '../store';
import { iso, type PgContext } from './context';

interface CartRow {
  item_id: string;
  variant_id: string;
  quantity: number;
  sku: string;
  size: string;
  color: string;
  color_hex: string | null;
  price: string | number;
  stock: number;
  is_active: boolean;
  v_created_at: Date | string;
  v_updated_at: Date | string;
  product_id: string;
  product_name: string;
  product_slug: string;
  product_status: ProductStatus;
  image: Omit<ProductImage, 'url'> | null;
}

interface VariantProductRow {
  id: string;
  product_id: string;
  sku: string;
  size: string;
  color: string;
  color_hex: string | null;
  price: string | number;
  stock: number;
  is_active: boolean;
  product_name: string;
  product_slug: string;
  product_status: ProductStatus;
}

function domainError(prefix: string, message: string): Error {
  return new Error(`${prefix}: ${message}`);
}

export function postgresCartStore(
  ctx: PgContext,
): Pick<Store, 'getCart' | 'addCartItem' | 'updateCartItem' | 'removeCartItem'> {
  async function ensureCart(userId: string): Promise<string> {
    const row = await ctx.one<{ id: string }>(
      `insert into public.carts (user_id) values ($1)
       on conflict (user_id) do update set updated_at = now()
       returning id`,
      [userId],
    );
    return row!.id;
  }

  async function getCart(userId: string): Promise<CartItem[]> {
    const rows = await ctx.query<CartRow>(
      `select ci.id as item_id, ci.variant_id, ci.quantity,
              v.sku, v.size, v.color, v.color_hex, v.price, v.stock, v.is_active,
              v.created_at as v_created_at, v.updated_at as v_updated_at,
              p.id as product_id, p.name as product_name, p.slug as product_slug, p.status as product_status,
              (
                select jsonb_build_object(
                  'id', pi.id, 'product_id', pi.product_id, 'storage_path', pi.storage_path,
                  'alt_text', pi.alt_text, 'sort_order', pi.sort_order, 'created_at', pi.created_at
                )
                from public.product_images pi
                where pi.product_id = p.id
                order by pi.sort_order, pi.created_at, pi.id
                limit 1
              ) as image
       from public.cart_items ci
       join public.carts c on c.id = ci.cart_id
       join public.product_variants v on v.id = ci.variant_id
       join public.products p on p.id = v.product_id
       where c.user_id = $1
       order by ci.created_at, ci.id`,
      [userId],
    );
    return rows.map((row) => ({
      id: row.item_id,
      variant_id: row.variant_id,
      quantity: row.quantity,
      variant: {
        id: row.variant_id,
        product_id: row.product_id,
        sku: row.sku,
        size: row.size,
        color: row.color,
        color_hex: row.color_hex,
        price: Number(row.price),
        stock: row.stock,
        is_active: row.is_active,
        created_at: iso(row.v_created_at),
        updated_at: iso(row.v_updated_at),
        product: {
          id: row.product_id,
          name: row.product_name,
          slug: row.product_slug,
          status: row.product_status,
        },
      },
      image: row.image ? ctx.decorateMedia({ ...row.image, url: row.image.storage_path }) : null,
    }));
  }

  async function fetchVariant(variantId: string): Promise<VariantProductRow | null> {
    return ctx.one<VariantProductRow>(
      `select v.id, v.product_id, v.sku, v.size, v.color, v.color_hex, v.price, v.stock, v.is_active,
              p.name as product_name, p.slug as product_slug, p.status as product_status
       from public.product_variants v join public.products p on p.id = v.product_id
       where v.id = $1`,
      [variantId],
    );
  }

  return {
    getCart,

    async addCartItem(userId: string, input: CartItemInput): Promise<CartItem> {
      const cartId = await ensureCart(userId);
      const variant = await fetchVariant(input.variant_id);
      if (!variant || !variant.is_active || variant.product_status !== 'active') {
        throw domainError('OUT_OF_STOCK', 'This item is no longer available.');
      }
      const existing = await ctx.one<{ id: string; quantity: number }>(
        'select id, quantity from public.cart_items where cart_id = $1 and variant_id = $2',
        [cartId, input.variant_id],
      );
      const nextQuantity = (existing?.quantity ?? 0) + input.quantity;
      if (nextQuantity > MAX_CART_QUANTITY) {
        throw domainError('VALIDATION_ERROR', 'Maximum quantity per item is 99.');
      }
      if (nextQuantity > variant.stock) {
        throw domainError('OUT_OF_STOCK', 'Not enough stock for the requested quantity.');
      }
      await ctx.query(
        `insert into public.cart_items (cart_id, variant_id, quantity) values ($1, $2, $3)
         on conflict (cart_id, variant_id) do update set quantity = excluded.quantity`,
        [cartId, input.variant_id, nextQuantity],
      );
      const items = await getCart(userId);
      const found = items.find((item) => item.variant_id === input.variant_id);
      if (!found) throw domainError('INTERNAL_ERROR', 'Cart item could not be loaded.');
      return found;
    },

    async updateCartItem(
      userId: string,
      itemId: string,
      quantity: number,
    ): Promise<CartItem | null> {
      const item = await ctx.one<{ id: string; variant_id: string }>(
        `select ci.id, ci.variant_id from public.cart_items ci
         join public.carts c on c.id = ci.cart_id
         where ci.id = $1 and c.user_id = $2`,
        [itemId, userId],
      );
      if (!item) return null;
      const variant = await fetchVariant(item.variant_id);
      if (!variant || !variant.is_active || variant.product_status !== 'active') {
        throw domainError('OUT_OF_STOCK', 'This item is no longer available.');
      }
      if (quantity > variant.stock) {
        throw domainError('OUT_OF_STOCK', 'Not enough stock for the requested quantity.');
      }
      await ctx.query('update public.cart_items set quantity = $1 where id = $2', [
        quantity,
        itemId,
      ]);
      const items = await getCart(userId);
      return items.find((entry) => entry.id === itemId) ?? null;
    },

    async removeCartItem(userId: string, itemId: string): Promise<boolean> {
      const row = await ctx.one<{ id: string }>(
        `delete from public.cart_items ci using public.carts c
         where ci.id = $1 and ci.cart_id = c.id and c.user_id = $2
         returning ci.id`,
        [itemId, userId],
      );
      return Boolean(row);
    },
  };
}
