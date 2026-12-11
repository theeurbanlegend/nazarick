# Conventions cookbook

A reusable set of conventions and recipes, mainly for a **NestJS + TypeORM + PostgreSQL** backend, plus a short set of frontend principles (§9) for any React app. It isn't tied to any one product: project-specific decisions (features, business rules, integrations) belong in the project's own docs (PRD, API contract, build map).

How to use it:
- **Sections 1–6** are the standing backend conventions. Follow them by default.
- **Section 7** has step-by-step backend recipes for common tasks.
- **Section 9** has the frontend principles.
- Where a project needs to differ, write the difference down in the project docs rather than silently diverging.

---

## 1. Layout

```
backend/                    NestJS app (its own package.json, lockfile, node_modules)
  src/
    main.ts                 API entrypoint
    app.module.ts
    modules/<feature>/      one folder per feature
    common/
      constants.ts          ★ every fixed value used in code (see §2)
      decorators/  guards/  filters/  interceptors/  types/  util/
      clients/              outside software behind interfaces (one folder per capability, e.g. blockchain/, sms/, payments/)
    config/                 env.ts (zod validation) and typed config files
    database/               data-source.ts, snake-naming.strategy.ts, entities/, repositories/, migrations/, seed.ts
    health/
  test/                     end-to-end tests
  .env.example
```

- The backend is a self-contained app. Code isn't shared with any frontend through a package; **the contract between them is the REST API** (ideally an OpenAPI file).
- Name the folder `backend/` unless the project says otherwise, and keep the name stable once chosen.

---

## 2. Constants: always reference `common/constants.ts`

**Every fixed value the code depends on lives in `src/common/constants.ts` and is imported from there.** Never inline these as literals in services, controllers, guards, tests or migrations-adjacent code.

What goes in it:
- **Identifiers and names:** role names, header names (e.g. `IDEMPOTENCY_KEY_HEADER`), queue and job names, cache keys, event names, ID prefixes.
- **Error codes** returned to clients, so the exception filter, services and tests all use the same strings.
- **Fixed limits and defaults:** pagination default and maximum, token lengths, polling or retry intervals, regex patterns.
- **Enum-like value sets** that aren't database enums (database enums live in `common/types/enums.ts`, §4).

What does **not** go in it:
- **Anything that varies by environment or is a business tunable** (prices, caps, thresholds, URLs, secrets). Those come from `config/`, validated from env (§5).
- **One-off strings with no meaning outside their line** (a log message, say).

Why it matters:
- One place to read and change; no string typos between producer and consumer (e.g. an error code thrown in a service and asserted in a test).
- Reviewers and agents can see every magic value at a glance.
- Renaming a value is a one-line change.

Style:

```ts
// src/common/constants.ts
export const API_PREFIX = 'api';
export const API_DEFAULT_VERSION = '1';

export const IDEMPOTENCY_KEY_HEADER = 'idempotency-key';

export const PAGINATION = { DEFAULT_LIMIT: 20, MAX_LIMIT: 100 } as const;

export const ERROR_CODES = {
  VALIDATION_FAILED: 'VALIDATION_FAILED',
  UNAUTHENTICATED: 'UNAUTHENTICATED',
  NOT_FOUND: 'NOT_FOUND',
} as const;
export type ErrorCode = (typeof ERROR_CODES)[keyof typeof ERROR_CODES];
```

Rules of thumb:
- Use `UPPER_SNAKE` names, group related values in `as const` objects, and export a type where callers need one.
- If you're about to type a quoted string or bare number that **means something**, check `constants.ts` first; add it there if it's missing.
- If a value appears in a test, the test imports it from `constants.ts` too.
- If the file grows past a few hundred lines, split it into `common/constants/<area>.ts` with an `index.ts` that re-exports everything, and keep importing from one path.

---

## 3. Tooling

