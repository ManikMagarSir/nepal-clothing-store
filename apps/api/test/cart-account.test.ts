import { describe, expect, it } from 'vitest';
import { api, createTestContext, IDS, TOKENS, USERS, validCheckoutBody } from './support/test-app';

interface CartItemBody {
  item: {
    id: string;
    variant_id: string;
    quantity: number;
    variant: { sku: string; price: number; stock: number; product: { name: string } };
    image: { url: string } | null;
  };
}

describe('account cart', () => {
  it('requires authentication', async () => {
    const { app } = createTestContext();
    expect((await api(app, 'GET', '/api/cart')).status).toBe(401);
    expect((await api(app, 'GET', '/api/me')).status).toBe(401);
    expect((await api(app, 'GET', '/api/addresses')).status).toBe(401);
    expect((await api(app, 'POST', '/api/reviews', { body: {} })).status).toBe(401);
  });

  it('adds, merges, updates and removes cart items with stock checks and ownership', async () => {
    const { app } = createTestContext();
    const empty = await api<{ items: unknown[] }>(app, 'GET', '/api/cart', {
      token: TOKENS.customerA,
    });
    expect(empty.body.items).toEqual([]);

    const added = await api<CartItemBody>(app, 'POST', '/api/cart/items', {
      token: TOKENS.customerA,
      body: { variant_id: IDS.teeBlackM, quantity: 2 },
    });
    expect(added.status).toBe(201);
    expect(added.body.item.quantity).toBe(2);
    expect(added.body.item.variant).toMatchObject({ sku: 'TEE-BLK-M', price: 1500, stock: 5 });
    expect(added.body.item.variant.product.name).toBe('Classic Cotton Tee');
    expect(added.body.item.image?.url).toContain('products/p-1/front.jpg');

    const merged = await api<CartItemBody>(app, 'POST', '/api/cart/items', {
      token: TOKENS.customerA,
      body: { variant_id: IDS.teeBlackM, quantity: 1 },
    });
    expect(merged.body.item.quantity).toBe(3);

    const tooMany = await api(app, 'POST', '/api/cart/items', {
      token: TOKENS.customerA,
      body: { variant_id: IDS.teeBlackM, quantity: 3 },
    });
    expect(tooMany.status).toBe(409);
    expect((tooMany.body as { error: { code: string } }).error.code).toBe('OUT_OF_STOCK');

    const draft = await api(app, 'POST', '/api/cart/items', {
      token: TOKENS.customerA,
      body: { variant_id: IDS.draftVariant, quantity: 1 },
    });
    expect(draft.status).toBe(409);

    const invalid = await api(app, 'POST', '/api/cart/items', {
      token: TOKENS.customerA,
      body: { variant_id: 'not-a-uuid', quantity: 0 },
    });
    expect(invalid.status).toBe(400);

    const itemId = added.body.item.id;
    const updated = await api<CartItemBody>(app, 'PATCH', `/api/cart/items/${itemId}`, {
      token: TOKENS.customerA,
      body: { quantity: 4 },
    });
    expect(updated.status).toBe(200);
    expect(updated.body.item.quantity).toBe(4);

    const overStock = await api(app, 'PATCH', `/api/cart/items/${itemId}`, {
      token: TOKENS.customerA,
      body: { quantity: 9 },
    });
    expect(overStock.status).toBe(409);
    expect((overStock.body as { error: { code: string } }).error.code).toBe('OUT_OF_STOCK');

    // Another customer cannot modify or delete the item.
    const foreignUpdate = await api(app, 'PATCH', `/api/cart/items/${itemId}`, {
      token: TOKENS.customerB,
      body: { quantity: 1 },
    });
    expect(foreignUpdate.status).toBe(404);
    const foreignDelete = await api(app, 'DELETE', `/api/cart/items/${itemId}`, {
      token: TOKENS.customerB,
    });
    expect(foreignDelete.status).toBe(404);

    const removed = await api(app, 'DELETE', `/api/cart/items/${itemId}`, {
      token: TOKENS.customerA,
    });
    expect(removed.status).toBe(204);
    const after = await api<{ items: unknown[] }>(app, 'GET', '/api/cart', {
      token: TOKENS.customerA,
    });
    expect(after.body.items).toEqual([]);
    expect(
      (
        await api(app, 'PATCH', `/api/cart/items/${itemId}`, {
          token: TOKENS.customerA,
          body: { quantity: 1 },
        })
      ).status,
    ).toBe(404);
  });
});

