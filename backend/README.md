# JiraniPoints backend

NestJS + TypeORM + PostgreSQL implementation of [`docs/api/openapi.yaml`](../docs/api/openapi.yaml).
Conventions: [`docs/api/CONVENTIONS.md`](../docs/api/CONVENTIONS.md).

## Run it

```bash
cp .env.example .env          # then set JWT_SECRET (and PLATFORM_OWNER_SALT) to long random values
just -f backend/Justfile dev  # starts Postgres (docker compose), runs migrations, starts the API on :3000
```

The API is served at `http://localhost:3000/api/v1`. Load sample data with `POST /api/v1/dev/seed`
(or `just -f backend/Justfile seed`); the response lists the merchant login, join codes and customer codes.

## Test

```bash
just -f backend/Justfile test            # typecheck, unit tests, e2e tests (every response checked against the contract)
PW=testpass123 bash docs/api/smoke.sh    # against a running backend
```

E2E tests use the `jiranipoints_test` database created by `docker/init-test-db.sql`.

## Chain anchoring

Every earn and redeem gets a chain transaction (`NOT_SUBMITTED → PENDING → CONFIRMED | FAILED`).
The request submits it before responding; a background job resubmits and confirms. Adapters are chosen by env:

| Variable | Values |
|---|---|
| `CHAIN_ANCHOR` | `fake` (built-in); `cardano` (planned) |
| `BLOCKCHAIN_PROVIDER` | `fake` (built-in) or `demeter` (Blockfrost-compatible API; needs `DEMETER_API_KEY` or `DEMETER_API_URL`, optional `DEMETER_SUBMIT_API_URL`/`DEMETER_SUBMIT_API_KEY`) |
| `FAKE_CHAIN_FAIL_RATE` | 0–1, share of fake submissions that are rejected |
| `FAKE_CHAIN_FOUND_AFTER_MS` | how long the fake chain takes to see a transaction (default 10 s) |
