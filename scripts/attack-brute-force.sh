#!/usr/bin/env bash

set -u

BASE="${BASE:-http://localhost:3000}"
ATTEMPTS="${1:-20}"
EMAIL="admin@supportdesk.local"

echo "Brute force: $ATTEMPTS failed logins on $BASE/login"
for i in $(seq 1 "$ATTEMPTS"); do
  curl -s -o /dev/null \
    --data-urlencode "email=$EMAIL" \
    --data-urlencode "password=wrong-$i" \
    "$BASE/login"
done
echo "Done. Check Grafana (Failed logins per minute) and Wazuh (rule 100002)"
