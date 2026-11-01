#!/usr/bin/env bash

set -u

BASE="${BASE:-http://localhost:3000}"
DURATION="${1:-120}"
JAR="$(mktemp)"
trap 'rm -f "$JAR"' EXIT

USERS=(
  "jdupont@supportdesk.local:User_123"
  "mmartin@supportdesk.local:User_123"
  "tchamberlain@supportdesk.local:User_123"
  "kwhite@supportdesk.local:User_123"
)

get()  { curl -s -o /dev/null -b "$JAR" "$BASE$1"; }
post() { curl -s -o /dev/null -b "$JAR" -c "$JAR" -X POST "$@"; }

echo "Normal traffic on $BASE for ${DURATION}s"
END=$(( $(date +%s) + DURATION ))

while [ "$(date +%s)" -lt "$END" ]; do
  cred="${USERS[$RANDOM % ${#USERS[@]}]}"
  email="${cred%%:*}"; pass="${cred##*:}"

  : > "$JAR"
  post -c "$JAR" --data-urlencode "email=$email" --data-urlencode "password=$pass" "$BASE/login"
  get /dashboard
  get /tickets
  get "/tickets/$(( (RANDOM % 10) + 1 ))"
  post -b "$JAR" --data-urlencode "search=printer" "$BASE/tickets/search"
  get /kb
  get /profile
  get /logout

  sleep "$(awk 'BEGIN{srand();print 0.5+rand()*1.5}')"
done

echo "Done"
