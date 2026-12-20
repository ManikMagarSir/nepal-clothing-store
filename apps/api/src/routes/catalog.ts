import { Hono } from 'hono';
import { productsQuerySchema, slugSchema } from '@store/shared';
import type { AppDependencies } from '../deps';
import { notFound } from '../lib/errors';
import { parseQuery, parseWith } from '../lib/http';

export function catalogRoutes(deps: AppDependencies): Hono {
  const routes = new Hono();

  routes.get('/products', async (c) => {
    const query = parseQuery(c, productsQuerySchema);
    const result = await deps.store.listProducts(query);
    return c.json(result);
  });

  routes.get('/products/:slug', async (c) => {
    const slug = parseWith(slugSchema, c.req.param('slug'));
    const product = await deps.store.getProductBySlug(slug);
    if (!product) throw notFound('Product not found.');
    return c.json({ product });
  });

  routes.get('/products/:slug/reviews', async (c) => {
    const slug = parseWith(slugSchema, c.req.param('slug'));
    const product = await deps.store.getProductBySlug(slug);
    if (!product) throw notFound('Product not found.');
    const reviews = await deps.store.listProductReviews(product.id);
    return c.json({ items: reviews });
  });

  routes.get('/categories', async (c) => {
    const categories = await deps.store.listCategories();
    return c.json({ items: categories });
  });

  routes.get('/settings', async (c) => {
    const settings = await deps.store.getSettings();
    return c.json({ settings });
  });

  return routes;
}
