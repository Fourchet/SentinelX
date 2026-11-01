## Attack Plan -- Authentication brute force

### Rules of engagement

Attacks are limited to the local dockerized instance (`http://localhost:3000`)
No third-party targets, no network scanning outside scope

### Scope

- `POST /login` on the SupportDesk application

### Attack vectors

- Authentication brute force: many login attempts with a valid email and wrong passwords, from the same source, in a short window

### Tools used

- `curl` (driven by `scripts/attack-brute-force.sh`)

### Success criteria

The detection system must generate an alert with severity >= 10 and rule ID 100002 ("brute force", 5 `auth_failure` in 60 s from the same `source_ip`) within 2 minutes of launch

Observable in parallel on the Grafana dashboard: the "Failed logins per minute" panel rises sharply, and "Requests by status code" shows a burst of 302 on `/login`

### Stop criteria

- The expected alert (rule 100002) is generated
- maximum duration reached (2 minutes)
- any impact detected outside the local instance.

### MITRE ATT&CK mapping

Targeted technique: T1110.001 -- Brute Force: Password Guessing.
