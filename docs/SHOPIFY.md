# Shopify setup: app, App Proxy & embedding the page

This guide wires your **deployed backend** (from [DEPLOYMENT.md](DEPLOYMENT.md)) into your Shopify store and embeds the tracking page in your theme.

There are two parts:

1. **Create a Shopify app + App Proxy** — so `your-store.com/apps/track-order` securely forwards to your backend.
2. **Add the theme files** — the page, form, CSS, and JS that customers see.

> Prerequisite: your backend is already deployed and you know its URL, e.g. `https://your-project.vercel.app/api/track-order`.

---

## Part 1 — Create the app & App Proxy

### 1.1 Create an app

1. Go to the [Shopify Partner dashboard](https://partners.shopify.com) → **Apps → Create app**.
   (Or use the Shopify CLI: `npm install -g @shopify/cli && shopify app init`.)
2. Choose **Create app manually**, name it e.g. `Courier Tracking`.
3. Open the app → **API credentials**. Note two values:
   - **API key** (client ID)
   - **API secret key** (client secret) → this is your `SHOPIFY_API_SECRET`.

Put the **API secret** into your backend's env vars (Vercel) as `SHOPIFY_API_SECRET`, then redeploy. See [DEPLOYMENT.md](DEPLOYMENT.md).

### 1.2 Configure the App Proxy

In the app settings → **App proxy** (sometimes under "Configuration"):

| Field | Value |
|-------|-------|
| **Subpath prefix** | `apps` |
| **Subpath** | `track-order` |
| **Proxy URL** | `https://your-project.vercel.app/api/track-order` |

This makes Shopify forward any request to **`https://your-store.com/apps/track-order`** to your backend, automatically adding a signed `signature` and the `shop` domain. The backend verifies that signature with `SHOPIFY_API_SECRET`.

> The same settings live in [`shopify.app.toml`](../shopify.app.toml). If you deploy config via the Shopify CLI (`shopify app deploy`), fill in the placeholders there (`client_id`, `application_url`, and the `[app_proxy].url`) and it sets the proxy for you.

### 1.3 Install the app on your store

Install the app on the store you want to use it on (from the Partner dashboard → your app → **Select store / Install**). The App Proxy only works on stores where the app is installed.

### 1.4 Set `ALLOWED_SHOP`

In your backend env vars, set `ALLOWED_SHOP` to your store's myshopify domain, e.g. `your-store.myshopify.com`. The backend rejects proxy requests from any other shop. Redeploy after changing it.

---

## Part 2 — Embed the tracking page in your theme

The theme files live in [`theme/`](../theme). You can upload them two ways.

### Option A — Shopify admin "Edit code" (no tools needed)

1. **Online Store → Themes →** on your live theme click **••• → Edit code**.

2. **Add the template**
   - Under **Templates**, click **Add a new template → page**, name it `track-order`.
   - Replace its contents with [`theme/templates/page.track-order.liquid`](../theme/templates/page.track-order.liquid).

3. **Add the snippet**
   - Under **Snippets**, click **Add a new snippet**, name it `track-order-form`.
   - Paste [`theme/snippets/track-order-form.liquid`](../theme/snippets/track-order-form.liquid).

4. **Add the CSS asset**
   - Under **Assets**, **Add a new asset → Create a blank file**, name it `track-order.css`.
   - Paste [`theme/assets/track-order.css`](../theme/assets/track-order.css).

5. **Add the JS asset**
   - Under **Assets**, add a blank file named `track-order.js`.
   - Paste [`theme/assets/track-order.js`](../theme/assets/track-order.js).

> File names must match exactly: `track-order.css` and `track-order.js`. The template references them via `{{ 'track-order.css' | asset_url }}`.

### Option B — Shopify CLI (push the whole `theme/` folder)

```bash
npm install -g @shopify/cli @shopify/theme
shopify theme push --only \
  templates/page.track-order.liquid \
  snippets/track-order-form.liquid \
  assets/track-order.css \
  assets/track-order.js
```

Run it from inside the `theme/` directory and select your store/theme when prompted.

### 2.1 Create the page

1. **Online Store → Pages → Add page.**
2. **Title:** `Track Your Order` (or anything). Leave the content body empty.
3. In the sidebar under **Theme template**, choose **`page.track-order`**.
4. **Save.**

Your page is now live at `https://your-store.com/pages/track-order`.

### 2.2 Add a navigation link (optional)

**Online Store → Navigation → Main menu → Add menu item:**
- **Name:** `Track Order`
- **Link:** select your `Track Your Order` page.

---

## How the page talks to the backend

The widget calls a **relative** URL — `fetch('/apps/track-order?trackingNumber=...')` — so it always hits your own store first, and Shopify's App Proxy forwards it to your backend. You never put the backend URL or any API key in the theme. That's the whole security model:

```
theme JS → /apps/track-order (your store) → [Shopify App Proxy, signs request] → your backend → courier API
```

---

## Verify it works

1. Visit `https://your-store.com/pages/track-order` — the page loads inside your store's header/footer.
2. Open browser DevTools → Network. Enter a real tracking number and submit.
3. You should see a `GET /apps/track-order?trackingNumber=...` returning `200` with a `dist` object, and a status badge + timeline appear.
4. In-transit orders show a "Last updated … ago" line and refresh automatically.

### Troubleshooting

| Symptom | Likely cause |
|---------|--------------|
| `403` on the proxy request | `SHOPIFY_API_SECRET` mismatch, or `ALLOWED_SHOP` doesn't match your store. |
| `404` for a known parcel | Wrong courier credentials, or the number isn't booked yet at the courier. |
| `500` | Courier env var missing for the detected carrier (e.g. Leopards number but no `LEOPARDS_KEY`). |
| Template not in the page dropdown | The template must be named exactly `page.track-order`. Reload the page editor. |
| CSS/JS not loading | Asset file names must be exactly `track-order.css` / `track-order.js`. |
| Request goes to the wrong place | Check App Proxy **subpath = `track-order`**, **prefix = `apps`**, and the Proxy URL points at `/api/track-order`. |
