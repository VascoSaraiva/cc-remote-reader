'use strict'

// The card readings in progress, kept in memory only.

const config = require('./config')
const { log, randomId } = require('./util')

/** @type {Map<string, object>} id -> state of one card reading */
const reads = new Map()
const busySlots = new Set()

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
    worker: null,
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
  if (read.worker) read.worker.kill()
  if (read.sockets) read.sockets.forEach(s => s.destroy())
  busySlots.delete(read.slot.port)
  // Forget uncollected results after a while.
  read.timer = setTimeout(() => reads.delete(read.id), config.resultTtl * 1000)
  log(`read ${read.id}: ${read.status}${result.ok ? '' : ' ' + result.error}`) // no card data in logs
}

module.exports = { reads, busySlots, createRead, finish }
