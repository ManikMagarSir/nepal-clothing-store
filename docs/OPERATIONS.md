# Operations Runbook (VPS / Docker)

Covers monitoring, backups/restore, payments/COD operations, security and pre-launch drills for the Docker Compose deployment (`web`, `api`, `db`, `migrate`).

## Daily checks

```bash
cd nepal-clothing-store
docker compose ps                         # all services healthy/running
docker compose logs --tail=100 api        # API errors/warnings
curl -fsS http://127.0.0.1:${WEB_PORT:-8080}/api/health
df -h                                     # host disk (Docker volumes, images, logs)
docker system df                          # Docker disk usage
```

- **Uptime**: add an external monitor (UptimeRobot/Better Stack/healthchecks.io or your own) checking `https://your-domain/` (expect 200) and `https://your-domain/api/health` (expect `{"status":"ok"}`), alerting to email/phone.
- **API logs**: unhandled errors log via `console.error`; storage cleanup warnings via `console.warn`. Watch for spikes in 500s, `PAYMENT_FAILED`, or 429s. Configure Docker log rotation (`/etc/docker/daemon.json` `log-opts` max-size/max-file) so logs do not fill the disk.
- **Reverse proxy logs**: monitor 4xx/5xx and rate-limit hits at Caddy/Traefik/nginx.
- **Database**: `docker compose exec db psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -c "select pg_size_pretty(pg_database_size(current_database()));"`; watch disk usage of the `pgdata` volume.
- **Payments reconciliation**: daily compare paid orders in Admin → Orders with eSewa/Khalti merchant statements. Useful SQL:
  ```sql
  -- pending online payments older than 30 minutes
  select order_number, payment_method, payment_status, created_at
  from orders where payment_status = 'pending' and payment_method <> 'cod' order by created_at;
  -- low stock
  select sku, stock from product_variants where is_active and stock <= 5 order by stock;
  -- unexpected admin accounts
  select p.id, u.email, p.role from profiles p join users u on u.id = p.id where p.role = 'admin';
  ```

## Backups and restore runbook

**Not yet performed against a live VPS from the authoring environment — run this drill before launch and record date/result.**

### What to back up

1. **PostgreSQL** (`pgdata` volume) — orders, products, users, settings.
2. **Uploads** (`uploads` volume, `/data/uploads` in API container) — product images.
3. **`.env`** — keep an encrypted copy in a password manager (contains DB password, JWT secret, payment secrets).

### Database backup (custom format)

```bash
mkdir -p ~/backups/nepal-store
docker compose exec -T db pg_dump -U "$POSTGRES_USER" -d "$POSTGRES_DB" --format=custom --no-owner --no-privileges \
  > ~/backups/nepal-store/db-$(date +%F-%H%M).dump
```

Schedule daily via cron/systemd timer, keep off-server copies (encrypted), and prune old backups. Set retention based on how much order data you can afford to lose (RPO).

### Uploads backup

```bash
docker run --rm -v nepal-clothing-store_uploads:/data:ro -v ~/backups/nepal-store:/backup alpine \
  tar czf /backup/uploads-$(date +%F).tar.gz -C /data .
```

(Volume name prefix is the Compose project directory name; check with `docker volume ls`.)

### Restore drill (on a staging stack/VPS)

1. Provision a fresh stack/directory and `.env` (same DB credentials or adjust `DATABASE_URL`).
2. Start only the database: `docker compose up -d db`, wait healthy.
3. Restore database: `docker compose exec -T db pg_restore -U "$POSTGRES_USER" -d "$POSTGRES_DB" --no-owner --no-privileges < backup.dump`.
4. Restore uploads volume from the tar archive.
5. Start the stack (`docker compose up -d`); `migrate` applies any newer migrations if needed.
6. Verify: `/api/health`, product listing with images, admin login, a known order number/tracking, and `select count(*) from orders;`.
7. Document restore time (RTO) and any data gap (RPO). Test restoring at least once before accepting real orders and after major schema changes.

### Before destructive migrations

Review SQL changes, run a manual backup + uploads archive, and test the migration on a copy of production data. Migrations run automatically in the `migrate` container before `api` restarts; if migration fails, the API container is not recreated with broken schema.

## Order, COD and payment operations

