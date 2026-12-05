'use strict';

const TIMEOUT_MS = 5000;
const FAILURE_FIELDS = {
  name: value => typeof value === 'string',
  status: value => value === null || (typeof value === 'number' && Number.isFinite(value)),
  responseTimeMs: value => typeof value === 'number' && Number.isFinite(value),
  ok: value => typeof value === 'boolean',
  error: value => value === null || ['timeout', 'network error', 'unexpected status'].includes(value),
};

async function sendAlert(failures) {
  let timer;
  try {
    const webhook = process.env.ALERT_WEBHOOK_URL;
    if (!webhook) return false;

    const url = new URL(webhook);
    if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password) {
      return false;
    }
    if (!Array.isArray(failures)) return false;

    // Endpoint URLs may contain credentials; only send the non-URL result fields.
    const summary = failures.map(failure => {
      if (!failure || typeof failure !== 'object' || Array.isArray(failure)) {
        throw new TypeError('Invalid failure');
      }
      const result = {};
      for (const [field, valid] of Object.entries(FAILURE_FIELDS)) {
        if (Object.hasOwn(failure, field)) {
          const value = failure[field];
          if (!valid(value)) throw new TypeError('Invalid failure field');
          result[field] = value;
        }
      }
      return result;
    });
    const body = JSON.stringify({ timestamp: new Date().toISOString(), failures: summary });
    const controller = new AbortController();
    timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body,
      signal: controller.signal,
      redirect: 'error',
      credentials: 'omit',
    });
    if (response.body) {
      response.body.cancel().catch(() => {});
    }
    return response.status >= 200 && response.status < 300;
  } catch {
    return false;
  } finally {
    clearTimeout(timer);
  }
}

module.exports = { sendAlert };
