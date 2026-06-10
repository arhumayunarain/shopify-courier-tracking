/**
 * PostEx API client utilities
 */

/**
 * Tracks an order using PostEx API
 * @param {string} trackingNumber - PostEx tracking number
 * @param {string} apiToken - PostEx API token
 * @returns {Promise<Object>} Tracking data from PostEx
 * @throws {Error} If request fails or times out
 */
export async function trackOrder(trackingNumber, apiToken) {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 5000);

  try {
    const response = await fetch(
      `https://api.postex.pk/services/integration/api/order/v1/track-order/${trackingNumber}`,
      {
        method: 'GET',
        headers: {
          'token': apiToken
        },
        signal: controller.signal
      }
    );

    clearTimeout(timeoutId);

    if (!response.ok) {
      throw new Error(`PostEx API returned status ${response.status}`);
    }

    return await response.json();
  } catch (error) {
    clearTimeout(timeoutId);

    if (error.name === 'AbortError') {
      throw new Error('PostEx API timeout');
    }

    throw error;
  }
}
