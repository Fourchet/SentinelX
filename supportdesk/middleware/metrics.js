// Prometheus metrics for SupportDesk, served on GET /metrics.
//
// Mount the handler BEFORE the middleware so scrapes are not counted:
//   app.get('/metrics', metricsHandler)
//   app.use(metricsMiddleware)

const client = require('prom-client')

const register = client.register

// Standard process_* and nodejs_* metrics (memory, CPU, event loop)
client.collectDefaultMetrics()

const httpRequests = new client.Counter({
  name: 'supportdesk_http_requests_total',
  help: 'HTTP requests handled, by method, route and status code',
  labelNames: ['method', 'route', 'status_code']
})

const httpDuration = new client.Histogram({
  name: 'supportdesk_http_request_duration_seconds',
  help: 'Time taken to answer an HTTP request, in seconds',
  labelNames: ['method', 'route'],
  buckets: [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5]
})

const loginAttempts = new client.Counter({
  name: 'supportdesk_login_attempts_total',
  help: 'Login attempts on POST /login, by result',
  labelNames: ['result']
})

// Start every series at 0 so rate() works from the first scrape
loginAttempts.inc({ result: 'success' }, 0)
loginAttempts.inc({ result: 'failure' }, 0)

// Route pattern (/tickets/:id), never the raw path, to keep the number of series bounded
function routeOf (req) {
  if (!req.route) return 'unmatched'
  const route = req.baseUrl + req.route.path
  return route.length > 1 && route.endsWith('/') ? route.slice(0, -1) : route
}

function metricsMiddleware (req, res, next) {
  const endTimer = httpDuration.startTimer()
  res.on('finish', () => {
    const route = routeOf(req)
    const method = req.method
    httpRequests.inc({ method, route, status_code: res.statusCode })
    endTimer({ method, route })
    // Success and failure both answer 302, only the redirect target tells them apart
    if (method === 'POST' && route === '/login') {
      const failed = String(res.getHeader('Location') || '').startsWith('/login')
      loginAttempts.inc({ result: failed ? 'failure' : 'success' })
    }
  })
  next()
}

async function metricsHandler (req, res) {
  res.set('Content-Type', register.contentType)
  res.end(await register.metrics())
}

module.exports = { metricsMiddleware, metricsHandler }
