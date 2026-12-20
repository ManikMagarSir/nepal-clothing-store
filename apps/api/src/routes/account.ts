import { Hono } from 'hono';
import {
  addressInputSchema,
  addressUpdateSchema,
  profileUpdateSchema,
  reviewInputSchema,
} from '@store/shared';
import type { ResolvedDependencies } from '../deps';
import { notFound } from '../lib/errors';
import { getClientIp, parseJsonBody } from '../lib/http';
import { enforceRateLimit, getProfileOrCreate, requireUser, uuidParam } from './helpers';

export function accountRoutes(deps: ResolvedDependencies): Hono {
  const routes = new Hono();

  routes.get('/me', async (c) => {
    const user = await requireUser(c, deps.auth);
    const profile = await getProfileOrCreate(deps.store, user);
    return c.json({ profile: { ...profile, email: user.email ?? undefined } });
  });

  routes.patch('/me', async (c) => {
    const user = await requireUser(c, deps.auth);
    const input = await parseJsonBody(c, profileUpdateSchema);
    const profile = await deps.store.updateProfile(user.id, input);
    return c.json({ profile: { ...profile, email: user.email ?? undefined } });
  });

  routes.get('/addresses', async (c) => {
    const user = await requireUser(c, deps.auth);
    const items = await deps.store.listAddresses(user.id);
    return c.json({ items });
  });

  routes.post('/addresses', async (c) => {
    const user = await requireUser(c, deps.auth);
    const input = await parseJsonBody(c, addressInputSchema);
    const address = await deps.store.createAddress(user.id, input);
    return c.json({ address }, 201);
  });

  routes.patch('/addresses/:id', async (c) => {
    const user = await requireUser(c, deps.auth);
    const addressId = uuidParam(c, 'id');
    const input = await parseJsonBody(c, addressUpdateSchema);
    const address = await deps.store.updateAddress(user.id, addressId, input);
    if (!address) throw notFound('Address not found.');
    return c.json({ address });
  });

  routes.delete('/addresses/:id', async (c) => {
    const user = await requireUser(c, deps.auth);
    const addressId = uuidParam(c, 'id');
    const removed = await deps.store.deleteAddress(user.id, addressId);
    if (!removed) throw notFound('Address not found.');
    return c.body(null, 204);
  });

  routes.post('/reviews', async (c) => {
    const user = await requireUser(c, deps.auth);
    enforceRateLimit(deps.limiters.reviews, `${user.id}:${getClientIp(c)}`);
    const input = await parseJsonBody(c, reviewInputSchema);
    const review = await deps.store.createReview(user.id, input);
    return c.json({ review }, 201);
  });

  return routes;
}
