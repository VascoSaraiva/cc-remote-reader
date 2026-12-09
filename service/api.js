'use strict'

// API for the website's backend. Every request needs `Authorization: Bearer <API_SECRET>`, else 401.
//   POST /reads       start reading a card: 201 {id, token, relay}, or 503 when every virtual reader is busy
//   GET  /reads/:id   {status} while the card is being read; {status, result} once when it ends, then 404
//   GET  /health      {ok, free_readers}

const config = require('./config')
const { reads, busySlots, createRead } = require('./reads')
const { safeEqual } = require('./util')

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

module.exports = handleApi
