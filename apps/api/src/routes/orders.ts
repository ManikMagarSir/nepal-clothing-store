import { Hono } from 'hono';
import { checkoutSchema, orderTrackQuerySchema } from '@store/shared';
import type { ResolvedDependencies } from '../deps';
import { notFound } from '../lib/errors';
import { getClientIp, parseJsonBody, parseQuery } from '../lib/http';
import { enforceRateLimit, optionalUser, requireUser, uuidParam } from './helpers';

export function orderRoutes(deps: ResolvedDependencies): Hono {
  const routes = new Hono();

  routes.post('/checkout', async (c) => {
    enforceRateLimit(deps.limiters.checkout, getClientIp(c));
    const user = await optionalUser(c, deps.auth);
    const input = await parseJsonBody(c, checkoutSchema);
    const result = await deps.store.createOrder(input, user?.id ?? null);
    return c.json({ order: result.order }, result.idempotent ? 200 : 201);
  });

  routes.get('/orders/track', async (c) => {
    enforceRateLimit(deps.limiters.track, getClientIp(c));
    const query = parseQuery(c, orderTrackQuerySchema);
    const order = await deps.store.trackOrder(query.order_number, {
      phone: query.phone,
      token: query.token,
    });
    if (!order) throw notFound('No order was found for those details.');
    return c.json({ order });
  });

  routes.get('/orders', async (c) => {
    const user = await requireUser(c, deps.auth);
    const items = await deps.store.listOrdersForUser(user.id);
    return c.json({ items });
  });

  routes.get('/orders/:id', async (c) => {
    const user = await requireUser(c, deps.auth);
    const orderId = uuidParam(c, 'id');
    const order = await deps.store.getOrderForUser(user.id, orderId);
    if (!order) throw notFound('Order not found.');
    return c.json({ order });
  });

  return routes;
}