describe('profile and addresses', () => {
  it('reads and updates own profile without allowing role changes', async () => {
    const { app } = createTestContext();
    const me = await api<{
      profile: { id: string; email: string; role: string; full_name: string };
    }>(app, 'GET', '/api/me', { token: TOKENS.customerA });
    expect(me.status).toBe(200);
    expect(me.body.profile).toMatchObject({
      id: USERS.customerA.id,
      email: 'asha@example.com',
      role: 'customer',
      full_name: 'Asha Sharma',
    });

    const updated = await api<{ profile: { full_name: string; phone: string; role: string } }>(
      app,
      'PATCH',
      '/api/me',
      {
        token: TOKENS.customerA,
        body: { full_name: 'Asha Updated', phone: '+977 981-234-5678', role: 'admin' },
      },
    );
    expect(updated.status).toBe(200);
    expect(updated.body.profile).toMatchObject({
      full_name: 'Asha Updated',
      phone: '9812345678',
      role: 'customer',
    });

    const roleOnly = await api(app, 'PATCH', '/api/me', {
      token: TOKENS.customerA,
      body: { role: 'admin' },
    });
    expect(roleOnly.status).toBe(400);

    const stillCustomer = await api<{ profile: { role: string } }>(app, 'GET', '/api/me', {
      token: TOKENS.customerA,
    });
    expect(stillCustomer.body.profile.role).toBe('customer');

    const badPhone = await api(app, 'PATCH', '/api/me', {
      token: TOKENS.customerA,
      body: { phone: '12345' },
    });
    expect(badPhone.status).toBe(400);
  });

  it('manages saved addresses with default handling and ownership', async () => {
    const { app } = createTestContext();
    const address = {
      label: 'Home',
      recipient_name: 'Asha Sharma',
      phone: '9800000000',
      province: 'Bagmati',
      district: 'Kathmandu',
      municipality: 'Kathmandu Metropolitan City',
      ward: '10',
      street_address: 'New Road',
      landmark: 'Near temple',
    };
    const first = await api<{ address: { id: string; is_default: boolean } }>(
      app,
      'POST',
      '/api/addresses',
      {
        token: TOKENS.customerA,
        body: address,
      },
    );
    expect(first.status).toBe(201);
    expect(first.body.address.is_default).toBe(true);

    const second = await api<{ address: { id: string; is_default: boolean } }>(
      app,
      'POST',
      '/api/addresses',
      {
        token: TOKENS.customerA,
        body: { ...address, label: 'Office', is_default: true },
      },
    );
    expect(second.status).toBe(201);
    expect(second.body.address.is_default).toBe(true);

    const list = await api<{ items: Array<{ id: string; is_default: boolean }> }>(
      app,
      'GET',
      '/api/addresses',
      {
        token: TOKENS.customerA,
      },
    );
    expect(list.body.items).toHaveLength(2);
    expect(list.body.items.filter((entry) => entry.is_default).map((entry) => entry.id)).toEqual([
      second.body.address.id,
    ]);

    const promoted = await api<{ address: { is_default: boolean } }>(
      app,
      'PATCH',
      `/api/addresses/${first.body.address.id}`,
      { token: TOKENS.customerA, body: { is_default: true, label: 'Home (default)' } },
    );
    expect(promoted.status).toBe(200);
    expect(promoted.body.address.is_default).toBe(true);

    const foreignUpdate = await api(app, 'PATCH', `/api/addresses/${first.body.address.id}`, {
      token: TOKENS.customerB,
      body: { label: 'Hacked' },
    });
    expect(foreignUpdate.status).toBe(404);
    const foreignDelete = await api(app, 'DELETE', `/api/addresses/${first.body.address.id}`, {
      token: TOKENS.customerB,
    });
    expect(foreignDelete.status).toBe(404);

    const removed = await api(app, 'DELETE', `/api/addresses/${first.body.address.id}`, {
      token: TOKENS.customerA,
    });
    expect(removed.status).toBe(204);
    const invalid = await api(app, 'POST', '/api/addresses', {
      token: TOKENS.customerA,
      body: { ...address, province: 'Atlantis' },
    });
    expect(invalid.status).toBe(400);
  });
});

