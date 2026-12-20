# OpenCode Instructions

## Project

Build a custom, single-merchant clothing e-commerce store for Nepal.
"Marketplace-style" means a marketplace-inspired shopping UX, not
multi-vendor selling in v1. Initial catalogue: 10--50 products. Support
guest checkout and optional customer accounts. Currency: NPR.

## Stack

- React + TypeScript + Vite + Tailwind CSS
- Hono API on Cloudflare Workers
- Supabase PostgreSQL and Supabase Auth
- Supabase Storage for initial product images
- Zod validation
- GitHub Actions CI/CD
- Cloudflare Pages frontend

Do not silently replace this stack. Inspect the repository before
editing and preserve existing conventions.

## Rules

1.  Use strict TypeScript; avoid `any`; validate untrusted input with
    Zod.
2.  Keep secrets in environment variables/secrets. Never commit `.env`
    or credentials.
3.  Never expose Supabase service-role keys in browser code.
4.  Enforce authorization server-side and with RLS.
5.  Never trust client-submitted prices, totals, stock, roles or payment
    status.
6.  Calculate checkout totals on the server using current database
    prices.
7.  Create orders and adjust stock transactionally; prevent overselling.
8.  Store immutable order-item snapshots: product name, SKU, size,
    color, unit price and quantity.
9.  Verify payment status server-to-server; callbacks must be
    idempotent.
10. Never store card details.
11. Do not let users change their own role to admin.
12. Add tests for checkout, stock handling, authorization and payment
    verification.
13. Do not claim tests, migrations or deployments succeeded unless they
    did.
14. Keep docs updated when implementation changes.

## UX

Mobile-first, responsive, accessible. Show sizes, colors, stock, NPR
price, delivery fee and final total before order confirmation. Guest
checkout collects recipient name, phone and Nepal delivery address. Do
not invent delivery coverage, fees, returns or payment availability;
make these configurable.

## Delivery order

Inspect repo; scaffold only what is missing; add migrations and RLS;
build catalogue; build cart and guest COD checkout; build admin; add
accounts/order tracking; integrate eSewa/Khalti only after merchant
onboarding and current provider docs are verified; then harden and
deploy.
