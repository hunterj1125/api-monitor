# CONTRACT — JavaScript API Monitoring Tool
The single source of truth for every agent on this project. If code and contract disagree, the contract wins until the Architect changes it here.

Change notes:
- (Architect adds a dated line here for every change, naming the agents affected.)
- 2026-12-05: Defined the runner entrypoint and report return shape for Builder and QA.
- 2026-12-05: Clarified asynchronous return types for Builder, Security, and QA.
- 2026-12-05: Recorded that alert logic lives in `src/security/alert.js`, with `src/alert.js` as the public adapter, per Security agent file ownership; affects Security and Builder.
- 2026-12-05: Excluded endpoint URLs from persisted history to prevent credential leakage; affects Builder and QA.

## Purpose
A Node.js command-line tool that checks whether API endpoints are up and behaving: it reads a list of endpoints from a config file, checks each one, prints a clear OK/FAIL table, keeps a run history, reports uptime over recent runs, and can POST an alert when something fails. Built as a portfolio demonstration of API testing and monitoring work.

## Modules and owners
- `src/check.js` — Builder. Single-endpoint check: fetch with timeout, measure response time, compare status.
- `src/runner.js` — Builder. Loads config, runs all checks, prints the results table, sets the exit code.
- `src/history.js` — Builder. Appends run results to the history file; builds the uptime report.
- `src/security/alert.js` — Security. Optional failure alerting to a webhook URL taken from the environment.
- `src/alert.js` — Builder. Public compatibility entry point that re-exports `src/security/alert.js`.
- `bin/api-monitor.js` — Builder. CLI entry point (argument parsing, wiring only).
- `tests/` — QA.
- `README.md`, `docs/` — Docs.

## CLI behaviour
- `node bin/api-monitor.js` — run all checks from the default config (`config.json` in the project root, path overridable by env `CONFIG_PATH`), print the table, exit 0 if every endpoint passes, exit 1 if any fail.
- `node bin/api-monitor.js --report` — print, per endpoint, the last 10 runs from history: uptime percentage and average response time. No new checks are run in report mode.
- Table columns: name, status code (or ERROR), response time in ms, result (OK / FAIL).

## Interfaces
- `check.checkEndpoint(endpoint) -> Promise<{ name, url, status, responseTimeMs, ok, error }>`
  `endpoint` is `{ name, url, expectedStatus, timeoutMs }`. Uses the built-in fetch with an abort timeout of `timeoutMs`. Never throws — failures return `ok: false` with `error` set (timeout, network error, or unexpected status).
- `history.appendRun(results, historyPath) -> void`
  Appends ONE JSON line per run: `{ timestamp, results: [...] }`. Persist each result using only `name`, `status`, `responseTimeMs`, and `ok`; do not persist endpoint URLs.
- `history.buildReport(historyPath, runsPerEndpoint = 10) -> Array<{ name, runs, uptimePct, avgResponseTimeMs }>`
  Returns an array with one report object per endpoint.
- `runner.run(options = {}) -> Promise<number>`
  `options` may contain `report` (boolean), `configPath` (defaults to `CONFIG_PATH` or `config.json`), and `historyPath` (defaults to `HISTORY_PATH` or `data/history.jsonl`). Runs the requested mode, writes output to stdout, and returns the CLI exit code (0, 1, or 2); the CLI entry point assigns it to `process.exitCode`.
- `alert.sendAlert(failures) -> Promise<boolean>`
  If env `ALERT_WEBHOOK_URL` is not set, returns false and does nothing (silently). Otherwise POSTs a JSON summary `{ timestamp, failures: [...] }` to that URL and returns true on a 2xx response. Never throws — alerting failure must not crash a monitoring run.

## Config format (config.json)
JSON array of endpoints, each: `name` (string), `url` (string), `expectedStatus` (number), `timeoutMs` (number). A sample config with local mock endpoints ships as `config.example.json`.

## Environment variables (only these; .env.example lists all)
- `CONFIG_PATH` — default `config.json`.
- `HISTORY_PATH` — default `data/history.jsonl`.
- `ALERT_WEBHOOK_URL` — optional, no default. The only URL the tool ever sends data to, and only on failure.

## Logging and output
- The results table goes to stdout. Errors in config loading are printed plainly with the file path and exit code 2 (distinct from check-failure exit 1).
- Never print or log the value of `ALERT_WEBHOOK_URL` beyond its host, and never include response bodies in output or history — status codes and timings only.

## Test command
`npm test` — full suite, must be green before any merge to main. Tests use a local mock server (one healthy endpoint, one returning 500, one that delays past the timeout) — no external network calls in tests.