describe('verified buyer reviews', () => {
  async function deliverOrder(
    app: ReturnType<typeof createTestContext>['app'],
    token: string,
  ): Promise<string> {
    const created = await api<{ order: { id: string } }>(app, 'POST', '/api/checkout', {
      token,
      body: validCheckoutBody(),
    });
    const orderId = created.body.order.id;
    for (const status of ['confirmed', 'processing', 'shipped', 'delivered']) {
      const updated = await api(app, 'PATCH', `/api/admin/orders/${orderId}/status`, {
        token: TOKENS.admin,
        body: { status },
      });
      expect(updated.status).toBe(200);
    }
    return orderId;
  }

  it('allows reviews only after a delivered purchase and lets admins moderate', async () => {
    const { app } = createTestContext();
    const review = {
      product_id: IDS.teeProduct,
      rating: 5,
      title: 'Great tee',
      body: 'Very comfortable cotton.',
    };

    const early = await api(app, 'POST', '/api/reviews', { token: TOKENS.customerA, body: review });
    expect(early.status).toBe(403);

    await deliverOrder(app, TOKENS.customerA);
    const created = await api<{ review: { id: string; is_published: boolean } }>(
      app,
      'POST',
      '/api/reviews',
      {
        token: TOKENS.customerA,
        body: review,
      },
    );
    expect(created.status).toBe(201);
    expect(created.body.review.is_published).toBe(true);

    const duplicate = await api(app, 'POST', '/api/reviews', {
      token: TOKENS.customerA,
      body: review,
    });
    expect(duplicate.status).toBe(409);

    const noPurchase = await api(app, 'POST', '/api/reviews', {
      token: TOKENS.customerB,
      body: review,
    });
    expect(noPurchase.status).toBe(403);

    const invalid = await api(app, 'POST', '/api/reviews', {
      token: TOKENS.customerA,
      body: { ...review, rating: 6 },
    });
    expect(invalid.status).toBe(400);

    const publicList = await api<{ items: Array<{ reviewer_name: string; rating: number }> }>(
      app,
      'GET',
      '/api/products/classic-cotton-tee/reviews',
    );
    expect(publicList.body.items).toHaveLength(1);
    expect(publicList.body.items[0]).toMatchObject({ reviewer_name: 'Asha Sharma', rating: 5 });

    const forbiddenAdmin = await api(app, 'GET', '/api/admin/reviews', { token: TOKENS.customerA });
    expect(forbiddenAdmin.status).toBe(403);
    const allReviews = await api<{ items: Array<{ id: string }> }>(
      app,
      'GET',
      '/api/admin/reviews',
      {
        token: TOKENS.admin,
      },
    );
    expect(allReviews.body.items).toHaveLength(1);

    const hidden = await api(app, 'PATCH', `/api/admin/reviews/${created.body.review.id}`, {
      token: TOKENS.admin,
      body: { is_published: false },
    });
    expect(hidden.status).toBe(200);
    const afterHide = await api<{ items: unknown[] }>(
      app,
      'GET',
      '/api/products/classic-cotton-tee/reviews',
    );
    expect(afterHide.body.items).toEqual([]);

    const missing = await api(
      app,
      'PATCH',
      '/api/admin/reviews/99999999-9999-4999-8999-999999999999',
      {
        token: TOKENS.admin,
        body: { is_published: true },
      },
    );
    expect(missing.status).toBe(404);
  });
});
