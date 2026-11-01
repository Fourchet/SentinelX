# Runbook -- SQL injection

Linked attack plan: `docs/attack-plans/sql-injection.md`

## Commands

Stack running (`docker compose up -d`), then from the root:

```bash
./scripts/attack-sql-injection.sh
```

This logs in as `jdupont` and sends 7 requests: 4 SQLi payloads in the search
body, 2 in the query string, and 1 broken payload on the `sort` column.

## Observations

Application logs (`/app/logs/supportdesk.log`) for the 7 requests:

| # | Endpoint | Payload | Status | event_type |
| - | -------- | ------- | ------ | ---------- |
| 1 | POST /tickets/search | `' OR 1=1 --` | 200 | http_request |
| 2 | POST /tickets/search | `' UNION SELECT 1,2,3 --` | 500 | server_error |
| 3 | POST /tickets/search | `'; DROP TABLE tickets --` | 500 | server_error |
| 4 | POST /tickets/search | `' OR '1'='1` | 200 | http_request |
| 5 | GET /tickets | `status=open' OR '1'='1` | 200 | http_request |
| 6 | GET /tickets | `sort=(SELECT 1 FROM sqlite_master)` | 200 | http_request |
| 7 | GET /tickets | `sort=title'` | 500 | server_error |

Three payloads returned a 500 with a revealing message, logged verbatim:

- `#2` -> `SELECTs to the left and right of UNION do not have the same number of result columns`
- `#3` -> `The supplied SQL string contains more than one statement`
- `#7` -> `unrecognized token: "' DESC"`

The `query` and `body` fields are logged (with passwords masked), so the payload
text reaches Wazuh. Grafana: "5xx errors by route" rises on `/tickets` and
`/tickets/search`.

## Alert

The payloads were replayed against the detection rules (same PCRE2 patterns as
`monitoring/wazuh/config/wazuh_cluster/local_rules.xml`; end-to-end this is what
`wazuh/tests/test_rules.py` checks through wazuh-logtest):

| Rule | Level | MITRE | Fires on | Count |
| ---- | ----- | ----- | -------- | ----- |
| 100010 (SQLi in query) | 10 | T1190 | #5, #6 | 2 |
| 100011 (SQLi in body) | 10 | T1190 | #1, #2, #3, #4 | 4 |
| 100040 (server error 5xx) | 7 | -- | #2, #3, #7 | 3 |
| 100041 (SQL error) | 10 | T1190 | #7 | 1 |

Detection time: the alert is raised on the ingested line, within a second or two
of the request, like the brute force scenario.

Note: payload `#6` (`sqlite_master`) is a good example of why error-based rules
are not enough. It returns 200 (no SQL error), so only the pattern rule 100010
catches it. Payload `#7` is the opposite: its query string has no SQLi pattern,
only the resulting SQL error (100041) gives it away. The two rule families are
complementary.

## Result

Success criteria met: SQLi payloads raise alerts at level >= 10 (rules 100010 and
100011) within 2 minutes, and the error-based payload raises rule 100041.
Scenario **PASS**
