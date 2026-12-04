# Billo subscriptions (SaaS plans)

## What was there before
- Next.js 16 (App Router, `proxy.ts`), React 19, Prisma 7 + Supabase Postgres, next-auth v5 JWT.
- Tenant = `Business`; logins = `User` + `Staff` (role per business). Extra outlets are separate `Business` rows owned by the same user.
- An existing `Payment` model is for **bill payments** (cash/UPI on invoices), so plan payments use a new `SubscriptionPayment` table.
- No payment gateway existed. Billing works offline (IndexedDB + sync) and never calls subscription code.

## Data (migration `20261203120000_saas_subscriptions`)
| Table | Purpose |
|---|---|
| `subscription_plans` | name, slug, monthly/annual price (₹), `features` JSON, `limits` JSON (`null` = unlimited), highlights, active, popular, fallback (Free), order |
| `business_subscriptions` | one row per **main** business (unique `businessId`): plan, cycle, status, start/end, trial, cancelledAt, scheduled downgrade |
| `subscription_payments` | Razorpay order/payment/signature, amount (paise), status, receipt no. Unique order id + payment id → no double processing |
| `subscription_events` | history + audit (upgrades, downgrades, expiry, admin actions with email + reason) |

The migration seeds Free / Starter / Pro / Business, and gives **every existing shop the Business plan free until 3 Mar 2027** (status TRIAL). New signups get the Free plan.

## Rules (`lib/subscription/`)
- `core.ts` — pure rules (effective plan, limits, upgrade/downgrade, reminders). Unit-tested.
- `service.ts` — `getEntitlements`, `checkFeatureAccess(businessId, key)`, `checkPlanLimit(businessId, key)`. Branches share the main business's plan.
- Server-side gates (403 `UPGRADE_REQUIRED`): products (max products), staff add/re-enable (max staff), outlets (max branches), expenses (feature `expenses`), staff performance (`advanced_reports`), adding a GSTIN (`gst_billing`).
- Nothing is ever deleted on downgrade/expiry; over-limit shops just can't add more.
- Billing, printing and offline sync are **not** gated.

## Payments (Razorpay, REST — no SDK)
1. `POST /api/subscription/checkout` → server reads the price from the DB, creates a Razorpay order, stores it as CREATED.
2. Browser opens Razorpay Checkout (UPI, cards, net banking…).
3. `POST /api/payments/verify` → checks HMAC signature **and** fetches the payment from Razorpay (order, amount, captured) → activates once.
4. `POST /api/payments/webhook` → same activation, signature-checked, idempotent (safe on repeats). `payment.failed` marks the order FAILED.
- Upgrade starts today (no proration). Renew of the same plan extends from the current end date. Downgrades/cancel take effect at the end date.

## Screens
- `/pricing` (public, from DB) · `/subscription` (owner: plan, usage, change, cancel, payments, receipts) · global upgrade sheet on any 403 · expiry banner · `/admin/subscriptions` (KPIs, plan editor, feature matrix, search, assign/extend/cancel with reason, history).

## Daily job
`vercel.json` cron → `/api/cron/subscriptions` (00:35 UTC): applies scheduled downgrades, marks expired plans, sends 7/3/0-day reminders (bell notifications). Access is also computed from dates on every request, so a missed run never gives free access.

## Environment variables (Vercel → Settings → Environment Variables)
```
RAZORPAY_KEY_ID=rzp_live_xxx
RAZORPAY_KEY_SECRET=xxx
RAZORPAY_WEBHOOK_SECRET=any-long-random-text   # same text you type in Razorpay webhook setup
CRON_SECRET=any-long-random-text
ADMIN_EMAILS=you@example.com                    # already set
```

## Razorpay dashboard
- Settings → API Keys → generate live keys.
- Settings → Webhooks → Add: URL `https://getbillo.in/api/payments/webhook`, secret = `RAZORPAY_WEBHOOK_SECRET`, events: `payment.captured`, `payment.failed`, `order.paid`.

## Deploy
```
npm i
npx prisma generate
npx prisma migrate deploy
npm test          # 38 tests
npm run dev       # check /pricing, /subscription, /admin/subscriptions
git add -A && git commit -m "Subscriptions + Razorpay" && git push
```

## Switching plans on / off

Plans are **OFF by default**. While off, every shop gets every feature free; the app hides My plan, upgrade prompts and plan banners; the website shows "Billo is free"; plan/payment APIs return 404 and the daily cron does nothing. Admin → Subscriptions still works so you can prepare plans.

To go live: set `NEXT_PUBLIC_SUBSCRIPTIONS_ENABLED=true` in `.env` and Vercel, then redeploy (it is read at build time).

