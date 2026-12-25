# Isolated admin E2E checks

## Safety boundary

`pnpm test:admin:e2e` does not use the project's configured `DATABASE_URL`. It starts a new PostgreSQL cluster under the operating system temp directory, creates a uniquely named `farabak_app_test_admin_<run>_<worker>` database, verifies its marker and data directory, and points the spawned app only at that database. It reads dotenv files only to blank any inherited keys before applying explicit loopback test settings. Do not replace this runner with `scripts/qa/panel-session.mjs` for database mutations.

The run seeds generated access accounts and branch rows in that new database. Its `finally` cleanup checks exact fixture IDs and dependent rows before deleting those fixtures, verifies the test bucket is empty before deleting it, and stops only the processes it started. After shutdown, it removes the PostgreSQL cluster only when its path and ownership marker match the current run. It removes the isolated Next output directory only when its run manifest matches, and removes only the matching generated type entries from `tsconfig.json`. A cleanup failure makes the run fail; resources that fail ownership validation remain for inspection. Cypress video and failure screenshots are disabled. Credentials stay in a private runtime manifest and are removed in `finally`.

The warranty ownership fixture has an explicit cleanup exception for the selected Admin delete path: cleanup accepts an absent warranty only when its exact invoice, detail, product, owner and stock rows still match the tracked fixture, with both stock quantities unchanged at their initial values. The supported warranty transfer state is also checked against the exact two stock rows before cleanup.

## Prerequisites

- Node and pnpm versions supported by the repository.
- PostgreSQL server binaries (`initdb`, `pg_ctl`, `createdb`, `psql`) in one directory.
- Cypress 15 installed with its Electron browser.
- A local `s3rver` installation. `--storage-root` must be a directory from which Node can resolve `s3rver`.

## Run the access suite on Windows

```powershell
pnpm test:admin:e2e -- `
  --postgres-bin 'C:\Program Files\PostgreSQL\17\bin' `
  --storage-root "$env:LOCALAPPDATA\Temp\farabak-s3rver-probe-cbb0980a54d447e7849978145cc14afe" `
  --worker access `
  --spec cypress/e2e/admin/access.cy.ts
```

The runner also accepts `ADMIN_E2E_POSTGRES_BIN` and `ADMIN_E2E_S3RVER_ROOT`. `--browser` defaults to `electron`; `--spec` defaults to all specs under `cypress/e2e/admin/`; `--artifact-dir` chooses an absolute directory for Cypress downloads, screenshots and videos. Videos and failure screenshots remain disabled in the acceptance config.

Run the real HTTP and PostgreSQL route checks without launching Cypress:

```powershell
pnpm test:admin:e2e -- `
  --api-only `
  --postgres-bin 'C:\Program Files\PostgreSQL\17\bin' `
  --storage-root "$env:LOCALAPPDATA\Temp\farabak-s3rver-probe-cbb0980a54d447e7849978145cc14afe" `
  --worker api
```

API-only mode uses the same fresh database, isolated services, access marker and exact cleanup as the browser run; it skips only Cypress.

## Clean an interrupted run

Use the exact `admin-e2e-owner.json` path in the run's private temp directory. The cleanup command validates that marker, stops only its matching PostgreSQL cluster, and removes only its run-owned Next output and temporary root. It refuses cleanup while the app, storage service, or database port is still accepting connections.

```powershell
pnpm test:admin:e2e:cleanup -- `
  --manifest "$env:LOCALAPPDATA\Temp\farabak-admin-owned-<suffix>\admin-e2e-owner.json" `
  --postgres-bin 'C:\Program Files\PostgreSQL\17\bin'
```

Do not pass a wildcard or a directory in place of the exact owner manifest.

The current isolated suite is split across `access.cy.ts`, `settings.cy.ts`, and `navigation.cy.ts`. Its 25 browser cases cover seven real UI logins and role destinations, anonymous protected-page redirects, protected user-promotion mutation denials with database readback, warehouse role checks, branch detail ownership and denied-write readback, missing/invalid/expired access-token recovery, logout enforcement, role promotion/demotion, password change, user-search clearing, responsive sidebar keyboard behavior, and browser history. The HTTP integration also checks expired refresh/reset tokens, reset-token signature tampering, and change/reset password rollback under PostgreSQL triggers. It does not certify the other admin domains or all API methods.

## Static gates

```powershell
pnpm test:admin:e2e:types
pnpm lint:admin:e2e
pnpm test:admin:e2e:coverage:unit
pnpm test:admin:e2e:coverage
```

The root ESLint config excludes Cypress, so `lint:admin:e2e` explicitly includes its admin config and specs. The coverage unit tests validate CSV parsing, route-method discovery, dynamic path mapping, ledger evidence and focused/skipped spec detection. The strict coverage command fails while an Admin/shared API handler method lacks a scenario row.
