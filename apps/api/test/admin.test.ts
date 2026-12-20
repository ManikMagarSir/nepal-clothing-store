import { describe, expect, it } from 'vitest';
import { api, createTestContext, IDS, TOKENS, validCheckoutBody } from './support/test-app';

const ADMIN_LIST = { Authorization: `Bearer ${TOKENS.admin}`, 'Content-Type': 'application/json' };

describe('admin authorization', () => {
  it('requires a signed-in admin for every admin route', async () => {
    const { app } = createTestContext();
    const anonymous = await api(app, 'GET', '/api/admin/dashboard');
    expect(anonymous.status).toBe(401);
    expect((anonymous.body as { error: { code: string } }).error.code).toBe('UNAUTHORIZED');

    const customer = await api(app, 'GET', '/api/admin/dashboard', { token: TOKENS.customerA });
    expect(customer.status).toBe(403);
    expect((customer.body as { error: { code: string } }).error.code).toBe('FORBIDDEN');

    const customerProducts = await api(app, 'POST', '/api/admin/products', {
      token: TOKENS.customerA,
      body: { name: 'Hack', slug: 'hack' },
    });
    expect(customerProducts.status).toBe(403);

    const customerOrders = await api(app, 'GET', '/api/admin/orders', { token: TOKENS.customerA });
    expect(customerOrders.status).toBe(403);

    const customerSettings = await api(app, 'PATCH', '/api/admin/settings', {
      token: TOKENS.customerA,
      body: { cod_enabled: false },
    });
    expect(customerSettings.status).toBe(403);
  });

  it('returns dashboard summary to admins', async () => {
    const { app } = createTestContext();
    const dashboard = await api<{
      dashboard: { active_products: number; total_orders: number; low_stock_variants: unknown[] };
    }>(app, 'GET', '/api/admin/dashboard', { token: TOKENS.admin });
    expect(dashboard.status).toBe(200);
    expect(dashboard.body.dashboard.active_products).toBe(3);
    expect(dashboard.body.dashboard.total_orders).toBe(0);
    expect(dashboard.body.dashboard.low_stock_variants.length).toBeGreaterThan(0);
  });
});

