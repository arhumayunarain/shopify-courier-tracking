# Courier API setup (PostEx & Leopards)

This project supports two Pakistani couriers. You only need credentials for the one(s) you actually ship with. The backend **auto-detects** which courier to call from the tracking-number format:

| Tracking number looks like | Routed to | Example |
|----------------------------|-----------|---------|
| **Digits only** | PostEx | `21550950030825` |
| **Contains a letter** | Leopards | `KI7516503758` |

Both are validated as **8–20 alphanumeric characters** before any API call.

The official integration PDFs are in [`Doc/`](../Doc) for reference:
- `Doc/PostEx-COD_API_Integration_Guide_V4.1.9 (1).pdf`
- `Doc/eCom-Merchant-APIs-V2.pdf` (Leopards)

---

## PostEx

PostEx is a COD courier. Tracking numbers are **numeric**.

### Get your API token

1. Log in to the **PostEx merchant portal** (the dashboard where you book parcels).
2. Go to **Settings → API** (or ask your PostEx account manager / support to enable API access).
3. Copy your **API token** — a long string used in the `token` request header.

### How it's used

The backend calls:

```
GET https://api.postex.pk/services/integration/api/order/v1/track-order/{trackingNumber}
Header: token: <POSTEX_API_TOKEN>
```

Set the token as the `POSTEX_API_TOKEN` environment variable (see [DEPLOYMENT.md](DEPLOYMENT.md)).

### PostEx status codes

The widget maps these codes to friendly labels (see `theme/assets/track-order.js`):

| Code | Label | | Code | Label |
|------|-------|-|------|-------|
| 0001 | At Warehouse | | 0008 | Delayed |
| 0002 | Returned | | 0009 | Undelivered |
| 0003 | Refused | | 0010 | Out For Delivery |
| 0004 | Package on Route | | 0011 | Pending |
| 0005 | Delivered | | 0012 | Dispatched |
| 0006 | Cancelled | | 0013 | Delivery Attempted |
| 0007 | Not Delivered | | | |

> If PostEx changes or adds codes, update the `codeMap` and the `IN_TRANSIT_CODES` / `FINAL_CODES` arrays in `theme/assets/track-order.js`.

---

## Leopards Courier

Leopards tracking numbers (CNs) are **alphanumeric**, usually a 2-letter city prefix + digits (e.g. `KI...` for Karachi).

### Get your key + password

Leopards' Merchant API uses an **API key** and **API password** (a pair), not a single token.

1. Contact your **Leopards account manager** (or merchant support) and request **Merchant API access**.
2. They issue an `api_key` and `api_password` for your merchant account.

### How it's used

The backend calls:

```
POST https://merchantapi.leopardscourier.com/api/trackBookedPacket/format/json/
Body: { "api_key": "...", "api_password": "...", "track_numbers": "<CN>" }
```

Set both values as environment variables:

- `LEOPARDS_KEY` → the `api_key`
- `LEOPARDS_KEY_PASSWORD` → the `api_password`

### Response normalization

Leopards returns a different shape than PostEx. `api/_lib/leopards.js` maps it into the **same** `{ dist: { … } }` structure PostEx uses (`normalizePacket`), so the frontend renders both couriers identically. Leopards status text (e.g. "Delivered", "Out for Delivery") passes through as-is and is matched by keyword.

---

## Adding a third courier

1. Copy `api/_lib/leopards.js` to a new file and implement its `trackOrder()` + a `normalizePacket()` that returns the standard `{ dist: { … } }` shape.
2. In `api/track-order.js`, add a routing branch (e.g. by prefix or length) and read its credentials from new env vars.
3. If it introduces new status strings, extend the keyword matching in `theme/assets/track-order.js`.
