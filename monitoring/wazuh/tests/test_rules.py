#!/usr/bin/env python3
"""Replays sample SupportDesk events through wazuh-logtest and checks which rule fires.

Run from anywhere once the Wazuh stack is up:   python3 wazuh/tests/test_rules.py
Each case runs in a fresh wazuh-logtest session, so correlation rules (frequency) start from zero.
Override the command with LOGTEST_CMD (e.g. to run logtest elsewhere).
"""
import json
import os
import re
import shlex
import subprocess
import sys

WAZUH_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
CMD = shlex.split(os.environ.get(
    "LOGTEST_CMD",
    "docker compose exec -T wazuh.manager /var/ossec/bin/wazuh-logtest"))


def ev(**kw):
    base = {"timestamp": "2026-10-26T10:00:00.000Z", "level": "INFO", "event_type": "http_request",
            "source_ip": "203.0.113.42", "user": "jdupont", "endpoint": "/tickets", "method": "GET",
            "status_code": 200, "message": "Request completed", "query": "", "body": ""}
    base.update(kw)
    return json.dumps(base, separators=(",", ":"))


def fail(ip="203.0.113.42"):
    return ev(level="WARN", event_type="auth_failure", source_ip=ip, user="admin@supportdesk.local",
              endpoint="/login", method="POST", status_code=302, message="Invalid credentials",
              body='{"email":"admin@supportdesk.local","password":"***"}')


def nf(ip="203.0.113.42"):
    return ev(level="WARN", source_ip=ip, endpoint="/nope", status_code=404, message="Client error")


# (name, input lines, expected rule id of the LAST line or None, expect an alert on the last line)
CASES = [
    ("single auth failure", [fail()], "100001", True),
    ("4 failures, same IP (below threshold)", [fail()] * 4, "100001", True),
    ("5 failures, same IP -> brute force", [fail()] * 5, "100002", True),
    ("5 failures, 5 different IPs -> no brute force", [fail(f"198.51.100.{i}") for i in range(1, 6)], "100001", True),
    ("successful login", [ev(event_type="auth_success", endpoint="/login", method="POST", status_code=302,
                             message="Login successful", body='{"email":"jdupont@supportdesk.local","password":"***"}')], None, False),
    ("normal request", [ev()], None, False),
    ("SQLi in query", [ev(query="status=open%27+OR+%271%27%3D%271")], "100010", True),
    ("SQLi in body", [ev(method="POST", endpoint="/tickets/search", body='{"search":"\' OR 1=1 --"}')], "100011", True),
    ("legitimate search with apostrophe", [ev(method="POST", endpoint="/tickets/search", body='{"search":"Laptop won\'t boot"}')], None, False),
    ("path traversal", [ev(endpoint="/kb/view", query="doc=../../etc/passwd", status_code=404, level="WARN", message="Client error")], "100020", True),
    ("SQL error in a 500", [ev(level="ERROR", event_type="server_error", status_code=500, query="status=open'",
                               message="Internal server error: unrecognized token: \"'open''\"")], "100041", True),
    ("generic 500", [ev(level="ERROR", event_type="server_error", status_code=500, message="Internal server error")], "100040", True),
    ("single 404", [nf()], None, False),
    ("9 x 404, same IP (below threshold)", [nf()] * 9, None, False),
    ("10 x 404, same IP -> scan", [nf()] * 10, "100031", True),
    ("foreign JSON log (not ours)", ['{"timestamp":"2026-10-26T10:00:00Z","event_type":"heartbeat","src_ip":"1.2.3.4"}'], None, False),
]


def parse_last_block(output):
    """Returns (rule_id or None, alert_generated) for the last event of a logtest session."""
    blocks = output.split("**Phase 1:")[1:]
    if not blocks:
        return None, False
    last = blocks[-1]
    m = re.search(r"\*\*Phase 3:.*?\bid: '(\d+)'", last, re.S)
    return (m.group(1) if m else None), "**Alert to be generated." in last


def run_case(lines):
    proc = subprocess.run(CMD, input="\n".join(lines) + "\n", stdout=subprocess.PIPE,
                          stderr=subprocess.STDOUT, text=True, cwd=WAZUH_DIR, timeout=60)
    out = proc.stdout  # stdout and stderr merged: wazuh-logtest may write its results to stderr
    if proc.returncode != 0 and "**Phase 1:" not in out:
        raise RuntimeError(out.strip() or f"logtest exited with {proc.returncode}")
    nblocks = out.count("**Phase 1:")
    if os.environ.get("LOGTEST_DEBUG"):
        print(out)
    return parse_last_block(out), nblocks


def main():
    failures = 0
    for name, lines, want_id, want_alert in CASES:
        try:
            (got_id, got_alert), nblocks = run_case(lines)
        except Exception as exc:  # docker not running, container not ready...
            print(f"ERROR {name}: {exc}")
            return 2
        ok = (got_alert == want_alert) and (want_id is None or got_id == want_id) and nblocks == len(lines)
        failures += 0 if ok else 1
        extra = "" if nblocks == len(lines) else f" (logtest returned {nblocks} results for {len(lines)} lines)"
        print(f"{'PASS' if ok else 'FAIL'}  {name}: rule={got_id} alert={got_alert}"
              f"  expected rule={want_id} alert={want_alert}{extra}")
    print(f"\n{len(CASES) - failures}/{len(CASES)} passed")
    return 1 if failures else 0


if __name__ == "__main__":
    sys.exit(main())
