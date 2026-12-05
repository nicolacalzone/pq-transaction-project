#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."

check() {
  curl -s -o /dev/null --max-time 2 "$1" || {
    echo "down: $1 — run npm run demo" >&2
    exit 1
  }
}

check http://127.0.0.1:4010/health
check http://127.0.0.1:3300/api/state
check http://127.0.0.1:3200/api/state
check http://127.0.0.1:3400/api/store/state
check http://127.0.0.1:12111/v1/charges

curl -s -X POST http://127.0.0.1:3400/api/store/reset >/dev/null
curl -s -X POST http://127.0.0.1:3400/api/seal/reset >/dev/null
curl -s -X POST http://127.0.0.1:3400/api/seal/mode \
  -H 'Content-Type: application/json' \
  -d '{"mode":"rs256"}' >/dev/null

echo "rehearsal ready: bank reseeded (Alice 2500 / merchant 500), Seal Lab classical"
echo "open http://localhost:3400"
