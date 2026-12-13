#!/usr/bin/env bash
set -euo pipefail

ROOT=$(cd "$(dirname "$0")/.." && pwd)
BACKEND_ENV="$ROOT/backend/.env"
REQUIRED=(DEMETER_API_KEY ISSUER_MNEMONIC PLATFORM_OWNER_SALT JWT_SECRET)

fail() {
  echo "run-backend: $1" >&2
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

for tool in node yarn docker; do
  command -v "$tool" >/dev/null || fail "$tool is not installed"
done
[ -f "$BACKEND_ENV" ] || fail "backend/.env is missing: copy backend/.env.example to backend/.env and fill it in"
for key in "${REQUIRED[@]}"; do
  [ -n "$(setting "$key")" ] || fail "$key is not set in backend/.env"
done

export PORT="${PORT:-8081}"
export FRONTEND_BASE_URL="http://localhost:${FRONTEND_PORT:-3001}"
export CARDANO_NETWORK=preprod
export CHAIN_ANCHOR=cardano
export BLOCKCHAIN_PROVIDER=demeter

if lsof -nP -iTCP:"$PORT" -sTCP:LISTEN >/dev/null 2>&1; then
  fail "port $PORT is in use: stop what holds it or set PORT"
fi

[ -d "$ROOT/cardano/off-chain/dist" ] || just -f "$ROOT/cardano/Justfile" build

cd "$ROOT/backend"
echo "▶ database"
docker compose -f docker-compose.dev.yml up -d --wait
yarn install --frozen-lockfile --silent
yarn --silent build
yarn --silent typeorm migration:run >/dev/null

echo "▶ backend on http://localhost:$PORT/api/v1 (preprod), allowing $FRONTEND_BASE_URL"
exec node dist/main