- **Package manager:** pick one per project (yarn via corepack by default). Pin it in `packageManager`; install into `node_modules` (no Plug'n'Play); CI installs with the lockfile frozen.
- **Node:** the version in `.nvmrc`, and the same version in CI.
- **Lint and format:** ESLint flat config (`eslint.config.mjs`) with typescript-eslint and eslint-plugin-prettier. Prettier `.prettierrc`: `{ "singleQuote": true, "trailingComma": "all" }`.
- **Tests:** Jest with ts-jest, configured in `package.json` (`rootDir: src`, `testRegex: .*\.spec\.ts$`). End-to-end tests in `test/` with `test/jest-e2e.json`.
- **Scripts:** `dev` (`nest start --watch`), `build`, `start`, `start:prod`, `lint` (`--fix`), `lint:ci` (`--max-warnings 0`), `typecheck` (`tsc --noEmit`), `format`, `test`, `test:ci`, `test:cov`, `test:e2e`, `migration:generate`, `migration:run`, `migration:revert`, `migration:show`, `db:reset`, `seed`.
- **CI:** on every push and pull request: `typecheck`, `lint:ci`, `test:ci` (and `test:e2e` where a database is available).

---

## 4. Code structure

- **`main.ts`:**
  - global prefix and URI versioning from `constants.ts` (`/api/v1/...`);
  - a global `ValidationPipe` with `whitelist`, `transform` and `forbidNonWhitelisted`;
  - helmet;
  - CORS from a config value (the frontend URL);
  - Swagger in development only;
  - logging with nestjs-pino, with auth and cookie headers redacted.
