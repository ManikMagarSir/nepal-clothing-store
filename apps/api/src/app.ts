import { Hono } from 'hono';
import { cors } from 'hono/cors';
import type { AppDependencies, RateLimiters, ResolvedDependencies } from './deps';
import { ApiException, errorBody, mapDatabaseError } from './lib/errors';
import { RateLimiter } from './lib/http';
import { adminRoutes } from './routes/admin';
import { accountRoutes } from './routes/account';
import { authRoutes } from './routes/auth';
import { cartRoutes } from './routes/cart';
import { catalogRoutes } from './routes/catalog';
import { orderRoutes } from './routes/orders';
import { paymentRoutes } from './routes/payments';

export function createApp(deps: AppDependencies): Hono {
  const limiters: RateLimiters = {
    track: deps.limiters?.track ?? new RateLimiter(20, 60_000),
    checkout: deps.limiters?.checkout ?? new RateLimiter(30, 60_000),
    payments: deps.limiters?.payments ?? new RateLimiter(40, 60_000),
    reviews: deps.limiters?.reviews ?? new RateLimiter(10, 60_000),
    auth: deps.limiters?.auth ?? new RateLimiter(20, 60_000),
  };
  const resolved: ResolvedDependencies = { ...deps, limiters };
  const app = new Hono();

  app.use(
    '/api/*',
    cors({
      origin: (origin) => {
        if (!origin) return null;
        if (resolved.allowedOrigins.includes('*') || resolved.allowedOrigins.includes(origin)) {
          return origin;
        }
        return null;
      },
      allowMethods: ['GET', 'POST', 'PATCH', 'DELETE', 'OPTIONS'],
      allowHeaders: ['Content-Type', 'Authorization', 'Idempotency-Key'],
      maxAge: 86400,
    }),
  );

  app.get('/api/health', (c) => c.json({ status: 'ok' }));

  app.route('/api/auth', authRoutes(resolved));
  app.route('/api', catalogRoutes(resolved));
  app.route('/api/cart', cartRoutes(resolved));
  app.route('/api', orderRoutes(resolved));
  app.route('/api', accountRoutes(resolved));
  app.route('/api/payments', paymentRoutes(resolved));
  app.route('/api/admin', adminRoutes(resolved));

  app.notFound((c) => c.json(errorBody('NOT_FOUND', 'The requested resource was not found.'), 404));

  app.onError((err, c) => {
    if (err instanceof ApiException) {
      return c.json(errorBody(err.code, err.message, err.details), err.status);
    }
    const mapped = mapDatabaseError(err);
    if (mapped.code === 'INTERNAL_ERROR') {
      console.error('Unhandled API error', err);
    }
    return c.json(errorBody(mapped.code, mapped.message, mapped.details), mapped.status);
  });

  return app;
}
