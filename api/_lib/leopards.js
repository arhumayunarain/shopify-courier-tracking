/**
 * Leopards Courier API client utilities
 * Calls trackBookedPacket and normalizes the response to the same
 * { dist: {...} } shape used by the PostEx integration so the theme
 * renderer can stay carrier-agnostic.
 */

const LEOPARDS_BASE = 'https://merchantapi.leopardscourier.com/api';

/**
 * Tracks a single packet via Leopards courier API and returns a
 * PostEx-compatible response shape.
 * @param {string} trackingNumber - Leopards CN (e.g. "KI7516503758")
 * @param {string} apiKey - Leopards API key
 * @param {string} apiPassword - Leopards API password
 * @returns {Promise<Object>} { dist: { ... } } normalized payload
 * @throws {Error} 'NOT_FOUND' if packet doesn't exist; 'Leopards API ...' on transport failures
 */
export async function trackOrder(trackingNumber, apiKey, apiPassword) {
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 5000);

  try {
    const response = await fetch(
      `${LEOPARDS_BASE}/trackBookedPacket/format/json/`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          api_key: apiKey,
          api_password: apiPassword,
          track_numbers: trackingNumber
        }),
        signal: controller.signal
      }
    );

    clearTimeout(timeoutId);

    if (!response.ok) {
      throw new Error(`Leopards API returned status ${response.status}`);
    }

    const body = await response.json();

    // status:0 means error (often "no packet found"). Treat as not-found.
    if (!body || body.status !== 1 || !Array.isArray(body.packet_list) || body.packet_list.length === 0) {
      const err = new Error('NOT_FOUND');
      err.code = 'NOT_FOUND';
      throw err;
    }

    return { dist: normalizePacket(body.packet_list[0]) };
  } catch (error) {
    clearTimeout(timeoutId);

    if (error.name === 'AbortError') {
      throw new Error('Leopards API timeout');
    }

    throw error;
  }
}

/**
 * Map a Leopards packet object to the PostEx-style `dist` shape.
 * The frontend already accepts message-string statuses (length > 4),
 * so the raw Leopards status text passes through unchanged.
 */
function normalizePacket(p) {
  const history = Array.isArray(p['Tracking Detail'])
    ? p['Tracking Detail'].map((t) => ({
        transactionStatusMessage: t.Status || t.Staus || '',
        // Combine date + optional time into one ISO-ish string the formatter understands
        dateTime: combineDateTime(t['Activity Date'], t['Activity Time']),
        // Carry through the receiver name / reason in case future UI wants it
        receiverName: t['Reciever Name'] || '',
        reason: t.Reason || ''
      }))
    : [];

  return {
    carrier: 'leopards',
    trackingNumber: p.track_number || '',
    transactionStatus: p.booked_packet_status || '',
    transactionStatusHistory: history,
    orderDetail: p.booked_packet_order_id || p.special_instructions || '-',
    invoicePayment: Number(p.booked_packet_collect_amount) || 0,
    originCity: p.origin_city_name || '',
    destinationCity: p.destination_city_name || '',
    statusRemarks: p.status_remarks || ''
  };
}

function combineDateTime(date, time) {
  if (!date) return null;
  if (!time) return date;
  return `${date} ${time}`;
}
