/**
 * Track Order page JavaScript
 * Vanilla JS with form handling, API integration, and timeline rendering
 */

(function () {
  'use strict';

  document.addEventListener('DOMContentLoaded', function () {
    var form = document.getElementById('tracking-form');
    var trackingInput = document.getElementById('tracking-number');
    var resultDiv = document.getElementById('tracking-result');
    var feedbackDiv = document.getElementById('input-feedback');
    var submitButton = form.querySelector('button[type="submit"]');
    var honeypotInput = document.getElementById('email');

    // Rate limiting: max 5 submissions per 60 seconds
    var submitTimestamps = [];
    var RATE_LIMIT = 5;
    var RATE_WINDOW = 60000;

    // Retry state
    var lastTrackingNumber = null;
    var isRetrying = false;

    // Polling state
    var pollingIntervalId = null;
    var lastUpdateTime = null;
    var lastUpdateTimerId = null;
    var activeTrackingNumber = null;
    var activeStatusCode = null;

    // In-transit PostEx status codes (all non-final states)
    var IN_TRANSIT_CODES = ['0001', '0004', '0008', '0010', '0011', '0012'];
    // PostEx final-state codes (do not poll)
    var FINAL_CODES = ['0002', '0003', '0005', '0006', '0007', '0009', '0013'];

    /**
     * Decide whether to keep polling. Handles both PostEx codes (e.g. "0001")
     * and Leopards status strings (e.g. "Delivered", "Out for Delivery").
     */
    function isInTransit(status) {
      if (!status) return false;
      var s = String(status);
      if (IN_TRANSIT_CODES.indexOf(s) !== -1) return true;
      if (FINAL_CODES.indexOf(s) !== -1) return false;
      // Treat as Leopards-style status string — final states have these keywords
      var lower = s.toLowerCase();
      if (lower === 'delivered') return false;
      if (lower.indexOf('return') !== -1) return false;
      if (lower.indexOf('cancel') !== -1) return false;
      if (lower.indexOf('refuse') !== -1) return false;
      if (lower.indexOf('undeliver') !== -1) return false;
      if (lower.indexOf('not delivered') !== -1) return false;
      // Anything else (Booked, Shipped, Arrived, Out for Delivery, In Transit, Pending) → poll
      return true;
    }

    /**
     * Create timeout signal with feature detection fallback
     */
    function createTimeoutSignal(ms) {
      if (typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function') {
        return AbortSignal.timeout(ms);
      }
      // Fallback for older browsers
      var controller = new AbortController();
      setTimeout(function () {
        controller.abort();
      }, ms);
      return controller.signal;
    }

    /**
     * Show skeleton loader
     */
    function showSkeletonLoader() {
      resultDiv.innerHTML =
        '<div class="skeleton-card">' +
          '<div class="skeleton-badge"></div>' +
          '<div class="skeleton-text short"></div>' +
          '<div style="margin-top: 1.25rem;">' +
            '<div class="detail-row">' +
              '<div class="skeleton-text medium"></div>' +
              '<div class="skeleton-text short"></div>' +
            '</div>' +
            '<div class="detail-row">' +
              '<div class="skeleton-text medium"></div>' +
              '<div class="skeleton-text short"></div>' +
            '</div>' +
          '</div>' +
          '<div style="margin-top: 1.5rem;">' +
            '<div class="skeleton-timeline-item">' +
              '<div class="skeleton-marker"></div>' +
              '<div class="skeleton-timeline-content">' +
                '<div class="skeleton-text long"></div>' +
                '<div class="skeleton-text short"></div>' +
              '</div>' +
            '</div>' +
            '<div class="skeleton-timeline-item">' +
              '<div class="skeleton-marker"></div>' +
              '<div class="skeleton-timeline-content">' +
                '<div class="skeleton-text medium"></div>' +
                '<div class="skeleton-text short"></div>' +
              '</div>' +
            '</div>' +
          '</div>' +
        '</div>';
      resultDiv.classList.remove('hidden');
    }

    /**
     * Retry last tracking request
     */
    function retryLastRequest() {
      if (lastTrackingNumber) {
        isRetrying = true;
        submitTracking(lastTrackingNumber);
      }
    }

    /**
     * Submit tracking request (extracted for retry capability)
     */
    async function submitTracking(trackingNumber) {
      clearFeedback();

      // Validation
      if (!/^[A-Za-z0-9]{8,20}$/.test(trackingNumber)) {
        showError('Please enter a valid tracking number (8-20 letters or digits)', 'invalid-id');
        isRetrying = false;
        return;
      }

      // Show loading state
      if (!isRetrying) {
        // Initial submit - show skeleton
        showSkeletonLoader();
      } else {
        // Retry - disable retry button and show retrying state
        var retryBtn = document.getElementById('retry-btn');
        if (retryBtn) {
          retryBtn.disabled = true;
          retryBtn.textContent = 'Retrying...';
        }
      }

      try {
        var response = await fetch(
          '/apps/track-order?trackingNumber=' + encodeURIComponent(trackingNumber),
          {
            method: 'GET',
            headers: { Accept: 'application/json' },
            signal: createTimeoutSignal(30000)
          }
        );

        if (!response.ok) {
          if (response.status === 404) {
            showError('Tracking number not found. Please check and try again.', 'not-found');
            return;
          }
          if (response.status === 429) {
            showError('Too many requests, please wait a moment before trying again.', 'rate-limit');
            return;
          }
          if (response.status >= 500) {
            showError('Our tracking system is temporarily unavailable.', 'api-error');
            return;
          }
          showError('Something went wrong (Error ' + response.status + ')', 'network');
          return;
        }

        var data = await response.json();
        renderTrackingResult(data);
      } catch (error) {
        console.error('Tracking error:', error);

        // Differentiate error types
        if (error.name === 'TimeoutError' || error.name === 'AbortError') {
          showError('This is taking longer than usual. Your connection may be slow.', 'timeout');
        } else if (error.message && error.message.toLowerCase().indexOf('network') !== -1) {
          showError('Unable to connect. Please check your internet connection.', 'network');
        } else {
          showError('Unable to connect. Please check your internet connection.', 'network');
        }
      } finally {
        isRetrying = false;
      }
    }

    /**
     * Start polling for in-transit orders
     */
    function startPolling(trackingNumber, statusCode) {
      activeTrackingNumber = trackingNumber;
      activeStatusCode = statusCode;
      stopPolling();

      // Only poll in-transit orders
      if (!isInTransit(statusCode)) {
        return;
      }

      // Start polling if tab is visible
      if (!document.hidden) {
        pollingIntervalId = setInterval(function () {
          refreshTrackingData(trackingNumber);
        }, 60000);
      }

      showLastUpdateTime();
      lastUpdateTimerId = setInterval(updateLastUpdateText, 15000);
    }

    /**
     * Stop polling
     */
    function stopPolling() {
      if (pollingIntervalId) {
        clearInterval(pollingIntervalId);
        pollingIntervalId = null;
      }
      if (lastUpdateTimerId) {
        clearInterval(lastUpdateTimerId);
        lastUpdateTimerId = null;
      }
    }

    /**
     * Page Visibility API listener
     */
    document.addEventListener('visibilitychange', function () {
      if (document.hidden) {
        stopPolling();
      } else if (activeTrackingNumber && activeStatusCode) {
        startPolling(activeTrackingNumber, activeStatusCode);
        refreshTrackingData(activeTrackingNumber);
      }
    });

    /**
     * Refresh tracking data in background
     */
    async function refreshTrackingData(trackingNumber) {
      try {
        var response = await fetch(
          '/apps/track-order?trackingNumber=' + encodeURIComponent(trackingNumber),
          {
            method: 'GET',
            headers: { Accept: 'application/json' },
            signal: createTimeoutSignal(15000)
          }
        );

        if (response.ok) {
          var data = await response.json();
          renderTrackingResult(data);
          lastUpdateTime = Date.now();
          updateLastUpdateText();
          hideRefreshWarning();

          // Check if status changed to final state
          var statusCode = String(data.dist.transactionStatus || '');
          if (!isInTransit(statusCode)) {
            stopPolling();
            activeTrackingNumber = null;
            activeStatusCode = null;
          }
        } else {
          showRefreshWarning('Unable to refresh status. Will try again in 60 seconds.');
        }
      } catch (error) {
        console.error('Refresh error:', error);
        showRefreshWarning('Unable to refresh status. Will try again in 60 seconds.');
      }
    }

    /**
     * Show refresh warning banner
     */
    function showRefreshWarning(message) {
      var trackingCard = resultDiv.querySelector('.tracking-card');
      if (!trackingCard) return;

      var warningBanner = document.getElementById('refresh-warning');
      if (!warningBanner) {
        warningBanner = document.createElement('div');
        warningBanner.id = 'refresh-warning';
        warningBanner.className = 'refresh-warning-banner';
        trackingCard.insertBefore(warningBanner, trackingCard.firstChild);
      }

      warningBanner.textContent = message;
      warningBanner.classList.remove('hidden');
    }

    /**
     * Hide refresh warning banner
     */
    function hideRefreshWarning() {
      var warningBanner = document.getElementById('refresh-warning');
      if (warningBanner) {
        warningBanner.classList.add('hidden');
      }
    }

    /**
     * Show last update time
     */
    function showLastUpdateTime() {
      lastUpdateTime = Date.now();
      updateLastUpdateText();
    }

    /**
     * Update last update text
     */
    function updateLastUpdateText() {
      if (!lastUpdateTime) return;

      var trackingCard = resultDiv.querySelector('.tracking-card');
      if (!trackingCard) return;

      var lastUpdateDiv = document.getElementById('last-update-time');
      if (!lastUpdateDiv) {
        lastUpdateDiv = document.createElement('div');
        lastUpdateDiv.id = 'last-update-time';
        lastUpdateDiv.className = 'last-update-time';

        var warningBanner = document.getElementById('refresh-warning');
        if (warningBanner) {
          warningBanner.parentNode.insertBefore(lastUpdateDiv, warningBanner.nextSibling);
        } else {
          trackingCard.insertBefore(lastUpdateDiv, trackingCard.firstChild);
        }
      }

      var secondsSince = Math.floor((Date.now() - lastUpdateTime) / 1000);
      var timeText;
      if (secondsSince < 60) {
        timeText = secondsSince + ' second' + (secondsSince === 1 ? '' : 's') + ' ago';
      } else {
        var minutes = Math.floor(secondsSince / 60);
        timeText = minutes + ' minute' + (minutes === 1 ? '' : 's') + ' ago';
      }

      lastUpdateDiv.textContent = 'Last updated: ' + timeText;
    }

    // Form submission handler
    form.addEventListener('submit', async function (e) {
      e.preventDefault();
      stopPolling();
      activeTrackingNumber = null;
      activeStatusCode = null;
      clearFeedback();

      // Honeypot check — bots fill hidden fields
      if (honeypotInput && honeypotInput.value) {
        showError('Tracking number not found. Please check and try again.', 'not-found');
        return;
      }

      // Rate limiting check
      var now = Date.now();
      submitTimestamps = submitTimestamps.filter(function (t) { return now - t < RATE_WINDOW; });
      if (submitTimestamps.length >= RATE_LIMIT) {
        showError('Too many requests, please wait a moment before trying again.', 'rate-limit');
        return;
      }
      submitTimestamps.push(now);

      var trackingNumber = trackingInput.value.trim();
      lastTrackingNumber = trackingNumber;
      isRetrying = false;

      submitTracking(trackingNumber);
    });

    // Input validation feedback
    trackingInput.addEventListener('input', function (e) {
      var value = e.target.value.trim();
      if (value === '') {
        clearFeedback();
        return;
      }
      if (!/^[A-Za-z0-9]{8,20}$/.test(value)) {
        showFeedback('Please enter 8-20 letters or digits only', 'warning');
      } else {
        clearFeedback();
      }
    });

    /**
     * Render tracking result from PostEx API response
     */
    function renderTrackingResult(data) {
      var dist = data && data.dist;
      if (!dist) {
        showError('Tracking number not found. Please check and try again.', 'not-found');
        return;
      }

      // Format COD amount
      var codAmount;
      try {
        codAmount = new Intl.NumberFormat('en-PK', {
          style: 'currency',
          currency: 'PKR',
          minimumFractionDigits: 0,
        }).format(dist.invoicePayment || 0);
      } catch (e) {
        codAmount = 'Rs ' + (dist.invoicePayment || 0);
      }

      // Resolve current status - PostEx may return code or message string
      var statusInfo = resolveStatus(dist);
      var timelineHTML = buildTimeline(dist.transactionStatusHistory, dist.transactionStatus);

      var carrierLabel = dist.carrier === 'leopards' ? 'Leopards Courier' : 'PostEx';

      resultDiv.innerHTML =
        '<div class="tracking-card" data-status-code="' + escapeHtml(String(dist.transactionStatus || '')) + '" data-carrier="' + escapeHtml(String(dist.carrier || 'postex')) + '">' +
          '<div class="tracking-header">' +
            '<div class="status-badge ' + statusInfo.cssClass + '">' +
              escapeHtml(statusInfo.label) +
            '</div>' +
            '<p class="tracking-number">Tracking #: ' + escapeHtml(String(dist.trackingNumber || '')) + '</p>' +
            '<p class="tracking-carrier">Tracked via ' + escapeHtml(carrierLabel) + '</p>' +
          '</div>' +
          '<div class="tracking-details">' +
            '<div class="detail-row">' +
              '<span class="detail-label">Items</span>' +
              '<span class="detail-value">' + escapeHtml(String(dist.orderDetail || '-')) + '</span>' +
            '</div>' +
            '<div class="detail-row cod-amount">' +
              '<span class="detail-label">COD Amount</span>' +
              '<span class="detail-value">' + escapeHtml(codAmount) + '</span>' +
            '</div>' +
          '</div>' +
          '<div class="tracking-timeline">' +
            '<h3>Order Timeline</h3>' +
            timelineHTML +
          '</div>' +
        '</div>';

      resultDiv.classList.remove('hidden');
      startPolling(String(dist.trackingNumber || ''), String(dist.transactionStatus || ''));
    }

    /**
     * Resolve status label and CSS class from PostEx dist object.
     * PostEx transactionStatus may be a code ("0005") or a message string ("Delivered").
     */
    function resolveStatus(dist) {
      var code = dist.transactionStatus || '';
      var history = dist.transactionStatusHistory;

      // Try code-based lookup first
      var codeMap = {
        '0001': 'At Warehouse',
        '0002': 'Returned',
        '0003': 'Refused',
        '0004': 'Package on Route',
        '0005': 'Delivered',
        '0006': 'Cancelled',
        '0007': 'Not Delivered',
        '0008': 'Delayed',
        '0009': 'Undelivered',
        '0010': 'Out For Delivery',
        '0011': 'Pending',
        '0012': 'Dispatched',
        '0013': 'Delivery Attempted',
      };

      if (codeMap[code]) {
        return { label: codeMap[code], cssClass: getStatusClassFromCode(code) };
      }

      // If transactionStatus is a message string, use it directly
      if (code && code.length > 4) {
        return { label: code, cssClass: getStatusClassFromMessage(code) };
      }

      // Fallback: use last history item's message
      if (history && history.length > 0) {
        var last = history[history.length - 1];
        var msg = last.transactionStatusMessage || last.status || 'In Progress';
        return { label: msg, cssClass: getStatusClassFromMessage(msg) };
      }

      return { label: 'In Progress', cssClass: 'status-in-transit' };
    }

    /**
     * Get CSS class from PostEx status code
     */
    function getStatusClassFromCode(code) {
      if (code === '0005') return 'status-delivered';
      if (['0002', '0003', '0006', '0007', '0009'].indexOf(code) !== -1) return 'status-returned';
      return 'status-in-transit';
    }

    /**
     * Get CSS class by matching keywords in status message text
     */
    function getStatusClassFromMessage(msg) {
      var lower = (msg || '').toLowerCase();
      if (lower.indexOf('deliver') !== -1 && lower.indexOf('not') === -1 && lower.indexOf('un') !== -1 === false) {
        // "Delivered", "Out For Delivery", "Enroute for Delivery" etc.
        if (lower === 'delivered') return 'status-delivered';
        return 'status-in-transit';
      }
      if (lower.indexOf('return') !== -1 || lower.indexOf('refuse') !== -1 ||
          lower.indexOf('cancel') !== -1 || lower.indexOf('not delivered') !== -1 ||
          lower.indexOf('undeliver') !== -1) {
        return 'status-returned';
      }
      return 'status-in-transit';
    }

    /**
     * Build timeline HTML from status history
     */
    function buildTimeline(history, currentStatus) {
      if (!history || history.length === 0) {
        return '<p class="timeline-empty">No tracking history available</p>';
      }

      // The last item in history is the most recent / current status
      var lastIndex = history.length - 1;

      var timelineItems = history
        .map(function (item, index) {
          var isCurrent = (index === lastIndex);

          // Also try code-based matching
          if (!isCurrent && currentStatus && item.transactionStatusMessageCode) {
            isCurrent = (item.transactionStatusMessageCode === currentStatus);
          }

          // Try multiple timestamp field names from PostEx
          var rawTimestamp = item.dateTime || item.statusDateTime || item.timestamp ||
                            item.date || item.createdAt || item.created_at ||
                            item.updatedAt || item.updated_at || null;
          var timestamp = formatTimestamp(rawTimestamp);
          var currentClass = isCurrent ? ' current' : '';
          var statusMsg = item.transactionStatusMessage || item.status || item.message || 'Status Update';

          return (
            '<li class="timeline-item' + currentClass + '">' +
              '<div class="timeline-marker"></div>' +
              '<div class="timeline-content">' +
                '<p class="timeline-status">' + escapeHtml(statusMsg) + '</p>' +
                (timestamp
                  ? '<time class="timeline-time">' + escapeHtml(timestamp) + '</time>'
                  : '') +
              '</div>' +
            '</li>'
          );
        })
        .join('');

      return '<ul class="timeline">' + timelineItems + '</ul>';
    }

    /**
     * Format timestamp to readable format like "16 Feb 2026, 3:45 PM"
     */
    function formatTimestamp(timestamp) {
      if (!timestamp) return null;

      try {
        var date;

        // Handle Unix timestamp in seconds or milliseconds
        if (typeof timestamp === 'number') {
          date = new Date(timestamp < 1e12 ? timestamp * 1000 : timestamp);
        } else {
          date = new Date(timestamp);
        }

        // Check for invalid date
        if (isNaN(date.getTime())) return null;

        return new Intl.DateTimeFormat('en-PK', {
          day: 'numeric',
          month: 'short',
          year: 'numeric',
          hour: 'numeric',
          minute: '2-digit',
          hour12: true,
        }).format(date);
      } catch (error) {
        return null;
      }
    }

    /**
     * Set loading state
     */
    function setLoading(isLoading) {
      submitButton.disabled = isLoading;
      submitButton.textContent = isLoading ? 'Tracking...' : 'Track Order';

      if (isLoading) {
        resultDiv.innerHTML = '<div class="loading-spinner"></div>';
        resultDiv.classList.remove('hidden');
      }
    }

    /**
     * Show error message with differentiated types
     */
    function showError(message, errorType) {
      var helpText = '';
      var retryButton = '';
      var alertClass = 'alert-error';

      // Customize based on error type
      if (errorType === 'invalid-id') {
        helpText = '<p class="error-help">Your tracking number is in the SMS you received from our delivery partner, or in your order confirmation email.</p>';
      } else if (errorType === 'not-found') {
        helpText = '<p class="error-help">Double-check your tracking number and try again. It should be 8-20 letters or digits.</p>';
      } else if (errorType === 'timeout') {
        alertClass = 'alert-warning';
        helpText = '<p class="error-help">Check your internet connection and try again. If the problem continues, please try again in a few minutes.</p>';
        retryButton = '<button type="button" class="retry-button" id="retry-btn">Try again</button>';
      } else if (errorType === 'network') {
        helpText = '<p class="error-help">Please check your internet connection.</p>';
        retryButton = '<button type="button" class="retry-button" id="retry-btn">Try again</button>';
      } else if (errorType === 'api-error') {
        alertClass = 'alert-warning';
        helpText = '<p class="error-help">We\'re working to fix this. Please try again in a moment.</p>';
        retryButton = '<button type="button" class="retry-button" id="retry-btn">Try again</button>';
      } else if (errorType === 'rate-limit') {
        helpText = '<p class="error-help">Please wait a moment before trying again.</p>';
      }

      resultDiv.innerHTML =
        '<div class="alert ' + alertClass + '">' +
          '<p class="error-message">' + escapeHtml(message) + '</p>' +
          helpText +
          retryButton +
        '</div>';
      resultDiv.classList.remove('hidden');

      // Attach retry button click handler if it exists
      if (retryButton) {
        var retryBtn = document.getElementById('retry-btn');
        if (retryBtn) {
          retryBtn.addEventListener('click', retryLastRequest);
        }
      }
    }

    /**
     * Show input feedback message
     */
    function showFeedback(message, type) {
      feedbackDiv.innerHTML = '<span class="feedback-' + type + '">' + escapeHtml(message) + '</span>';
      feedbackDiv.classList.remove('hidden');
    }

    /**
     * Clear input feedback
     */
    function clearFeedback() {
      feedbackDiv.innerHTML = '';
      feedbackDiv.classList.add('hidden');
    }

    /**
     * Escape HTML to prevent XSS
     */
    function escapeHtml(text) {
      if (text == null) return '';
      var div = document.createElement('div');
      div.textContent = String(text);
      return div.innerHTML;
    }
  });
})();
