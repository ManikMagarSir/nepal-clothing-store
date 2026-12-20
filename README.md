# Nepal Clothing Store

A custom, single-merchant clothing e-commerce store for Nepal with a marketplace-style shopping experience. Prices are in NPR; guest checkout is the default and customer accounts are optional.

## Self-hosted stack (Docker on your VPS)

| Container | Tech                                         | Purpose                                                                                                                |
| --------- | -------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| `web`     | nginx + built React/Vite/Tailwind storefront | Serves the SPA and reverse-proxies `/api` and `/uploads` to the API                                                    |
| `api`     | Hono REST API on Node.js (`tsx`)             | Validation (Zod), scrypt password hashing, JWT auth, business logic, local image storage, payment provider integration |
| `db`      | PostgreSQL 16                                | All application data, constraints and SQL functions (`pg` driver, no PostgREST/Supabase)                               |
| `migrate` | one-shot Node script (same API image)        | Applies `db/migrations/*.sql`, optional sample seed, optional admin bootstrap                                          |

Frontend, backend and database are separate containers on a private Docker network; only the `web` container publishes a host port (`WEB_PORT`, default `8080`). PostgreSQL data lives in the `pgdata` Docker volume and uploaded product images in the `uploads` volume.

## Deploy on a VPS (Docker Compose)

Prerequisites on the VPS: Docker Engine with Compose v2, git, and a domain/reverse proxy for HTTPS (optional for testing via IP:port).

```bash
git clone <your-repo-url> nepal-clothing-store
cd nepal-clothing-store
cp .env.example .env
# Edit .env: strong POSTGRES_PASSWORD, JWT_SECRET (32+ random chars), ADMIN_EMAIL/ADMIN_PASSWORD,
# WEB_PORT, ALLOWED_ORIGINS (e.g. https://shop.example.com), optional payment secrets.
docker compose up -d --build
docker compose ps
```

Open `http://<vps-ip>:8080` (or your HTTPS domain). What happens on first start:

1. `db` starts with persistent volume `pgdata`.
2. `migrate` applies migrations from `db/migrations/` (tracked in `schema_migrations`), applies the sample catalogue from `db/seed.sql` unless `SEED_DEMO_DATA=false`, and creates/promotes the admin account when `ADMIN_EMAIL` + `ADMIN_PASSWORD` are set.
3. `api` starts listening on the private network port `8787`, mounts the `uploads` volume at `/data/uploads`, and serves images under `/uploads`.
4. `web` builds the storefront and serves it on `WEB_PORT`; nginx proxies `/api/` and `/uploads/` to the `api` container.

Useful commands:

```bash
docker compose logs -f api          # logs
docker compose up -d --build        # deploy updates after git pull
docker compose down                  # stop (volumes/data are kept)
docker compose exec api pnpm --filter @store/api exec tsx scripts/create-admin.ts   # extra admin via env
```

Create an admin later on the VPS without exposing a public endpoint:

```bash
docker compose exec \
  -e ADMIN_EMAIL=owner@example.com -e ADMIN_PASSWORD='a-strong-password' \
  api pnpm --filter @store/api exec tsx scripts/create-admin.ts
```

For HTTPS put Caddy, Traefik, or host nginx with Let's Encrypt in front of `WEB_PORT` (port 8080 → 80/443), and set `ALLOWED_ORIGINS` to your public origin if it differs. See `docs/DEPLOYMENT.md` and `docs/OPERATIONS.md` for backups, monitoring and launch checklist.

## Quick local preview without Docker or Postgres (demo mode)

```bash
pnpm install
pnpm demo
```

Open http://localhost:5173. The storefront runs on Vite with a proxy to `/api`; the API runs on port 8787 using the in-memory test store (no Postgres required, resets on restart). Demo accounts:

- Customer: `asha@example.com` / `demo1234`
- Admin: `admin@example.com` / `demo1234` (then open `/admin`)

Demo mode is for local preview only. Never deploy `scripts/demo-server.ts` or set `VITE_DEMO_AUTH=true` in production builds.

## Local development with Docker

```bash
cp .env.example .env   # edit secrets
docker compose up --build
```

Or run pieces directly with Node 22+ / pnpm 10 against your own PostgreSQL instance:

```bash
pnpm install
export DATABASE_URL=postgres://user:pass@localhost:5432/nepal_store
export JWT_SECRET=local-development-secret-at-least-16
pnpm --filter @store/api migrate
pnpm dev        # API on :8787 + Vite storefront on :5173 (proxies /api and /uploads)
```