- **Organise by feature module**, with the cross-cutting folders in `common/`.
- **File names** are kebab-case with a role suffix: `campaign.module.ts`, `campaign.controller.ts`, `campaign.service.ts`, `dto/create-campaign.dto.ts`. Classes are PascalCase.
- **Tests** are `*.spec.ts` files beside the code.
- **Entities are central,** not inside modules: `database/entities/<name>.entity.ts`, re-exported from `database/entities/index.ts`.
- **Repositories** live in `database/repositories/<name>.repository.ts`, extend `Repository<Entity>`, and are built from `dataSource.createEntityManager()`.
- **Guards** go in `common/guards`; **decorators** in `common/decorators` (e.g. `@Public`, `@Roles`, `@CurrentUser`); **exception filters** in `common/filters`; **interceptors** in `common/interceptors`.
- **Errors:** one global exception filter maps every error to the API's error shape, using codes from `constants.ts`.
- **Abstract every external dependency behind an interface.** Any module that calls outside software (a blockchain API, payment gateway, SMS or email provider, storage, an AI model, another company's API) depends on an **interface named for the capability**, never on the vendor:
  - Write `BlockchainProvider`, not `DemeterClient`; `SmsSender`, not `AfricasTalkingService`; `PaymentGateway`, not `MpesaService`.
  - The interface lives in `common/clients/<capability>/<capability>.interface.ts`, with a DI token from `constants.ts` (e.g. `BLOCKCHAIN_PROVIDER`).
  - Each vendor is an **adapter** that implements it (`demeter-blockchain.provider.ts`), plus a deterministic **fake adapter** (`fake-blockchain.provider.ts`) for tests and local development.
  - The adapter is chosen by config (e.g. `BLOCKCHAIN_PROVIDER=fake|demeter`) in one provider factory.
  - **Vendor names, URLs, SDKs and response shapes appear only inside their adapter file.** Services inject the interface token and never import a vendor SDK.
  - Interface methods use the app's own types (e.g. `getTxStatus(hash): { found, confirmations }`), not the vendor's raw response.
  - Swapping or adding a provider then means writing one new adapter and changing one config value.
- **Background work:**
  - For simple periodic work, use an in-process scheduled job (`@nestjs/schedule`).
  - Only when a project needs durable queues, use BullMQ via `@nestjs/bullmq` (`<x>.queue.ts` for queue and job names from `constants.ts` plus the payload type, `<x>.processor.ts`, `<x>.module.ts`), optionally run in a separate `worker.ts` process.

---

## 5. Environment and config

- **Validation:** a zod schema in `config/env.ts`. Its `validateEnv` function is passed to `ConfigModule.forRoot({ isGlobal, cache, validate })` and throws a readable list of problems at boot. Optional integrations use `.optional()`; ports and similar use `.default()`.
- **Files:** `backend/.env` (never committed) and a committed `backend/.env.example`. Update the example whenever a key is added.
- **Names:** `UPPER_SNAKE`, grouped under comments. `DATABASE_URL` is the single database connection string.
- **Config vs constants:**
  - `config/` holds values that differ between environments or that the business may tune.
  - `common/constants.ts` holds fixed values the code relies on (§2).
  - No business tunable is hardcoded anywhere else.
- **Secrets** come only from env. Never commit them, log them, or put them in tests or fixtures.

---

## 6. Database

- **ORM:** TypeORM with `pg`. The schema is code-first, defined by the entity files. `synchronize` is `false`.
- **`database/data-source.ts`** is shared by the app (`TypeOrmModule.forRootAsync(() => AppDataSource.options)`) and the TypeORM CLI. It imports `dotenv/config` for the CLI.
- **Naming:**
  - Tables are plural snake_case and named explicitly: `@Entity('order_items')`.
  - Columns are snake_case, produced globally by a custom `SnakeNamingStrategy`; entity properties are camelCase.
  - Foreign key columns are `<thing>_id`.
- **Primary keys:** uuid via `@PrimaryGeneratedColumn('uuid')`, with the database default `uuid_generate_v4()`. The first migration creates the `uuid-ossp` extension; add other extensions only in a migration.
- **Timestamps:** `createdAt` and `updatedAt` from `@CreateDateColumn({ type: 'timestamptz' })` and `@UpdateDateColumn({ type: 'timestamptz' })`.
- **No soft deletes.** Rows are deleted physically or carry a status.
- **Enums:** native Postgres enums backed by TypeScript enums in `common/types/enums.ts`, always with an explicit snake_case `enumName`.
- **Types:**
  - JSON is `jsonb`.
  - Money is `numeric(10,2)`, typed as a string in TypeScript, unless the API defines money as integer minor or whole units, in which case use `int`/`bigint`.
  - Counters and points are `int`.
- **Properties** use definite assignment: `id!: string`.
- **Relations:**
  - `@ManyToOne` / `@OneToMany` with `@JoinColumn({ name: '<thing>_id' })`.
  - `onDelete: 'CASCADE'` where a child can't outlive its parent.
  - `@Index()` on every foreign key column; composite `@Index([...])` and `@Unique([...])` where needed.
  - A plain join table is an explicit `@ManyToMany` with `@JoinTable({ name, joinColumn, inverseJoinColumn })`.
  - A link that carries its own columns is its own entity.
- **Transactions:** any change that must stay consistent (e.g. a balance update plus its ledger event) runs inside one transaction (`dataSource.transaction(...)` or a `QueryRunner`).
- **Migrations:**
  - They live in `database/migrations/`; the history table is `migrations`.
  - Generate with `migration:generate` (name from `$NAME`; builds first, then runs the CLI against `dist/database/data-source.js`). Run with `migration:run`.
  - File name `<timestamp-ms>-<PascalName>.ts`; class `PascalName<timestamp>` with `name = 'PascalName<timestamp>'`.
  - Raw SQL in `queryRunner.query`, with a `down()` that mirrors `up()`.
  - Keep TypeORM's generated constraint and index names (`PK_...`, `FK_...`, `IDX_...`).
  - Review every generated migration and remove anything unrelated the generator picked up.
  - Format migrations with Prettier; keep timestamps increasing.
  - Never edit a migration that has already run anywhere; add a new one.
- **Seeding:** `database/seed.ts` boots the Nest application context and upserts idempotently.
- **Test database:** tests that need a database use a separate database (e.g. on a local docker compose Postgres), migrated before the tests run.

Entity style:

```ts
@Entity('order_items')
export class OrderItem {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({ type: 'uuid' })
  @Index()
  orderId!: string;

  @Column({ type: 'int' })
  quantity!: number;

  @Column({ type: 'numeric', precision: 10, scale: 2 })
  unitPrice!: string;
}
```

Migration style:

```ts
await queryRunner.query(
  `CREATE TABLE "order_items" ("id" uuid NOT NULL DEFAULT uuid_generate_v4(), "order_id" uuid NOT NULL, "quantity" integer NOT NULL, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "PK_bb144c01" PRIMARY KEY ("id"))`,
);
await queryRunner.query(`CREATE INDEX "IDX_b9063771" ON "order_items" ("order_id")`);
await queryRunner.query(
  `ALTER TABLE "order_items" ADD CONSTRAINT "FK_b9063771" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE CASCADE ON UPDATE NO ACTION`,
);
```

---

## 7. Recipes

### Add a feature module
1. Create `src/modules/<feature>/` with `<feature>.module.ts`, `<feature>.controller.ts`, `<feature>.service.ts` and `dto/`.
2. Name controller methods after the API contract's operation IDs where one exists.
3. Put request validation in DTOs (class-validator); keep business rules in the service.
4. Take every header name, error code, role and limit from `common/constants.ts`.
5. Register the module in `app.module.ts`.
6. Add `*.spec.ts` tests beside the service, and an e2e test in `test/` for the endpoints.

### Add an entity and its migration
1. Create `database/entities/<name>.entity.ts` following §6, and export it from `entities/index.ts`.
2. If it needs a repository, add `database/repositories/<name>.repository.ts`.
3. `NAME=<PascalName> yarn migration:generate`; review and clean the generated SQL; check `down()`.
4. `yarn migration:run`, then run the tests.

### Add a constant
1. Search `common/constants.ts` for an existing value first.
2. Add it under the matching group (or a new `as const` group) with an `UPPER_SNAKE` name.
3. Replace every literal use with the import, including in tests.

### Add a config value
1. Add the key to the zod schema in `config/env.ts` (with `.default()` or `.optional()` as appropriate).
2. Add it to `.env.example` with a safe placeholder and a comment.
3. Read it through `ConfigService` or a typed config file, never `process.env` directly in features.

### Wrap an outside service
1. Name the **capability**, not the vendor (`BlockchainProvider`, `SmsSender`, `PaymentGateway`).
2. Define the interface in `common/clients/<capability>/<capability>.interface.ts`, using the app's own types. Add its DI token to `constants.ts`.
3. Write a deterministic fake adapter first (tests and local development), then the vendor adapter (`<vendor>-<capability>.<role>.ts`).
4. Register one provider factory that picks the adapter from config (`<CAPABILITY>=fake|<vendor>`), and add the key to `config/env.ts` and `.env.example`.
5. Inject the token in services. A vendor SDK or URL anywhere outside its adapter is a review failure.
6. Keep the vendor's secrets in env, and keep personal data out of anything sent to it unless the PRD requires it.
7. Test services against the fake. Give the vendor adapter its own small test or a manual check script.

### Return an error to the client
1. Throw an exception carrying an error code from `ERROR_CODES` in `constants.ts`, plus an optional `details` object.
2. Let the global exception filter turn it into the API's error shape and HTTP status.
3. Assert the same constant in the test.

---

## 8. Rules carried across projects

- Outside services are called from the backend only, never from the browser.
- Every external dependency sits behind a capability interface with a fake adapter; no vendor is named outside its adapter (§4).
- No business tunable (price, weight, cap, threshold) is hardcoded; read it from `config/`.
- No meaningful literal is inlined; reference `common/constants.ts`.
- Every change names the PRD story or API operation it serves in its commit message or hand-off note.

---

## 9. Frontend principles

For any React frontend (Vite or Next.js) that talks to the backend over its REST API.

### Atomic components

- **One component per file, one job per component.** Small and single-purpose: `StatusBadge`, `ProgressBar`, `QrCode`, `PointsSummary`, `SearchForm`.
- **Never define a component inside another component's body**, and don't inline sub-components in the same file. If a piece of JSX needs a name, it gets its own file.
- **Compose through props and `children`**, not by copying markup or reaching into another component's internals.
- **Presentational components** take data through props, render it, and raise events through callbacks. They make no API calls and hold no server state.
- **Pages (routes)** fetch data, hold page state and compose presentational components.
- Shared primitives (buttons, inputs, cards) live in `components/ui/`; feature components in `components/<domain>/`.
- Name files in kebab-case (`status-badge.tsx`) and components in PascalCase (`StatusBadge`). Keep tests beside the component.

### API behind an interface

- **Components never import the HTTP library or build URLs.**
- Define an `Api` interface (`src/api/api.ts`) with one method per API operation, typed from the API contract (e.g. types generated from OpenAPI).
- Implement it once with the HTTP library (`src/api/http-api.ts`, e.g. axios with interceptors for auth headers and error mapping). **That's the only file that imports the HTTP library.**
- Provide it through context (`<ApiProvider api={...}>` plus a `useApi()` hook, or a data-fetching layer built on it). Pages call `useApi()`; nothing else knows how requests are made.
- A mock implementation of the same interface (`src/api/mock-api.ts`) lets component and page tests run without a server, and lets the UI be built before the backend exists.
- Branch UI logic on the API's stable error codes; show its human-readable message.

### Constants and config

- Fixed values (route paths, storage keys, polling intervals, error-code mappings) live in `src/constants.ts`, with the same rule as the backend's §2: no meaningful literal inline.
- Environment values come from validated env (e.g. `import.meta.env.VITE_*`, read in one `env.ts`).
