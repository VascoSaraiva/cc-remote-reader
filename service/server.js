'use strict'

// CC reader service. Runs on the server, next to pcscd + vpcd and the Autenticação.gov SDK.
//
// API for the website's backend. Every request needs `Authorization: Bearer <API_SECRET>`, else 401.
//   POST /reads       start reading a card: 201 {id, token, relay}, or 503 when every virtual reader is busy
//   GET  /reads/:id   {status} while the card is being read; {status, result} once when it ends, then 404
//   GET  /health      {ok, free_readers}

const crypto = require('crypto')
const http = require('http')

const config = {
  apiHost: process.env.API_HOST || '127.0.0.1',
  apiPort: Number(process.env.API_PORT || 8091),
  apiSecret: process.env.API_SECRET || '',
  // What the device app connects to, e.g. tls://cc.example.com:35990 (tcp:// only for local tests)
  relayPublicUrl: process.env.RELAY_PUBLIC_URL || 'tcp://127.0.0.1:35990',
  // One entry per virtual reader: vpcd port + (part of) the reader name the SDK sees.
  slots: JSON.parse(process.env.SLOTS || '[{"port":35963,"reader":"Virtual PCD"}]'),
  appConnectTimeout: Number(process.env.APP_CONNECT_TIMEOUT || 120),
  resultTtl: Number(process.env.RESULT_TTL || 300) // seconds an uncollected result is kept
}

if (!config.apiSecret || config.apiSecret.length < 32) {
  console.error('API_SECRET must be set (at least 32 characters).')
  process.exit(1)
}

/** @type {Map<string, object>} id -> state of one card reading */
const reads = new Map()
const busySlots = new Set()

const log = (...args) => console.log(new Date().toISOString(), ...args)

const randomId = () => crypto.randomBytes(16).toString('hex')
const safeEqual = (a, b) => {
  const x = Buffer.from(String(a))
  const y = Buffer.from(String(b))
  return x.length === y.length && crypto.timingSafeEqual(x, y)
}

// --- Card readings ---------------------------------------------------------------------------

function createRead () {
  const slot = config.slots.find(s => !busySlots.has(s.port))
  if (!slot) return null
  busySlots.add(slot.port)
  const read = {
    id: randomId(),
    token: randomId(),
    slot,
    status: 'waiting_for_app',
    result: null,
    timer: null
  }
  read.timer = setTimeout(() => finish(read, { ok: false, error: 'app_timeout', message: 'A app de leitura não ligou a tempo.' }), config.appConnectTimeout * 1000)
  reads.set(read.id, read)
  log(`read ${read.id}: created on slot ${slot.port}`)
  return read
}

function finish (read, result) {
  if (read.result) return
  clearTimeout(read.timer)
  read.result = result
  read.status = result.ok ? 'done' : 'error'
  read.token = null
  busySlots.delete(read.slot.port)
  // Forget uncollected results after a while.
  read.timer = setTimeout(() => reads.delete(read.id), config.resultTtl * 1000)
  log(`read ${read.id}: ${read.status}${result.ok ? '' : ' ' + result.error}`) // no card data in logs
}

// --- HTTP API -----------------------------------------------------------------

function send (res, code, body) {
  res.writeHead(code, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' })
  res.end(JSON.stringify(body))
}

function handleApi (req, res) {
  const auth = req.headers.authorization || ''
  if (!safeEqual(auth, `Bearer ${config.apiSecret}`)) return send(res, 401, { error: 'unauthorized' })

  const url = new URL(req.url, 'http://localhost')
  if (req.method === 'POST' && url.pathname === '/reads') {
    const read = createRead()
    if (!read) return send(res, 503, { error: 'busy', message: 'Todos os leitores estão ocupados. Tente dentro de momentos.' })
    return send(res, 201, { id: read.id, token: read.token, relay: config.relayPublicUrl })
  }

  const match = url.pathname.match(/^\/reads\/([a-f0-9]{32})$/)
  if (req.method === 'GET' && match) {
    const read = reads.get(match[1])
    if (!read) return send(res, 404, { error: 'not_found' })
    if (!read.result) return send(res, 200, { status: read.status })
    reads.delete(read.id) // one-time delivery
    clearTimeout(read.timer)
    return send(res, 200, { status: read.status, result: read.result })
  }

  if (req.method === 'GET' && url.pathname === '/health') {
    return send(res, 200, { ok: true, free_readers: config.slots.length - busySlots.size })
  }

  send(res, 404, { error: 'not_found' })
}

// --- Servers ---------------------------------------------------------------------------------

const apiServer = http.createServer(handleApi)

apiServer.listen(config.apiPort, config.apiHost, () => log(`API on http://${config.apiHost}:${config.apiPort}`))
