/**
 * Error handling utilities for serverless functions
 */

/**
 * Creates a JSON response with the specified data and status code
 * @param {Object} data - Data to include in response body
 * @param {number} status - HTTP status code
 * @returns {Response} Standard Response object
 */
export function createJsonResponse(data, status) {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      'Content-Type': 'application/json'
    }
  });
}

/**
 * Creates a JSON error response with the specified message and status code
 * @param {string} message - Error message
 * @param {number} status - HTTP status code
 * @returns {Response} Standard Response object with error
 */
export function createErrorResponse(message, status) {
  return createJsonResponse({ error: message }, status);
}
