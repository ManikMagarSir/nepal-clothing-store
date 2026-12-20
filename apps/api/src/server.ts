import { existsSync } from 'node:fs';
import { serve } from '@hono/node-server';
import { serveStatic } from '@hono/node-server/serve-static';
import { resolve } from 'node:path';
import { createApp } from './app';
import { createPostgresStore } from './data/postgres-store';
import { loadEnv, parseAllowedOrigins, parsePaymentConfig } from './env';
import { createPaymentProviders } from './payments';
import { createJwtAuth } from './services/auth';
import { createLocalStorage } from './services/storage';

// Optional local .env file when running outside Docker (VPS deployment injects env vars).
for (const candidate of [resolve(process.cwd(), '.env'), resolve(process.cwd(), '../../.env')]) {
  if (existsSync(candidate)) {
    try {
      process.loadEnvFile(candidate);
    } catch {
      // Ignore malformed/unreadable optional env file; explicit env vars still apply.
    }
    break;
  }
}

const env = loadEnv();
const uploadDir = resolve(env.UPLOAD_DIR);

const app = createApp({
  store: createPostgresStore({
    databaseUrl: env.DATABASE_URL,
    mediaBaseUrl: env.PUBLIC_MEDIA_BASE_URL,
  }),
  auth: createJwtAuth(env.JWT_SECRET),
  storage: createLocalStorage(uploadDir),
  providers: createPaymentProviders(parsePaymentConfig(env)),
  allowedOrigins: parseAllowedOrigins(env),
  jwtSecret: env.JWT_SECRET,
});

app.use(
  '/uploads/*',
  serveStatic({
    root: uploadDir,
    rewriteRequestPath: (path) => path.replace(/^\/uploads/, ''),
  }),
);

const port = Number(env.PORT ?? 8787);
serve({ fetch: app.fetch, port }, (info) => {
  console.info(`Nepal Clothing Store API listening on port ${info.port}`);
});
