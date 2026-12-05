#!/usr/bin/env bash
cd "$(dirname "$0")/.."

if [ -d .run ]; then
  for pidfile in .run/*.pid; do
    [ -f "$pidfile" ] || continue
    kill "$(cat "$pidfile")" 2>/dev/null || true
  done
  rm -rf .run
fi

echo "stopped"
