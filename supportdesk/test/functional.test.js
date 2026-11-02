// Functional tests for the critical SupportDesk endpoints.
// They run against a running instance (default http://localhost:3000), so start
// the stack first: `docker compose up -d supportdesk`. If nothing answers on
// BASE, the whole suite is skipped so `npm test` stays green without the server.

const { test } = require("node:test");
const assert = require("node:assert");
const { execSync } = require("node:child_process");

const BASE = process.env.BASE || "http://localhost:3000";
const ADMIN = { email: "admin@supportdesk.local", password: "Admin_123" };
const USER = { email: "jdupont@supportdesk.local", password: "User_123" };

// Probed synchronously at load: test options are read when test() is called,
// which is before any async hook could run.
let serverUp = false;
try {
  const code = execSync(
    `curl -s -o /dev/null -w '%{http_code}' ${BASE}/login`,
    { timeout: 3000 },
  ).toString();
  serverUp = code === "200";
} catch (_) {
  serverUp = false;
}
if (!serverUp) console.log(`# functional tests skipped: no server on ${BASE}`);
const live = () => ({ skip: serverUp ? false : `no server on ${BASE}` });

// Log in and return the session cookie, so later requests are authenticated.
async function login({ email, password }) {
  const res = await fetch(`${BASE}/login`, {
    method: "POST",
    redirect: "manual",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ email, password }),
  });
  const cookie = (res.headers.get("set-cookie") || "").split(";")[0];
  return { res, cookie };
}

test("GET /login serves the login page", live(), async () => {
  const res = await fetch(`${BASE}/login`, { redirect: "manual" });
  assert.strictEqual(res.status, 200);
});

test(
  "POST /login with wrong password redirects to the error page",
  live(),
  async () => {
    const { res } = await login({ email: ADMIN.email, password: "nope" });
    assert.strictEqual(res.status, 302);
    assert.strictEqual(res.headers.get("location"), "/login?error=1");
  },
);

test("POST /login with valid credentials opens a session", live(), async () => {
  const { res, cookie } = await login(ADMIN);
  assert.strictEqual(res.status, 302);
  assert.strictEqual(res.headers.get("location"), "/dashboard");
  assert.match(cookie, /connect\.sid=/);
});

test(
  "GET /dashboard without a session redirects to /login",
  live(),
  async () => {
    const res = await fetch(`${BASE}/dashboard`, { redirect: "manual" });
    assert.strictEqual(res.status, 302);
    assert.strictEqual(res.headers.get("location"), "/login");
  },
);

test("GET /dashboard with a session returns the page", live(), async () => {
  const { cookie } = await login(USER);
  const res = await fetch(`${BASE}/dashboard`, { headers: { cookie } });
  assert.strictEqual(res.status, 200);
});

test("GET /tickets lists tickets for a logged-in user", live(), async () => {
  const { cookie } = await login(USER);
  const res = await fetch(`${BASE}/tickets`, { headers: { cookie } });
  assert.strictEqual(res.status, 200);
  assert.match(await res.text(), /ticket/i);
});

test("POST /tickets/search returns matching tickets", live(), async () => {
  const { cookie } = await login(USER);
  const res = await fetch(`${BASE}/tickets/search`, {
    method: "POST",
    headers: { cookie, "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ search: "printer" }),
  });
  assert.strictEqual(res.status, 200);
  assert.match(await res.text(), /printer/i);
});

test("GET /tickets/:id shows a single ticket", live(), async () => {
  const { cookie } = await login(USER);
  const res = await fetch(`${BASE}/tickets/1`, { headers: { cookie } });
  assert.strictEqual(res.status, 200);
});

test(
  "GET /tickets/:id/export downloads the ticket as text",
  live(),
  async () => {
    const { cookie } = await login(USER);
    const res = await fetch(`${BASE}/tickets/1/export`, {
      headers: { cookie },
    });
    assert.strictEqual(res.status, 200);
    assert.match(res.headers.get("content-type"), /text\/plain/);
    assert.match(await res.text(), /TICKET #1/);
  },
);

test("GET /kb lists the knowledge base", live(), async () => {
  const { cookie } = await login(USER);
  const res = await fetch(`${BASE}/kb`, { headers: { cookie } });
  assert.strictEqual(res.status, 200);
});

test("GET /kb/view reads an existing document", live(), async () => {
  const { cookie } = await login(USER);
  const res = await fetch(`${BASE}/kb/view?doc=password-policy.html`, {
    headers: { cookie },
  });
  assert.strictEqual(res.status, 200);
});

test("GET /admin is refused to a non-admin user", live(), async () => {
  const { cookie } = await login(USER);
  const res = await fetch(`${BASE}/admin`, {
    headers: { cookie },
    redirect: "manual",
  });
  assert.strictEqual(res.status, 403);
});

test("GET /admin is allowed for an admin user", live(), async () => {
  const { cookie } = await login(ADMIN);
  const res = await fetch(`${BASE}/admin`, { headers: { cookie } });
  assert.strictEqual(res.status, 200);
});

test("GET /logout clears the session", live(), async () => {
  const { cookie } = await login(USER);
  const res = await fetch(`${BASE}/logout`, {
    headers: { cookie },
    redirect: "manual",
  });
  assert.strictEqual(res.status, 302);
  assert.strictEqual(res.headers.get("location"), "/login");
});

test(
  "POST /tickets/:id/comment adds a comment to the ticket",
  live(),
  async () => {
    const { cookie } = await login(USER);
    const content = `functional test comment ${Date.now()}`;
    const res = await fetch(`${BASE}/tickets/1/comment`, {
      method: "POST",
      redirect: "manual",
      headers: { cookie, "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ content }),
    });
    assert.strictEqual(res.status, 302);
    assert.strictEqual(res.headers.get("location"), "/tickets/1");
    const page = await fetch(`${BASE}/tickets/1`, { headers: { cookie } });
    assert.match(await page.text(), new RegExp(content));
  },
);

test("GET /profile shows the profile page", live(), async () => {
  const { cookie } = await login(USER);
  const res = await fetch(`${BASE}/profile`, { headers: { cookie } });
  assert.strictEqual(res.status, 200);
  assert.match(await res.text(), /jdupont/);
});

test("POST /profile updates the display name", live(), async () => {
  const { cookie } = await login(USER);
  const update = (fields) =>
    fetch(`${BASE}/profile`, {
      method: "POST",
      redirect: "manual",
      headers: { cookie, "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams(fields),
    });
  const res = await update({ display_name: "Jean Test", theme: "dark" });
  assert.strictEqual(res.status, 302);
  assert.strictEqual(res.headers.get("location"), "/profile");
  const page = await fetch(`${BASE}/profile`, { headers: { cookie } });
  assert.match(await page.text(), /Jean Test/);
  await update({ display_name: "", theme: "light" }); // back to the seeded values
});

test("GET /metrics exposes Prometheus text", live(), async () => {
  const res = await fetch(`${BASE}/metrics`);
  assert.strictEqual(res.status, 200);
  assert.match(res.headers.get("content-type"), /text\/plain/);
  assert.match(await res.text(), /supportdesk_http_requests_total/);
});
