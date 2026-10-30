const test = require('node:test')
const assert = require('node:assert')
const express = require('express')
const { metricsMiddleware, metricsHandler } = require('../middleware/metrics')

// Same mounting as app.js, with fake routes so the test needs no database
const app = express()
app.get('/metrics', metricsHandler)
app.use(metricsMiddleware)
const tickets = express.Router()
tickets.get('/:id', (req, res) => res.send('ok'))
app.use('/tickets', tickets)
app.post('/login', express.urlencoded({ extended: false }), (req, res) => {
  res.redirect(req.body.password === 'good' ? '/dashboard' : '/login?error=1')
})

test('/metrics counts requests by route pattern and splits login results', async (t) => {
  const server = app.listen(0)
  t.after(() => server.close())
  const base = `http://localhost:${server.address().port}`
  const login = (password) => fetch(`${base}/login`, {
    method: 'POST',
    redirect: 'manual',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: `email=a@b.c&password=${password}`
  })

  await fetch(`${base}/tickets/1`)
  await fetch(`${base}/tickets/2`)
  await fetch(`${base}/unknown`)
  await login('bad')
  await login('bad')
  await login('good')
  await fetch(`${base}/metrics`)

  const res = await fetch(`${base}/metrics`)
  assert.match(res.headers.get('content-type'), /^text\/plain; version=0\.0\.4/)
  const body = await res.text()

  assert.match(body, /^supportdesk_http_requests_total\{method="GET",route="\/tickets\/:id",status_code="200"\} 2$/m)
  assert.match(body, /^supportdesk_http_requests_total\{method="GET",route="unmatched",status_code="404"\} 1$/m)
  assert.match(body, /^supportdesk_login_attempts_total\{result="failure"\} 2$/m)
  assert.match(body, /^supportdesk_login_attempts_total\{result="success"\} 1$/m)
  assert.match(body, /^supportdesk_http_request_duration_seconds_count\{method="GET",route="\/tickets\/:id"\} 2$/m)
  assert.doesNotMatch(body, /route="\/metrics"/)
  assert.doesNotMatch(body, /route="\/tickets\/1"/)
})
