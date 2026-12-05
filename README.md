# API Monitor

API Monitor is a Node.js command-line tool that checks configured endpoints, records each run, and can send an optional failure alert to a webhook.

## Requirements and setup

Use Node.js 18 or newer. From the project root:

```sh
npm install
cp config.example.json config.json
```

The sample configuration points to three local endpoints on `127.0.0.1:4318`. No standalone mock server is included. To run the sample, start your own local service with matching endpoints, or edit `config.json` to point to endpoints you have available.

## Configure endpoints

The configuration is a JSON array. Each endpoint has a name, URL, expected HTTP status, and timeout in milliseconds:

```json
[
  {
    "name": "my-api",
    "url": "http://127.0.0.1:4318/healthy",
    "expectedStatus": 200,
    "timeoutMs": 1000
  }
]
```

`config.example.json` includes `healthy`, `server-error`, and `slow` endpoint entries. Each expects status `200`; the `slow` entry has a 100 ms timeout. A server returning a different status or responding after the timeout will fail that check.

## Run and report

Run all configured checks:

```sh
npm start
```

This uses `config.json` by default, prints a table to stdout, and records the run. The table shows each endpoint's name, status code (or `ERROR`), response time in milliseconds, and `OK` or `FAIL`.

Print a report for each endpoint from its last 10 recorded runs, without running new checks:

```sh
node bin/api-monitor.js --report
```

The report includes uptime percentage and average response time. History is appended as one JSON line per run.

Exit codes:

- `0`: every endpoint passed.
- `1`: one or more endpoint checks failed.
- `2`: configuration could not be loaded; the error includes the file path.

## Environment variables

- `CONFIG_PATH` — config file path; defaults to `config.json`.
- `HISTORY_PATH` — history file path; defaults to `data/history.jsonl`.
- `ALERT_WEBHOOK_URL` — optional webhook URL. If set, a failure triggers a JSON summary POST. Alerting failures do not crash the monitoring run. If unset, no alert is sent.

For example, to select a config and history file for one command:

```sh
CONFIG_PATH=config.example.json HISTORY_PATH=data/history.jsonl node bin/api-monitor.js
```

The tool sends data only to the configured alert webhook, and only on failure. It does not include response bodies in output or history. It does not print the webhook URL beyond its host.

## Local sample run

The shipped `config.example.json` uses:

- `http://127.0.0.1:4318/healthy`
- `http://127.0.0.1:4318/server-error`
- `http://127.0.0.1:4318/slow`

Start a local service that provides those endpoints with the responses and timing you want to check, then run:

```sh
CONFIG_PATH=config.example.json node bin/api-monitor.js
```

If those local endpoints are not available, the checks will fail. You can instead edit `config.json` to use your own endpoints and run `npm start`.
