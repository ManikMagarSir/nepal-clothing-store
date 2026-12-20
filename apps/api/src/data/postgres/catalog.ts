import type {
  Category,
  CategoryInput,
  CategoryUpdate,
  Paginated,
  ProductDetail,
  ProductImage,
  ProductInput,
  ProductSummary,
  ProductUpdate,
  ProductVariant,
  ProductsQuery,
  AdminProductsQuery,
  Review,
  StoreSettings,
  VariantInput,
  VariantUpdate,
} from '@store/shared';
import type { AccountRecord, CreateAccountInput, Store } from '../store';
import { SETTINGS_COLUMNS, iso, notFoundError, type PgContext } from './context';

interface CategoryRow {
  id: string;
  name: string;
  slug: string;
  description: string;
  parent_id: string | null;
  image_url: string | null;
  is_active: boolean;
  sort_order: number;
  created_at: Date | string;
  updated_at: Date | string;
}

interface VariantRow {
  id: string;
  product_id: string;
  sku: string;
  size: string;
  color: string;
  color_hex: string | null;
  price: string | number;
  stock: number;
  is_active: boolean;
  created_at: Date | string;
  updated_at: Date | string;
}

interface ImageRow {
  id: string;
  product_id: string;
  storage_path: string;
  alt_text: string;
  sort_order: number;
  created_at: Date | string;
}

interface SettingsRow {
  store_name: string;
  delivery_fee: string | number;
  free_delivery_threshold: string | number | null;
  cod_enabled: boolean;
  online_payments_enabled: boolean;
  delivery_districts: string[] | null;
  delivery_note: string;
  returns_policy: string;
  privacy_policy: string;
  support_phone: string;
  support_email: string;
  updated_at: Date | string;
}

interface AccountRow {
  id: string;
  email: string;
  password_hash: string;
  role: 'customer' | 'admin';
  full_name: string;
  phone: string;
}

function mapVariant(row: VariantRow): ProductVariant {
  return {
    id: row.id,
    product_id: row.product_id,
    sku: row.sku,
    size: row.size,
    color: row.color,
    color_hex: row.color_hex,
    price: Number(row.price),
    stock: Number(row.stock),
    is_active: row.is_active,
    created_at: iso(row.created_at),
    updated_at: iso(row.updated_at),
  };
}

function mapCategory(row: CategoryRow, productCount?: number): Category {
  return {
    id: row.id,
    name: row.name,
    slug: row.slug,
    description: row.description,
    parent_id: row.parent_id,
    image_url: row.image_url,
    is_active: row.is_active,
    sort_order: row.sort_order,
    created_at: iso(row.created_at),
    updated_at: iso(row.updated_at),
    ...(productCount === undefined ? {} : { product_count: productCount }),
  };
}

function mapSettings(row: SettingsRow): StoreSettings {
  return {
    store_name: row.store_name,
    delivery_fee: Number(row.delivery_fee),
    free_delivery_threshold:
      row.free_delivery_threshold === null ? null : Number(row.free_delivery_threshold),
    cod_enabled: row.cod_enabled,
    online_payments_enabled: row.online_payments_enabled,
    delivery_districts: row.delivery_districts,
    delivery_note: row.delivery_note,
    returns_policy: row.returns_policy,
    privacy_policy: row.privacy_policy,
    support_phone: row.support_phone,
    support_email: row.support_email,
    updated_at: iso(row.updated_at),
  };
}

function buildUpdate(
  input: Record<string, unknown>,
  allowed: readonly string[],
  startIndex = 1,
): { clause: string; values: unknown[] } | null {
  const values: unknown[] = [];
  const sets: string[] = [];
  for (const column of allowed) {
    const value = input[column];
    if (value !== undefined) {
      values.push(value);
      sets.push(`${column} = $${startIndex + values.length - 1}`);
    }
  }
  if (sets.length === 0) return null;
  return { clause: sets.join(', '), values };
}

export function postgresCatalogStore(
  ctx: PgContext,
): Pick<
  Store,
  | 'findAccountByEmail'
  | 'createAccount'
  | 'listProducts'
  | 'getProductBySlug'
  | 'listCategories'
  | 'getSettings'
  | 'listProductReviews'
  | 'adminListProducts'
  | 'adminGetProduct'
  | 'createProduct'
  | 'updateProduct'
  | 'deleteProduct'
  | 'createVariant'
  | 'updateVariant'
  | 'deleteVariant'
  | 'addProductImage'
  | 'deleteProductImage'
  | 'createCategory'
  | 'updateCategory'
  | 'deleteCategory'
  | 'updateSettings'
