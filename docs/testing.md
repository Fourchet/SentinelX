# Tests

Two kinds of tests: functional (do the endpoints behave correctly) and
non-functional (performance, availability under load).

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
functional test. Last run: **12 of 16 = 75 %**, 16 of 16 functional tests passing
(15 endpoint tests + 1 metrics unit test).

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
| POST /tickets/:id/comment | no | -- |
| POST /admin/fetch | no | -- |
| GET /profile | no | -- |
| POST /profile | no | -- |

The four untested endpoints are write paths (comment, profile) and the SSRF
endpoint (`/admin/fetch`); they are next on the list.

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

Last measured run (20 workers, 60 s, app + Prometheus on one laptop):

| Metric | Value |
| ------ | ----- |
| Requests sent | 53 725 |
| Sustained throughput | ~895 req/s |
| Latency p50 | 14 ms |
| Latency p95 | 24 ms |
| Latency p99 | 41 ms |
| 5xx error ratio | 0 |

p95 at 24 ms is well under the 300 ms target. No 5xx under load. The throughput
reported by `load-report.sh` over a 2 minute window (~590 req/s) is lower than the
895 req/s above because the window also covers idle time around the burst; the
895 figure is the rate during the active 60 s.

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
./scripts/traffic.sh 120          # normal traffic
node scripts/load.js 60 20        # load
```

Under both, the application keeps serving `/metrics` and writing logs, and no
`supportdesk` detection rule fires on the normal traffic (see
`docs/alert-qualification.md` for the false positive rate).
