# Build from the repository root: docker build -f backend/Dockerfile .
FROM node:22-bookworm-slim
RUN apt-get update \
  && apt-get install -y --no-install-recommends ca-certificates git \
  && rm -rf /var/lib/apt/lists/*
WORKDIR /app

COPY cardano/on-chain cardano/on-chain
RUN mkdir -p cardano/blueprint \
  && cd cardano/on-chain \
  && npx --yes @aiken-lang/aiken@1.1.24 build \
  && cp plutus.json ../blueprint/plutus.json

COPY cardano/off-chain cardano/off-chain
RUN cd cardano/off-chain && npm ci --no-audit --no-fund && npm run build

COPY backend backend
RUN cd backend && yarn install --frozen-lockfile && yarn build

ENV NODE_ENV=production
WORKDIR /app/backend
CMD ["sh", "-c", "node node_modules/typeorm/cli.js -d dist/database/data-source.js migration:run && node dist/main"]
