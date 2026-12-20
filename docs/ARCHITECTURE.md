# Architecture

## Product boundary

V1 is a **single-merchant clothing store**. Marketplace-style describes the customer experience. There is no seller onboarding, commission or payout system.

## Deployed architecture (self-hosted Docker on a VPS)

```
Customer browser
   │ HTTPS
   ▼
TLS reverse proxy (Caddy/Traefik/host nginx)  ── optional, recommended
   │
   ▼
web container (nginx)  ── serves apps/storefront build (React + TypeScript + Vite + Tailwind)
   ├── /api/*      reverse proxy ──▶ api container (Node.js + Hono REST API, port 8787)
   ├── /uploads/*  reverse proxy ──▶ api container (serves files from /data/uploads volume)
   └── /*          SPA fallback index.html + security headers/CSP
                                      │
                                      ▼
                              db container (PostgreSQL 16, private network, pgdata volume)
```

Components:

| Component           | Location                                         | Responsibility                                                                                                                                                                                                                                   |
| ------------------- | ------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Storefront SPA      | `apps/storefront`                                | Public catalogue, product detail, cart, guest/account checkout, order confirmation/tracking, policies, reviews, login/register/account, admin UI. Built into static assets served by nginx (`nginx.conf`).                                       |
| REST API            | `apps/api`                                       | Zod validation, scrypt password hashing, HS256 JWT auth, authorization, rate limiting, checkout/business logic, local image storage, eSewa/Khalti providers. Runs on Node via `@hono/node-server`; `createApp` is dependency-injected for tests. |
| Data access         | `apps/api/src/data/postgres*`                    | `Store` interface implemented by `PostgresStore` using `pg` Pool and the SQL functions in `db/migrations`; tests use an in-memory `Store`.                                                                                                       |
| Auth                | `apps/api/src/services/auth.ts`                  | Passwords hashed with scrypt + random salt (`scrypt$salt$hash`); stateless HS256 JWT (`sub`, `email`, `exp`, 7 days) signed with `JWT_SECRET`; tokens verified per request.                                                                      |
| Storage             | `apps/api/src/services/storage.ts`               | Product images written to local disk (`UPLOAD_DIR`, Docker volume `/data/uploads`), path-traversal guarded, validated JPEG/PNG/WebP ≤ 5 MB; served via `/uploads/*`.                                                                             |
| Database            | `db/migrations`, `db/seed.sql`                   | Schema, constraints, indexes, RLS/grants, transactional SQL functions, idempotent sample catalogue.                                                                                                                                              |
| Migration/bootstrap | `apps/api/scripts/migrate.ts`, `create-admin.ts` | Run as one-shot `migrate` Compose service before API starts; optional seed and admin bootstrap via env.                                                                                                                                          |

## Auth and session flow

1. `POST /api/auth/register` validates input with Zod, hashes the password with scrypt, inserts `users` + customer `profiles` row (role always `customer`; role input is stripped), returns `{ token, user, profile }`.
2. `POST /api/auth/login` looks up the account by lowercase email, verifies the scrypt hash with timing-safe comparison, returns the same session shape. Wrong password and unknown email return the same generic 401. Login/register are rate-limited per IP.
3. Storefront stores the JWT in `localStorage`, sends `Authorization: Bearer <token>` to protected endpoints, and loads `/api/me`. Sign-out removes the token.
4. Every protected route verifies the token signature/expiry server-side; admin routes additionally load `profiles.role` and require `admin`. The `users` table (password hashes) is never exposed by any API response nor granted to restricted DB roles.
5. Roles cannot be self-changed: Zod strips unknown fields, DB grants restrict customer profile updates to `full_name`/`phone`, and `protect_profile_role` trigger rejects role/id changes unless run by trusted DB roles (`postgres`/`service_role`).

## Checkout lifecycle

1. Client sends `POST /api/checkout` with variant IDs/quantities, recipient name/phone, Nepal address, payment method and optional idempotency key (guest or Bearer token).
2. API validates with Zod, optionally authenticates the customer, and calls `checkout_create_order` in PostgreSQL. Client prices/totals/status are ignored.
3. Inside one transaction: advisory lock on idempotency key → replay existing order if present; validate settings (COD/online availability, delivery coverage); lock requested variant rows `FOR UPDATE` in id order; validate active product/variant and stock; compute subtotal from DB prices and delivery fee (free above configured threshold); insert order, immutable item snapshots, history; decrement stock; clear ordered variants from the signed-in customer's cart. Any error rolls back everything.
4. COD orders start `pending`/`pending`; payment is marked `paid` only when an admin confirms cash collection after delivery (`admin_confirm_cod_payment`).
5. Admin status changes use `admin_update_order_status`: locks order, enforces transitions, records history, restores stock exactly once on cancellation.
6. Online payments create pending attempts (`create_payment_attempt`), attach provider references (`attach_payment_reference`), and after untrusted callback/return data the provider is queried server-to-server. Verified results are recorded via `record_payment_verification` with amount/reference/provider validation and replay idempotency; paid attempts are never downgraded.
7. Guest confirmation links carry a per-order secret `tracking_token`; guest tracking uses order number + checkout phone (rate-limited) and never returns the token. Customer orders are ownership-checked server-side (and by RLS for restricted DB roles).

## Security controls

- Strict TypeScript (`noUncheckedIndexedAccess`, unused checks), ESLint (no explicit `any`), Zod on every external input, generic error mapping avoiding stack/SQL leakage.
- Service credentials (`DATABASE_URL`, `JWT_SECRET`, payment secrets) exist only in server environment/compose secrets; browser build gets only `VITE_API_BASE_URL` (empty = same origin via nginx) and `VITE_DEMO_AUTH` for local preview.
- RLS enabled on all public tables with explicit grants and policies (`app.user_id` / `public.current_user_id()` helper); API connects as owner role (`postgres` in the container) after server-side authz, while restricted roles (`anon`, `authenticated`) are denied private data and password hashes.
- Rate limiters on auth, tracking, checkout, payments and reviews; CORS allow-list; nginx security headers + CSP; nginx body limit 6 MB.
- Immutable order-item snapshots (trigger blocks UPDATE/DELETE; no FK to catalogue so product/variant deletion cannot mutate history); order-level address snapshots.
- Idempotent checkout and payments; unique `(provider, provider_ref)`; no card data stored.

## Local preview demo mode

`pnpm demo` runs `apps/api/scripts/demo-server.ts` (same Hono app with in-memory Store, JWT auth and seeded demo accounts) plus `vite --mode demo`. It resets on restart and is strictly for local preview; never deployed.