describe('admin catalogue management', () => {
  it('creates, updates and deletes products, variants and images', async () => {
    const { app, storage } = createTestContext();
    const list = await api<{ items: Array<{ slug: string }>; total: number }>(
      app,
      'GET',
      '/api/admin/products',
      {
        token: TOKENS.admin,
      },
    );
    expect(list.status).toBe(200);
    expect(list.body.total).toBe(4);
    const drafts = await api<{ items: Array<{ slug: string }> }>(
      app,
      'GET',
      '/api/admin/products?status=draft',
      { token: TOKENS.admin },
    );
    expect(drafts.body.items.map((item) => item.slug)).toEqual(['draft-muffler']);

    const created = await api<{ product: { id: string; status: string; variants: unknown[] } }>(
      app,
      'POST',
      '/api/admin/products',
      {
        headers: ADMIN_LIST,
        body: {
          name: 'Test Jacket',
          slug: 'test-jacket',
          description: 'A test jacket',
          category_id: IDS.menCategory,
          status: 'draft',
          is_featured: false,
        },
      },
    );
    expect(created.status).toBe(201);
    const productId = created.body.product.id;
    expect(created.body.product.variants).toEqual([]);

    const duplicateSlug = await api(app, 'POST', '/api/admin/products', {
      headers: ADMIN_LIST,
      body: { name: 'Duplicate', slug: 'test-jacket' },
    });
    expect(duplicateSlug.status).toBe(409);

    const badSlug = await api(app, 'POST', '/api/admin/products', {
      headers: ADMIN_LIST,
      body: { name: 'Bad', slug: 'Bad Slug!' },
    });
    expect(badSlug.status).toBe(400);

    const fetched = await api<{ product: { id: string } }>(
      app,
      'GET',
      `/api/admin/products/${productId}`,
      {
        token: TOKENS.admin,
      },
    );
    expect(fetched.status).toBe(200);
    expect(
      (
        await api(app, 'GET', '/api/admin/products/99999999-9999-4999-8999-999999999999', {
          token: TOKENS.admin,
        })
      ).status,
    ).toBe(404);

    const patched = await api<{ product: { name: string; status: string; is_featured: boolean } }>(
      app,
      'PATCH',
      `/api/admin/products/${productId}`,
      {
        headers: ADMIN_LIST,
        body: { name: 'Updated Jacket', status: 'active', is_featured: true },
      },
    );
    expect(patched.status).toBe(200);
    expect(patched.body.product).toMatchObject({
      name: 'Updated Jacket',
      status: 'active',
      is_featured: true,
    });

    const variant = await api<{
      variant: { id: string; sku: string; price: number; stock: number; is_active: boolean };
    }>(app, 'POST', `/api/admin/products/${productId}/variants`, {
      headers: ADMIN_LIST,
      body: {
        sku: 'jacket-blk-m',
        size: 'M',
        color: 'Black',
        color_hex: '#111827',
        price: 4500.5,
        stock: 7,
      },
    });
    expect(variant.status).toBe(201);
    expect(variant.body.variant).toMatchObject({
      sku: 'JACKET-BLK-M',
      price: 4500.5,
      stock: 7,
      is_active: true,
    });
    const variantId = variant.body.variant.id;

    const dupSku = await api(app, 'POST', `/api/admin/products/${productId}/variants`, {
      headers: ADMIN_LIST,
      body: { sku: 'JACKET-BLK-M', size: 'L', color: 'Black', price: 4500, stock: 1 },
    });
    expect(dupSku.status).toBe(409);
    const dupCombo = await api(app, 'POST', `/api/admin/products/${productId}/variants`, {
      headers: ADMIN_LIST,
      body: { sku: 'JACKET-NEW-M', size: 'M', color: 'Black', price: 4500, stock: 1 },
    });
    expect(dupCombo.status).toBe(409);
    const invalidVariant = await api(app, 'POST', `/api/admin/products/${productId}/variants`, {
      headers: ADMIN_LIST,
      body: { sku: 'BAD', size: 'M', color: 'Red', price: -1, stock: -2 },
    });
    expect(invalidVariant.status).toBe(400);

    const updatedVariant = await api<{
      variant: { price: number; stock: number; is_active: boolean };
    }>(app, 'PATCH', `/api/admin/variants/${variantId}`, {
      headers: ADMIN_LIST,
      body: { price: 4700, stock: 4, is_active: false },
    });
    expect(updatedVariant.status).toBe(200);
    expect(updatedVariant.body.variant).toMatchObject({ price: 4700, stock: 4, is_active: false });
    expect(
      (
        await api(app, 'PATCH', `/api/admin/variants/${variantId}`, {
          headers: ADMIN_LIST,
          body: { stock: -1 },
        })
      ).status,
    ).toBe(400);
    expect(
      (
        await api(app, 'PATCH', '/api/admin/variants/99999999-9999-4999-8999-999999999999', {
          headers: ADMIN_LIST,
          body: { stock: 1 },
        })
      ).status,
    ).toBe(404);

    // Image upload and removal
    const form = new FormData();
    form.append(
      'file',
      new File([new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10])], 'jacket.png', {
        type: 'image/png',
      }),
    );
    form.append('alt_text', 'Jacket front');
    form.append('sort_order', '2');
    const uploaded = await api<{
      image: { id: string; storage_path: string; url: string; alt_text: string };
    }>(app, 'POST', `/api/admin/products/${productId}/images`, {
      headers: { Authorization: `Bearer ${TOKENS.admin}` },
      rawBody: form,
    });
    expect(uploaded.status).toBe(201);
    expect(uploaded.body.image.storage_path).toMatch(
      new RegExp(`^products/${productId}/.+\\.png$`),
    );
    expect(uploaded.body.image.alt_text).toBe('Jacket front');
    expect(uploaded.body.image.url).toContain(uploaded.body.image.storage_path);
    expect(storage.files.get(uploaded.body.image.storage_path)?.contentType).toBe('image/png');

    const badImageForm = new FormData();
    badImageForm.append('file', new File(['hello'], 'note.txt', { type: 'text/plain' }));
    const badImage = await api(app, 'POST', `/api/admin/products/${productId}/images`, {
      headers: { Authorization: `Bearer ${TOKENS.admin}` },
      rawBody: badImageForm,
    });
    expect(badImage.status).toBe(400);

    const missingFile = await api(app, 'POST', `/api/admin/products/${productId}/images`, {
      headers: { Authorization: `Bearer ${TOKENS.admin}` },
      rawBody: new FormData(),
    });
    expect(missingFile.status).toBe(400);

    const beforeCount = storage.files.size;
    const unknownProductUpload = await api(
      app,
      'POST',
      '/api/admin/products/99999999-9999-4999-8999-999999999999/images',
      {
        headers: { Authorization: `Bearer ${TOKENS.admin}` },
        rawBody: form,
      },
    );
    expect(unknownProductUpload.status).toBe(404);
    expect(storage.files.size).toBe(beforeCount);

    const removedImage = await api(
      app,
      'DELETE',
      `/api/admin/products/${productId}/images/${uploaded.body.image.id}`,
      {
        token: TOKENS.admin,
      },
    );
    expect(removedImage.status).toBe(204);
    expect(storage.files.has(uploaded.body.image.storage_path)).toBe(false);
    expect(
      (
        await api(
          app,
          'DELETE',
          `/api/admin/products/${productId}/images/${uploaded.body.image.id}`,
          {
            token: TOKENS.admin,
          },
        )
      ).status,
    ).toBe(404);

    // Deleting a variant and a product
    expect(
      (await api(app, 'DELETE', `/api/admin/variants/${variantId}`, { token: TOKENS.admin }))
        .status,
    ).toBe(204);
    expect(
      (await api(app, 'DELETE', `/api/admin/variants/${variantId}`, { token: TOKENS.admin }))
        .status,
    ).toBe(404);

    // Upload one more image to verify product deletion cleans up storage.
    const form2 = new FormData();
    form2.append(
      'file',
      new File([new Uint8Array([1, 2, 3])], 'second.webp', { type: 'image/webp' }),
    );
    const uploaded2 = await api<{ image: { storage_path: string } }>(
      app,
      'POST',
      `/api/admin/products/${productId}/images`,
      {
        headers: { Authorization: `Bearer ${TOKENS.admin}` },
        rawBody: form2,
      },
    );
    expect(uploaded2.status).toBe(201);
    expect(
      (await api(app, 'DELETE', `/api/admin/products/${productId}`, { token: TOKENS.admin }))
        .status,
    ).toBe(204);
    expect(storage.files.has(uploaded2.body.image.storage_path)).toBe(false);
    expect(
      (await api(app, 'GET', `/api/admin/products/${productId}`, { token: TOKENS.admin })).status,
    ).toBe(404);
    expect(
      (await api(app, 'DELETE', `/api/admin/products/${productId}`, { token: TOKENS.admin }))
        .status,
    ).toBe(404);
  });

  it('manages categories', async () => {
    const { app } = createTestContext();
    const all = await api<{ items: Array<{ slug: string; is_active: boolean }> }>(
      app,
      'GET',
      '/api/admin/categories',
      {
        token: TOKENS.admin,
      },
    );
    expect(all.status).toBe(200);
    expect(
      all.body.items.some((category) => category.slug === 'hidden' && !category.is_active),
    ).toBe(true);

    const created = await api<{ category: { id: string; slug: string; sort_order: number } }>(
      app,
      'POST',
      '/api/admin/categories',
      {
        headers: ADMIN_LIST,
        body: {
          name: 'Jackets',
          slug: 'jackets',
          description: 'Outerwear',
          parent_id: IDS.menCategory,
          sort_order: 5,
        },
      },
    );
    expect(created.status).toBe(201);
    const categoryId = created.body.category.id;

    const duplicate = await api(app, 'POST', '/api/admin/categories', {
      headers: ADMIN_LIST,
      body: { name: 'Jackets 2', slug: 'jackets' },
    });
    expect(duplicate.status).toBe(409);

    const patched = await api<{ category: { name: string; is_active: boolean } }>(
      app,
      'PATCH',
      `/api/admin/categories/${categoryId}`,
      { headers: ADMIN_LIST, body: { name: 'Winter Jackets', is_active: false } },
    );
    expect(patched.status).toBe(200);
    expect(patched.body.category).toMatchObject({ name: 'Winter Jackets', is_active: false });

    const selfParent = await api(app, 'PATCH', `/api/admin/categories/${categoryId}`, {
      headers: ADMIN_LIST,
      body: { parent_id: categoryId },
    });
    expect(selfParent.status).toBe(400);

    expect(
      (await api(app, 'DELETE', `/api/admin/categories/${categoryId}`, { token: TOKENS.admin }))
        .status,
    ).toBe(204);
    expect(
      (await api(app, 'DELETE', `/api/admin/categories/${categoryId}`, { token: TOKENS.admin }))
        .status,
    ).toBe(404);
  });
});

