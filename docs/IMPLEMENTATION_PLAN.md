# Implementation Plan

## Milestone 0 — Inspect

Inspect the existing repository, package manager, scripts and conventions. Report current state. Do not overwrite existing work.

**Status: done.** Repository originally contained only `AGENTS.md`, `README.md` and `docs/`; no application code, package manager files, migrations or CI. Built new under the documented target layout.

## Milestone 1 — Foundation

Create workspace only where missing. Configure strict TypeScript, linting, formatting, React/Vite storefront, Hono API, shared Zod schemas and CI.

**Status: done (self-hosted VPS variant).** pnpm workspace (`apps/storefront`, `apps/api`, `packages/shared`, `packages/sql-tests`), strict shared TS config, ESLint flat config + Prettier, Vite + React + Tailwind storefront, Hono API running on Node (`@hono/node-server`), shared Zod schemas/helpers, GitHub Actions CI (plus VPS SSH deploy workflow), Dockerfiles + `docker-compose.yml` with separate `web`, `api`, `db` and one-shot `migrate` services, root `.env.example`, `.dockerignore`.

## Milestone 2 — Database/security

Add versioned PostgreSQL migrations, core tables, indexes, constraints and RLS. Seed clothing categories and sample products. Test anonymous/customer/admin access. Make role assignment trusted-admin-only.

**Status: adapted from Supabase to self-hosted PostgreSQL.** `db/migrations/001_schema.sql` (users with scrypt password hashes, profiles, catalogue, carts, orders, payments, history, reviews, settings, constraints/indexes/triggers), `002_auth_rls.sql` (roles, `current_user_id()`/`is_admin()`, grants and RLS policies), `003_functions.sql` (transactional checkout, tracking, order management, payments, catalogue/review functions), `db/seed.sql` (6 categories, 8 products incl. draft, 21 variants). Role changes are blocked by column grants, Zod stripping and a trigger; admins are only created via server-side migrate bootstrap/`create-admin.ts`. 31 SQL tests run against PGlite (real PostgreSQL engine) covering constraints, account privacy, anon/customer/admin RLS, role escalation, checkout, stock, cancellation, COD and payments.

## Milestone 3 — Storefront

Build responsive homepage, categories, search, product listing, product detail, images, size/color selection and stock display.

**Status: done.** React storefront served by nginx container: homepage with featured products/categories/settings, catalogue search/category/sort/pagination, product detail with image gallery, colour/size selection, per-variant price/stock/SKU, quantity and stock-aware add to cart, reviews, policies, accessible labels/focus states, loading/error/empty states, SPA fallback and CSP/security headers in `nginx.conf`.

## Milestone 4 — Cart/guest checkout

Build guest cart, checkout contact and Nepal address form, server-side price/stock calculation, transactional order creation, inventory handling and COD. Add safe order confirmation/tracking.

**Status: done.** Guest cart in `localStorage`; signed-in customers use server cart endpoints (merged on login). Checkout collects recipient name, Nepali phone, province/district/municipality/ward/street/landmark/notes, shows items, delivery fee and final total before confirmation, submits only variant IDs/quantities. PostgreSQL `checkout_create_order` locks variants, validates stock/settings/coverage, computes totals from DB prices, stores immutable snapshots/history, decrements stock, clears ordered cart items, supports idempotent replay. COD is default; payment remains pending until admin confirms collection after delivery. Confirmation uses order number + secret token; guest tracking uses order number + phone (rate-limited); orders are ownership-checked.

## Milestone 5 — Admin

Build protected admin area, product/category CRUD, variant/SKU/stock management, image upload, order management and status history.

**Status: done.** Admin UI guarded by server-verified admin profile: dashboard, products CRUD, category CRUD, variants/SKU/stock/active editing, image upload to local disk volume with validation/cleanup + delete, order list/filter/detail, allowed status transitions + notes, stock restore on cancel, COD confirmation, settings management, review moderation. Past order snapshots survive product/variant deletion.

## Milestone 6 — Accounts/payments

Add optional login, profile and order history. Integrate eSewa/Khalti only after current merchant documentation and onboarding are confirmed. Verify payments server-to-server and make callbacks idempotent.

**Status: self-hosted auth implemented; live payment activation pending merchant onboarding.** Replaced Supabase Auth with self-hosted email/password auth: scrypt hashing + HS256 JWT (`POST /api/auth/register`, `POST /api/auth/login`), bearer auth on protected routes, profile edit (role immutable), addresses CRUD, order history/detail, verified-buyer reviews. eSewa ePay v2 (HMAC-SHA256 signed form + transaction status API) and Khalti KPG-2 (initiate + lookup, `key` auth, pidx, paisa) implemented with server-to-server verification, amount/reference/merchant validation, unique provider refs and replay-safe `record_payment_verification`. Online payments are disabled by default and require merchant onboarding + provider secrets; tested with mocked HTTP only (no live credentials available).

## Milestone 7 — Production hardening

Security and RLS review, checkout concurrency tests, backup/restore drill, monitoring, quota alerts, mobile/accessibility testing and operational policies.

**Status: locally verified; VPS/live drills pending.** Completed: security/RLS review and fixes (role protection, grants, RPC execute restrictions, snapshot immutability without FK mutation, rate limits on auth/tracking/checkout/payments/reviews, CORS allow-list, generic errors, scrypt/JWT validation, nginx security headers/CSP, non-root DB network isolation), 39 API tests (auth, ownership, admin authz, validation, concurrency last-unit + idempotency, payment initiation/verification/replay/mismatch/upstream failure), 31 SQL/RLS tests, storefront build. Documented monitoring, backups/restore, quota/disk checks, payment/COD/refund/incident ops and launch checklist in `docs/OPERATIONS.md`. **Not executed here (no VPS/Docker daemon/live credentials):** `docker compose up --build` on a VPS, hosted Postgres multi-connection contention test, live eSewa/Khalti sandbox/live tests, production backup/restore drill, monitoring alerts, mobile/accessibility testing on deployed domain.

## Definition of done

A feature is not complete just because its UI exists. It needs validation, authorization, error handling, tests for critical behavior and updated documentation.

All features include Zod validation, server-side authorization/RLS, consistent error handling, automated tests for critical paths and updated docs. Remaining launch-only tasks are tracked in `docs/OPERATIONS.md`; nothing is claimed as deployed or live-tested when it was not.
