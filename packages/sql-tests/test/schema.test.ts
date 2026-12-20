import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createTestDb, asRole, SAMPLE, type TestDb } from './helpers';

let ctx: TestDb;
beforeAll(async () => {
  ctx = await createTestDb();
});
afterAll(async () => {
  await ctx.close();
});

describe('core schema and constraints', () => {
  it('loads all migrations and seeds categories, products and variants', async () => {
    const categories = await ctx.db.query<{ count: number }>(
      'select count(*)::int as count from categories',
    );
    const products = await ctx.db.query<{ count: number }>(
      'select count(*)::int as count from products',
    );
    const variants = await ctx.db.query<{ count: number }>(
      'select count(*)::int as count from product_variants',
    );
    expect(categories.rows[0]?.count).toBe(6);
    expect(products.rows[0]?.count).toBe(8);
    expect(variants.rows[0]?.count).toBe(21);
    const settings = await ctx.db.query<{ online_payments_enabled: boolean; cod_enabled: boolean }>(
      'select online_payments_enabled, cod_enabled from store_settings where id = 1',
    );
    expect(settings.rows[0]).toEqual({ online_payments_enabled: false, cod_enabled: true });
  });

  it('rejects negative stock, non-positive quantity and duplicate SKU/variant', async () => {
    await expect(
      ctx.db.query('update product_variants set stock = -1 where id = $1', [
        SAMPLE.variantTshirtBlackM,
      ]),
    ).rejects.toThrow();
    await expect(
      ctx.db.query(
        'insert into product_variants (product_id, sku, size, color, price, stock) values ($1, $2, $3, $4, 100, 1)',
        [SAMPLE.productTshirt, 'TSHIRT-BLK-M', 'XXL', 'Black'],
      ),
    ).rejects.toThrow();
    await expect(
      ctx.db.query(
        'insert into product_variants (product_id, sku, size, color, price, stock) values ($1, $2, $3, $4, 100, 1)',
        [SAMPLE.productTshirt, 'NEW-SKU-1', 'M', 'Black'],
      ),
    ).rejects.toThrow();
    await expect(
      ctx.db.query(
        'insert into product_variants (product_id, sku, size, color, price, stock) values ($1, $2, $3, $4, -5, 1)',
        [SAMPLE.productTshirt, 'NEW-SKU-2', 'XXL', 'Red'],
      ),
    ).rejects.toThrow();
  });

  it('protects profile role and id changes from non-trusted roles', async () => {
    const userId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
    await ctx.db.query(
      "insert into public.users (id, email, password_hash) values ($1, 'a@example.com', 'hash')",
      [userId],
    );
    const created = await ctx.db.query<{ role: string; full_name: string }>(
      'select role, full_name from profiles where id = $1',
      [userId],
    );
    expect(created.rows[0]).toEqual({ role: 'customer', full_name: '' });

    await expect(
      asRole(ctx.db, 'authenticated', { sub: userId }, async () => {
        await ctx.db.query("update profiles set role = 'admin' where id = $1", [userId]);
      }),
    ).rejects.toThrow();

    // Service role (trusted server) can assign roles.
    await asRole(ctx.db, 'service_role', {}, async () => {
      await ctx.db.query("update profiles set role = 'admin' where id = $1", [userId]);
    });
    const promoted = await ctx.db.query<{ role: string }>(
      'select role from profiles where id = $1',
      [userId],
    );
    expect(promoted.rows[0]?.role).toBe('admin');
  });

  it('enforces unique lowercase account emails', async () => {
    await ctx.db.query(
      "insert into public.users (id, email, password_hash) values ('dddddddd-dddd-4ddd-8ddd-dddddddddddd', 'lower@example.com', 'hash')",
    );
    await expect(
      ctx.db.query(
        "insert into public.users (id, email, password_hash) values ('eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee', 'lower@example.com', 'hash')",
      ),
    ).rejects.toThrow();
    await expect(
      ctx.db.query(
        "insert into public.users (id, email, password_hash) values ('ffffffff-ffff-4fff-8fff-ffffffffffff', 'Upper@Example.com', 'hash')",
      ),
    ).rejects.toThrow();
  });
});
