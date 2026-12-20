import type {
  AdminProductsQuery,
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
  Review,
  StoreSettings,
  VariantInput,
  VariantUpdate,
} from '@store/shared';
import type { Store } from '../../src/data/store';
import {
  buildDetail,
  buildSummary,
  clone,
  memError,
  nowIso,
  primaryImage,
  productVariants,
  sortedImages,
} from './memory-helpers';
import type { MemoryProduct, MemoryState } from './memory-state';

function paginate<T>(items: T[], page: number, pageSize: number): Paginated<T> {
  const total = items.length;
  const safePage = Math.max(1, page);
  const safeSize = Math.max(1, pageSize);
  return {
    items: items.slice((safePage - 1) * safeSize, safePage * safeSize),
    page: safePage,
    pageSize: safeSize,
    total,
    totalPages: Math.max(1, Math.ceil(total / safeSize)),
  };
}

function categoryMatches(state: MemoryState, product: MemoryProduct, slug: string): boolean {
  if (!product.category_id) return false;
  const category = state.categories.find((entry) => entry.id === product.category_id);
  if (!category) return false;
  if (category.slug === slug) return true;
  if (!category.parent_id) return false;
  const parent = state.categories.find((entry) => entry.id === category.parent_id);
  return parent?.slug === slug;
}

