#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")/.."

if ! command -v stripe-mock >/dev/null 2>&1; then
  echo "stripe-mock is not installed. On macOS: brew install stripe-mock" >&2
  exit 1
fi

mkdir -p .run

start() {
  local name="$1"
  shift
  "$@" > ".run/$name.log" 2>&1 &
  echo $! > ".run/$name.pid"
}

start sandbox node --env-file=.env src/sandbox/server.js
start stripe-mock stripe-mock -http-port 12111
start storefront node --env-file=.env storefront/server.js
start seal-lab node --env-file=.env seal-lab/server.js
start presentation node presentation/server.js

sleep 2

echo "started:"
echo "  deck         http://localhost:3400"
echo "  store        http://localhost:3300"
echo "  seal lab     http://localhost:3200"
echo "  bank         http://localhost:4010"
echo "  stripe-mock  http://localhost:12111"
echo "logs in .run/ · stop with npm run stop"
