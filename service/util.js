'use strict'

const crypto = require('crypto')

const log = (...args) => console.log(new Date().toISOString(), ...args)

const randomId = () => crypto.randomBytes(16).toString('hex')
const safeEqual = (a, b) => {
  const x = Buffer.from(String(a))
  const y = Buffer.from(String(b))
  return x.length === y.length && crypto.timingSafeEqual(x, y)
}

module.exports = { log, randomId, safeEqual }
