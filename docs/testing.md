# Tests

Two kinds of tests: functional (do the endpoints behave correctly) and
non-functional (performance, security, availability).

## Functional tests

File: `supportdesk/test/metrics.test.js` and `supportdesk/test/functional.test.js`.
They use the built-in `node --test` runner (no extra dependency). The functional
suite runs against a running instance over HTTP, so start the app first:

```bash
docker compose up -d supportdesk
cd supportdesk && npm test
```

If no server answers on `BASE` (default `http://localhost:3000`) the functional
suite skips itself, so `npm test` stays green for the unit test alone.

### Coverage of the critical endpoints

Coverage is measured as the share of critical endpoints that have at least one
functional test. Last run (2026-11-01): **16 of 16 = 100 %**. `npm test` runs 27 tests,
27 passing: 18 endpoint tests, 8 security tests, 1 metrics unit test.

| Endpoint | Tested | Case |
| -------- | ------ | ---- |
| GET /login | yes | serves the page |
| POST /login | yes | wrong password (302 error), valid (302 dashboard + cookie) |
| GET /logout | yes | clears the session |
| GET /dashboard | yes | redirect without a session, 200 with one |
| GET /tickets | yes | lists tickets |
| POST /tickets/search | yes | returns matching tickets |
| GET /tickets/:id | yes | shows one ticket |
| GET /tickets/:id/export | yes | downloads the ticket |
| GET /kb | yes | lists the knowledge base |
| GET /kb/view | yes | reads an existing document |
| GET /admin | yes | 403 for a user, 200 for an admin |
| GET /metrics | yes | Prometheus text |
| POST /tickets/:id/comment | yes | comment added and shown on the ticket |
| POST /admin/fetch | yes | 403 for a user (`security.test.js`) |
| GET /profile | yes | shows the profile |
| POST /profile | yes | display name updated, then restored |

`POST /admin/fetch` is only tested on its access control: calling it as admin makes
the server fetch a URL, which a test suite should not do.

## Non-functional tests

Tooling, volume and duration are fixed so the runs are reproducible:

- Tool: `scripts/load.js` (plain Node, concurrent workers, read-mostly mix).
- Read back from Prometheus: `scripts/load-report.sh`.

### Performance

Run:

```bash
node scripts/load.js 60 20        # 20 concurrent workers, 60 seconds
sleep 30                          # let Prometheus scrape the burst
./scripts/load-report.sh 2m
```

Last measured run (2026-11-01, 20 workers, 60 s, full stack with Wazuh on one laptop,
reference traffic running at the same time):

| Metric | Value |
| ------ | ----- |
| Requests sent | 49 290 |
| Sustained throughput | ~820 req/s |
| Latency p50 | 14 ms |
| Latency p95 | 25 ms |
| Latency p99 | 48 ms |
| 5xx error ratio | 0 |

p95 at 25 ms is well under the 300 ms target. No 5xx under load. The throughput
reported by `load-report.sh` over a 2 minute window (~470 req/s) is lower than the
820 req/s above because the window also covers idle time around the burst; the
820 figure is the rate during the active 60 s.

This run also answers the bootstrap question "what does the graph show that
`curl /metrics` did not": the load script's own client-side counter under-reports
(concurrent workers), while Prometheus counts every request server-side and lets
us read p95/p99, which a single `curl` cannot show.

### Security

File: `supportdesk/test/security.test.js` (run by `npm test` with the others).

The first four tests need no server: they send requests through the real logger
(`middleware/logger.js`) and read the JSON line it writes. The last four run against
the live application, like the functional suite.

| Test | Checks | Server |
| ---- | ------ | ------ |
| Body masking | `password`, `*secret*`, `*token*` values become `***` in `body` | no |
| Query masking | Same rule in `query`, key matched case-insensitively | no |
| Headers | Cookies and the `Authorization` header never appear in a log line | no |
| Log injection | A field containing `"}\n{...}` stays inside one JSON line, no forged event | no |
| Authentication | 7 protected pages answer 302 to `/login` without a session | yes |
| Authorization | `POST /admin/fetch` (SSRF endpoint) answers 403 to a non-admin | yes |
| Session | A forged `connect.sid` cookie gives no access | yes |
| Account enumeration | A wrong password and an unknown account get the same answer | yes |

These tests check the protections the application does have. The known weaknesses
(SQL injection, path traversal, IDOR, XSS, SSRF, no rate limit, see
`docs/application.md`) are kept on purpose: they are covered by the attack plans
and the detection rules, not by these tests.

### Availability

A restart of the application container was timed:

```bash
docker compose restart supportdesk
```

The app answered `/login` again **0.5 s** after the restart. Logs are not lost:
they are appended to `/app/logs/supportdesk.log` on the `supportdesk_logs` volume,
which survives the restart, and Wazuh keeps reading the same file.

### Final load test and false positives

The final check combines normal traffic and the load run, and confirms that
legitimate traffic raises no detection alert:

```bash
./scripts/traffic.sh 300 &        # reference traffic (CONTRACT.md section 5)
sleep 90
node scripts/load.js 60 20        # load, in the middle of the traffic
```

Last run (2026-11-01, stack started from a fresh clone):

- Reference traffic: about 1 400 requests in 300 s, 0 errors.
- Load: 49 290 requests in 60 s, 0 errors, p95 25 ms.
- Wazuh alerts raised during the 300 s window: **0**, so no false positive under
  load either (see `docs/alert-qualification.md`).

### Healthchecks and start-up

Every service in the final `docker-compose.yml` has a healthcheck, and services wait
for their dependencies with `depends_on: condition: service_healthy`:

| Service | Probe | Waits for |
| ------- | ----- | --------- |
| supportdesk | `GET /metrics` (not logged, not counted) | |
| prometheus | `GET /-/healthy` | supportdesk |
| grafana | `GET /api/health` | prometheus |
| wazuh.indexer | HTTPS on 9200 answers (200 or 401) | |
| wazuh.manager | `wazuh-analysisd` and `wazuh-logcollector` running | |
| wazuh.dashboard | `GET /app/login` answers | wazuh.indexer, wazuh.manager |

Measured cold start from a fresh clone (images already pulled): `docker compose up -d`
returns in about 25 s, and all six services are `healthy` about 1 minute after launch.
Check with `docker compose ps`.
