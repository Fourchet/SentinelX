#!/usr/bin/env node
// Load generator for the non-functional tests (performance, availability).
// No external dependency: plain Node and fetch.
//
// It logs in once with a real account, then drives a fixed number of concurrent
// workers through a realistic read-mostly mix for a set duration. Prometheus
// records the latency and status codes; read them back with scripts/load-report.sh.
//
// Usage:
//   node scripts/load.js [durationSeconds] [concurrency]
//   node scripts/load.js 60 20
//
// Env: BASE (default http://localhost:3000)

const BASE = process.env.BASE || 'http://localhost:3000'
const DURATION = Number(process.argv[2] || 60)
const CONCURRENCY = Number(process.argv[3] || 20)

async function login () {
  const res = await fetch(`${BASE}/login`, {
    method: 'POST',
    redirect: 'manual',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ email: 'jdupont@supportdesk.local', password: 'User_123' })
  })
  return (res.headers.get('set-cookie') || '').split(';')[0]
}

// One pass over a realistic read-mostly path. Returns the number of requests sent.
async function pass (cookie) {
  const h = { cookie }
  const id = (Math.floor(Math.random() * 10) + 1)
  await fetch(`${BASE}/dashboard`, { headers: h })
  await fetch(`${BASE}/tickets`, { headers: h })
  await fetch(`${BASE}/tickets/${id}`, { headers: h })
  await fetch(`${BASE}/tickets/search`, {
    method: 'POST',
    headers: { ...h, 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ search: 'printer' })
  })
  await fetch(`${BASE}/kb`, { headers: h })
  return 5
}

async function worker (cookie, endAt, counter) {
  while (Date.now() < endAt) {
    // Read the result into a local first: a bare `counter.n += await ...` spans
    // the await and races with the other workers, losing most of the count.
    try {
      const sent = await pass(cookie)
      counter.n += sent
    } catch (_) { counter.errors++ }
  }
}

async function main () {
  const cookie = await login()
  if (!cookie) {
    console.error(`Could not log in on ${BASE}. Is the stack up?`)
    process.exit(1)
  }
  const counter = { n: 0, errors: 0 }
  const endAt = Date.now() + DURATION * 1000
  console.log(`Load: ${CONCURRENCY} workers, ${DURATION}s, target ${BASE}`)
  const start = Date.now()
  await Promise.all(Array.from({ length: CONCURRENCY }, () => worker(cookie, endAt, counter)))
  const elapsed = (Date.now() - start) / 1000

  console.log(`Sent ${counter.n} requests in ${elapsed.toFixed(1)}s`)
  console.log(`Throughput: ${(counter.n / elapsed).toFixed(1)} req/s`)
  console.log(`Client-side errors: ${counter.errors}`)
  console.log('Now read the server-side numbers from Prometheus: ./scripts/load-report.sh')
}

main()
