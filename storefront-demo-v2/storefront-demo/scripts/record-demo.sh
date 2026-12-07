#!/usr/bin/env bash
set -euo pipefail

OUT="${1:-$HOME/Downloads/storefront-demo.mov}"
DURATION="${2:-120}"

echo "Recording ${DURATION}s to ${OUT}"
echo "Switch to http://localhost:3400 now."
echo "(macOS may ask for Screen Recording permission the first time.)"

screencapture -v -x -D 1 "${OUT}" &
RECORDER=$!

sleep "${DURATION}"
kill -INT "${RECORDER}" 2>/dev/null || true
wait "${RECORDER}" 2>/dev/null || true

echo "saved ${OUT}"
