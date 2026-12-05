const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { run } = require('../src/runner.js');
const { createMockServer } = require('./helpers');

async function tempDir(t) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'api-monitor-runner-'));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  return dir;
}

async function invokeRun(options) {
  const originalWrite = process.stdout.write;
  const previousAlertUrl = process.env.ALERT_WEBHOOK_URL;
  delete process.env.ALERT_WEBHOOK_URL;
  let output = '';
  process.stdout.write = function (chunk, encoding, callback) {
    output += chunk;
    if (typeof encoding === 'function') encoding();
    else if (typeof callback === 'function') callback();
    return true;
  };
  try {
    const exitCode = await run(options);
    return { exitCode, output };
  } finally {
    process.stdout.write = originalWrite;
    if (previousAlertUrl !== undefined) process.env.ALERT_WEBHOOK_URL = previousAlertUrl;
  }
}

test('runner.run() uses CONFIG_PATH and HISTORY_PATH defaults and returns 0 on success', async t => {
  const mock = await createMockServer();
  t.after(() => mock.close());
  const dir = await tempDir(t);
  const configPath = path.join(dir, 'config.json');
  const historyPath = path.join(dir, 'history.jsonl');
  await fs.writeFile(configPath, JSON.stringify([
    { name: 'healthy', url: `${mock.baseUrl}/healthy`, expectedStatus: 200, timeoutMs: 1000 },
  ]));
  const previous = {
    config: process.env.CONFIG_PATH,
    history: process.env.HISTORY_PATH,
    alert: process.env.ALERT_WEBHOOK_URL,
  };
  process.env.CONFIG_PATH = configPath;
  process.env.HISTORY_PATH = historyPath;
  delete process.env.ALERT_WEBHOOK_URL;
  try {
    const result = await invokeRun();
    assert.equal(result.exitCode, 0);
    assert.match(result.output, /healthy/);
    assert.equal((await fs.readFile(historyPath, 'utf8')).trim().length > 0, true);
  } finally {
    if (previous.config === undefined) delete process.env.CONFIG_PATH;
    else process.env.CONFIG_PATH = previous.config;
    if (previous.history === undefined) delete process.env.HISTORY_PATH;
    else process.env.HISTORY_PATH = previous.history;
    if (previous.alert === undefined) delete process.env.ALERT_WEBHOOK_URL;
    else process.env.ALERT_WEBHOOK_URL = previous.alert;
  }
});

test('runner.run returns 1 for a failed check and prints the result table', async t => {
  const mock = await createMockServer();
  t.after(() => mock.close());
  const dir = await tempDir(t);
  const configPath = path.join(dir, 'config.json');
  await fs.writeFile(configPath, JSON.stringify([
    { name: 'server-error', url: `${mock.baseUrl}/server-error`, expectedStatus: 200, timeoutMs: 1000 },
  ]));
  const result = await invokeRun({
    configPath,
    historyPath: path.join(dir, 'history.jsonl'),
  });
  assert.equal(result.exitCode, 1);
  assert.match(result.output, /server-error/);
  assert.match(result.output, /FAIL/);
  assert.doesNotMatch(result.output, /private-response-body/);
});

test('runner.run returns 2 and reports the config path when configuration cannot be loaded', async t => {
  const dir = await tempDir(t);
  const configPath = path.join(dir, 'missing.json');
  const result = await invokeRun({
    configPath,
    historyPath: path.join(dir, 'history.jsonl'),
  });
  assert.equal(result.exitCode, 2);
  assert.match(result.output, new RegExp(configPath.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
});

test('runner.run report mode uses history and does not check configured endpoints', async t => {
  const mock = await createMockServer();
  t.after(() => mock.close());
  const dir = await tempDir(t);
  const historyPath = path.join(dir, 'history.jsonl');
  await fs.writeFile(historyPath, JSON.stringify({
    timestamp: new Date().toISOString(),
    results: [{ name: 'historic-api', ok: true, responseTimeMs: 25 }],
  }) + '\n');

  const result = await invokeRun({
    report: true,
    configPath: path.join(dir, 'missing-config.json'),
    historyPath,
  });
  assert.equal(result.exitCode, 0);
  assert.match(result.output, /historic-api/);
  assert.equal(mock.requests.length, 0);
});
