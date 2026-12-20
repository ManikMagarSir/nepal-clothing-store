# Deployment on Your Own VPS (Docker Compose)

## Architecture

```
Internet ──HTTPS──▶ Caddy/Traefik/host nginx (optional TLS) ──▶ web container (nginx, port 80)
                                                                  ├── /api/*      ──▶ api:8787 (Node + Hono)
                                                                  ├── /uploads/*  ──▶ api:8787 (local disk volume)
                                                                  └── /*          ──▶ SPA static files
api container ──▶ db container (PostgreSQL 16, private network, volume pgdata)
api container writes uploaded product images to docker volume `uploads` (/data/uploads)
migrate container runs db/migrations/*.sql once before api starts
```

Frontend, backend and database are separate containers on a private bridge network. Only the `web` container exposes a host port (`WEB_PORT`, default `8080`). PostgreSQL is not published to the host by default; connect for maintenance with `docker compose exec db psql -U "$POSTGRES_USER" -d "$POSTGRES_DB"`.

## Prerequisites

- VPS with Docker Engine 24+ and Docker Compose v2, git, curl.
- At least ~1 GB RAM for building/running Postgres + Node + nginx (2 GB recommended with image builds).
- A domain (optional) with DNS pointing to the VPS if using HTTPS.

## First deployment

```bash
git clone <your-repo-url> nepal-clothing-store
cd nepal-clothing-store
cp .env.example .env
nano .env               # set strong POSTGRES_PASSWORD, JWT_SECRET, ADMIN_*, WEB_PORT, ALLOWED_ORIGINS
docker compose up -d --build
docker compose ps
curl -fsS http://127.0.0.1:8080/api/health
```

Services and order:

1. **db** — creates database/user from `POSTGRES_DB`/`POSTGRES_USER`/`POSTGRES_PASSWORD`; data persists in `pgdata`.
2. **migrate** — applies `db/migrations/` in version order using `schema_migrations`. Runs `db/seed.sql` unless `SEED_DEMO_DATA=false` (seed is idempotent and skips existing rows). Creates/promotes admin from `ADMIN_EMAIL` + `ADMIN_PASSWORD` when provided. Exits 0; `api` waits for successful completion.
3. **api** — starts `tsx src/server.ts` on internal port 8787 with `DATABASE_URL`, `JWT_SECRET`, `UPLOAD_DIR=/data/uploads`, `PUBLIC_MEDIA_BASE_URL=/uploads`, `ALLOWED_ORIGINS`, and optional payment provider env vars. Healthcheck hits `/api/health`.
4. **web** — builds storefront with `VITE_API_BASE_URL=""` (same origin via nginx proxy), serves via nginx with SPA fallback, security headers/CSP, gzip and `/api` + `/uploads` proxying; waits for `api` healthy.

## Environment variables (`.env` on VPS)

Required / core:

| Variable                                            | Notes                                                                                                                                                                     |
| --------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `POSTGRES_DB`, `POSTGRES_USER`, `POSTGRES_PASSWORD` | Database credentials. Use a long random password. Compose refuses to start without `POSTGRES_PASSWORD`.                                                                   |
| `JWT_SECRET`                                        | HS256 signing secret, at least 16 chars (use 32+ random chars, e.g. `openssl rand -hex 32`). Changing it logs everyone out.                                               |
| `WEB_PORT`                                          | Host HTTP port for nginx (default `8080`).                                                                                                                                |
| `ALLOWED_ORIGINS`                                   | Comma-separated browser origins allowed to call the API cross-origin; set to your public HTTPS origin. Same-origin through `web` does not require CORS.                   |
| `PUBLIC_MEDIA_BASE_URL`                             | URL prefix for product image URLs returned by the API (default `/uploads`).                                                                                               |
| `SEED_DEMO_DATA`                                    | `true` loads sample catalogue; set `false` for clean production data.                                                                                                     |
| `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `ADMIN_NAME`       | Optional bootstrap/promote admin during `migrate`. Change default password in `.env.example`; used only by migrate/scripts. Remove password from `.env` later if desired. |

Payments (set only after merchant onboarding; online payments remain off in Admin → Settings until enabled there too):

- `ESEWA_MERCHANT_CODE`, `ESEWA_SECRET_KEY`, `ESEWA_BASE_URL` (default `https://rc-epay.esewa.com.np` test / `https://epay.esewa.com.np` live), `ESEWA_RETURN_URL` (e.g. `https://shop.example.com/payment/esewa/return`).
- `KHALTI_SECRET_KEY`, `KHALTI_BASE_URL` (`https://dev.khalti.com` sandbox / `https://khalti.com` live), `KHALTI_RETURN_URL`, `KHALTI_WEBSITE_URL`.

