# Deploying the backend (Vercel)

The backend is a single serverless function (`api/track-order.js`). The easiest free host is **Vercel**, but any platform that runs Node serverless functions works.

## Prerequisites

- A [Vercel](https://vercel.com) account (free Hobby plan is enough)
- Node.js 20+ installed locally
- Your courier credentials ready — see [COURIER-APIS.md](COURIER-APIS.md)

## 1. Install dependencies

```bash
npm install
```

This installs the Vercel CLI (the only dependency).

## 2. Deploy

From the project root:

```bash
# First-time link + preview deploy (follow the prompts)
npx vercel

# Promote to production once it works
npx vercel --prod
```

The CLI prints your deployment URL, e.g. `https://your-project.vercel.app`.
Your tracking endpoint is then:

```
https://your-project.vercel.app/api/track-order
```

> `vercel.json` already configures the function (10s max duration) and the CORS headers. You don't need to change it.

## 3. Set environment variables

Add your secrets in **Vercel → your project → Settings → Environment Variables**. Set them for **Production** (and Preview if you test there).

| Variable | Value |
|----------|-------|
| `SHOPIFY_API_SECRET` | Your Shopify app's API secret (see [SHOPIFY.md](SHOPIFY.md)) |
| `ALLOWED_SHOP` | `your-store.myshopify.com` |
| `POSTEX_API_TOKEN` | Your PostEx token (omit if not using PostEx) |
| `LEOPARDS_KEY` | Your Leopards key (omit if not using Leopards) |
| `LEOPARDS_KEY_PASSWORD` | Your Leopards password (omit if not using Leopards) |

After adding/changing variables, **redeploy** so they take effect:

```bash
npx vercel --prod
```

> Tip: you can also set them from the CLI, e.g.
> `npx vercel env add POSTEX_API_TOKEN production`.

## 4. Test the endpoint

Before wiring Shopify, you can test directly. Because real requests are HMAC-signed by Shopify, do a **local, unsigned** test by temporarily leaving `SHOPIFY_API_SECRET` unset (the function logs a warning and skips HMAC). Then:

```bash
curl "https://your-project.vercel.app/api/track-order?trackingNumber=21550950030825"
```

- A valid number returns JSON with a `dist` object.
- An unknown number returns `404 {"error":"Tracking number not found"}`.
- A malformed number returns `400 {"error":"Invalid tracking number format"}`.

**Re-set `SHOPIFY_API_SECRET` and redeploy before going live** — otherwise the endpoint is open to the public.

## Responses & status codes

| Status | Meaning |
|--------|---------|
| `200` | Tracking data found (`{ dist: { … } }`) |
| `400` | Missing / malformed tracking number |
| `403` | Failed HMAC, wrong shop, or honeypot triggered |
| `404` | Tracking number not found at the courier |
| `500` | Server misconfigured (missing courier credentials) |
| `502` / `504` | Courier API failed or timed out |

## Notes

- **No database.** The function is stateless; the courier API is the source of truth.
- **Timeouts.** Each courier call aborts after 5s; the function caps at 10s (`vercel.json`).
- **Hosting elsewhere?** The handler uses the standard Web `Request`/`Response` API, so it ports easily to Netlify Functions, Cloudflare Workers, etc. Keep the env-var names the same.
