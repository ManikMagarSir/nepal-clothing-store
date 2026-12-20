import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { asRole, asService, createTestDb, SAMPLE, type TestDb } from './helpers';

let ctx: TestDb;
const customerA = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1';
const customerB = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb2';
const adminId = 'cccccccc-cccc-4ccc-8ccc-ccccccccccc3';

beforeAll(async () => {
  ctx = await createTestDb();
  await ctx.db.query(
    "insert into public.users (id, email, password_hash) values ($1, 'a@example.com', 'hash'), ($2, 'b@example.com', 'hash'), ($3, 'admin@example.com', 'hash')",
    [customerA, customerB, adminId],
  );
  await ctx.db.query("update public.profiles set full_name = 'Asha Customer' where id = $1", [
    customerA,
  ]);
  await ctx.db.query("update public.profiles set full_name = 'Bikash Customer' where id = $1", [
    customerB,
  ]);
  await ctx.db.query("update public.profiles set full_name = 'Admin' where id = $1", [adminId]);
  // New profiles always start as customers; trusted server promotes admin.
  const initialRole = await ctx.db.query<{ role: string }>(
    'select role from profiles where id = $1',
    [adminId],
  );
  expect(initialRole.rows[0]?.role).toBe('customer');
  await asService(ctx.db, async () => {
    await ctx.db.query("update profiles set role = 'admin' where id = $1", [adminId]);
  });
});
afterAll(async () => {
  await ctx.close();
});

describe('anonymous access', () => {
  it('can read active catalogue rows only', async () => {
    await asRole(ctx.db, 'anon', {}, async () => {
      const products = await ctx.db.query<{ id: string; status: string }>(
        'select id, status from products',
      );
      expect(products.rows.length).toBe(7);
      expect(products.rows.every((row) => row.status === 'active')).toBe(true);
      expect(products.rows.some((row) => row.id === SAMPLE.productMufflerDraft)).toBe(false);

      const variants = await ctx.db.query<{ id: string }>('select id from product_variants');
      expect(variants.rows.length).toBe(20);

      const categories = await ctx.db.query<{ count: number }>(
        'select count(*)::int as count from categories',
      );
      expect(categories.rows[0]?.count).toBe(6);

      const settings = await ctx.db.query<{ store_name: string }>(
        'select store_name from store_settings',
      );
      expect(settings.rows).toHaveLength(1);
    });
  });

  it('cannot read private data or write catalogue rows', async () => {
    await asRole(ctx.db, 'anon', {}, async () => {
      await expect(ctx.db.query('select * from orders')).rejects.toThrow();
      await expect(ctx.db.query('select * from profiles')).rejects.toThrow();
      await expect(ctx.db.query('select * from addresses')).rejects.toThrow();
      await expect(
        ctx.db.query("insert into products (name, slug) values ('Hack', 'hack-product')"),
      ).rejects.toThrow();
      await expect(
        ctx.db.query('select checkout_create_order($1::jsonb, $2, $3, $4, $5, $6, $7, $8)', [
          '[]',
          'Test',
          '9800000000',
          'Bagmati',
          'Kathmandu',
          'Kathmandu',
          '10',
          'New Road',
        ]),
      ).rejects.toThrow();
    });
  });
});

