# SupportDesk application

SupportDesk is an internal helpdesk (Express + EJS + SQLite). It is intentionally
vulnerable: it is the target of the attack scenarios. This page maps its endpoints.

- Code: `supportdesk/`. Routes in `supportdesk/routes/`, middleware in `supportdesk/middleware/`.
- Database: SQLite, filled at start by `database/seed.js`.
- Sessions: `express-session` cookie `connect.sid`, signed with `SESSION_SECRET`.
- Every request is logged as one JSON line (`middleware/logger.js`, CONTRACT.md section 1)
  and counted on `/metrics` (`middleware/metrics.js`, CONTRACT.md section 2).

## Accounts

Seeded accounts, for local tests only:

| Email | Password | Role |
| ----- | -------- | ---- |
| `admin@supportdesk.local` | `Admin_123` | admin |
| `jdupont@supportdesk.local` | `User_123` | user |
| `helpdesk@supportdesk.local` | `Help_123` | admin |
| `mmartin`, `tchamberlain`, `kwhite`, `rlee`, `aperez`, `sbrown`, `nlindqvist` (`@supportdesk.local`) | `User_123` | user |

## Endpoints

Access: `public` (no session), `user` (any logged-in user, otherwise 302 to `/login`),
`admin` (role admin, otherwise 403).

| Method | Route | Access | Description | Known weakness |
| ------ | ----- | ------ | ----------- | -------------- |
| GET | `/` | public | Redirects to `/login` | |
| GET | `/login` | public | Login page | |
| POST | `/login` | public | Checks `email` / `password`. 302 to `/dashboard` on success, to `/login?error=1` on failure | Brute force (no rate limit) |
| GET | `/logout` | public | Destroys the session, 302 to `/login` | |
| GET | `/dashboard` | user | Ticket counters and the 5 latest tickets | |
| GET | `/tickets` | user | Ticket list. Query: `view=mine`, `status`, `priority`, `sort`, `dir` | SQL injection (`status`, `priority`, `sort`) |
| POST | `/tickets/search` | user | Search on title and description. Body: `search` | SQL injection (`search`) |
| GET | `/tickets/:id` | user | One ticket and its comments | |
| GET | `/tickets/:id/export` | user | Ticket as a text file | IDOR (no ownership check) |
| POST | `/tickets/:id/comment` | user | Adds a comment. Body: `content` | Stored XSS (comment rendered as is) |
| GET | `/kb` | user | Knowledge base list | |
| GET | `/kb/view` | user | Reads a KB document. Query: `doc` | Path traversal (`doc`) |
| GET | `/profile` | user | Profile page | |
| POST | `/profile` | user | Updates `display_name` and `theme` | Stored XSS (`display_name` rendered as is) |
| GET | `/admin` | admin | User list | |
| POST | `/admin/fetch` | admin | Fetches a URL server side. Body: `url` | SSRF (`url`) |
| GET | `/metrics` | public | Prometheus metrics (text format) | |

Any other path answers 404 (route `unmatched` in the metrics).

Static files in `supportdesk/public/` are served before the session check, so the
raw KB documents (`/kb/password-policy.html`, ...) are readable without a session.

## Detection coverage

The weaknesses above are the attack surface used by the attack plans
(`docs/attack-plans/`). The Wazuh rules that watch them are listed in
`docs/detection.md`.
