/**
 * Shopify App Proxy authentication utilities
 */

import crypto from 'node:crypto';

/**
 * Validates Shopify App Proxy HMAC signature
 * @param {Object} query - Query parameters from the request
 * @param {string} secret - Shopify API secret for HMAC validation
 * @returns {boolean} True if signature is valid, false otherwise
 */
export function validateShopifyAppProxy(query, secret) {
  if (!query || !query.signature || !secret) {
    return false;
  }

  const { signature, ...params } = query;

  // Sort parameters and concatenate as key=value pairs (no separator)
  const sortedParams = Object.keys(params)
    .sort()
    .map(key => `${key}=${params[key]}`)
    .join('');

  // Compute HMAC-SHA256
  const computedSignature = crypto
    .createHmac('sha256', secret)
    .update(sortedParams)
    .digest('hex');

  // Use timing-safe comparison to prevent timing attacks
  try {
    return crypto.timingSafeEqual(
      Buffer.from(signature),
      Buffer.from(computedSignature)
    );
  } catch (e) {
    // Length mismatch or other comparison error
    return false;
  }
}
