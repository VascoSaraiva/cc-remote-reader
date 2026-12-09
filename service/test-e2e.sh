#!/bin/bash

# Local end-to-end test, making the same calls as the website's backend: starts a card reading on
# the local service, opens the reader app with its link (type the address PIN there), then polls
# until it ends. Prints the status steps and which fields came back; add --show to print the values.
# Needs the service running in Docker and the Mac app built (see the README).

set -uo pipefail
cd "$(dirname "$0")"
SECRET=$(grep '^API_SECRET=' .env | cut -d= -f2)
API=http://127.0.0.1:8091

# json '<json>' '<python expression on r>'
json () { python3 -c 'import json, sys, urllib.parse; r = json.loads(sys.argv[1]); print(eval(sys.argv[2]))' "$1" "$2"; }

READ=$(curl -sf -X POST -H "Authorization: Bearer $SECRET" "$API/reads") || { echo "Service not reachable or busy."; exit 1; }
ID=$(json "$READ" 'r["id"]')
LINK=$(json "$READ" '"ccreader://read?" + urllib.parse.urlencode({"relay": r["relay"], "token": r["token"]})')
echo "Card reading $ID started. Opening the reader app: type the address PIN there."
open "$LINK"

LAST=""
while true; do
  RESPONSE=$(curl -sf -H "Authorization: Bearer $SECRET" "$API/reads/$ID") || { echo "Card reading expired or not found."; exit 1; }
  STATUS=$(json "$RESPONSE" 'r["status"]')
  [ "$STATUS" != "$LAST" ] && echo "  $STATUS" && LAST=$STATUS
  case "$STATUS" in done|error) break ;; esac
  sleep 1
done

python3 - "$RESPONSE" "${1:-}" <<'PY'
import json, sys
r = json.loads(sys.argv[1])["result"]
show = sys.argv[2] == "--show"
if not r["ok"]:
    sys.exit(f'FAILED: {r["error"]}: {r["message"]}')
for part in ("id", "address"):
    print(part.upper() + ":")
    for k, v in r[part].items():
        v = str(v).lower() if isinstance(v, bool) else v
        print(f"  {k:<24} {v if show else ('(empty)' if v == '' else 'ok')}")
PY
