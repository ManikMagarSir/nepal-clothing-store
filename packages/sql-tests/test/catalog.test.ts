import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { asService, createTestDb, SAMPLE, type TestDb } from './helpers';

let ctx: TestDb;
beforeAll(async () => {
  ctx = await createTestDb();
});
afterAll(async () => {
  await ctx.close();
});

interface ProductSummaryJson {
  id: string;
  name: string;
  price_min: number;
  price_max: number;
  total_stock: number;
  status: string;
  primary_image: unknown;
  category: { slug: string } | null;
}
interface ProductDetailJson extends ProductSummaryJson {
  variants: Array<{ sku: string; stock: number; is_active: boolean }>;
  images: unknown[];
}

async function rpc<T>(sql: string, params: unknown[] = []): Promise<T> {
  return asService(ctx.db, async () => {
    const res = await ctx.db.query<{ result: T }>(sql, params);
    return res.rows[0]!.result;
  });
}

describe('catalogue read models', () => {
  it('lists only active products with active variants and supports sorting/pagination', async () => {
    const list = await rpc<{
      items: ProductSummaryJson[];
      total: number;
      page: number;
      totalPages: number;
    }>('select public.list_storefront_products(null, null, $1, 1, 3, false) as result', [
      'price_asc',
    ]);
    expect(list.total).toBe(7);
    expect(list.totalPages).toBe(3);
    expect(list.items).toHaveLength(3);
    expect(list.items.map((p) => p.name)).toEqual([
      'Kids Dino Graphic Tee',
      'Dhaka Pattern Baseball Cap',
      'Classic Cotton Crew T-Shirt',
    ]);
    expect(list.items.every((p) => p.status === 'active')).toBe(true);

    const secondPage = await rpc<{ items: ProductSummaryJson[] }>(
      'select public.list_storefront_products(null, null, $1, 2, 3, false) as result',
      ['price_asc'],
    );
    expect(secondPage.items).toHaveLength(3);
    expect(secondPage.items[0]!.name).toBe('Everyday Cotton Top');

    const desc = await rpc<{ items: ProductSummaryJson[] }>(
      'select public.list_storefront_products(null, null, $1, 1, 2, false) as result',
      ['price_desc'],
    );
    expect(desc.items[0]!.name).toBe('Fleece Zip Hoodie');
  });

  it('filters by search, category (including child categories), and featured flag', async () => {
    const search = await rpc<{ items: ProductSummaryJson[]; total: number }>(
      "select public.list_storefront_products('kurta', null, 'newest', 1, 12, false) as result",
    );
    expect(search.total).toBe(1);
    expect(search.items[0]!.name).toBe('Handwoven Cotton Kurta');

    const men = await rpc<{ items: ProductSummaryJson[]; total: number }>(
      'select public.list_storefront_products(null, $1, $2, 1, 12, false) as result',
      ['men', 'name_asc'],
    );
    expect(men.total).toBe(3);
    expect(men.items.map((p) => p.name)).toEqual([
      'Classic Cotton Crew T-Shirt',
      'Fleece Zip Hoodie',
      'Oxford Cotton Shirt',
    ]);

    const featured = await rpc<{ items: ProductSummaryJson[]; total: number }>(
      'select public.list_storefront_products(null, null, $1, 1, 12, true) as result',
      ['newest'],
    );
    expect(featured.total).toBe(2);
    expect(
      featured.items.every(
        (p) => p.id === SAMPLE.productTshirt || p.name === 'Handwoven Cotton Kurta',
      ),
    ).toBe(true);
  });

  it('returns product detail with active variants and hides drafts from the storefront', async () => {
    const detail = await rpc<ProductDetailJson | null>(
      'select public.get_storefront_product($1) as result',
      ['classic-cotton-crew-tshirt'],
    );
    expect(detail).not.toBeNull();
    expect(detail!.variants).toHaveLength(4);
    expect(Number(detail!.price_min)).toBe(1200);
    expect(detail!.total_stock).toBe(92);

    const draft = await rpc<ProductDetailJson | null>(
      'select public.get_storefront_product($1) as result',
      ['wool-blend-muffler'],
    );
    expect(draft).toBeNull();

    const adminDraft = await rpc<ProductDetailJson | null>(
      'select public.get_admin_product($1) as result',
      [SAMPLE.productMufflerDraft],
    );
    expect(adminDraft?.status).toBe('draft');
    expect(adminDraft?.variants).toHaveLength(1);
  });

  it('lists categories with active product counts and admin lists include drafts', async () => {
    const categories = await rpc<Array<{ slug: string; product_count: number }>>(
      'select public.list_storefront_categories(false) as result',
    );
    expect(categories.find((c) => c.slug === 'men')?.product_count).toBe(2);
    expect(categories.find((c) => c.slug === 'mens-tshirts')?.product_count).toBe(1);

    const adminAll = await rpc<{ items: ProductSummaryJson[]; total: number }>(
      'select public.list_admin_products(null, null, null, 1, 20) as result',
    );
    expect(adminAll.total).toBe(8);
    const drafts = await rpc<{ items: ProductSummaryJson[]; total: number }>(
      "select public.list_admin_products(null, 'draft', null, 1, 20) as result",
    );
    expect(drafts.total).toBe(1);
    expect(drafts.items[0]?.id).toBe(SAMPLE.productMufflerDraft);
  });

  it('updates settings and dashboard metrics through service functions', async () => {
    const dashboard = await rpc<{
      active_products: number;
      total_orders: number;
      low_stock_variants: unknown[];
    }>('select public.get_admin_dashboard() as result');
    expect(dashboard.active_products).toBe(7);
    expect(dashboard.total_orders).toBe(0);
    expect(dashboard.low_stock_variants.length).toBeGreaterThan(0);

    await ctx.db.query(
      'update store_settings set online_payments_enabled = true, delivery_fee = 200 where id = 1',
    );
    const settings = await ctx.db.query<{ online_payments_enabled: boolean; delivery_fee: string }>(
      'select online_payments_enabled, delivery_fee from store_settings where id = 1',
    );
    expect(settings.rows[0]?.online_payments_enabled).toBe(true);
    expect(Number(settings.rows[0]?.delivery_fee)).toBe(200);
  });
});
