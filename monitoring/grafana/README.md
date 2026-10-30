# Grafana

Grafana displays the SupportDesk metrics collected by Prometheus.
The Prometheus datasource and the dashboard are loaded automatically at startup.

## Files

- `compose.yml`: Grafana service, included by the root `docker-compose.yml`
- `provisioning/datasources/prometheus.yml`: connection to Prometheus (`http://prometheus:9090`)
- `provisioning/dashboards/dashboards.yml`: loads the JSON files of the `dashboards/` folder
- `dashboards/supportdesk.json`: the SupportDesk dashboard

## Setup

From the root of the repository:

```bash
cp .env.example .env
docker compose up -d
```

Changed the secret values in `.env`.

Open http://localhost:3001, log in with the credentials of `.env`, then go to Dashboards > SupportDesk.

The admin password is only read the first time Grafana starts. To change it, edit `.env` and run `docker compose down -v`.

## Dashboard

- Application status: UP if Prometheus can read `/metrics`, DOWN otherwise
- Requests per second: total traffic, a spike means abnormal activity
- Requests by status code: many 404 = scan, many 302 on `/login` = brute force (a failed login returns 302)
- Failed logins per minute: repeated login attempts
- 5xx errors by route: server errors, for example an SQL injection that breaks a query
- Response time (p95): 95 % of the requests are faster than this value
- Requests by route: shows which endpoint is targeted

## Expected metrics

The dashboard uses these metrics from SupportDesk `/metrics`:

- `supportdesk_http_requests_total` with the labels `method`, `route`, `status_code`
- `supportdesk_http_request_duration_seconds` (histogram) with the labels `method`, `route`
- `supportdesk_login_attempts_total` with the label `result` (`success` or `failure`)

The Prometheus job must be named `supportdesk`.

## Update the dashboard

Edit it in Grafana and save a copy, then export it (Export > Export as code) and replace `dashboards/supportdesk.json`.
