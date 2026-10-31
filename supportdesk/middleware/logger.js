// Structured JSON logging, following CONTRACT.md section 1.
// One event = one flat JSON line, written to LOG_FILE and copied to stdout.
// The application records facts only: it never labels a request as an attack.
//
// Mounted in app.js after the session middleware and before the routers.

const fs = require('fs')
const path = require('path')

const LOG_FILE = process.env.LOG_FILE || '/app/logs/supportdesk.log'

fs.mkdirSync(path.dirname(LOG_FILE), { recursive: true })
const fileStream = fs.createWriteStream(LOG_FILE, { flags: 'a' })
fileStream.on('error', (err) => {
  console.error(`logger: cannot write to ${LOG_FILE}: ${err.message}`)
})

const SENSITIVE_KEY = /password|secret|token/i

function safeDecode (s) {
  try { return decodeURIComponent(s.replace(/\+/g, ' ')) } catch (_) { return s }
}

// Body: compact JSON string, sensitive values replaced by "***". "" if empty.
function serializeBody (body) {
  if (!body || typeof body !== 'object' || Object.keys(body).length === 0) return ''
  const clean = {}
  for (const [key, value] of Object.entries(body)) {
    clean[key] = SENSITIVE_KEY.test(key) ? '***' : value
  }
  return JSON.stringify(clean)
}

// Query: raw query string, sensitive values replaced by "***". "" if empty.
function serializeQuery (rawQuery) {
  if (!rawQuery) return ''
  return rawQuery
    .split('&')
    .map((pair) => {
      const i = pair.indexOf('=')
      if (i === -1) return pair
      const key = safeDecode(pair.slice(0, i))
      return SENSITIVE_KEY.test(key) ? `${pair.slice(0, i)}=***` : pair
    })
    .join('&')
}

// A login always answers with a 302: success -> /dashboard, failure -> /login?error=1.
// The outcome is read from the Location header, so routes/auth.js stays untouched.
// Express routing ignores case and trailing slashes, so the comparison does too.
function loginResult (req, res, endpoint) {
  if (req.method !== 'POST') return null
  if (endpoint.toLowerCase().replace(/\/+$/, '') !== '/login') return null
  if (res.statusCode !== 302) return null
  const location = String(res.getHeader('Location') || '')
  if (location.startsWith('/dashboard')) return 'success'
  if (location.startsWith('/login')) return 'failure'
  return null
}

function classify (req, res, endpoint) {
  if (res.statusCode >= 500) {
    const detail = res.locals.errorMessage ? `: ${String(res.locals.errorMessage).slice(0, 200)}` : ''
    return { event_type: 'server_error', level: 'ERROR', message: `Internal server error${detail}` }
  }
  const login = loginResult(req, res, endpoint)
  if (login === 'failure') return { event_type: 'auth_failure', level: 'WARN', message: 'Invalid credentials' }
  if (login === 'success') return { event_type: 'auth_success', level: 'INFO', message: 'Login successful' }
  if (res.statusCode >= 400) return { event_type: 'http_request', level: 'WARN', message: 'Client error' }
  return { event_type: 'http_request', level: 'INFO', message: 'Request completed' }
}

function logger (req, res, next) {
  // Captured now: the session can be destroyed (logout) before the response ends.
  const startUser = (req.session && req.session.username) || null
  const url = req.originalUrl || req.url || ''
  const qIndex = url.indexOf('?')
  const endpoint = qIndex === -1 ? url : url.slice(0, qIndex)
  const rawQuery = qIndex === -1 ? '' : url.slice(qIndex + 1)

  res.on('finish', () => {
    const { event_type, level, message } = classify(req, res, endpoint)

    let user = '-'
    if (event_type === 'auth_success' || event_type === 'auth_failure') {
      user = (req.body && req.body.email) ? String(req.body.email) : '-' // the typed email
    } else if (startUser) {
      user = startUser
    } else if (req.session && req.session.username) {
      user = req.session.username
    }

    const event = {
      timestamp: new Date().toISOString(),
      level,
      event_type,
      source_ip: req.ip || '-',
      user,
      endpoint: endpoint || '-',
      method: req.method || '-',
      status_code: res.statusCode || 0,
      message,
      query: serializeQuery(rawQuery),
      body: serializeBody(req.body)
    }

    const line = JSON.stringify(event) + '\n'
    fileStream.write(line)
    process.stdout.write(line)
  })

  next()
}

module.exports = logger
