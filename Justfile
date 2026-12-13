# Root tasks. The cardano-init scaffold lives in cardano/ (see README "Repository layout").

api_port := env_var_or_default("PORT", "8081")
web_port := env_var_or_default("FRONTEND_PORT", "3001")

default:
    @just --list

# Build the on-chain and off-chain components.
build:
    just -f cardano/Justfile build

# Run the on-chain, off-chain and devnet tests.
test:
    just -f cardano/Justfile test

# Remove build artifacts.
clean:
    just -f cardano/Justfile clean

# The web app on :3001, calling the backend on :8081. Start `just backend` first.
frontend:
    cd frontend && { [ -d node_modules ] || npm install --no-fund --no-audit --loglevel=error; } && NEXT_PUBLIC_API_MODE=http NEXT_PUBLIC_API_BASE_URL=http://localhost:{{api_port}}/api/v1 npm run dev -- -p {{web_port}}

# The web app alone, on in-browser sample data (no backend, no chain).
frontend-mock:
    NEXT_PUBLIC_API_MODE=mock just -f frontend/Justfile dev

# Database, migrations and the backend on Cardano preprod, on :8081.
backend:
    ./scripts/run-backend.sh

# Everything at once: the backend on preprod in the background, then the web app.
up:
    #!/usr/bin/env bash
    set -euo pipefail
    ./scripts/run-backend.sh &
    backend=$!
    trap 'kill $backend 2>/dev/null' EXIT
    until curl -sf http://localhost:{{api_port}}/api/v1/health >/dev/null; do
      kill -0 "$backend" 2>/dev/null || { echo "The backend stopped; see its output above."; exit 1; }
      sleep 2
    done
    just frontend

# Load the sample shop into the backend's database (replaces the previous sample shop).
seed:
    just -f backend/Justfile seed

# Mock API server from the contract, on :4010.
api-mock:
    npx @stoplight/prism-cli mock docs/api/openapi.yaml -p 4010
