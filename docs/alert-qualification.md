# Alert qualification report

This report classifies the alerts raised by Wazuh as true or false positives, and measures the false positive rate on normal traffic.

## Method

- Normal traffic: `./scripts/traffic.sh` (valid accounts, existing endpoints only).
- Attack: `./scripts/attack-brute-force.sh 20` (brute force on `/login`).
- Alerts read from the Wazuh manager (`/var/ossec/logs/alerts/alerts.json`).

## Brute force scenario

| Rule                            | Level | Alerts | Classification |
| ------------------------------- | ----- | ------ | -------------- |
| 100001 (authentication failure) | 5     | 16     | True positive  |
| 100002 (brute force)            | 10    | 4      | True positive  |

All 20 alerts are **true positives**: they were caused by a real attack we launched.
Detection time: about 1-2 seconds.

## Normal traffic (false positive measurement)

- Duration: 90 seconds of continuous normal traffic.
- Attack alerts raised during this window: **0**.

**False positive rate = 0 %.**

## Justification

The normal traffic script only logs in with valid accounts and calls existing endpoints with benign values (for example `search=printer`). None of these match a detection rule, so no alert is raised. The detection rules fire only on real attack patterns (repeated failed logins, SQL injection strings, 404 bursts), which normal usage does not produce.

## Conclusion

On the brute force scenario the detection is accurate: every alert is a true positive, and legitimate traffic generates no alert (0 % false positive rate).
