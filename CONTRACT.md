# SentinelX Contract

**Version:** 1.1

This document defines the shared decisions of the team: log format, metrics endpoint, ports, network, and environment variables.

---

## 1. Logs

- One event = one JSON line, on a single line, terminated by `\n`.
- The object is flat: no nested objects, no arrays. The line starts with `{` so that Wazuh's native JSON decoder can read it.
- Logs are written to `/app/logs/supportdesk.log` (read by Wazuh) and also copied to stdout.
- The application records facts. It never labels a request as an attack.

### 1.1 Fields

All fields are mandatory. They are never missing and never `null`. Unknown text: `"-"`. Unknown number: `0`.

| Field         | Type    | Example                      | Description                                                                                  |
| ------------- | ------- | ---------------------------- | -------------------------------------------------------------------------------------------- |
| `timestamp`   | string  | `"2024-01-15T14:32:11.423Z"` | ISO 8601 date in UTC, with milliseconds.                                                     |
| `level`       | string  | `"WARN"`                     | `INFO`, `WARN` or `ERROR`.                                                                   |
| `event_type`  | string  | `"auth_failure"`             | Event type. Possible values: `auth_success`, `auth_failure`, `http_request`, `server_error`. |
| `source_ip`   | string  | `"203.0.113.42"`             | Client IP. In Docker, it can be the gateway IP.                                              |
| `user`        | string  | `"admin"`                    | User concerned (typed email or logged-in username), `"-"` if unknown.                        |
| `endpoint`    | string  | `"/login"`                   | Request path, without the query string.                                                      |
| `method`      | string  | `"POST"`                     | HTTP method in uppercase.                                                                    |
| `status_code` | integer | `401`                        | HTTP status code of the response, `0` if unknown.                                            |
| `message`     | string  | `"Invalid credentials"`      | Short, human-readable phrase, in English.                                                    |
| `query`       | string  | `"status=open"`              | Query string, `""` if empty.                                                                 |
| `body`        | string  | `"{\"email\":\"a@b.c\"}"`    | Request body as compact JSON, `""` if empty.                                                 |

### 1.2 Data protection

- In `body` and `query`, the value of any key containing `password`, `secret` or `token` is replaced with `"***"`.
- Cookies, the `Authorization` header and response contents are never logged.
- Lines are always serialized with `JSON.stringify`.

---

## 2. Metrics

- Endpoint: `GET /metrics`.
- Format: Prometheus text format. A non-compliant format is silently rejected by the scraper, so it must be checked.
- Prometheus scrapes `supportdesk:3000/metrics`.

- Metrics:
  - `supportdesk_http_requests_total` (counter): `method`, `route`, `status_code`
  - `supportdesk_http_request_duration_seconds` (histogram): `method`, `route`
  - `supportdesk_login_attempts_total` (counter): `result` = `success` | `failure`
- `route` is the Express route pattern (`/tickets/:id`), `unmatched` if no route matches.
- Prometheus job name: `supportdesk`.

---

## 3. Ports and network

| Service         | Host port         | Container port    |
| --------------- | ----------------- | ----------------- |
| supportdesk     | 3000              | 3000              |
| prometheus      | 9090              | 9090              |
| grafana         | 3001              | 3000              |
| wazuh.dashboard | 443               | 5601              |
| wazuh.manager   | 1514, 1515, 55000 | 1514, 1515, 55000 |
| wazuh.indexer   | 9200              | 9200              |

- All services run on a single Docker network: `sentinel_net`. They reach each other by name.
- The `supportdesk_logs` volume is mounted read-write in `supportdesk` (`/app/logs`) and read-only in `wazuh.manager` (`/var/log/supportdesk`).

---

## 4. Environment variables

| Variable         | Default                     | Description           |
| ---------------- | --------------------------- | --------------------- |
| `PORT`           | `3000`                      | Application HTTP port |
| `SESSION_SECRET` | none, required              | Session secret        |
| `LOG_FILE`       | `/app/logs/supportdesk.log` | JSON log file         |

- Secrets live in `.env`, which is never committed.
- `.env.example` is committed, with fake values.

---

## 5. Changes

- Any change to this contract is validated by the team before it is applied.
- It increments the version and is recorded in the table below.
