import type {
  Address,
  AddressInput,
  Profile,
  ProfileUpdate,
  Review,
  ReviewInput,
} from '@store/shared';
import type { Store } from '../store';
import { iso, type PgContext } from './context';

interface ProfileRow {
  id: string;
  full_name: string;
  phone: string;
  role: 'customer' | 'admin';
  created_at: Date | string;
  updated_at: Date | string;
}

interface ReviewRow {
  id: string;
  product_id: string;
  user_id: string;
  rating: number;
  title: string | null;
  body: string;
  is_published: boolean;
  created_at: Date | string;
  updated_at: Date | string;
}

interface AddressRow extends Omit<Address, 'created_at' | 'updated_at'> {
  created_at: Date | string;
  updated_at: Date | string;
}

function mapProfile(row: ProfileRow): Profile {
  return {
    id: row.id,
    full_name: row.full_name,
    phone: row.phone,
    role: row.role,
    created_at: iso(row.created_at),
    updated_at: iso(row.updated_at),
  };
}

function mapReview(row: ReviewRow): Review {
  return {
    id: row.id,
    product_id: row.product_id,
    user_id: row.user_id,
    rating: row.rating,
    title: row.title,
    body: row.body,
    is_published: row.is_published,
    created_at: iso(row.created_at),
    updated_at: iso(row.updated_at),
  };
}

function mapAddress(row: AddressRow): Address {
  return { ...row, created_at: iso(row.created_at), updated_at: iso(row.updated_at) };
}

export function postgresAccountStore(
  ctx: PgContext,
): Pick<
  Store,
  | 'getProfile'
  | 'updateProfile'
  | 'listAddresses'
  | 'createAddress'
  | 'updateAddress'
  | 'deleteAddress'
  | 'createReview'
  | 'listAllReviews'
  | 'setReviewPublished'
> {
  return {
    async getProfile(userId: string): Promise<Profile | null> {
      const row = await ctx.one<ProfileRow>(
        'select id, full_name, phone, role, created_at, updated_at from public.profiles where id = $1',
        [userId],
      );
      return row ? mapProfile(row) : null;
    },

    async updateProfile(userId: string, input: ProfileUpdate): Promise<Profile> {
      const row = await ctx.one<ProfileRow>(
        `insert into public.profiles as profile (id, full_name, phone, role)
         values ($1, coalesce($2::text, ''), coalesce($3::text, ''), 'customer')
         on conflict (id) do update set
           full_name = coalesce($2::text, profile.full_name),
           phone = coalesce($3::text, profile.phone)
         returning id, full_name, phone, role, created_at, updated_at`,
        [userId, input.full_name ?? null, input.phone ?? null],
      );
      return mapProfile(row!);
    },

    async listAddresses(userId: string): Promise<Address[]> {
      const rows = await ctx.query<AddressRow>(
        `select * from public.addresses where user_id = $1
         order by is_default desc, created_at desc`,
        [userId],
      );
      return rows.map(mapAddress);
    },

    async createAddress(userId: string, input: AddressInput): Promise<Address> {
      const countRow = await ctx.one<{ count: number }>(
        'select count(*)::int as count from public.addresses where user_id = $1',
        [userId],
      );
      const makeDefault = input.is_default || (countRow?.count ?? 0) === 0;
      const client = await ctx.pool.connect();
      try {
        await client.query('begin');
        if (makeDefault) {
          await client.query('update public.addresses set is_default = false where user_id = $1', [
            userId,
          ]);
        }
        const inserted = await client.query<AddressRow>(
          `insert into public.addresses
            (user_id, label, recipient_name, phone, province, district, municipality, ward, street_address, landmark, is_default)
           values ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
           returning *`,
          [
            userId,
            input.label,
            input.recipient_name,
            input.phone,
            input.province,
            input.district,
            input.municipality,
            input.ward,
            input.street_address,
            input.landmark ?? null,
            makeDefault,
          ],
        );
        await client.query('commit');
        return mapAddress(inserted.rows[0]!);
      } catch (error) {
        await client.query('rollback');
        throw error;
      } finally {
        client.release();
      }
    },

    async updateAddress(
      userId: string,
      id: string,
      input: Partial<AddressInput>,
    ): Promise<Address | null> {
      if (input.is_default) {
        await ctx.query(
          'update public.addresses set is_default = false where user_id = $1 and id <> $2',
          [userId, id],
        );
      }
      const allowed = [
        'label',
        'recipient_name',
        'phone',
        'province',
        'district',
        'municipality',
        'ward',
        'street_address',
        'landmark',
        'is_default',
      ] as const;
      const sets: string[] = [];
      const values: unknown[] = [];
      for (const column of allowed) {
        const value = (input as Record<string, unknown>)[column];
        if (value !== undefined) {
          values.push(value);
          sets.push(`${column} = $${values.length}`);
        }
      }
      if (sets.length === 0) {
        const existing = await ctx.one<AddressRow>(
          'select * from public.addresses where id = $1 and user_id = $2',
          [id, userId],
        );
        return existing ? mapAddress(existing) : null;
      }
      const row = await ctx.one<AddressRow>(
        `update public.addresses set ${sets.join(', ')}
         where id = $${values.length + 1} and user_id = $${values.length + 2}
         returning *`,
        [...values, id, userId],
      );
      return row ? mapAddress(row) : null;
    },

    async deleteAddress(userId: string, id: string): Promise<boolean> {
      const row = await ctx.one<{ id: string }>(
        'delete from public.addresses where id = $1 and user_id = $2 returning id',
        [id, userId],
      );
      return Boolean(row);
    },

    async createReview(userId: string, input: ReviewInput): Promise<Review> {
      const purchase = await ctx.one<{ ok: number }>(
        `select 1 as ok from public.orders o
         join public.order_items oi on oi.order_id = o.id
         where o.user_id = $1 and o.status = 'delivered' and oi.product_id = $2
         limit 1`,
        [userId, input.product_id],
      );
      if (!purchase) {
        throw new Error('FORBIDDEN: only customers who received this product can leave a review.');
      }
      const existing = await ctx.one<{ id: string }>(
        'select id from public.reviews where product_id = $1 and user_id = $2',
        [input.product_id, userId],
      );
      if (existing) throw new Error('DUPLICATE: you have already reviewed this product.');
      const row = await ctx.one<ReviewRow>(
        `insert into public.reviews (product_id, user_id, rating, title, body)
         values ($1, $2, $3, $4, $5) returning *`,
        [input.product_id, userId, input.rating, input.title?.trim() || null, input.body],
      );
      return mapReview(row!);
    },

    async listAllReviews(): Promise<Review[]> {
      const row = await ctx.one<{ result: Review[] }>(
        'select public.admin_list_reviews() as result',
      );
      return row?.result ?? [];
    },

    async setReviewPublished(id: string, isPublished: boolean): Promise<Review | null> {
      const row = await ctx.one<ReviewRow>(
        'update public.reviews set is_published = $1 where id = $2 returning *',
        [isPublished, id],
      );
      return row ? mapReview(row) : null;
    },
  };
}