- **COD**: keep orders `pending` until confirmed; progress `confirmed → processing → shipped → delivered`. Press **Confirm cash collected** in Admin → Order only after receiving cash; sets payment status `paid`. Order and payment statuses stay separate.
- **Cancellation**: allowed before `shipped` (`pending/confirmed/processing → cancelled`). Restores stock exactly once; records history with note/actor. Paid online orders cancelled manually require a refund in the provider dashboard; payment status is not auto-set to `refunded` (record/reconcile manually until a refund workflow is added).
- **Failed online payment**: customer can retry payment from the order page (new payment attempt). Before asking a customer to pay again, check provider dashboard — if money was deducted, re-run verification from the return page or check provider status; never fulfil without `payment_status = 'paid'`.
- **Pending provider confirmation**: return page shows pending with **Check again** (re-queries provider server-to-server). Do not ship until paid is verified.
- **Replay/idempotency**: callbacks can be retried safely; `record_payment_verification` never downgrades paid attempts and returns `already_processed: true`.
- **Refunds/returns**: policy text is configured in Admin → Settings. Refunds are processed in the provider dashboard; communicate with the customer and reconcile manually. Card details are never collected/stored.

## Security operations

- **Secrets**: `.env` is root-readable only (`chmod 600 .env`), never committed. Rotate `JWT_SECRET` (logs everyone out), `POSTGRES_PASSWORD`, admin passwords, eSewa/Khalti secrets on staff changes or suspected exposure. Rotating `POSTGRES_PASSWORD` requires updating both `db` and `api`/`migrate` env + recreating containers (and updating the DB user password inside Postgres first).
- **Admin access**: admins are created only via `ADMIN_EMAIL`/`ADMIN_PASSWORD` migrate bootstrap or `scripts/create-admin.ts` executed inside the API container (`docker compose exec ...`). Never add a public role-setting endpoint. Review admin list regularly.
- **Firewall**: expose only SSH (key-only, non-root sudo user), 80/443 for the reverse proxy (and `WEB_PORT` temporarily if testing by IP). Do not publish Postgres (`5432`) or API (`8787`) to the internet. Use `ufw`/nftables or your VPS provider firewall.
- **TLS**: terminate HTTPS at Caddy/Traefik/host nginx with automatic certificates; set `ALLOWED_ORIGINS` and payment return URLs to the HTTPS domain. HSTS can be added at the TLS proxy.
- **Rate limiting**: API limiters are per-process, and behind nginx they see the web container IP unless configured otherwise; add rate limits at the reverse proxy (e.g. nginx `limit_req` or Caddy/Traefik plugin) for public traffic.
- **Dependencies**: update base images (`docker compose pull db`, rebuild web/api periodically), run `pnpm outdated`, and `pnpm verify` before redeploys.
- **Incident**: if a secret leaks, rotate it immediately, inspect admin accounts/orders/payments, review API/proxy logs, and restore from a clean backup if data integrity is in question.

## Local demo mode (dev only)

- `pnpm demo` runs `apps/api/scripts/demo-server.ts` (in-memory Store, seeded demo accounts `asha@example.com` / `admin@example.com`, password `demo1234`) and `vite --mode demo`.
- Demo data resets on restart; never deploy the demo server, never set `VITE_DEMO_AUTH=true` in production, and never reuse demo credentials.

## Pre-launch verification checklist

- [x] `pnpm verify`: format, lint, strict typecheck, shared + SQL/RLS (PGlite) + API (39 tests incl. JWT/scrypt/register/login) + storefront tests, storefront production build, API typecheck.
- [ ] `docker compose up -d --build` on the VPS succeeds (not run in authoring environment — no Docker daemon); `docker compose ps` shows healthy `db`, `api`, `web` and successful `migrate`.
- [ ] Live end-to-end test on VPS: storefront browsing, guest COD checkout, order tracking, admin login, product/variant/image upload, status change/COD confirm, settings update, HTTPS form/payment redirect URLs.
- [ ] Staging/real Postgres concurrency test: 20 parallel checkouts for last unit + duplicate idempotency key (PGlite is single-connection; row locks/advisory locks are covered by SQL tests).
- [ ] eSewa/Khalti sandbox end-to-end with real merchant credentials, then live low-value test after onboarding; enable online payments in Admin → Settings only after.
- [ ] Backup + restore drill completed (`pg_dump`/`pg_restore`, uploads archive) and cron/systemd backup timer installed with off-server copy.
- [ ] Uptime monitoring, disk alerts, Docker log rotation, TLS/HTTPS, firewall (only 80/443 + SSH), `.env` permissions and secrets rotation plan in place.
- [ ] Policies/delivery/coverage/fees/COD/support contacts reviewed and published; sample catalogue removed or `SEED_DEMO_DATA=false`; real images uploaded and persisted.
- [ ] Mobile/low-bandwidth and accessibility checks (keyboard nav, labels, contrast) performed on the deployed domain.
