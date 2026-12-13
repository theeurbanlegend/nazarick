# Root tasks. The cardano-init scaffold lives in cardano/ (see README "Repository layout").

default:
    @just --list

build:
    just -f cardano/Justfile build

test:
    just -f cardano/Justfile test

clean:
    just -f cardano/Justfile clean

# Database, backend on Cardano preprod and the web app, wired together.
frontend:
    ./scripts/run-preprod.sh

# The web app alone, on in-browser sample data (no backend, no chain).
frontend-mock:
    NEXT_PUBLIC_API_MODE=mock just -f frontend/Justfile dev

backend:
    just -f backend/Justfile dev

api-mock:
    npx @stoplight/prism-cli mock docs/api/openapi.yaml -p 4010
