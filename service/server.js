'use strict'

// CC reader service. Runs on the server, next to pcscd + vpcd and the Autenticação.gov SDK.
//
//   config.js  settings from the environment
//   reads.js   the card readings in progress (in memory)
//   api.js     HTTP API for the website's backend
//   relay.js   relay socket for the reader app
//   worker.js  runs the SDK worker for each card reading
//   util.js    logging, random ids, constant-time comparison

const fs = require('fs')
const http = require('http')
const https = require('https')
const net = require('net')
const tls = require('tls')
const config = require('./config')
const handleApi = require('./api')
const handleRelay = require('./relay')
const { log } = require('./util')

const readTlsFiles = () => ({ cert: fs.readFileSync(config.tlsCert), key: fs.readFileSync(config.tlsKey) })
let tlsFiles = config.tlsCert ? readTlsFiles() : null

const relayServer = tlsFiles ? tls.createServer(tlsFiles, handleRelay) : net.createServer(handleRelay)
const apiServer = tlsFiles ? https.createServer(tlsFiles, handleApi) : http.createServer(handleApi)

// Only the allowed addresses get as far as the TLS handshake.
let lastRefusalLog = 0

apiServer.on('connection', socket => {
  const ip = (socket.remoteAddress || '').replace(/^::ffff:/, '')
  if (!config.apiAllowedIps.length || config.apiAllowedIps.includes(ip)) return
  socket.destroy()
  if (Date.now() - lastRefusalLog > 60000) {
    lastRefusalLog = Date.now()
    log(`api: refused a connection from ${ip} (not in API_ALLOWED_IPS)`)
  }
})

// Let's Encrypt renews the certificate every ~60 days: pick up the new files without a restart.
if (tlsFiles) {
  setInterval(() => {
    try {
      const next = readTlsFiles()
      if (next.cert.equals(tlsFiles.cert) && next.key.equals(tlsFiles.key)) return
      relayServer.setSecureContext(next)
      apiServer.setSecureContext(next)
      tlsFiles = next
      log('tls: certificate reloaded')
    } catch (e) {
      log(`tls: reload failed, keeping the current certificate (${e.message})`)
    }
  }, 60 * 1000).unref()
}

apiServer.listen(config.apiPort, config.apiHost, () => log(`API on ${tlsFiles ? 'https' : 'http'}://${config.apiHost}:${config.apiPort}`))
relayServer.listen(config.relayPort, config.relayHost, () =>
  log(`relay on ${tlsFiles ? 'tls' : 'tcp'}://${config.relayHost}:${config.relayPort} (public: ${config.relayPublicUrl})`)
)
