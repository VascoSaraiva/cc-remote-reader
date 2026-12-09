#!/bin/sh
# Starts pcscd (with the vpcd virtual readers) and the service.
set -e
pcscd --foreground --error &
sleep 1
exec node /app/server.js
