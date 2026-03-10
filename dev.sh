#!/usr/bin/env bash
# Start the PainPointer backend (Wrangler) and frontend (Vite) in parallel.
# Usage: ./dev.sh
# Press Ctrl-C once to stop both.

ROOT="$(cd "$(dirname "$0")" && pwd)"

trap 'echo "\nStopping..."; kill 0' INT

echo "Starting backend (Wrangler)..."
(cd "$ROOT/backend" && npx wrangler dev) &

echo "Starting frontend (Vite)..."
(cd "$ROOT/frontend" && npm run dev) &

wait
