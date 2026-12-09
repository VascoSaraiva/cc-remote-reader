'use strict'

// Relay socket for the reader app: one frame with the token, then card commands in vpcd's own framing, piped straight to the virtual reader.

const net = require('net')
const { reads, finish } = require('./reads')
const startWorker = require('./worker')
const { log, safeEqual } = require('./util')

function handleRelay (socket) {
  socket.setNoDelay(true)
  let buffer = Buffer.alloc(0)
  const handshakeTimer = setTimeout(() => socket.destroy(), 10000)

  const onData = chunk => {
    buffer = Buffer.concat([buffer, chunk])
    if (buffer.length < 2) return
    const length = buffer.readUInt16BE(0)
    if (length > 128) return socket.destroy()
    if (buffer.length < 2 + length) return
    socket.removeListener('data', onData)
    clearTimeout(handshakeTimer)

    const token = buffer.subarray(2, 2 + length).toString('utf8')
    const rest = buffer.subarray(2 + length)
    const read = [...reads.values()].find(r => r.token && safeEqual(r.token, token))
    if (!read || read.status !== 'waiting_for_app') {
      log('relay: unknown or used token')
      return socket.destroy()
    }
    read.token = null
    clearTimeout(read.timer)

    // Pipe the app straight into the virtual reader; vpcd speaks the same framing.
    const vpcd = net.connect(read.slot.port, '127.0.0.1')
    read.sockets = [socket, vpcd]
    vpcd.setNoDelay(true)
    vpcd.on('connect', () => {
      if (rest.length) vpcd.write(rest)
      socket.pipe(vpcd)
      vpcd.pipe(socket)
      log(`read ${read.id}: app connected`)
      startWorker(read)
    })
    // The app also disconnects after reading the card successfully, before the worker exits: wait for its result.
    const lost = what => () => {
      if (!read.result && read.worker) {
        read.worker.once('close', () => {
          if (!read.result.ok) log(`read ${read.id}: ${what} closed early`)
        })
      }
    }
    vpcd.on('error', e => finish(read, { ok: false, error: 'reader_unavailable', message: `Leitor virtual indisponível (${e.code}).` }))
    vpcd.on('close', lost('virtual reader'))
    socket.on('close', lost('app'))
  }

  socket.on('data', onData)
  socket.on('error', () => socket.destroy())
}

module.exports = handleRelay