Never commit `.env`; `.gitignore` and `.dockerignore` exclude it. Rotate `JWT_SECRET`, database password, admin password and provider secrets if exposed.

## HTTPS and custom domain

Put a TLS-terminating reverse proxy in front of the `web` port. Example Caddy (`/etc/caddy/Caddyfile` on the host, Caddy installed via your package manager):

```
shop.example.com {
    reverse_proxy 127.0.0.1:8080
}
```

or nginx + certbot proxying to `127.0.0.1:8080`. After enabling HTTPS:

- Set `ALLOWED_ORIGINS=https://shop.example.com` and restart (`docker compose up -d`).
- Set payment return URLs (`ESEWA_RETURN_URL`, `KHALTI_RETURN_URL`, `KHALTI_WEBSITE_URL`) to the HTTPS domain.
- Do not expose `db` or `api` ports publicly; only `web` (or the TLS proxy) should be reachable.
- The storefront CSP allows form redirects to eSewa/Khalti hosts and `connect-src 'self' https:`; adjust `apps/storefront/nginx.conf` only if your provider hosts change.

## Updates and zero/low-downtime redeploys

```bash
cd nepal-clothing-store
git pull --ff-only
docker compose up -d --build
docker compose ps
docker compose logs --tail=50 api
```

Migrations run automatically via `migrate` before the new API starts. **Always back up before destructive schema changes** (see `docs/OPERATIONS.md`). If a migration fails, `api` will not be recreated because it depends on `migrate` completing successfully.

## CI/CD (GitHub Actions)

- `.github/workflows/ci.yml` — on PRs and `main`: install from lockfile, `format:check`, `lint`, `typecheck`, `test` (shared + SQL/RLS via PGlite + API + storefront), `build` (API typecheck + Vite production build).
- `.github/workflows/deploy.yml` — on push to `main` or manual dispatch, in a protected `production` GitHub Environment: repeats checks, then (only when repository variable `VPS_DEPLOY_ENABLED=true`) SSHes to the VPS and runs `git pull --ff-only`, `docker compose up -d --build`, and checks `/api/health` via the host `WEB_PORT`.
  - Required GitHub secrets: `VPS_HOST`, `VPS_USER`, `VPS_SSH_KEY` (private key with access to the repo directory), `VPS_APP_DIR` (absolute path to the clone), optional `VPS_PORT` (default 22).
  - The VPS repo must have its own `.env` and git remote configured for `git pull`. Ensure `WEB_PORT` in `.env` is exported/readable in the SSH non-interactive shell or set default `8080`; if your port differs, export `WEB_PORT` in the VPS shell profile or adjust the smoke check.
  - Workflows were syntax/format checked locally; the SSH deploy has not run against a real VPS in this environment.

## Local non-Docker development

Requires Node 20+ (22 recommended), pnpm 10, and PostgreSQL 14+:

```bash
pnpm install
export DATABASE_URL=postgres://postgres:postgres@localhost:5432/nepal_store
export JWT_SECRET=local-development-secret-change-me
pnpm --filter @store/api migrate      # applies db/migrations + seed
pnpm dev                              # api :8787 + storefront :5173 with proxy
```

Or deploy Postgres alone with `docker compose up -d db` and run API/storefront on host if you prefer (Postgres isn't published to host in compose; add a temporary port mapping if doing this).

## Launch checklist

- [ ] VPS `.env` uses unique strong `POSTGRES_PASSWORD`, `JWT_SECRET`, `ADMIN_PASSWORD`; `.env` is not committed.
- [ ] Only `web`/TLS proxy ports exposed; firewall (ufw/nftables) allows 80/443 (and SSH), blocks DB/API ports.
- [ ] HTTPS configured and `ALLOWED_ORIGINS`, payment return URLs use HTTPS domain.
- [ ] `docker compose up -d --build` succeeded, all services healthy, `/api/health` returns `{"status":"ok"}`, storefront and admin login tested live.
- [ ] Sample data replaced or `SEED_DEMO_DATA=false` for clean catalogue; real product images uploaded and persisted in `uploads` volume.
- [ ] Backups configured and restore drill completed (`docs/OPERATIONS.md`).
- [ ] Monitoring/uptime and disk/DB quota alerts configured.
- [ ] eSewa/Khalti merchant onboarding complete; sandbox + live low-value tests done; online payments enabled in Admin → Settings only then.
- [ ] Policies, delivery coverage/fee, COD availability, support contacts reviewed in Admin → Settings.
- [ ] Mobile/accessibility checked on the deployed domain.
