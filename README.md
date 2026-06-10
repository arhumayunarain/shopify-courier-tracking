# Shopify Courier Tracking

A drop-in **order-tracking page for Shopify stores** that fetches live delivery status from Pakistani couriers — **PostEx** and **Leopards Courier** — without exposing any API keys to the browser and without a database.

Customers receive a tracking number (via WhatsApp / SMS / email), visit a page on your own storefront (e.g. `your-store.com/apps/track-order`), enter the number, and see a live status badge, COD amount, and a delivery timeline. The courier API is the single source of truth — there is nothing to sync or store.

> Originally built for a textile store shipping COD across Pakistan. Generalised here so any Shopify merchant using PostEx and/or Leopards can self-host it for free.

## Features

- 📦 **Two couriers, one widget** — auto-routes by tracking-number format: all-digits → PostEx, has a letter → Leopards. Both render identically.
- 🔒 **Keys stay server-side** — courier tokens live in a Vercel serverless function; the browser only ever talks to your own store.
- ✅ **Shopify App Proxy + HMAC** — requests are signature-verified so the endpoint can't be abused directly.
- 🔁 **Live polling** — in-transit orders auto-refresh every 60s and pause when the tab is hidden.
- 📱 **Mobile-first** — skeleton loaders, retry buttons, rate limiting, friendly error states, XSS-safe rendering, PKR + Pakistani date formatting.
- 🧩 **No database, no framework** — vanilla JS theme assets + one serverless function. Free-tier friendly.

## Architecture

```
Customer on your-store.com/apps/track-order
        │  enters tracking number
        ▼
Shopify App Proxy  ──signed (HMAC) request──►  Vercel serverless function
                                                   /api/track-order
                                                        │
                                          ┌─────────────┴─────────────┐
                                    all digits                   has a letter
                                          ▼                           ▼
                                     PostEx API               Leopards Courier API
                                          └─────────────┬─────────────┘
                                            normalized to one shape
                                                        ▼
                                   Status badge + COD + timeline on the page
```

| Part | What it is | Files |
|------|------------|-------|
| **Backend** | Vercel serverless function: HMAC check → carrier routing → courier API → normalized JSON | `api/track-order.js`, `api/_lib/*` |
| **Theme** | Shopify Liquid page + form snippet + CSS + vanilla JS widget | `theme/` |
| **App config** | Shopify App Proxy wiring | `shopify.app.toml` |
| **Deploy config** | Vercel function + CORS | `vercel.json` |
| **Reference** | Official PostEx & Leopards API PDFs | `Doc/` |

## How it works (request flow)

1. The theme widget (`theme/assets/track-order.js`) fetches `/apps/track-order?trackingNumber=...` — a **relative** URL on your own store.
2. Shopify's **App Proxy** forwards that to your Vercel function, adding a `signature` (HMAC-SHA256) plus the `shop` domain.
3. The function (`api/track-order.js`):
   - verifies the HMAC with `SHOPIFY_API_SECRET`,
   - checks the request came from `ALLOWED_SHOP`,
   - validates the tracking number (`8–20` alphanumeric),
   - routes to **PostEx** (digits only) or **Leopards** (contains a letter),
   - returns a normalized `{ dist: { … } }` payload.
4. The widget renders the status badge, COD amount, items, and timeline — and polls for updates while the order is in transit.

## Required environment variables

Set these in Vercel (Settings → Environment Variables) or a local `.env`. See [`.env.example`](.env.example).

| Variable | Required | Purpose |
|----------|----------|---------|
| `SHOPIFY_API_SECRET` | Recommended | Verifies the App Proxy HMAC signature. If unset, HMAC checks are skipped (local testing only). |
| `ALLOWED_SHOP` | Recommended | The `*.myshopify.com` domain allowed to call the backend. |
| `POSTEX_API_TOKEN` | If using PostEx | PostEx merchant API token. |
| `LEOPARDS_KEY` | If using Leopards | Leopards Merchant API key. |
| `LEOPARDS_KEY_PASSWORD` | If using Leopards | Leopards Merchant API password. |

You only need the keys for the courier(s) you actually use.

## Quick start

```bash
# 1. Install the Vercel CLI dependency
npm install

# 2. Configure secrets
cp .env.example .env        # then fill in your values

# 3. Deploy the backend
npx vercel            # preview deploy
npx vercel --prod     # production
```

Then wire it to Shopify. Full walkthroughs:

- 📘 **[docs/DEPLOYMENT.md](docs/DEPLOYMENT.md)** — deploy the backend to Vercel and set env vars
- 🛒 **[docs/SHOPIFY.md](docs/SHOPIFY.md)** — create the Shopify app, configure the App Proxy, and **embed the tracking page** in your theme
- 🚚 **[docs/COURIER-APIS.md](docs/COURIER-APIS.md)** — get your **PostEx** token and **Leopards** key/password

## Project structure

```
.
├── api/
│   ├── track-order.js          # main serverless handler (routing + auth)
│   └── _lib/
│       ├── shopify.js          # App Proxy HMAC validation
│       ├── postex.js           # PostEx API client
│       ├── leopards.js         # Leopards API client (normalized to PostEx shape)
│       └── errors.js           # JSON/error response helpers
├── theme/                      # Shopify theme files (upload via Edit code)
│   ├── templates/page.track-order.liquid
│   ├── snippets/track-order-form.liquid
│   └── assets/track-order.{css,js}
├── shopify.app.toml            # Shopify app + App Proxy config (placeholders)
├── vercel.json                 # function config + CORS headers
├── Doc/                        # official PostEx & Leopards API PDFs (reference)
├── .env.example                # all required env vars
└── docs/                       # setup guides
```

## Adapting to other couriers

The backend normalizes every courier into one shape (`{ dist: { transactionStatus, transactionStatusHistory, ... } }`) so the frontend stays carrier-agnostic. To add a courier, copy `api/_lib/leopards.js`, map its response in `normalizePacket`, and add a routing branch in `api/track-order.js`.

## License

[MIT](LICENSE) © 2026 Humayun

## Author

**Humayun Arain** — founding team member and technical lead at Alt Academy, where he built the platform, internal dashboard, and AI tutors from the ground up and runs the product, finance, and growth functions. He builds full-stack products (NestJS, Next.js, mobile) and ships AI-powered tools.

## Contact

- 🌐 Website — [humayunarain.com](https://humayunarain.com)
- 💼 LinkedIn — [linkedin.com/in/humayunarain](https://www.linkedin.com/in/humayunarain/)
- ✉️ Email — [ar.humayunarain@gmail.com](mailto:ar.humayunarain@gmail.com)
- 📸 Instagram — [@humayun.codes](https://instagram.com/humayun.codes)

---

Built and open-sourced by [@humayun.codes](https://instagram.com/humayun.codes).
