#!/usr/bin/env bash
set -euo pipefail

ROOT=$(cd "$(dirname "$0")/.." && pwd)
BACKEND_ENV="$ROOT/backend/.env"
LOG="${TMPDIR:-/tmp}/jiranipoints-backend.log"
REQUIRED=(DEMETER_API_KEY ISSUER_MNEMONIC PLATFORM_OWNER_SALT JWT_SECRET)

fail() {
  echo "run-preprod: $1" >&2
  exit 1
}

from_file() {
  { grep -E "^$1=" "$BACKEND_ENV" || true; } | tail -n 1 | cut -d= -f2- | sed -E "s/^[\"']//; s/[\"']$//"
}

setting() {
  local value="${!1:-}"
  [ -n "$value" ] || value=$(from_file "$1")
  echo "$value"
}

in_use() {
  lsof -nP -iTCP:"$1" -sTCP:LISTEN >/dev/null 2>&1
}

for tool in node yarn npm docker curl; do
  command -v "$tool" >/dev/null || fail "$tool is not installed"
done
[ -f "$BACKEND_ENV" ] || fail "backend/.env is missing: copy backend/.env.example to backend/.env and fill it in"
for key in "${REQUIRED[@]}"; do
  [ -n "$(setting "$key")" ] || fail "$key is not set in backend/.env"
done

API_PORT=$(setting PORT)
API_PORT=${API_PORT:-8081}
FRONTEND_PORT=${FRONTEND_PORT:-3001}
API_URL="http://localhost:$API_PORT/api/v1"

in_use "$API_PORT" && fail "port $API_PORT is in use: stop what holds it or set PORT"
in_use "$FRONTEND_PORT" && fail "port $FRONTEND_PORT is in use: stop what holds it or set FRONTEND_PORT"

export PORT="$API_PORT"
export FRONTEND_BASE_URL="http://localhost:$FRONTEND_PORT"
export CARDANO_NETWORK=preprod
export CHAIN_ANCHOR=cardano
export BLOCKCHAIN_PROVIDER=demeter

echo "▶ off-chain library"
[ -d "$ROOT/cardano/off-chain/dist" ] || just -f "$ROOT/cardano/Justfile" build

cd "$ROOT/backend"
echo "▶ database"
docker compose -f docker-compose.dev.yml up -d --wait
yarn install --frozen-lockfile --silent
yarn --silent build
yarn --silent typeorm migration:run >/dev/null
if [ "${SEED:-1}" != "0" ]; then
  echo "▶ sample data"
  node dist/database/seed.js >/dev/null
fi

echo "▶ backend on :$API_PORT (preprod), log: $LOG"
node dist/main >"$LOG" 2>&1 &
BACKEND_PID=$!
trap 'kill "$BACKEND_PID" 2>/dev/null || true' EXIT INT TERM

for _ in $(seq 1 60); do
  kill -0 "$BACKEND_PID" 2>/dev/null || fail "the backend stopped while starting; see $LOG"
  curl -fsS "$API_URL/health" >/dev/null 2>&1 && break
  sleep 1
done
curl -fsS "$API_URL/health" >/dev/null 2>&1 || fail "the backend did not answer on $API_URL/health; see $LOG"

cd "$ROOT/frontend"
[ -d node_modules ] || npm install --no-fund --no-audit --loglevel=error
echo "▶ frontend on http://localhost:$FRONTEND_PORT"
NEXT_PUBLIC_API_MODE=http NEXT_PUBLIC_API_BASE_URL="$API_URL" npm run dev -- -p "$FRONTEND_PORT"
