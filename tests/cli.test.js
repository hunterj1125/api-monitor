const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { createMockServer } = require('./helpers');

const cliPath = path.resolve(__dirname, '../bin/api-monitor.js');

async function tempDir(t) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'api-monitor-cli-'));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  return dir;
}

function runCli(args, env) {
  const childEnv = { ...process.env, ...env };
  // A failure run must never inherit a developer's real webhook configuration.
  delete childEnv.ALERT_WEBHOOK_URL;
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [cliPath, ...args], { env: childEnv });
    let stdout = '';
    let stderr = '';
    const timeout = setTimeout(() => {
      child.kill('SIGKILL');
    }, 5000);
    child.stdout.setEncoding('utf8');
    child.stderr.setEncoding('utf8');
    child.stdout.on('data', chunk => { stdout += chunk; });
    child.stderr.on('data', chunk => { stderr += chunk; });
    child.once('error', error => {
      clearTimeout(timeout);
      reject(error);
    });
    child.once('close', (status, signal) => {
      clearTimeout(timeout);
      resolve({ status, signal, stdout, stderr });
    });
  });
}

test('CLI checks local endpoints, prints the result table, and exits 1 on failures', async t => {
  const mock = await createMockServer();
  t.after(() => mock.close());
  const dir = await tempDir(t);
  const configPath = path.join(dir, 'config.json');
  const historyPath = path.join(dir, 'history.jsonl');
  await fs.writeFile(configPath, JSON.stringify([
    { name: 'healthy', url: `${mock.baseUrl}/healthy`, expectedStatus: 200, timeoutMs: 1000 },
    { name: 'server-error', url: `${mock.baseUrl}/server-error`, expectedStatus: 200, timeoutMs: 1000 },
    { name: 'slow', url: `${mock.baseUrl}/slow`, expectedStatus: 200, timeoutMs: 30 },
  ]));

  const result = await runCli([], { CONFIG_PATH: configPath, HISTORY_PATH: historyPath });
  assert.equal(result.status, 1, result.stderr);
  assert.match(result.stdout, /healthy/);
  assert.match(result.stdout, /server-error/);
  assert.match(result.stdout, /slow/);
  assert.match(result.stdout, /OK/);
  assert.match(result.stdout, /FAIL/);
  assert.doesNotMatch(result.stdout + result.stderr, /private-response-body|body-must-not-be-recorded/);
  const run = JSON.parse((await fs.readFile(historyPath, 'utf8')).trim());
  assert.equal(run.results.length, 3);
  assert.equal(run.results.find(item => item.name === 'healthy').ok, true);
  assert.equal(run.results.find(item => item.name === 'server-error').status, 500);
  assert.equal(run.results.find(item => item.name === 'slow').ok, false);
});

test('CLI exits 0 when all configured endpoints pass', async t => {
  const mock = await createMockServer();
  t.after(() => mock.close());
  const dir = await tempDir(t);
  const configPath = path.join(dir, 'config.json');
  await fs.writeFile(configPath, JSON.stringify([
    { name: 'healthy', url: `${mock.baseUrl}/healthy`, expectedStatus: 200, timeoutMs: 1000 },
  ]));

  const result = await runCli([], { CONFIG_PATH: configPath, HISTORY_PATH: path.join(dir, 'history.jsonl') });
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /healthy/);
  assert.match(result.stdout, /OK/);
});

test('CLI reports configuration load errors with the path and exit code 2', async t => {
  const dir = await tempDir(t);
  const configPath = path.join(dir, 'missing-config.json');
  const result = await runCli([], { CONFIG_PATH: configPath });
  assert.equal(result.status, 2, result.stderr);
  assert.match(result.stdout + result.stderr, new RegExp(configPath.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
});

test('CLI report mode prints history metrics without checking endpoints', async t => {
  const dir = await tempDir(t);
  const historyPath = path.join(dir, 'history.jsonl');
  await fs.writeFile(historyPath, JSON.stringify({
    timestamp: new Date().toISOString(),
    results: [
      { name: 'local-api', ok: true, responseTimeMs: 20 },
      { name: 'local-api', ok: false, responseTimeMs: 40 },
    ],
  }) + '\n');
  const configPath = path.join(dir, 'config-does-not-exist.json');

  const result = await runCli(['--report'], { CONFIG_PATH: configPath, HISTORY_PATH: historyPath });
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /local-api/);
  assert.match(result.stdout, /50/);
  assert.match(result.stdout, /30/);
});

test('CLI report mode rounds a non-integer average response time to one decimal place', async t => {
  const dir = await tempDir(t);
  const historyPath = path.join(dir, 'history.jsonl');
  const runs = [10, 11, 11].map(responseTimeMs => JSON.stringify({
    timestamp: new Date().toISOString(),
    results: [{ name: 'local-api', ok: true, responseTimeMs }],
  }));
  await fs.writeFile(historyPath, `${runs.join('\n')}\n`);

  const result = await runCli(['--report'], {
    CONFIG_PATH: path.join(dir, 'config-does-not-exist.json'),
    HISTORY_PATH: historyPath,
  });
  assert.equal(result.status, 0, result.stderr);
  const reportLine = result.stdout.split('\n').find(line => line.startsWith('local-api'));
  assert.ok(reportLine, result.stdout);
  assert.equal(reportLine.trim().split(/\s+/).at(-1), '10.7');
});