describe('customer access and ownership', () => {
  it('sees and edits only their own profile, and cannot escalate role', async () => {
    await asRole(ctx.db, 'authenticated', { sub: customerA }, async () => {
      const profiles = await ctx.db.query<{ id: string }>('select id from profiles');
      expect(profiles.rows.map((row) => row.id)).toEqual([customerA]);

      await ctx.db.query("update profiles set full_name = 'Asha Updated' where id = $1", [
        customerA,
      ]);
      const updated = await ctx.db.query<{ full_name: string }>(
        'select full_name from profiles where id = $1',
        [customerA],
      );
      expect(updated.rows[0]?.full_name).toBe('Asha Updated');

      await expect(
        ctx.db.query("update profiles set role = 'admin' where id = $1", [customerA]),
      ).rejects.toThrow();

      // Cannot touch another customer's profile.
      const other = await ctx.db.query(
        "update profiles set full_name = 'Hacked' where id = $1 returning id",
        [customerB],
      );
      expect(other.rows).toHaveLength(0);
    });
  });

  it('cannot promote via profile insert or read another profile', async () => {
    await asRole(ctx.db, 'authenticated', { sub: customerB }, async () => {
      const profiles = await ctx.db.query<{ id: string }>('select id from profiles');
      expect(profiles.rows.map((row) => row.id)).toEqual([customerB]);
      await expect(
        ctx.db.query("insert into profiles (id, role) values ($1, 'admin')", [customerB]),
      ).rejects.toThrow();
    });
  });

  it('restricts addresses, carts and orders to the owner', async () => {
    await asRole(ctx.db, 'authenticated', { sub: customerA }, async () => {
      await ctx.db.query(
        "insert into addresses (user_id, recipient_name, phone, province, district, municipality, ward, street_address) values ($1, 'Asha', '9800000000', 'Bagmati', 'Kathmandu', 'Kathmandu', '10', 'New Road')",
        [customerA],
      );
      await expect(
        ctx.db.query(
          "insert into addresses (user_id, recipient_name, phone, province, district, municipality, ward, street_address) values ($1, 'Fake', '9800000001', 'Bagmati', 'Kathmandu', 'Kathmandu', '10', 'Elsewhere')",
          [customerB],
        ),
      ).rejects.toThrow();

      const cart = await ctx.db.query<{ id: string }>(
        'insert into carts (user_id) values ($1) returning id',
        [customerA],
      );
      const cartId = cart.rows[0]!.id;
      await ctx.db.query(
        'insert into cart_items (cart_id, variant_id, quantity) values ($1, $2, 1)',
        [cartId, SAMPLE.variantTshirtBlackM],
      );
      await expect(
        ctx.db.query(
          "insert into orders (order_number, recipient_name, recipient_phone, delivery_province, delivery_district, delivery_municipality, delivery_ward, delivery_street, subtotal, delivery_fee, total) values ('NC-20260101-999999', 'X', '9800000001', 'Bagmati', 'Kathmandu', 'Kathmandu', '10', 'Street', 100, 0, 100)",
        ),
      ).rejects.toThrow();
    });

    await asRole(ctx.db, 'authenticated', { sub: customerB }, async () => {
      const addresses = await ctx.db.query('select id from addresses');
      expect(addresses.rows).toHaveLength(0);
      const carts = await ctx.db.query('select id from carts');
      expect(carts.rows).toHaveLength(0);
      const items = await ctx.db.query('select id from cart_items');
      expect(items.rows).toHaveLength(0);
    });
  });

  it('lets an admin read all profiles and orders, and write catalogue rows', async () => {
    // Create an order for customer A through the trusted service function.
    const created = await asService(ctx.db, async () => {
      const result = await ctx.db.query<{ result: { order: { id: string } } }>(
        'select checkout_create_order($1::jsonb, $2, $3, $4, $5, $6, $7, $8, null, null, $9, $10, null) as result',
        [
          JSON.stringify([{ variant_id: SAMPLE.variantTshirtBlackM, quantity: 1 }]),
          'Asha Customer',
          '9800000000',
          'Bagmati',
          'Kathmandu',
          'Kathmandu Metropolitan City',
          '10',
          'New Road',
          'cod',
          customerA,
        ],
      );
      return result.rows[0]!.result;
    });

    await asRole(ctx.db, 'authenticated', { sub: customerA }, async () => {
      const orders = await ctx.db.query<{ id: string }>('select id from orders');
      expect(orders.rows.map((row) => row.id)).toEqual([created.order.id]);
      const history = await ctx.db.query('select id from order_status_history');
      expect(history.rows).toHaveLength(1);
    });
    await asRole(ctx.db, 'authenticated', { sub: customerB }, async () => {
      const orders = await ctx.db.query('select id from orders');
      expect(orders.rows).toHaveLength(0);
      const items = await ctx.db.query('select id from order_items');
      expect(items.rows).toHaveLength(0);
    });

    await asRole(ctx.db, 'authenticated', { sub: adminId }, async () => {
      const profiles = await ctx.db.query('select id from profiles');
      expect(profiles.rows.length).toBe(3);
      const orders = await ctx.db.query('select id from orders');
      expect(orders.rows).toHaveLength(1);

      const updated = await ctx.db.query<{ id: string }>(
        "update products set description = 'Admin updated' where id = $1 returning id",
        [SAMPLE.productTshirt],
      );
      expect(updated.rows).toHaveLength(1);
    });

    await asRole(ctx.db, 'authenticated', { sub: customerA }, async () => {
      const updated = await ctx.db.query(
        "update products set description = 'Customer edit' where id = $1 returning id",
        [SAMPLE.productTshirt],
      );
      expect(updated.rows).toHaveLength(0);
    });
  });
});

describe('accounts table and role protection', () => {
  it('keeps password hashes private and blocks profile role self-escalation', async () => {
    await asRole(ctx.db, 'anon', {}, async () => {
      await expect(ctx.db.query('select * from public.users')).rejects.toThrow();
    });
    await asRole(ctx.db, 'authenticated', { sub: customerA }, async () => {
      await expect(ctx.db.query('select * from public.users')).rejects.toThrow();
      await expect(
        ctx.db.query("update profiles set role = 'admin' where id = $1", [customerA]),
      ).rejects.toThrow();
    });
    const promoted = await ctx.db.query<{ role: string }>(
      'select role from profiles where id = $1',
      [customerA],
    );
    expect(promoted.rows[0]?.role).toBe('customer');
  });
});
