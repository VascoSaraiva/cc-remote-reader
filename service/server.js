'use strict'

// CC reader service. Runs on the server, next to pcscd + vpcd and the Autenticação.gov SDK.
//
//   config.js  settings from the environment
//   reads.js   the card readings in progress (in memory)
//   api.js     HTTP API for the website's backend
//   relay.js   relay socket for the reader app
//   worker.js  runs the SDK worker for each card reading
//   util.js    logging, random ids, constant-time comparison

const http = require('http')
const net = require('net')
const config = require('./config')
const handleApi = require('./api')
const handleRelay = require('./relay')
const { log } = require('./util')

const apiServer = http.createServer(handleApi)
const relayServer = net.createServer(handleRelay)

apiServer.listen(config.apiPort, config.apiHost, () => log(`API on http://${config.apiHost}:${config.apiPort}`))
relayServer.listen(config.relayPort, config.relayHost, () =>
  log(`relay on tcp://${config.relayHost}:${config.relayPort} (public: ${config.relayPublicUrl})`)
)
