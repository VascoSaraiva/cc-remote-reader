'use strict'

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

module.exports = config
