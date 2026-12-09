'use strict'

// CC reader service. Runs on the server, next to pcscd + vpcd and the Autenticação.gov SDK.
//
//   config.js  settings from the environment
//   reads.js   the card readings in progress (in memory)
//   api.js     HTTP API for the website's backend
//   util.js    logging, random ids, constant-time comparison

const http = require('http')
const config = require('./config')
const handleApi = require('./api')
const { log } = require('./util')

const apiServer = http.createServer(handleApi)

apiServer.listen(config.apiPort, config.apiHost, () => log(`API on http://${config.apiHost}:${config.apiPort}`))
