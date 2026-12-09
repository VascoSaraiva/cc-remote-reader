'use strict'

// Demo website: it holds the CC reader service's secret and is the only
// thing that talks to the service; the browser only talks to this backend. Card
// data passes through to the browser once and is never stored or logged.
//
//   POST /api/reads       start a card reading: {id, link}
//   GET  /api/reads/:id   {status} while it runs; {status, result} once when it ends
//   GET  /                the page (public/)

const crypto = require('crypto')
const fs = require('fs')
const http = require('http')
const path = require('path')

const config = {
  host: process.env.HOST || '127.0.0.1',
  port: Number(process.env.PORT || 8092),
  serviceUrl: (process.env.CC_READER_URL || 'http://127.0.0.1:8091').replace(/\/+$/, ''),
  serviceSecret: process.env.CC_READER_SECRET || ''
}

if (!config.serviceSecret) {
  console.error('CC_READER_SECRET must be set (the service API_SECRET).')
  process.exit(1)
}

// Which browser started each card reading, so nobody else can collect its result
// (on a real website: the logged-in user).
const owners = new Map() // read id -> session id
const OWNER_TTL_MS = 10 * 60 * 1000

class HttpError extends Error {
  constructor (status, message) {
    super(message)
    this.status = status
  }
}

async function callService (method, urlPath) {
  let response
  try {
    response = await fetch(config.serviceUrl + urlPath, {
      method,
      headers: { Authorization: `Bearer ${config.serviceSecret}`, Accept: 'application/json' },
      signal: AbortSignal.timeout(10000)
    })
  } catch (e) {
    throw new HttpError(503, 'O serviço de leitura do Cartão de Cidadão não está disponível.')
  }
  return { status: response.status, body: await response.json().catch(() => ({})) }
}

// Reserves a virtual reader and returns the link that opens the reader app.
async function startRead (session) {
  const { status, body } = await callService('POST', '/reads')
  if (status === 503) {
    throw new HttpError(503, body.message || 'Todos os leitores estão ocupados. Tente dentro de momentos.')
  }
  if (status !== 201) {
    throw new HttpError(502, `O serviço de leitura respondeu ${status}.`)
  }

  owners.set(body.id, session)
  setTimeout(() => owners.delete(body.id), OWNER_TTL_MS).unref()

  // Relay address + one-time token. The app only accepts relay hosts built into it.
  const link = 'ccreader://read?' + new URLSearchParams({ relay: body.relay, token: body.token })
  return { id: body.id, link }
}

// Progress, then the result once.
async function readStatus (id, session) {
  if (owners.get(id) !== session) {
    throw new HttpError(404, 'Leitura não encontrada.')
  }
  const { status, body } = await callService('GET', `/reads/${id}`)
  if (status === 404) {
    owners.delete(id)
    throw new HttpError(404, 'Leitura não encontrada.')
  }
  if (status !== 200) {
    throw new HttpError(502, `O serviço de leitura respondeu ${status}.`)
  }
  if ('result' in body) {
    owners.delete(id) // the service has forgotten it too
  }
  return body
}

// Session cookie standing in for a real website's login.
function sessionOf (req, res) {
  const match = /(?:^|;\s*)sid=([a-f0-9]{32})/.exec(req.headers.cookie || '')
  if (match) {
    return match[1]
  }
  const sid = crypto.randomBytes(16).toString('hex')
  res.setHeader('Set-Cookie', `sid=${sid}; HttpOnly; SameSite=Strict; Path=/`)
  return sid
}

const STATIC = {
  '/': ['index.html', 'text/html; charset=utf-8'],
  '/app.js': ['app.js', 'text/javascript; charset=utf-8'],
  '/citizenCardRead.js': ['citizenCardRead.js', 'text/javascript; charset=utf-8'],
  '/style.css': ['style.css', 'text/css; charset=utf-8']
}

function sendJson (res, status, body) {
  res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' })
  res.end(JSON.stringify(body))
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost')
  try {
    if (req.method === 'POST' && url.pathname === '/api/reads') {
      return sendJson(res, 201, await startRead(sessionOf(req, res)))
    }
    const read = /^\/api\/reads\/([a-f0-9]{32})$/.exec(url.pathname)
    if (req.method === 'GET' && read) {
      return sendJson(res, 200, await readStatus(read[1], sessionOf(req, res)))
    }
    const file = STATIC[url.pathname]
    if (req.method === 'GET' && file) {
      sessionOf(req, res)
      const content = await fs.promises.readFile(path.join(__dirname, 'public', file[0]))
      res.writeHead(200, { 'Content-Type': file[1], 'Cache-Control': 'no-cache' })
      return res.end(content)
    }
    sendJson(res, 404, { message: 'Não encontrado.' })
  } catch (e) {
    if (!(e instanceof HttpError)) {
      console.error(`${req.method} ${url.pathname}: ${e.message}`)
    }
    sendJson(res, e.status || 500, { message: e instanceof HttpError ? e.message : 'Erro interno.' })
  }
})

server.listen(config.port, config.host, () => {
  console.log(`web demo on http://${config.host}:${config.port} (service: ${config.serviceUrl})`)
})
