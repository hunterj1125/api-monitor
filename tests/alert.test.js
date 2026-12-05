const assert = require('node:assert/strict');
const test = require('node:test');
const { sendAlert } = require('../src/alert.js');
const { createMockServer } = require('./helpers');

test('sendAlert silently returns false when no webhook is configured', async () => {
  const previous = process.env.ALERT_WEBHOOK_URL;
  delete process.env.ALERT_WEBHOOK_URL;
  try {
    assert.equal(await sendAlert([{ name: 'local-api' }]), false);
  } finally {
    if (previous === undefined) delete process.env.ALERT_WEBHOOK_URL;
    else process.env.ALERT_WEBHOOK_URL = previous;
  }
});

test('sendAlert POSTs a JSON failure summary and returns true for 2xx', async t => {
  const mock = await createMockServer();
  t.after(() => mock.close());
  const previous = process.env.ALERT_WEBHOOK_URL;
  process.env.ALERT_WEBHOOK_URL = `${mock.baseUrl}/webhook-ok`;
  try {
    const failures = [{ name: 'local-api', status: 500, responseTimeMs: 4 }];
    assert.equal(await sendAlert(failures), true);
    const payload = JSON.parse(mock.requests.webhookBody);
    assert.equal(typeof payload.timestamp, 'string');
    assert.ok(Number.isFinite(Date.parse(payload.timestamp)));
    assert.deepEqual(payload.failures, failures);
  } finally {
    if (previous === undefined) delete process.env.ALERT_WEBHOOK_URL;
    else process.env.ALERT_WEBHOOK_URL = previous;
  }
});

test('sendAlert returns false and does not throw when the webhook rejects the alert', async t => {
  const mock = await createMockServer();
  t.after(() => mock.close());
  const previous = process.env.ALERT_WEBHOOK_URL;
  process.env.ALERT_WEBHOOK_URL = `${mock.baseUrl}/webhook-fail`;
  try {
    assert.equal(await sendAlert([{ name: 'local-api' }]), false);
  } finally {
    if (previous === undefined) delete process.env.ALERT_WEBHOOK_URL;
    else process.env.ALERT_WEBHOOK_URL = previous;
  }
});
