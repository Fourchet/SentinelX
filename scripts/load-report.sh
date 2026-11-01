#!/usr/bin/env bash
#
# Reads the server-side result of a load run from Prometheus: throughput,
# p50/p95/p99 latency and the 5xx error ratio over the given window.
#
# Usage: ./scripts/load-report.sh [window]     (window default: 5m)

set -u
PROM="${PROM:-http://localhost:9090}"
W="${1:-5m}"

q() {
  curl -s -G "$PROM/api/v1/query" --data-urlencode "query=$1" \
    | python3 -c 'import sys,json; r=json.load(sys.stdin)["data"]["result"]; print(round(float(r[0]["value"][1]),4) if r else "n/a")'
}

echo "Prometheus window: $W"
echo "Requests/s (all):   $(q "sum(rate(supportdesk_http_requests_total[$W]))")"
echo "Requests/s (5xx):   $(q "sum(rate(supportdesk_http_requests_total{status_code=~\"5..\"}[$W]))")"
echo "Error ratio (5xx):  $(q "sum(rate(supportdesk_http_requests_total{status_code=~\"5..\"}[$W])) / sum(rate(supportdesk_http_requests_total[$W]))")"
echo "Latency p50 (s):    $(q "histogram_quantile(0.50, sum by (le) (rate(supportdesk_http_request_duration_seconds_bucket[$W])))")"
echo "Latency p95 (s):    $(q "histogram_quantile(0.95, sum by (le) (rate(supportdesk_http_request_duration_seconds_bucket[$W])))")"
echo "Latency p99 (s):    $(q "histogram_quantile(0.99, sum by (le) (rate(supportdesk_http_request_duration_seconds_bucket[$W])))")"
