'use strict'

// Runs the SDK worker (worker/ccread) for one card reading: its progress lines become the
// reading's status, and the JSON it prints at the end becomes the result.

const { spawn } = require('child_process')
const config = require('./config')
const { finish } = require('./reads')

// The SDK worker parses data from the card and the network: it doesn't get the API secret.
const workerEnv = { ...process.env, QT_QPA_PLATFORM: 'offscreen' }
delete workerEnv.API_SECRET

function startWorker (read) {
  read.status = 'starting'
  const out = []
  let err = ''
  const worker = spawn(config.worker, ['--reader', read.slot.reader, '--timeout', String(config.workerTimeout)], {
    env: workerEnv
  })
  read.worker = worker
  worker.stdout.on('data', chunk => out.push(chunk))
  worker.stderr.on('data', chunk => {
    err += chunk
    const lines = err.split('\n')
    err = lines.pop()
    for (const line of lines) {
      if (line.startsWith('status: ')) read.status = line.slice(8).trim()
    }
  })
  worker.on('error', e => finish(read, { ok: false, error: 'worker_failed', message: e.message }))
  worker.on('close', () => {
    read.worker = null
    let result
    try {
      result = JSON.parse(Buffer.concat(out).toString('utf8'))
    } catch (e) {
      result = { ok: false, error: 'worker_failed', message: 'O leitor do servidor terminou sem resultado.' }
    }
    finish(read, result)
  })
}

module.exports = startWorker