## Configuration (Admin → Settings)

Store behaviour lives in the `store_settings` table and is editable in the admin area:

- Delivery fee in NPR and optional free-delivery subtotal threshold.
- Delivery coverage: all districts or an explicit district list.
- Cash on delivery availability and online payments availability (online payments default **off**).
- Delivery information, returns/cancellation policy, privacy policy and support contacts shown on the storefront policies page.

Checkout always recalculates prices, stock, delivery fee and totals server-side from current database values and displays the delivery fee and final total before confirmation.

## Features

- **Storefront**: homepage, category browsing, search/sort/pagination, product detail with image gallery, colour/size selection, per-variant stock/price, guest cart (`localStorage`) merged with server cart after login, checkout with Nepal address form, COD/online payment selection, order confirmation, guest tracking (order number + phone, rate-limited), policies page, verified-buyer reviews, optional accounts with profile/addresses/order history.
- **Admin** (`/admin`, server-verified admin role): dashboard metrics/low stock, product CRUD, category CRUD, variant/SKU/stock editing, image upload to local disk storage, order list/filter/detail with allowed status transitions and notes, stock restoration on cancellation, COD collection confirmation, store settings, review moderation.
- **Security**: strict TypeScript, Zod validation, scrypt password hashes, HS256 JWT with expiry, server-side ownership/admin checks, RLS enabled on all tables with policies/grants as defence in depth, role self-escalation blocked by schema/column grants/trigger, rate limits on auth/tracking/checkout/payments/reviews, CORS allow-list, security headers in nginx, immutable order snapshots, transactional checkout with row locks and idempotency, no card data stored.
- **Payments**: eSewa ePay v2 and Khalti KPG-2 initiation + server-to-server verification with idempotent recording. Disabled by default until merchant onboarding and provider secrets are configured (`ESEWA_*`, `KHALTI_*`), then enabled in Admin → Settings.

## Testing and verification

```bash
pnpm format:check
pnpm lint
pnpm typecheck
pnpm test      # shared + SQL/RLS (PGlite real Postgres engine) + API tests + storefront cart tests
pnpm build     # typecheck API + production storefront build
pnpm verify    # all of the above
```

- SQL tests (`packages/sql-tests`) run all migrations against PGlite with the same tables/roles/RLS/SQL functions, covering constraints, RLS for anon/authenticated/admin, transactional checkout, stock contention, cancellation stock restore, COD confirmation, payments idempotency and accounts table protection.
- API tests (`apps/api/test`) run the Hono app with the in-memory store, JWT auth, mocked eSewa/Khalti HTTP calls, rate limiting, authorization and concurrency checks.
- Docker images/compose are provided but were not built in the authoring environment (no Docker daemon there); run `docker compose up --build` on the VPS/host and check `docker compose ps` + `/api/health`.

## Repository layout

```text
apps/storefront/          React + Vite + Tailwind frontend, nginx Dockerfile + nginx.conf
apps/api/                 Hono API (Node server + tests), Dockerfile, migrate/create-admin/demo scripts
packages/shared/          Zod schemas, constants, NPR/phone helpers, shared types
packages/sql-tests/       Migration/RLS/checkout/payment tests (PGlite)
db/migrations/            Plain PostgreSQL migrations (schema, RLS/auth, SQL functions)
db/seed.sql               Idempotent sample catalogue
docs/                     Architecture, API, database, deployment, operations, plan
.github/workflows/        CI + VPS SSH deploy workflow
docker-compose.yml        web + api + db + migrate services
.env.example              Compose environment template (never commit .env)
```

## Documentation

- `docs/IMPLEMENTATION_PLAN.md` — milestones and remaining live/launch tasks.
- `docs/ARCHITECTURE.md` — container architecture, auth, checkout/payment lifecycle, security.
- `docs/DATABASE.md` — tables, functions, RLS, auth model.
- `docs/API.md` — REST contract incl. `/api/auth/*`.
- `docs/DEPLOYMENT.md` — VPS/Docker deployment, HTTPS, CI/CD, launch checklist.
- `docs/OPERATIONS.md` — backups/restore, monitoring, payment/COD ops, incident response.

## Notes and honest limits

- Not deployed to a live VPS from this environment and Docker builds were not executed here (no Docker daemon). Automated tests, typecheck, lint and production frontend build pass locally.
- Live eSewa/Khalti transactions require your merchant credentials; provider HTTP behavior is covered by mocked tests.
- Sample catalogue/prices/policies are placeholders; replace them and run a real backup/restore drill before accepting orders.
