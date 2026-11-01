## Attack Plan -- SQL injection

### Rules of engagement

Attacks are limited to the local dockerized instance (`http://localhost:3000`).
No third-party targets, no network scanning outside scope.
We log in with a seeded account before probing, so the requests reach the
injectable queries (both endpoints require an authenticated session).

### Scope

- `POST /tickets/search` -- the `search` field is concatenated into a `LIKE` clause.
- `GET /tickets` -- `status`, `priority` and `sort` are concatenated into the
  `WHERE` and `ORDER BY` clauses. `sort` is the unquoted one, so a broken payload
  there raises a real SQLite error.

### Attack vectors

- Boolean-based injection (`' OR 1=1 --`, `' OR '1'='1`).
- UNION-based injection (`' UNION SELECT 1,2,3 --`).
- Stacked query attempt (`'; DROP TABLE tickets --`).
- Schema probing (`sqlite_master`).
- Error-based probing on the `ORDER BY` column (`sort=title'`).

### Tools used

- `curl`, driven by `scripts/attack-sql-injection.sh`.

### Success criteria

The detection system must generate an alert with severity >= 10 and rule ID 100010
(SQLi in the query string) or 100011 (SQLi in the body) within 2 minutes of launch.
The error-based payload must additionally raise rule 100041 (SQL error, level 10).

Observable in parallel on the Grafana dashboard: the "5xx errors by route" panel
rises on `/tickets` and `/tickets/search` while the broken payloads run.

### Stop criteria

- The expected alerts (100010/100011, and 100041 on the error payload) are generated.
- Maximum duration reached (2 minutes).
- Any impact detected outside the local instance.

### MITRE ATT&CK mapping

Targeted technique: T1190 -- Exploit Public-Facing Application.