export function memoryCatalogStore(
  state: MemoryState,
): Pick<
  Store,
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
  const publicProducts = () =>
    state.products.filter(
      (product) =>
        product.status === 'active' &&
        productVariants(state, product.id).some((variant) => variant.is_active),
    );

  return {
    async listProducts(query: ProductsQuery): Promise<Paginated<ProductSummary>> {
      const search = query.q?.trim().toLowerCase() ?? '';
      const categorySlug = query.category ?? null;
      let items = publicProducts().filter((product) => {
        if (
          search &&
          !product.name.toLowerCase().includes(search) &&
          !product.description.toLowerCase().includes(search)
        ) {
          return false;
        }
        if (categorySlug && !categoryMatches(state, product, categorySlug)) return false;
        if (query.featured && !product.is_featured) return false;
        return true;
      });
      const summaries = items.map((product) => buildSummary(state, product));
      const sort = query.sort ?? 'newest';
      const createdAt = new Map(items.map((product) => [product.id, product.created_at]));
      summaries.sort((a, b) => {
        if (sort === 'price_asc') return a.price_min - b.price_min;
        if (sort === 'price_desc') return b.price_max - a.price_max;
        if (sort === 'name_asc') return a.name.localeCompare(b.name);
        return (createdAt.get(b.id) ?? '').localeCompare(createdAt.get(a.id) ?? '');
      });
      items = [];
      return paginate(clone(summaries), query.page ?? 1, query.pageSize ?? 12);
    },

    async getProductBySlug(slug: string): Promise<ProductDetail | null> {
      const product = state.products.find(
        (entry) => entry.slug === slug.trim().toLowerCase() && entry.status === 'active',
      );
      return product ? clone(buildDetail(state, product, true)) : null;
    },

    async listCategories(options?: { includeInactive?: boolean }): Promise<Category[]> {
      return clone(
        state.categories
          .filter((category) => options?.includeInactive || category.is_active)
          .sort((a, b) => a.sort_order - b.sort_order || a.name.localeCompare(b.name))
          .map((category) => {
            const productCount = publicProducts().filter(
              (product) => product.category_id === category.id,
            ).length;
            return { ...category, product_count: productCount };
          }),
      );
    },

    async getSettings(): Promise<StoreSettings> {
      return clone(state.settings);
    },

    async updateSettings(input): Promise<StoreSettings> {
      state.settings = { ...state.settings, ...input, updated_at: nowIso(state) };
      return clone(state.settings);
    },

    async listProductReviews(productId: string): Promise<Review[]> {
      return clone(
        state.reviews
          .filter((review) => review.product_id === productId && review.is_published)
          .sort((a, b) => b.created_at.localeCompare(a.created_at))
          .map((review) => ({
            ...review,
            reviewer_name: state.profiles.get(review.user_id)?.full_name.trim() || 'Verified buyer',
          })),
      );
    },

    async adminListProducts(query: AdminProductsQuery): Promise<Paginated<ProductSummary>> {
      const search = query.q?.trim().toLowerCase() ?? '';
      const items = state.products
        .filter((product) => {
          if (query.status && product.status !== query.status) return false;
          if (
            search &&
            !product.name.toLowerCase().includes(search) &&
            !product.slug.toLowerCase().includes(search)
          ) {
            return false;
          }
          if (query.category && !categoryMatches(state, product, query.category)) return false;
          return true;
        })
        .sort((a, b) => b.created_at.localeCompare(a.created_at))
        .map((product) => buildSummary(state, product));
      return paginate(clone(items), query.page ?? 1, query.pageSize ?? 20);
    },

    async adminGetProduct(id: string): Promise<ProductDetail | null> {
      const product = state.products.find((entry) => entry.id === id);
      return product ? clone(buildDetail(state, product, false)) : null;
    },

    async createProduct(input: ProductInput): Promise<ProductDetail> {
      if (state.products.some((product) => product.slug === input.slug)) {
        throw memError('DUPLICATE', 'A product with this slug already exists.');
      }
      if (
        input.category_id &&
        !state.categories.some((category) => category.id === input.category_id)
      ) {
        throw memError('NOT_FOUND', 'Category does not exist.');
      }
      const now = nowIso(state);
      const product: MemoryProduct = {
        id: crypto.randomUUID(),
        category_id: input.category_id,
        name: input.name,
        slug: input.slug,
        description: input.description,
        status: input.status,
        is_featured: input.is_featured,
        created_at: now,
        updated_at: now,
      };
      state.products.push(product);
      return clone(buildDetail(state, product, false));
    },

    async updateProduct(id: string, input: ProductUpdate): Promise<ProductDetail> {
      const product = state.products.find((entry) => entry.id === id);
      if (!product) throw memError('NOT_FOUND', 'Product does not exist.');
      if (
        input.slug &&
        state.products.some((entry) => entry.slug === input.slug && entry.id !== id)
      ) {
        throw memError('DUPLICATE', 'A product with this slug already exists.');
      }
      Object.assign(product, input, { updated_at: nowIso(state) });
      return clone(buildDetail(state, product, false));
    },

    async deleteProduct(id: string): Promise<void> {
      const index = state.products.findIndex((entry) => entry.id === id);
      if (index === -1) throw memError('NOT_FOUND', 'Product does not exist.');
      const variantIds = new Set(productVariants(state, id).map((variant) => variant.id));
      state.products.splice(index, 1);
      state.variants = state.variants.filter((variant) => variant.product_id !== id);
      state.images = state.images.filter((image) => image.product_id !== id);
      // Past order snapshots are intentionally left untouched (no FK links in the database).
      for (const entries of state.carts.values()) {
        for (let i = entries.length - 1; i >= 0; i -= 1) {
          if (variantIds.has(entries[i]!.variant_id)) entries.splice(i, 1);
        }
      }
    },

    async createVariant(productId: string, input: VariantInput): Promise<ProductVariant> {
      const product = state.products.find((entry) => entry.id === productId);
      if (!product) throw memError('NOT_FOUND', 'Product does not exist.');
      if (state.variants.some((variant) => variant.sku === input.sku)) {
        throw memError('DUPLICATE', 'SKU already exists.');
      }
      if (
        state.variants.some(
          (variant) =>
            variant.product_id === productId &&
            variant.size === input.size &&
            variant.color === input.color,
        )
      ) {
        throw memError('DUPLICATE', 'A variant with this size and colour already exists.');
      }
      const now = nowIso(state);
      const variant: ProductVariant = {
        id: crypto.randomUUID(),
        product_id: productId,
        sku: input.sku,
        size: input.size,
        color: input.color,
        color_hex: input.color_hex,
        price: input.price,
        stock: input.stock,
        is_active: input.is_active,
        created_at: now,
        updated_at: now,
      };
      state.variants.push(variant);
      return clone(variant);
    },

    async updateVariant(id: string, input: VariantUpdate): Promise<ProductVariant> {
      const variant = state.variants.find((entry) => entry.id === id);
      if (!variant) throw memError('NOT_FOUND', 'Variant does not exist.');
      if (input.sku && state.variants.some((entry) => entry.sku === input.sku && entry.id !== id)) {
        throw memError('DUPLICATE', 'SKU already exists.');
      }
      const nextSize = input.size ?? variant.size;
      const nextColor = input.color ?? variant.color;
      if (
        state.variants.some(
          (entry) =>
            entry.id !== id &&
            entry.product_id === variant.product_id &&
            entry.size === nextSize &&
            entry.color === nextColor,
        )
      ) {
        throw memError('DUPLICATE', 'A variant with this size and colour already exists.');
      }
      Object.assign(variant, input, { updated_at: nowIso(state) });
      return clone(variant);
    },

    async deleteVariant(id: string): Promise<void> {
      const index = state.variants.findIndex((entry) => entry.id === id);
      if (index === -1) throw memError('NOT_FOUND', 'Variant does not exist.');
      state.variants.splice(index, 1);
      // Past order snapshots keep their original product/variant ids and details.
      for (const entries of state.carts.values()) {
        for (let i = entries.length - 1; i >= 0; i -= 1) {
          if (entries[i]!.variant_id === id) entries.splice(i, 1);
        }
      }
    },

    async addProductImage(productId: string, input): Promise<ProductImage> {
      if (!state.products.some((entry) => entry.id === productId)) {
        throw memError('NOT_FOUND', 'Product does not exist.');
      }
      const image: ProductImage = {
        id: crypto.randomUUID(),
        product_id: productId,
        storage_path: input.storage_path,
        url: state.mediaUrl(input.storage_path),
        alt_text: input.alt_text,
        sort_order: input.sort_order,
        created_at: nowIso(state),
      };
      state.images.push(image);
      return clone(image);
    },

    async deleteProductImage(productId: string, imageId: string): Promise<ProductImage | null> {
      const index = state.images.findIndex(
        (entry) => entry.id === imageId && entry.product_id === productId,
      );
      if (index === -1) return null;
      const [removed] = state.images.splice(index, 1);
      return clone(removed!);
    },

    async createCategory(input: CategoryInput): Promise<Category> {
      if (state.categories.some((category) => category.slug === input.slug)) {
        throw memError('DUPLICATE', 'A category with this slug already exists.');
      }
      if (
        input.parent_id &&
        !state.categories.some((category) => category.id === input.parent_id)
      ) {
        throw memError('NOT_FOUND', 'Parent category does not exist.');
      }
      const now = nowIso(state);
      const category: Category = {
        id: crypto.randomUUID(),
        name: input.name,
        slug: input.slug,
        description: input.description,
        parent_id: input.parent_id,
        image_url: input.image_url,
        is_active: input.is_active,
        sort_order: input.sort_order,
        created_at: now,
        updated_at: now,
        product_count: 0,
      };
      state.categories.push(category);
      return clone(category);
    },

    async updateCategory(id: string, input: CategoryUpdate): Promise<Category> {
      const category = state.categories.find((entry) => entry.id === id);
      if (!category) throw memError('NOT_FOUND', 'Category does not exist.');
      if (
        input.slug &&
        state.categories.some((entry) => entry.slug === input.slug && entry.id !== id)
      ) {
        throw memError('DUPLICATE', 'A category with this slug already exists.');
      }
      if (input.parent_id === id) {
        throw memError('VALIDATION_ERROR', 'A category cannot be its own parent.');
      }
      Object.assign(category, input, { updated_at: nowIso(state) });
      return clone(category);
    },

    async deleteCategory(id: string): Promise<void> {
      const index = state.categories.findIndex((entry) => entry.id === id);
      if (index === -1) throw memError('NOT_FOUND', 'Category does not exist.');
      state.categories.splice(index, 1);
      for (const product of state.products) {
        if (product.category_id === id) product.category_id = null;
      }
      for (const category of state.categories) {
        if (category.parent_id === id) category.parent_id = null;
      }
    },
  };
}

export { primaryImage, sortedImages };