> {
  async function adminGetProduct(id: string): Promise<ProductDetail | null> {
    const row = await ctx.one<{ result: ProductDetail | null }>(
      'select public.get_admin_product($1::uuid) as result',
      [id],
    );
    return row?.result ? ctx.decorateMedia(row.result) : null;
  }

  return {
    async findAccountByEmail(email: string): Promise<AccountRecord | null> {
      return ctx.one<AccountRow>(
        `select u.id, u.email, u.password_hash, p.role, p.full_name, p.phone
         from public.users u join public.profiles p on p.id = u.id
         where u.email = $1`,
        [email.trim().toLowerCase()],
      );
    },

    async createAccount(input: CreateAccountInput): Promise<AccountRecord> {
      const client = await ctx.pool.connect();
      try {
        await client.query('begin');
        const inserted = await client.query<{ id: string }>(
          'insert into public.users (email, password_hash) values ($1, $2) returning id',
          [input.email.trim().toLowerCase(), input.password_hash],
        );
        const id = inserted.rows[0]!.id;
        const profile = await client.query<{
          role: 'customer' | 'admin';
          full_name: string;
          phone: string;
        }>(
          `update public.profiles set full_name = $2, phone = $3 where id = $1
           returning role, full_name, phone`,
          [id, input.full_name, input.phone],
        );
        await client.query('commit');
        const row = profile.rows[0]!;
        return {
          id,
          email: input.email.trim().toLowerCase(),
          password_hash: input.password_hash,
          full_name: row.full_name,
          phone: row.phone,
          role: row.role,
        };
      } catch (error) {
        await client.query('rollback');
        throw error;
      } finally {
        client.release();
      }
    },

    async listProducts(query: ProductsQuery): Promise<Paginated<ProductSummary>> {
      const row = await ctx.one<{ result: Paginated<ProductSummary> }>(
        'select public.list_storefront_products($1::text, $2::text, $3::text, $4::int, $5::int, $6::boolean) as result',
        [
          query.q?.trim() || null,
          query.category ?? null,
          query.sort ?? 'newest',
          query.page ?? 1,
          query.pageSize ?? 12,
          query.featured ?? false,
        ],
      );
      return ctx.decorateMedia(row!.result);
    },

    async getProductBySlug(slug: string): Promise<ProductDetail | null> {
      const row = await ctx.one<{ result: ProductDetail | null }>(
        'select public.get_storefront_product($1::text) as result',
        [slug],
      );
      return row?.result ? ctx.decorateMedia(row.result) : null;
    },

    async listCategories(options?: { includeInactive?: boolean }): Promise<Category[]> {
      const row = await ctx.one<{ result: Category[] }>(
        'select public.list_storefront_categories($1::boolean) as result',
        [options?.includeInactive ?? false],
      );
      return row?.result ?? [];
    },

    async getSettings(): Promise<StoreSettings> {
      const row = await ctx.one<SettingsRow>('select * from public.store_settings where id = 1');
      if (!row) throw new Error('INTERNAL_ERROR: store settings are missing');
      return mapSettings(row);
    },

    async updateSettings(input): Promise<StoreSettings> {
      const update = buildUpdate(input as Record<string, unknown>, SETTINGS_COLUMNS, 1);
      if (!update) {
        const row = await ctx.one<SettingsRow>('select * from public.store_settings where id = 1');
        if (!row) throw new Error('INTERNAL_ERROR: store settings are missing');
        return mapSettings(row);
      }
      const row = await ctx.one<SettingsRow>(
        `update public.store_settings set ${update.clause} where id = 1 returning *`,
        update.values,
      );
      if (!row) throw new Error('INTERNAL_ERROR: store settings are missing');
      return mapSettings(row);
    },

    async listProductReviews(productId: string): Promise<Review[]> {
      const row = await ctx.one<{ result: Review[] }>(
        'select public.list_product_reviews($1::uuid) as result',
        [productId],
      );
      return row?.result ?? [];
    },

    async adminListProducts(query: AdminProductsQuery): Promise<Paginated<ProductSummary>> {
      const row = await ctx.one<{ result: Paginated<ProductSummary> }>(
        'select public.list_admin_products($1::text, $2::text, $3::text, $4::int, $5::int) as result',
        [
          query.q?.trim() || null,
          query.status ?? null,
          query.category ?? null,
          query.page ?? 1,
          query.pageSize ?? 20,
        ],
      );
      return ctx.decorateMedia(row!.result);
    },

    adminGetProduct,

    async createProduct(input: ProductInput): Promise<ProductDetail> {
      const row = await ctx.one<{ id: string }>(
        `insert into public.products (name, slug, description, category_id, status, is_featured)
         values ($1, $2, $3, $4, $5, $6) returning id`,
        [
          input.name,
          input.slug,
          input.description,
          input.category_id,
          input.status,
          input.is_featured,
        ],
      );
      const product = await adminGetProduct(row!.id);
      if (!product) throw notFoundError('Product was not created');
      return product;
    },

    async updateProduct(id: string, input: ProductUpdate): Promise<ProductDetail> {
      const update = buildUpdate(input as Record<string, unknown>, [
        'name',
        'slug',
        'description',
        'category_id',
        'status',
        'is_featured',
      ]);
      if (update) {
        const row = await ctx.one<{ id: string }>(
          `update public.products set ${update.clause} where id = $${update.values.length + 1} returning id`,
          [...update.values, id],
        );
        if (!row) throw notFoundError('Product does not exist');
      } else if (!(await ctx.one('select id from public.products where id = $1', [id]))) {
        throw notFoundError('Product does not exist');
      }
      const product = await adminGetProduct(id);
      if (!product) throw notFoundError('Product does not exist');
      return product;
    },

    async deleteProduct(id: string): Promise<void> {
      const row = await ctx.one('delete from public.products where id = $1 returning id', [id]);
      if (!row) throw notFoundError('Product does not exist');
    },

    async createVariant(productId: string, input: VariantInput): Promise<ProductVariant> {
      if (!(await ctx.one('select id from public.products where id = $1', [productId]))) {
        throw notFoundError('Product does not exist');
      }
      const row = await ctx.one<VariantRow>(
        `insert into public.product_variants (product_id, sku, size, color, color_hex, price, stock, is_active)
         values ($1, $2, $3, $4, $5, $6, $7, $8) returning *`,
        [
          productId,
          input.sku,
          input.size,
          input.color,
          input.color_hex,
          input.price,
          input.stock,
          input.is_active,
        ],
      );
      return mapVariant(row!);
    },

    async updateVariant(id: string, input: VariantUpdate): Promise<ProductVariant> {
      const update = buildUpdate(input as Record<string, unknown>, [
        'sku',
        'size',
        'color',
        'color_hex',
        'price',
        'stock',
        'is_active',
      ]);
      if (!update) {
        const existing = await ctx.one<VariantRow>(
          'select * from public.product_variants where id = $1',
          [id],
        );
        if (!existing) throw notFoundError('Variant does not exist');
        return mapVariant(existing);
      }
      const row = await ctx.one<VariantRow>(
        `update public.product_variants set ${update.clause} where id = $${update.values.length + 1} returning *`,
        [...update.values, id],
      );
      if (!row) throw notFoundError('Variant does not exist');
      return mapVariant(row);
    },

    async deleteVariant(id: string): Promise<void> {
      const row = await ctx.one('delete from public.product_variants where id = $1 returning id', [
        id,
      ]);
      if (!row) throw notFoundError('Variant does not exist');
    },

    async addProductImage(productId, input): Promise<ProductImage> {
      if (!(await ctx.one('select id from public.products where id = $1', [productId]))) {
        throw notFoundError('Product does not exist');
      }
      const row = await ctx.one<ImageRow>(
        `insert into public.product_images (product_id, storage_path, alt_text, sort_order)
         values ($1, $2, $3, $4) returning *`,
        [productId, input.storage_path, input.alt_text, input.sort_order],
      );
      return ctx.decorateMedia({
        ...row!,
        created_at: iso(row!.created_at),
        url: row!.storage_path,
      });
    },

    async deleteProductImage(productId: string, imageId: string): Promise<ProductImage | null> {
      const row = await ctx.one<ImageRow>(
        'delete from public.product_images where id = $1 and product_id = $2 returning *',
        [imageId, productId],
      );
      if (!row) return null;
      return ctx.decorateMedia({ ...row, created_at: iso(row.created_at), url: row.storage_path });
    },

    async createCategory(input: CategoryInput): Promise<Category> {
      const row = await ctx.one<CategoryRow>(
        `insert into public.categories (name, slug, description, parent_id, image_url, is_active, sort_order)
         values ($1, $2, $3, $4, $5, $6, $7) returning *`,
        [
          input.name,
          input.slug,
          input.description,
          input.parent_id,
          input.image_url,
          input.is_active,
          input.sort_order,
        ],
      );
      return mapCategory(row!, 0);
    },

    async updateCategory(id: string, input: CategoryUpdate): Promise<Category> {
      const update = buildUpdate(input as Record<string, unknown>, [
        'name',
        'slug',
        'description',
        'parent_id',
        'image_url',
        'is_active',
        'sort_order',
      ]);
      if (!update) {
        const existing = await ctx.one<CategoryRow>(
          'select * from public.categories where id = $1',
          [id],
        );
        if (!existing) throw notFoundError('Category does not exist');
        return mapCategory(existing);
      }
      const row = await ctx.one<CategoryRow>(
        `update public.categories set ${update.clause} where id = $${update.values.length + 1} returning *`,
        [...update.values, id],
      );
      if (!row) throw notFoundError('Category does not exist');
      return mapCategory(row);
    },

    async deleteCategory(id: string): Promise<void> {
      const row = await ctx.one('delete from public.categories where id = $1 returning id', [id]);
      if (!row) throw notFoundError('Category does not exist');
    },
  };
}
