# Detection (Wazuh)

## Stack

Official `wazuh-docker` single-node configuration, release **v4.14.9**, vendored in `wazuh/`
(manager, indexer, dashboard). Our changes on top of it are limited to:

| File | Change |
| --- | --- |
| `wazuh/docker-compose.override.yml` | mounts the `supportdesk_logs` volume read-only in the manager (`/var/log/supportdesk`) and installs `local_rules.xml` |
| `wazuh/config/wazuh_cluster/wazuh_manager.conf` | one extra `<localfile>` (JSON) on `/var/log/supportdesk/supportdesk.log` |
| `wazuh/config/wazuh_cluster/local_rules.xml` | the SupportDesk rules (IDs 100000-100999) |

The manager reads the application log file directly (no agent): the dashboard therefore shows
only the manager as agent `000`. Certificates are generated locally and never committed.

## Start

```bash
sudo sysctl -w vm.max_map_count=262144                       # required by the indexer
docker compose up -d --build                                  # application stack first (creates the supportdesk_logs volume)
cd wazuh
docker compose -f generate-indexer-certs.yml run --rm generator   # once
docker compose up -d
```

Dashboard: `https://localhost` (self-signed certificate). The stack is ready when the dashboard
login page loads, about one to two minutes after the indexer starts.
Default credentials are those of the official configuration; change them before any shared use.

## Log flow

`supportdesk` writes one JSON line per event to `/app/logs/supportdesk.log` ->
volume `supportdesk_logs` -> manager `/var/log/supportdesk/supportdesk.log` -> native `json`
decoder -> rules -> alerts in the dashboard. Decoded fields appear as `data.<field>`
(`data.event_type`, `data.source_ip`, ...).

Quick check that lines are ingested, without the dashboard:

```bash
cd wazuh
docker compose exec wazuh.manager tail -f /var/ossec/logs/alerts/alerts.json
docker compose exec wazuh.manager grep -c supportdesk /var/ossec/logs/ossec.log
```

## Rules

| ID | Level | Fires on | Threshold | MITRE |
| --- | --- | --- | --- | --- |
| 100000 | 0 | base: JSON event with a known `event_type` | | |
| 100001 | 5 | `auth_failure` | 1 event: may be a typing error | T1110 |
| 100002 | 10 | brute force | 5 `auth_failure` in 60 s with the same `source_ip` | T1110.001 |
| 100010 | 10 | SQL injection pattern in `query` | pattern | T1190 |
| 100011 | 10 | SQL injection pattern in `body` | pattern | T1190 |
| 100020 | 10 | path traversal pattern in `query` | pattern | T1190 |
| 100030 | 1 | base: HTTP 404 (`no_log`, no alert) | | |
| 100031 | 8 | scan | 10 x 404 in 30 s with the same `source_ip` | T1595.002 |
| 100040 | 7 | `server_error` (HTTP 5xx) | 1 event | |
| 100041 | 10 | 5xx whose `message` holds an SQL error | pattern | T1190 |

Severity: 5 = suspicious single event, 7-8 = abnormal behaviour to look at, 10 = attack pattern
to qualify. Thresholds are a first guess: they are revisited with the measured false positive rate
(step 3).

## Tests

```bash
python3 wazuh/tests/test_rules.py
```

Replays 16 sample events (positive and negative cases, including a legitimate search containing an
apostrophe) through `wazuh-logtest`, one fresh session per case so frequency rules start from zero.
Manual check of one line:

```bash
docker compose exec -T wazuh.manager /var/ossec/bin/wazuh-logtest -v
```

## Known limits

- `source_ip` follows `X-Forwarded-For` (the application trusts the proxy header): an attacker can
  rotate or forge it, which defeats the per-source rules 100002 and 100031.
- Static files (`/kb/*.html`, `/bootstrap/*`) are served before the logger and are never logged.
- The `ignore` attribute is not used on frequency rules: it is global to the rule, not per source,
  and would hide a second attacker.
- SQL and traversal patterns are regular expressions on `query` and `body`: encodings other than
  URL encoding and blind payloads without these keywords are not covered.
