const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { appendRun, buildReport } = require('../src/history.js');

test('appendRun appends exactly one JSON line for each run', async t => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'api-monitor-history-'));
  const historyPath = path.join(dir, 'history.jsonl');
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  const results = [{
    name: 'local-api', url: 'http://127.0.0.1/healthy', status: 200,
    responseTimeMs: 12, ok: true, error: null,
  }];

  await appendRun(results, historyPath);
  await appendRun(results, historyPath);
  const lines = (await fs.readFile(historyPath, 'utf8')).trimEnd().split('\n');
  assert.equal(lines.length, 2);
  for (const line of lines) {
    const run = JSON.parse(line);
    assert.equal(typeof run.timestamp, 'string');
    assert.ok(Number.isFinite(Date.parse(run.timestamp)));
    assert.deepEqual(run.results, results.map(({ name, status, responseTimeMs, ok }) => ({
      name, status, responseTimeMs, ok,
    })));
  }
});

test('appendRun never persists a credential-bearing endpoint URL', async t => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'api-monitor-history-url-'));
  const historyPath = path.join(dir, 'history.jsonl');
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  const credentialUrl = 'https://throwaway-user:throwaway-password@api.invalid/v1?token=throwaway-token';

  await appendRun([{
    name: 'credentialed-api',
    url: credentialUrl,
    status: 200,
    responseTimeMs: 8,
    ok: true,
    error: null,
  }], historyPath);

  const persisted = await fs.readFile(historyPath, 'utf8');
  assert.equal(persisted.includes(credentialUrl), false);
  const [run] = persisted.trimEnd().split('\n').map(JSON.parse);
  assert.deepEqual(run.results, [{
    name: 'credentialed-api',
    status: 200,
    responseTimeMs: 8,
    ok: true,
  }]);
});

test('buildReport reports per-endpoint uptime and average for the latest 10 runs', async t => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'api-monitor-report-'));
  const historyPath = path.join(dir, 'history.jsonl');
  t.after(() => fs.rm(dir, { recursive: true, force: true }));

  for (let i = 1; i <= 12; i += 1) {
    await appendRun([{
      name: 'local-api',
      url: 'http://127.0.0.1/healthy',
      status: i <= 2 ? 500 : 200,
      responseTimeMs: i,
      ok: i > 2,
      error: i <= 2 ? 'unexpected status' : null,
    }], historyPath);
  }

  const report = await buildReport(historyPath);
  assert.ok(Array.isArray(report));
  assert.equal(report.length, 1);
  assert.deepEqual(report[0], {
    name: 'local-api',
    runs: 10,
    uptimePct: 100,
    avgResponseTimeMs: 7.5,
  });
});

test('buildReport respects a caller-supplied run limit', async t => {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'api-monitor-report-limit-'));
  const historyPath = path.join(dir, 'history.jsonl');
  t.after(() => fs.rm(dir, { recursive: true, force: true }));

  await appendRun([{ name: 'one', ok: true, responseTimeMs: 10 }], historyPath);
  await appendRun([{ name: 'one', ok: false, responseTimeMs: 30 }], historyPath);
  const [entry] = await buildReport(historyPath, 1);
  assert.equal(entry.name, 'one');
  assert.equal(entry.runs, 1);
  assert.equal(entry.uptimePct, 0);
  assert.equal(entry.avgResponseTimeMs, 30);
});
