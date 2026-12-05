'use strict';

const fs = require('node:fs');
const path = require('node:path');
const check = require('./check.js');
const history = require('./history.js');
const alert = require('./alert.js');

const projectRoot = path.resolve(__dirname, '..');

function loadConfig(configPath) {
  const endpoints = JSON.parse(fs.readFileSync(configPath, 'utf8'));
  if (!Array.isArray(endpoints) || !endpoints.every(endpoint =>
    endpoint && typeof endpoint.name === 'string' &&
    typeof endpoint.url === 'string' &&
    typeof endpoint.expectedStatus === 'number' &&
    Number.isFinite(endpoint.expectedStatus) &&
    typeof endpoint.timeoutMs === 'number' &&
    Number.isFinite(endpoint.timeoutMs) && endpoint.timeoutMs > 0
  )) {
    throw new Error('Invalid endpoint configuration');
  }
  return endpoints;
}

function printTable(headers, rows) {
  const values = [headers, ...rows].map(row => row.map(String));
  const widths = headers.map((_, index) =>
    Math.max(...values.map(row => row[index].length)));
  for (const row of values) {
    console.log(row.map((value, index) => value.padEnd(widths[index])).join('  ').trimEnd());
  }
}

async function run(options = {}) {
  const configPath = options.configPath ?? process.env.CONFIG_PATH ?? path.join(projectRoot, 'config.json');
  const historyPath = options.historyPath ?? process.env.HISTORY_PATH ?? path.join(projectRoot, 'data', 'history.jsonl');

  if (options.report) {
    try {
      const report = await history.buildReport(historyPath);
      printTable(['Name', 'Runs', 'Uptime %', 'Average response time (ms)'],
        report.map(entry => [entry.name, entry.runs, entry.uptimePct, entry.avgResponseTimeMs.toFixed(1)]));
      return 0;
    } catch {
      console.error(`Unable to read history: ${historyPath}`);
      return 2;
    }
  }

  let endpoints;
  try {
    endpoints = loadConfig(configPath);
  } catch {
    console.log(`Unable to load config: ${configPath}`);
    return 2;
  }

  const results = await Promise.all(endpoints.map(endpoint => check.checkEndpoint(endpoint)));
  printTable(['Name', 'Status code', 'Response time (ms)', 'Result'],
    results.map(result => [
      result.name, result.status ?? 'ERROR', result.responseTimeMs.toFixed(2),
      result.ok ? 'OK' : 'FAIL',
    ]));

  try {
    await history.appendRun(results, historyPath);
  } catch {
    console.error(`Unable to write history: ${historyPath}`);
    return 2;
  }

  const failures = results.filter(result => !result.ok);
  if (failures.length) await alert.sendAlert(failures);
  return failures.length ? 1 : 0;
}

module.exports = { run };
