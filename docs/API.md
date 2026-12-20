# API Contract

Base path: `/api`. All inputs are validated with Zod. Errors use a consistent shape and never expose stack traces or SQL details. The API listens on internal port 8787 and is exposed same-origin through nginx at `/api`; CORS allows origins listed in `ALLOWED_ORIGINS`.

## Error shape

```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Please check the submitted information.",
    "details": { "recipient_phone": ["Enter a valid Nepali mobile number (e.g. 9800000000)"] }
  }
}
```

Error codes: `VALIDATION_ERROR` (400), `UNAUTHORIZED` (401), `FORBIDDEN` (403), `NOT_FOUND` (404), `CONFLICT` (409), `OUT_OF_STOCK` (409), `DELIVERY_UNAVAILABLE` (400), `PAYMENT_DISABLED` (400), `PAYMENT_FAILED` (400/502), `RATE_LIMITED` (429), `INTERNAL_ERROR` (500).

## Authentication (self-hosted JWT)

Passwords are hashed with scrypt; sessions use HS256 JWT access tokens (7-day expiry) passed as `Authorization: Bearer <token>`. Tokens are verified server-side on every protected request; admin routes also load `profiles.role` and require `admin`.

| Method | Path             | Purpose                                                                                                                                                                                                            |
| ------ | ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| POST   | `/auth/register` | Body `{ email, password (min 8), full_name, phone? }`. Creates `users` + customer `profiles` row (role always `customer`), returns `201 { token, user: { id, email }, profile }`. Duplicate email → `409 CONFLICT` |
| POST   | `/auth/login`    | Body `{ email, password }` → `200 { token, user, profile }`. Wrong password/unknown email return the same generic `401 UNAUTHORIZED`                                                                               |

Auth endpoints are rate-limited (20 requests/min/IP). There is no API endpoint to set roles; create/promote admins with the server-side `scripts/create-admin.ts` / `ADMIN_EMAIL` + `ADMIN_PASSWORD` migration bootstrap.

## Public catalogue and settings

| Method | Path                      | Purpose                                                                                                                                                                                                |
| ------ | ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| GET    | `/health`                 | Liveness check (`{ "status": "ok" }`)                                                                                                                                                                  |
| GET    | `/products`               | Active products with active variants. Query: `q`, `category` (slug; includes child categories), `sort` (`newest`, `price_asc`, `price_desc`, `name_asc`), `page`, `pageSize` (max 50), `featured=true` |
| GET    | `/products/:slug`         | Product detail: images and active variants with price/stock. 404 for drafts/archived                                                                                                                   |
| GET    | `/products/:slug/reviews` | Published reviews for a product                                                                                                                                                                        |
| GET    | `/categories`             | Active categories with active product counts                                                                                                                                                           |
| GET    | `/settings`               | Public store settings (delivery fee/threshold/coverage, payment availability, published policies, support contacts)                                                                                    |

Paginated responses: `{ items, page, pageSize, total, totalPages }`. Product detail is wrapped as `{ product }`. Image URLs are returned under `/uploads/...` (or `PUBLIC_MEDIA_BASE_URL`).

## Cart (authenticated, owner-only)

| Method | Path              | Purpose                                                             |
| ------ | ----------------- | ------------------------------------------------------------------- |
| GET    | `/cart`           | Current account cart with fresh variant price/stock                 |
| POST   | `/cart/items`     | Add `{ variant_id, quantity }` (merges quantities, validates stock) |
| PATCH  | `/cart/items/:id` | Update `{ quantity }`                                               |
| DELETE | `/cart/items/:id` | Remove item                                                         |

Guest carts are browser-local (`localStorage`) and merged into the account cart after sign-in. Checkout removes ordered variants from the saved cart in the same database transaction. Responses wrap `{ items }` / `{ item }`.

## Checkout and orders

| Method | Path            | Purpose                                                                                                                                                                                                                                                                        |
| ------ | --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| POST   | `/checkout`     | Transactionally create an order. Accepts variant IDs/quantities, recipient name/phone, Nepal address (`province`, `district`, `municipality`, `ward`, `street_address`, optional `landmark`/`notes`), `payment_method` (`cod`/`esewa`/`khalti`) and optional `idempotency_key` |
| GET    | `/orders/track` | Guest tracking by `order_number` + `phone` or secret `token`; rate-limited (20/min per IP)                                                                                                                                                                                     |
| GET    | `/orders`       | Authenticated customer's order summaries                                                                                                                                                                                                                                       |
| GET    | `/orders/:id`   | One order owned by the authenticated customer (404 otherwise)                                                                                                                                                                                                                  |

Checkout ignores client-submitted prices, totals or status. The server locks variants, validates stock/active catalogue/settings, calculates subtotal/delivery fee/total from PostgreSQL, stores immutable snapshots, decrements stock, records status history and clears ordered variants from the user's cart. Same `idempotency_key` replays the original order (`200`) without re-decrementing stock; new orders return `201`. Checkout response includes the secret `tracking_token`; order detail/tracking responses never include it. Order statuses: `pending`, `confirmed`, `processing`, `shipped`, `delivered`, `cancelled`; payment statuses are separate: `pending`, `paid`, `failed`, `refunded`. COD remains `pending` until admin confirms collection after delivery.

