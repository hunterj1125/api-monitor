const assert = require('node:assert/strict');
const test = require('node:test');
const { checkEndpoint } = require('../src/check.js');
const { createMockServer, endpoint } = require('./helpers');

test('checkEndpoint returns the documented result shape for a healthy endpoint', async t => {
  const mock = await createMockServer();
  t.after(() => mock.close());

  const result = await checkEndpoint(endpoint('healthy', `${mock.baseUrl}/healthy`));
  assert.deepEqual(Object.keys(result).sort(), [
    'error', 'name', 'ok', 'responseTimeMs', 'status', 'url',
  ]);
  assert.equal(result.name, 'healthy');
  assert.equal(result.url, `${mock.baseUrl}/healthy`);
  assert.equal(result.status, 200);
  assert.equal(result.ok, true);
  assert.equal(result.error == null, true);
  assert.equal(typeof result.responseTimeMs, 'number');
  assert.ok(result.responseTimeMs >= 0);
});

test('checkEndpoint reports unexpected HTTP status as a failure without throwing', async t => {
  const mock = await createMockServer();
  t.after(() => mock.close());

  const result = await checkEndpoint(endpoint('server-error', `${mock.baseUrl}/server-error`));
  assert.equal(result.name, 'server-error');
  assert.equal(result.status, 500);
  assert.equal(result.ok, false);
  assert.ok(result.error);
  assert.equal(typeof result.responseTimeMs, 'number');
  assert.ok(result.responseTimeMs >= 0);
});

test('checkEndpoint turns a timeout into a failure result', async t => {
  const mock = await createMockServer();
  t.after(() => mock.close());

  const result = await checkEndpoint(endpoint('slow', `${mock.baseUrl}/slow`, 200, 30));
  assert.equal(result.name, 'slow');
  assert.equal(result.ok, false);
  assert.ok(result.error);
  assert.equal(typeof result.responseTimeMs, 'number');
  assert.ok(result.responseTimeMs >= 0);
});

test('checkEndpoint never throws for an invalid endpoint URL', async () => {
  const result = await checkEndpoint(endpoint('invalid', 'not a URL'));
  assert.equal(result.name, 'invalid');
  assert.equal(result.url, 'not a URL');
  assert.equal(result.ok, false);
  assert.ok(result.error);
});
