'use strict';

const fs = require('node:fs');
const path = require('node:path');

function appendRun(results, historyPath) {
  fs.mkdirSync(path.dirname(historyPath), { recursive: true });
  const run = {
    timestamp: new Date().toISOString(),
    results: results.map(({ name, status, responseTimeMs, ok }) =>
      ({ name, status, responseTimeMs, ok })),
  };
  fs.appendFileSync(historyPath, `${JSON.stringify(run)}\n`, 'utf8');
}

function buildReport(historyPath, runsPerEndpoint = 10) {
  let contents;
  try {
    contents = fs.readFileSync(historyPath, 'utf8');
  } catch (error) {
    if (error.code === 'ENOENT') return [];
    throw error;
  }

  const entries = new Map();
  for (const line of contents.split('\n')) {
    if (!line.trim()) continue;
    const run = JSON.parse(line);
    for (const result of run.results) {
      if (!entries.has(result.name)) entries.set(result.name, []);
      const recent = entries.get(result.name);
      recent.push(result);
      if (recent.length > runsPerEndpoint) recent.shift();
    }
  }

  return Array.from(entries, ([name, results]) => {
    const runs = results.length;
    const successful = results.filter(result => result.ok).length;
    const totalTime = results.reduce((sum, result) => sum + result.responseTimeMs, 0);
    return {
      name,
      runs,
      uptimePct: runs ? successful * 100 / runs : 0,
      avgResponseTimeMs: runs ? totalTime / runs : 0,
    };
  });
}

module.exports = { appendRun, buildReport };
