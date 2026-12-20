import { describe, expect, it } from 'vitest';
import { api, createTestContext, IDS } from './support/test-app';

describe('public catalogue API', () => {
  it('serves health and public settings', async () => {
    const { app } = createTestContext();
    const health = await api(app, 'GET', '/api/health');
    expect(health.status).toBe(200);
    expect(health.body).toEqual({ status: 'ok' });

    const settings = await api<{ settings: { delivery_fee: number; cod_enabled: boolean } }>(
      app,
      'GET',
      '/api/settings',
    );
    expect(settings.status).toBe(200);
    expect(settings.body.settings).toMatchObject({ delivery_fee: 150, cod_enabled: true });
  });

  it('lists active products only with pagination, search, category and sort', async () => {
    const { app } = createTestContext();
    const all = await api<{
      items: Array<{ slug: string; status: string }>;
      total: number;
      totalPages: number;
    }>(app, 'GET', '/api/products');
    expect(all.status).toBe(200);
    expect(all.body.total).toBe(3);
    expect(all.body.items.map((item) => item.slug)).not.toContain('draft-muffler');
    expect(all.body.items.every((item) => item.status === 'active')).toBe(true);

    const sorted = await api<{ items: Array<{ slug: string; price_min: number }> }>(
      app,
      'GET',
      '/api/products?sort=price_asc&pageSize=2',
    );
    expect(sorted.body.items.map((item) => item.slug)).toEqual([
      'classic-cotton-tee',
      'cotton-kurta',
    ]);
    expect(sorted.body.items[0]?.price_min).toBe(1500);

    const search = await api<{ items: Array<{ slug: string }>; total: number }>(
      app,
      'GET',
      '/api/products?q=hoodie',
    );
    expect(search.body.total).toBe(1);
    expect(search.body.items[0]?.slug).toBe('himalayan-hoodie');

    // Parent category includes products in child category (mens-tshirts -> men).
    const byCategory = await api<{ items: Array<{ slug: string }>; total: number }>(
      app,
      'GET',
      '/api/products?category=men&sort=name_asc',
    );
    expect(byCategory.body.total).toBe(2);
    expect(byCategory.body.items.map((item) => item.slug)).toEqual([
      'classic-cotton-tee',
      'himalayan-hoodie',
    ]);

    const featured = await api<{ items: Array<{ slug: string }>; total: number }>(
      app,
      'GET',
      '/api/products?featured=true',
    );
    expect(featured.body.total).toBe(2);
  });

  it('rejects invalid query parameters with the documented error shape', async () => {
    const { app } = createTestContext();
    const bad = await api<{
      error: { code: string; message: string; details?: Record<string, string[]> };
    }>(app, 'GET', '/api/products?sort=cheapest&page=0');
    expect(bad.status).toBe(400);
    expect(bad.body.error.code).toBe('VALIDATION_ERROR');
    expect(bad.body.error.details).toBeDefined();
  });

  it('returns product detail with images and active variants, and 404 for drafts', async () => {
    const { app } = createTestContext();
    const detail = await api<{
      product: { slug: string; images: unknown[]; variants: Array<{ sku: string; stock: number }> };
    }>(app, 'GET', '/api/products/classic-cotton-tee');
    expect(detail.status).toBe(200);
    expect(detail.body.product.images).toHaveLength(1);
    expect(detail.body.product.variants.map((variant) => variant.sku).sort()).toEqual([
      'TEE-BLK-L',
      'TEE-BLK-M',
      'TEE-WHT-M',
    ]);

    const draft = await api(app, 'GET', `/api/products/draft-muffler`);
    expect(draft.status).toBe(404);
    expect((draft.body as { error: { code: string } }).error.code).toBe('NOT_FOUND');

    const byId = await api(app, 'GET', `/api/products/${IDS.teeProduct}`);
    expect(byId.status).toBe(404);
  });

  it('lists categories and product reviews', async () => {
    const { app } = createTestContext();
    const categories = await api<{ items: Array<{ slug: string; is_active: boolean }> }>(
      app,
      'GET',
      '/api/categories',
    );
    expect(categories.status).toBe(200);
    expect(categories.body.items.map((category) => category.slug)).not.toContain('hidden');

    const reviews = await api<{ items: unknown[] }>(
      app,
      'GET',
      '/api/products/classic-cotton-tee/reviews',
    );
    expect(reviews.status).toBe(200);
    expect(reviews.body.items).toEqual([]);
  });

  it('sets CORS headers only for allowed origins', async () => {
    const { app } = createTestContext();
    const allowed = await api(app, 'GET', '/api/products', {
      headers: { Origin: 'http://localhost:5173' },
    });
    expect(allowed.headers.get('access-control-allow-origin')).toBe('http://localhost:5173');
    const blocked = await api(app, 'GET', '/api/products', {
      headers: { Origin: 'https://evil.example' },
    });
    expect(blocked.headers.get('access-control-allow-origin')).toBeNull();
  });
});
