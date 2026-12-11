# Root tasks. The cardano-init scaffold lives in cardano/ (see README "Repository layout").

default:
    @just --list

build:
    just -f cardano/Justfile build

test:
    just -f cardano/Justfile test

clean:
    just -f cardano/Justfile clean

frontend:
    just -f frontend/Justfile dev

backend:
    just -f backend/Justfile dev

api-mock:
    npx @stoplight/prism-cli mock docs/api/openapi.yaml -p 4010
