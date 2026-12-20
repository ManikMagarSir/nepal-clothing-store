import { Hono } from 'hono';
import { cartItemInputSchema, cartItemUpdateSchema } from '@store/shared';
import type { AppDependencies } from '../deps';
import { notFound } from '../lib/errors';
import { parseJsonBody } from '../lib/http';
import { requireUser, uuidParam } from './helpers';

export function cartRoutes(deps: AppDependencies): Hono {
  const routes = new Hono();

  routes.get('/', async (c) => {
    const user = await requireUser(c, deps.auth);
    const items = await deps.store.getCart(user.id);
    return c.json({ items });
  });

  routes.post('/items', async (c) => {
    const user = await requireUser(c, deps.auth);
    const input = await parseJsonBody(c, cartItemInputSchema);
    const item = await deps.store.addCartItem(user.id, input);
    return c.json({ item }, 201);
  });

  routes.patch('/items/:id', async (c) => {
    const user = await requireUser(c, deps.auth);
    const itemId = uuidParam(c, 'id');
    const input = await parseJsonBody(c, cartItemUpdateSchema);
    const item = await deps.store.updateCartItem(user.id, itemId, input.quantity);
    if (!item) throw notFound('Cart item not found.');
    return c.json({ item });
  });

  routes.delete('/items/:id', async (c) => {
    const user = await requireUser(c, deps.auth);
    const itemId = uuidParam(c, 'id');
    const removed = await deps.store.removeCartItem(user.id, itemId);
    if (!removed) throw notFound('Cart item not found.');
    return c.body(null, 204);
  });

  return routes;
}
