'use strict';

async function checkEndpoint(endpoint) {
  const started = performance.now();
  let name;
  let url;
  let timer;
  let timedOut = false;

  try {
    ({ name, url } = endpoint);
    const controller = new AbortController();
    timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
    }, endpoint.timeoutMs);

    const response = await fetch(url, { signal: controller.signal });
    const responseTimeMs = performance.now() - started;
    const ok = response.status === endpoint.expectedStatus;
    if (response.body) {
      response.body.cancel().catch(() => {});
    }
    return {
      name, url, status: response.status, responseTimeMs, ok,
      error: ok ? null : 'unexpected status',
    };
  } catch {
    return {
      name, url, status: null, responseTimeMs: performance.now() - started,
      ok: false, error: timedOut ? 'timeout' : 'network error',
    };
  } finally {
    clearTimeout(timer);
  }
}

module.exports = { checkEndpoint };
