/**
 * Vercel serverless function for proxying tracking requests.
 * Validates Shopify App Proxy HMAC, enforces shop domain, then dispatches
 * to PostEx (digit-only tracking numbers) or Leopards (alphanumeric).
 */

import { validateShopifyAppProxy } from './_lib/shopify.js';
import { trackOrder as trackPostEx } from './_lib/postex.js';
import { trackOrder as trackLeopards } from './_lib/leopards.js';
import { createErrorResponse, createJsonResponse } from './_lib/errors.js';

/**
 * GET handler for track-order endpoint
 * @param {Request} request - Standard Web API Request object
 * @returns {Promise<Response>} Standard Web API Response object
 */
export async function GET(request) {
  try {
    // 1. Parse query parameters
    const url = new URL(request.url);
    const query = Object.fromEntries(url.searchParams);

    // 2. Validate Shopify HMAC signature
    const shopifySecret = process.env.SHOPIFY_API_SECRET;
    if (shopifySecret) {
      const isValid = validateShopifyAppProxy(query, shopifySecret);
      if (!isValid) {
        return createErrorResponse('Unauthorized', 403);
      }
    } else {
      console.warn('SHOPIFY_API_SECRET not set - skipping HMAC validation (local testing mode)');
    }

    // 3. Honeypot check — reject if bot-targeted field is filled
    if (query.email) {
      return createErrorResponse('Forbidden', 403);
    }

    // 4. Validate shop domain
    const allowedShop = process.env.ALLOWED_SHOP || 'your-store.myshopify.com';
    if (shopifySecret && query.shop !== allowedShop) {
      return createErrorResponse('Forbidden', 403);
    }

    // 5. Extract and validate tracking number
    const trackingNumber = query.trackingNumber || query.tracking_number;
    if (!trackingNumber || String(trackingNumber).trim() === '') {
      return createErrorResponse('Missing tracking number', 400);
    }

    const trackingNumberStr = String(trackingNumber).trim();
    // Accept 8-20 alphanumeric chars (PostEx is digits-only, Leopards adds a letter prefix like "KI")
    if (!/^[A-Za-z0-9]{8,20}$/.test(trackingNumberStr)) {
      return createErrorResponse('Invalid tracking number format', 400);
    }

    // 6. Route by format: any non-digit char → Leopards, otherwise PostEx
    const isLeopards = /[A-Za-z]/.test(trackingNumberStr);

    let data;
    if (isLeopards) {
      const leopardsKey = process.env.LEOPARDS_KEY;
      const leopardsPassword = process.env.LEOPARDS_KEY_PASSWORD;
      if (!leopardsKey || !leopardsPassword) {
        return createErrorResponse('Server configuration error', 500);
      }
      data = await trackLeopards(trackingNumberStr, leopardsKey, leopardsPassword);
    } else {
      const postexToken = process.env.POSTEX_API_TOKEN;
      if (!postexToken) {
        return createErrorResponse('Server configuration error', 500);
      }
      data = await trackPostEx(trackingNumberStr, postexToken);
    }

    return createJsonResponse(data, 200);

  } catch (error) {
    if (error.code === 'NOT_FOUND') {
      return createErrorResponse('Tracking number not found', 404);
    }

    if (error.message && error.message.includes('timeout')) {
      return createErrorResponse('Tracking service temporarily unavailable', 504);
    }

    console.error('Track order error:', error);
    return createErrorResponse('Unable to fetch tracking information', 502);
  }
}
