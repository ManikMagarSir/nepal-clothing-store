import { Hono } from 'hono';
import {
  IMAGE_MIME_TYPES,
  MAX_IMAGE_BYTES,
  adminOrdersQuerySchema,
  adminProductsQuerySchema,
  adminReviewUpdateSchema,
  categoryInputSchema,
  categoryUpdateSchema,
  imageMetaSchema,
  orderStatusUpdateSchema,
  productInputSchema,
  productUpdateSchema,
  settingsUpdateSchema,
  variantInputSchema,
  variantUpdateSchema,
} from '@store/shared';
import type { ResolvedDependencies } from '../deps';
import { badRequest, notFound } from '../lib/errors';
import { parseJsonBody, parseQuery, parseWith } from '../lib/http';
import { requireAdmin, uuidParam } from './helpers';

const EXTENSION_BY_MIME: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
};

export function adminRoutes(deps: ResolvedDependencies): Hono<{ Variables: { adminId: string } }> {
  const routes = new Hono<{ Variables: { adminId: string } }>();

  routes.use('*', async (c, next) => {
    const admin = await requireAdmin(c, deps);
    c.set('adminId', admin.id);
    await next();
  });

  routes.get('/dashboard', async (c) => {
    const dashboard = await deps.store.getDashboard();
    return c.json({ dashboard });
  });

  // Products
  routes.get('/products', async (c) => {
    const query = parseQuery(c, adminProductsQuerySchema);
    return c.json(await deps.store.adminListProducts(query));
  });

  routes.post('/products', async (c) => {
    const input = await parseJsonBody(c, productInputSchema);
    const product = await deps.store.createProduct(input);
    return c.json({ product }, 201);
  });

  routes.get('/products/:id', async (c) => {
    const product = await deps.store.adminGetProduct(uuidParam(c, 'id'));
    if (!product) throw notFound('Product not found.');
    return c.json({ product });
  });

  routes.patch('/products/:id', async (c) => {
    const input = await parseJsonBody(c, productUpdateSchema);
    const product = await deps.store.updateProduct(uuidParam(c, 'id'), input);
    return c.json({ product });
  });

  routes.delete('/products/:id', async (c) => {
    const productId = uuidParam(c, 'id');
    const product = await deps.store.adminGetProduct(productId);
    if (!product) throw notFound('Product not found.');
    await deps.store.deleteProduct(productId);
    for (const image of product.images) {
      try {
        await deps.storage.remove(image.storage_path);
      } catch (error) {
        console.warn('Failed to remove image file from storage', error);
      }
    }
    return c.body(null, 204);
  });

  routes.post('/products/:id/images', async (c) => {
    const productId = uuidParam(c, 'id');
    const product = await deps.store.adminGetProduct(productId);
    if (!product) throw notFound('Product not found.');

    let form: FormData;
    try {
      form = await c.req.formData();
    } catch {
      throw badRequest('Upload the image as multipart/form-data.');
    }
    const fileValue = form.get('file');
    const isFile =
      typeof fileValue === 'object' &&
      fileValue !== null &&
      typeof (fileValue as Blob).arrayBuffer === 'function' &&
      typeof (fileValue as Blob).type === 'string';
    if (!isFile) throw badRequest('An image file is required.');
    const file = fileValue as File;
    if (!(IMAGE_MIME_TYPES as readonly string[]).includes(file.type)) {
      throw badRequest('Only JPEG, PNG or WebP images are allowed.');
    }
    if (file.size <= 0 || file.size > MAX_IMAGE_BYTES) {
      throw badRequest('Images must be smaller than 5 MB.');
    }
    const metaRaw = form.get('sort_order');
    const meta = parseWith(imageMetaSchema, {
      alt_text: typeof form.get('alt_text') === 'string' ? form.get('alt_text') : '',
      sort_order: typeof metaRaw === 'string' && metaRaw.trim() !== '' ? Number(metaRaw) : 0,
    });

    const extension = EXTENSION_BY_MIME[file.type] ?? 'bin';
    const storagePath = `products/${productId}/${crypto.randomUUID()}.${extension}`;
    await deps.storage.upload(storagePath, await file.arrayBuffer(), file.type);
    try {
      const image = await deps.store.addProductImage(productId, {
        storage_path: storagePath,
        alt_text: meta.alt_text,
        sort_order: meta.sort_order,
      });
      return c.json({ image }, 201);
    } catch (error) {
      try {
        await deps.storage.remove(storagePath);
      } catch (cleanupError) {
        console.warn('Failed to remove orphaned upload', cleanupError);
      }
      throw error;
    }
  });

  routes.delete('/products/:id/images/:imageId', async (c) => {
    const productId = uuidParam(c, 'id');
    const imageId = uuidParam(c, 'imageId');
    const image = await deps.store.deleteProductImage(productId, imageId);
    if (!image) throw notFound('Image not found.');
    try {
      await deps.storage.remove(image.storage_path);
    } catch (error) {
      console.warn('Failed to remove image file from storage', error);
    }
    return c.body(null, 204);
  });

  // Variants
  routes.post('/products/:id/variants', async (c) => {
    const productId = uuidParam(c, 'id');
    const input = await parseJsonBody(c, variantInputSchema);
    const variant = await deps.store.createVariant(productId, input);
    return c.json({ variant }, 201);
  });

  routes.patch('/variants/:id', async (c) => {
    const input = await parseJsonBody(c, variantUpdateSchema);
    const variant = await deps.store.updateVariant(uuidParam(c, 'id'), input);
    return c.json({ variant });
  });

  routes.delete('/variants/:id', async (c) => {
    await deps.store.deleteVariant(uuidParam(c, 'id'));
    return c.body(null, 204);
  });

  // Categories
  routes.get('/categories', async (c) => {
    const items = await deps.store.listCategories({ includeInactive: true });
    return c.json({ items });
  });

  routes.post('/categories', async (c) => {
    const input = await parseJsonBody(c, categoryInputSchema);
    const category = await deps.store.createCategory(input);
    return c.json({ category }, 201);
  });

  routes.patch('/categories/:id', async (c) => {
    const input = await parseJsonBody(c, categoryUpdateSchema);
    const category = await deps.store.updateCategory(uuidParam(c, 'id'), input);
    return c.json({ category });
  });

  routes.delete('/categories/:id', async (c) => {
    await deps.store.deleteCategory(uuidParam(c, 'id'));
    return c.body(null, 204);
  });

  // Orders
  routes.get('/orders', async (c) => {
    const query = parseQuery(c, adminOrdersQuerySchema);
    return c.json(await deps.store.adminListOrders(query));
  });

  routes.get('/orders/:id', async (c) => {
    const order = await deps.store.adminGetOrder(uuidParam(c, 'id'));
    if (!order) throw notFound('Order not found.');
    return c.json({ order });
  });

  routes.patch('/orders/:id/status', async (c) => {
    const orderId = uuidParam(c, 'id');
    const input = await parseJsonBody(c, orderStatusUpdateSchema);
    const order = await deps.store.updateOrderStatus(
      orderId,
      input.status,
      input.note ?? null,
      c.get('adminId'),
    );
    return c.json({ order });
  });

  routes.post('/orders/:id/confirm-cod', async (c) => {
    const orderId = uuidParam(c, 'id');
    const order = await deps.store.confirmCodPayment(orderId, c.get('adminId'));
    return c.json({ order });
  });

  // Settings
  routes.get('/settings', async (c) => {
    const settings = await deps.store.getSettings();
    return c.json({ settings });
  });

  routes.patch('/settings', async (c) => {
    const input = await parseJsonBody(c, settingsUpdateSchema);
    const settings = await deps.store.updateSettings(input);
    return c.json({ settings });
  });

  // Reviews
  routes.get('/reviews', async (c) => {
    const items = await deps.store.listAllReviews();
    return c.json({ items });
  });

  routes.patch('/reviews/:id', async (c) => {
    const reviewId = uuidParam(c, 'id');
    const input = await parseJsonBody(c, adminReviewUpdateSchema);
    const review = await deps.store.setReviewPublished(reviewId, input.is_published);
    if (!review) throw notFound('Review not found.');
    return c.json({ review });
  });

  return routes;
}
