// Non-functional security tests.
// The first part checks the data protection rules of CONTRACT.md section 1.2 on the
// real logger, with no server and no database. The second part checks access
// control against a running instance (skipped if nothing answers on BASE).

const { test } = require('node:test')
const assert = require('node:assert')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { execSync } = require('node:child_process')
const express = require('express')

const LOG_FILE = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'sdlog-')), 'test.log')
process.env.LOG_FILE = LOG_FILE
const logger = require('../middleware/logger')

const app = express()
app.use(express.urlencoded({ extended: false }))
app.use(logger)
app.all('*', (req, res) => res.send('ok'))

// Sends one request through the logger and returns the JSON line it wrote.
async function logged (t, url, options = {}) {
  const server = app.listen(0)
  t.after(() => server.close())
  const before = fs.existsSync(LOG_FILE) ? fs.readFileSync(LOG_FILE, 'utf8').length : 0
  await fetch(`http://localhost:${server.address().port}${url}`, options)
  await new Promise((resolve) => setTimeout(resolve, 50)) // let the file stream flush
  const lines = fs.readFileSync(LOG_FILE, 'utf8').slice(before).trim().split('\n')
  return { raw: lines[lines.length - 1], event: JSON.parse(lines[lines.length - 1]) }
}

const form = (fields) => ({
  method: 'POST',
  headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
  body: new URLSearchParams(fields)
})

test('password, secret and token values are masked in the body', async (t) => {
  const { raw, event } = await logged(t, '/login', form({ email: 'a@b.c', password: 'Hunter2', api_secret: 'S3cr3t', reset_token: 'Tok3n' }))
  assert.deepStrictEqual(JSON.parse(event.body), { email: 'a@b.c', password: '***', api_secret: '***', reset_token: '***' })
  assert.doesNotMatch(raw, /Hunter2|S3cr3t|Tok3n/)
})

test('sensitive values are masked in the query string', async (t) => {
  const { raw, event } = await logged(t, '/reset?token=abc123&lang=fr&Password=xyz789')
  assert.strictEqual(event.query, 'token=***&lang=fr&Password=***')
  assert.doesNotMatch(raw, /abc123|xyz789/)
})

test('cookies and the Authorization header are never logged', async (t) => {
  const { raw } = await logged(t, '/tickets', { headers: { cookie: 'connect.sid=s%3AsessionValue', authorization: 'Bearer leakedToken' } })
  assert.doesNotMatch(raw, /sessionValue|leakedToken|Bearer/)
})

test('a forged log line in a field stays inside one JSON line', async (t) => {
  const forged = 'x"}\n{"event_type":"auth_success","user":"admin'
  const { raw, event } = await logged(t, '/login', form({ email: forged, password: 'p' }))
  assert.strictEqual(raw.split('\n').length, 1)
  assert.strictEqual(event.event_type, 'http_request')
  assert.strictEqual(JSON.parse(event.body).email, forged)
})

// Access control, against the running application
const BASE = process.env.BASE || 'http://localhost:3000'
let serverUp = false
try {
  serverUp = execSync(`curl -s -o /dev/null -w '%{http_code}' ${BASE}/login`, { timeout: 3000 }).toString() === '200'
} catch (_) { serverUp = false }
const live = () => ({ skip: serverUp ? false : `no server on ${BASE}` })

async function cookieOf (email, password) {
  const res = await fetch(`${BASE}/login`, { redirect: 'manual', ...form({ email, password }) })
  return (res.headers.get('set-cookie') || '').split(';')[0]
}

test('protected pages redirect to /login without a session', live(), async () => {
  for (const url of ['/dashboard', '/tickets', '/tickets/1', '/tickets/1/export', '/kb/view?doc=vpn-guide.html', '/profile', '/admin']) {
    const res = await fetch(`${BASE}${url}`, { redirect: 'manual' })
    assert.strictEqual(res.status, 302, url)
    assert.strictEqual(res.headers.get('location'), '/login', url)
  }
})

test('POST /admin/fetch is refused to a non-admin user', live(), async () => {
  const cookie = await cookieOf('jdupont@supportdesk.local', 'User_123')
  const res = await fetch(`${BASE}/admin/fetch`, { redirect: 'manual', ...form({ url: 'http://example.com' }), headers: { cookie, 'Content-Type': 'application/x-www-form-urlencoded' } })
  assert.strictEqual(res.status, 403)
})

test('a forged session cookie gives no access', live(), async () => {
  const res = await fetch(`${BASE}/dashboard`, { redirect: 'manual', headers: { cookie: 'connect.sid=s%3Aforged.signature' } })
  assert.strictEqual(res.status, 302)
  assert.strictEqual(res.headers.get('location'), '/login')
})

test('a failed login does not reveal whether the account exists', live(), async () => {
  const known = await fetch(`${BASE}/login`, { redirect: 'manual', ...form({ email: 'admin@supportdesk.local', password: 'wrong' }) })
  const unknown = await fetch(`${BASE}/login`, { redirect: 'manual', ...form({ email: 'nobody@supportdesk.local', password: 'wrong' }) })
  assert.strictEqual(known.status, unknown.status)
  assert.strictEqual(known.headers.get('location'), unknown.headers.get('location'))
})
