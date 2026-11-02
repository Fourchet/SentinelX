# SentinelX

Instrumented web application (SupportDesk) with monitoring (Prometheus + Grafana)
and detection (Wazuh).

## Requirements

- Docker and Docker Compose
- Linux (for Wazuh): `sudo sysctl -w vm.max_map_count=262144`

All commands are run from the root of the repository.

## 1. Configuration

```bash
cp .env.example .env
```

Then change the secret values in `.env`.

## 2. One-time setup (for Wazuh)

Generate the Wazuh certificates (only needed the first time):

```bash
docker compose -f monitoring/wazuh/generate-indexer-certs.yml run --rm generator
```

## 3. Start the whole stack

The root `docker-compose.yml` starts every component (app + Prometheus + Grafana + Wazuh):

```bash
docker compose up -d --build
```

Access:

- SupportDesk: http://localhost:3000 (login `admin@supportdesk.local` / `Admin_123`)
- Prometheus: http://localhost:9090
- Grafana: http://localhost:3001 (credentials from `.env`, dashboard "SupportDesk")
- Wazuh: https://localhost:443

Wazuh takes about a minute to be ready the first time. Stop everything with `docker compose down`.

## Change the Wazuh passwords

The Wazuh indexer stores its passwords as hashes, so changing `INDEXER_PASSWORD`
(user `admin`) or `DASHBOARD_PASSWORD` (user `kibanaserver`) in `.env` is not enough:
you must also replace the matching hash.

1. Generate a hash for the new password:

```bash
docker run --rm -it wazuh/wazuh-indexer:4.14.9 \
  bash /usr/share/wazuh-indexer/plugins/opensearch-security/tools/hash.sh -p 'NewPassword'
```

2. Copy the printed hash into `monitoring/wazuh/config/wazuh_indexer/internal_users.yml`,
   under `admin:` (for `INDEXER_PASSWORD`) or `kibanaserver:` (for `DASHBOARD_PASSWORD`).

3. Put the same new password in `.env`.

4. Recreate the stack so the new users are loaded (this wipes the indexer data):

```bash
docker compose down -v
docker compose up -d --build
```

## 4. Generate traffic

Two scripts (see `scripts/`), run from the root:

```bash
./scripts/traffic.sh 120            # normal traffic, for the false positive rate
./scripts/attack-brute-force.sh 20  # brute force, triggers Wazuh rule 100002
```

## Documentation

- `docs/application.md`: the application endpoints and accounts
- `docs/testing.md`: functional and non-functional tests
- `monitoring/grafana/README.md`: the Grafana dashboard
- `monitoring/prometheus/README.md`: the metrics
- `monitoring/wazuh/README.md`: the Wazuh stack
- `docs/detection.md`: the detection rules
- `docs/attack-plans/`: the attack plans
- `docs/runbooks/`: the runbooks (what happened when each attack was run)
- `docs/alert-qualification.md`: true/false positive report and false positive rate
- `CONTRACT.md`: the interfaces shared between the three parts