## Customer account

| Method         | Path             | Purpose                                                                                                                                            |
| -------------- | ---------------- | -------------------------------------------------------------------------------------------------------------------------------------------------- |
| GET            | `/me`            | Current profile (`id`, `full_name`, `phone`, `role`, `email`)                                                                                      |
| PATCH          | `/me`            | Update `full_name` and/or `phone` (Nepali mobile normalised). Role/id changes stripped and blocked at DB level                                     |
| GET / POST     | `/addresses`     | List / create saved addresses (first becomes default)                                                                                              |
| PATCH / DELETE | `/addresses/:id` | Update / delete owned address (`is_default: true` clears others)                                                                                   |
| POST           | `/reviews`       | Verified-buyer review `{ product_id, rating, title?, body }`; requires a `delivered` order containing the product; one review per product/customer |

## Payments (online payments disabled by default)

Supported providers: `esewa`, `khalti`.

| Method | Path                           | Purpose                                                                                                                                                                                                                                                                                            |
| ------ | ------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| POST   | `/payments/:provider/initiate` | Start/replay payment attempt. Body `{ order_id, tracking_token? }`; guest requires `tracking_token`, signed-in requires owning account. Optional `Idempotency-Key` header (8–80 chars). Returns `{ initiation: { provider, payment_id, redirect_url, method, fields? } }`                          |
| POST   | `/payments/:provider/callback` | Untrusted return/callback data → server-to-server verification. eSewa `{ data }` (base64) or Khalti `{ pidx }`; also supports `{ order_id, tracking_token }` or Bearer fallback. Returns `{ verification: { order_id, order_number, payment_status, order_status, already_processed, pending? } }` |

- Initiation creates a pending `payments` row with amount = order total; eSewa uses the payment attempt id as `transaction_uuid` and returns a signed POST form; Khalti returns a hosted payment URL. Replaying the same `Idempotency-Key` returns the same attempt (eSewa form replayed; Khalti attached attempt returns `409`). Cancelled/paid/COD/mismatched orders or disabled payments/provider config are rejected.
- Callback data is never trusted for status/amount. The API resolves the stored attempt by reference, queries the provider (eSewa transaction status / Khalti lookup), validates provider reference, merchant code, amount and status, then calls `record_payment_verification`.
- Pending provider results return `202` with `pending: true` and leave the order unchanged. Paid/failed results are idempotent and replays return `already_processed: true`; paid attempts are never downgraded. Card details are never collected or stored.

## Admin (every route requires a server-verified admin profile)

| Method               | Path                                   | Purpose                                                                                                                                  |
| -------------------- | -------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| GET                  | `/admin/dashboard`                     | Counts, paid revenue, low-stock variants (≤5), recent orders                                                                             |
| GET / POST           | `/admin/products`                      | List all products incl. drafts (`q`, `status`, `category`, `page`, `pageSize`) / create product                                          |
| GET / PATCH / DELETE | `/admin/products/:id`                  | Read / update / delete product (order snapshots preserved; image files removed from disk)                                                |
| POST                 | `/admin/products/:id/images`           | `multipart/form-data`: `file` (JPEG/PNG/WebP ≤ 5 MB), `alt_text`, `sort_order`. Saves to `UPLOAD_DIR` then DB; cleans up file on failure |
| DELETE               | `/admin/products/:id/images/:imageId`  | Delete image row and file                                                                                                                |
| POST                 | `/admin/products/:id/variants`         | Create variant (`sku`, `size`, `color`, `color_hex?`, `price`, `stock`, `is_active`)                                                     |
| PATCH / DELETE       | `/admin/variants/:id`                  | Update / delete variant                                                                                                                  |
| GET / POST           | `/admin/categories`                    | List all incl. inactive with product counts / create                                                                                     |
| PATCH / DELETE       | `/admin/categories/:id`                | Update / delete category                                                                                                                 |
| GET                  | `/admin/orders`                        | List/filter orders: `status`, `payment_status`, `q` (order number/name/phone), `page`, `pageSize`                                        |
| GET                  | `/admin/orders/:id`                    | Full order with items, status history and payment attempts                                                                               |
| PATCH                | `/admin/orders/:id/status`             | Change status `{ status, note? }`; transitions: `pending → confirmed                                                                     | cancelled`, `confirmed → processing | cancelled`, `processing → shipped | cancelled`, `shipped → delivered`. Cancelling restores stock once |
| POST                 | `/admin/orders/:id/confirm-cod`        | Mark delivered COD order's payment `paid` (idempotent)                                                                                   |
| GET / PATCH          | `/admin/settings`                      | Read / partial-update store settings                                                                                                     |
| GET / PATCH          | `/admin/reviews`, `/admin/reviews/:id` | List all reviews / publish or hide `{ is_published }`                                                                                    |

## Rate limiting and headers

In-isolate sliding-window limiters: auth 20/min/IP, tracking 20/min/IP, checkout 30/min/IP, payments 40/min/IP, reviews 10/min/user/IP. Behind the included nginx container, client IP is the container IP unless you add trusted proxy/Cloudflare-style rate limiting at the edge; for public internet traffic configure rate limiting in your host reverse proxy/firewall (e.g. Caddy/Traefik/nginx `limit_req`) as an additional layer.