describe('admin order and settings management', () => {
  it('lists, filters, updates status, restores stock on cancel and confirms COD', async () => {
    const { app, state } = createTestContext();
    const orderA = await api<{ order: { id: string; order_number: string } }>(
      app,
      'POST',
      '/api/checkout',
      {
        body: validCheckoutBody(),
      },
    );
    const createdA = orderA.body.order;
    const createdB = await api<{ order: { id: string; order_number: string } }>(
      app,
      'POST',
      '/api/checkout',
      {
        token: TOKENS.customerB,
        body: validCheckoutBody({ items: [{ variant_id: IDS.hoodieGreyM, quantity: 1 }] }),
      },
    );

    const list = await api<{ items: Array<{ id: string }>; total: number }>(
      app,
      'GET',
      '/api/admin/orders',
      {
        token: TOKENS.admin,
      },
    );
    expect(list.status).toBe(200);
    expect(list.body.total).toBe(2);

    const search = await api<{ items: Array<{ id: string }>; total: number }>(
      app,
      'GET',
      `/api/admin/orders?q=${createdA.order_number}`,
      { token: TOKENS.admin },
    );
    expect(search.body.total).toBe(1);
    expect(search.body.items[0]?.id).toBe(createdA.id);

    const detail = await api<{ order: { items: unknown[]; status_history: unknown[] } }>(
      app,
      'GET',
      `/api/admin/orders/${createdA.id}`,
      { token: TOKENS.admin },
    );
    expect(detail.status).toBe(200);
    expect(detail.body.order.items).toHaveLength(1);
    expect(detail.body.order.status_history).toHaveLength(1);
    expect(
      (
        await api(app, 'GET', '/api/admin/orders/99999999-9999-4999-8999-999999999999', {
          token: TOKENS.admin,
        })
      ).status,
    ).toBe(404);

    const invalidJump = await api<{ error: { code: string } }>(
      app,
      'PATCH',
      `/api/admin/orders/${createdA.id}/status`,
      { headers: ADMIN_LIST, body: { status: 'shipped' } },
    );
    expect(invalidJump.status).toBe(409);
    expect(invalidJump.body.error.code).toBe('CONFLICT');

    const invalidStatus = await api(app, 'PATCH', `/api/admin/orders/${createdA.id}/status`, {
      headers: ADMIN_LIST,
      body: { status: 'lost' },
    });
    expect(invalidStatus.status).toBe(400);

    const stockBeforeCancel = state.variants.find((variant) => variant.id === IDS.teeBlackM)!.stock;
    const confirmed = await api<{ order: { status: string } }>(
      app,
      'PATCH',
      `/api/admin/orders/${createdA.id}/status`,
      { headers: ADMIN_LIST, body: { status: 'confirmed', note: 'Confirmed by phone' } },
    );
    expect(confirmed.status).toBe(200);
    expect(confirmed.body.order.status).toBe('confirmed');

    const cancelled = await api<{ order: { status: string; cancelled_at: string | null } }>(
      app,
      'PATCH',
      `/api/admin/orders/${createdA.id}/status`,
      { headers: ADMIN_LIST, body: { status: 'cancelled', note: 'Customer changed mind' } },
    );
    expect(cancelled.status).toBe(200);
    expect(cancelled.body.order.status).toBe('cancelled');
    expect(cancelled.body.order.cancelled_at).toBeTruthy();
    expect(state.variants.find((variant) => variant.id === IDS.teeBlackM)!.stock).toBe(
      stockBeforeCancel + 2,
    );

    const cancellingAgain = await api(app, 'PATCH', `/api/admin/orders/${createdA.id}/status`, {
      headers: ADMIN_LIST,
      body: { status: 'cancelled' },
    });
    expect(cancellingAgain.status).toBe(409);

    const orderBId = createdB.body.order.id;
    const earlyCod = await api(app, 'POST', `/api/admin/orders/${orderBId}/confirm-cod`, {
      token: TOKENS.admin,
    });
    expect(earlyCod.status).toBe(409);

    for (const status of ['confirmed', 'processing', 'shipped', 'delivered']) {
      const updated = await api(app, 'PATCH', `/api/admin/orders/${orderBId}/status`, {
        headers: ADMIN_LIST,
        body: { status },
      });
      expect(updated.status).toBe(200);
    }
    const paid = await api<{ order: { payment_status: string; status: string } }>(
      app,
      'POST',
      `/api/admin/orders/${orderBId}/confirm-cod`,
      { token: TOKENS.admin },
    );
    expect(paid.status).toBe(200);
    expect(paid.body.order).toMatchObject({ payment_status: 'paid', status: 'delivered' });
    const paidReplay = await api<{ order: { payment_status: string } }>(
      app,
      'POST',
      `/api/admin/orders/${orderBId}/confirm-cod`,
      { token: TOKENS.admin },
    );
    expect(paidReplay.body.order.payment_status).toBe('paid');

    const dashboard = await api<{ dashboard: { revenue_paid: number; pending_orders: number } }>(
      app,
      'GET',
      '/api/admin/dashboard',
      { token: TOKENS.admin },
    );
    expect(dashboard.body.dashboard.revenue_paid).toBe(3650);
  });

  it('updates store settings with validation and exposes public values', async () => {
    const { app } = createTestContext();
    const current = await api<{ settings: { delivery_fee: number } }>(
      app,
      'GET',
      '/api/admin/settings',
      {
        token: TOKENS.admin,
      },
    );
    expect(current.body.settings.delivery_fee).toBe(150);

    const updated = await api<{
      settings: {
        delivery_fee: number;
        free_delivery_threshold: number | null;
        delivery_note: string;
      };
    }>(app, 'PATCH', '/api/admin/settings', {
      headers: ADMIN_LIST,
      body: {
        delivery_fee: 200,
        free_delivery_threshold: 5000,
        delivery_note: 'Delivery inside Kathmandu Valley in 2-3 days.',
        online_payments_enabled: false,
      },
    });
    expect(updated.status).toBe(200);
    expect(updated.body.settings).toMatchObject({
      delivery_fee: 200,
      free_delivery_threshold: 5000,
    });

    const publicSettings = await api<{ settings: { delivery_fee: number; delivery_note: string } }>(
      app,
      'GET',
      '/api/settings',
    );
    expect(publicSettings.body.settings.delivery_fee).toBe(200);
    expect(publicSettings.body.settings.delivery_note).toContain('Kathmandu Valley');

    const invalid = await api(app, 'PATCH', '/api/admin/settings', {
      headers: ADMIN_LIST,
      body: { delivery_fee: -10, support_email: 'not-an-email' },
    });
    expect(invalid.status).toBe(400);
  });
});
