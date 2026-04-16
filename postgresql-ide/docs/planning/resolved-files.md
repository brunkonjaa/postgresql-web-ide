# resolved-files.md (DETERMINISTIC CANONICAL VERSION)

## Purpose

This file defines the exact canonical source resolution for every final code file that CLI AI is allowed to materialize for the PostgreSQL IDE.

It removes all remaining ambiguity from historical phase outputs.

If any historical phase output conflicts with this file, this file wins.

---

## Governing Inputs

This file must be interpreted together with:

1. `docs/planning/reconcile_progress.md`
2. `docs/planning/final-project-tree.md`

Historical phase files are reference-only and have no authority except where this file explicitly names them as source material.

---

## GLOBAL EXECUTION RULES (NON-NEGOTIABLE)

### 1. Language lock

* Backend runtime files: **TypeScript only**
* Frontend runtime files: **TypeScript only**
* React components: `.tsx`
* No backend `.js` runtime files may exist
* No frontend `.js` runtime files may exist

Any historical `.js` runtime file is either:

* converted into a listed canonical `.ts` / `.tsx` file below
* or retired

### 2. Route lock

All final backend routes must use:

* `/api/v1/...`

The following route families are forbidden and must not exist anywhere in final code:

* `/api/*` when not versioned as `/api/v1/*`
* `/metadata/*`
* `/data/*`
* `/health`
* `/api/transactions/*`

### 3. Role lock

Only these role values may exist in final code:

* `read_only`
* `read_write`

The following values are forbidden and must be globally replaced:

* `read-only`
* `read-write`

### 4. File creation lock

CLI AI may create **only** files listed in `docs/planning/final-project-tree.md`.

If a path is not in `docs/planning/final-project-tree.md`, it must not be created.

### 5. Create-later lock

The following files are reserved paths only and must not be materialized now:

* `docker-compose.yml`
* `client/Dockerfile`
* `server/Dockerfile`
* `docker/postgres/init.sql`
* `README.md`

Status for all of them in this file is:

* `create-later`

### 6. No synthesis rule

CLI AI must not:

* invent new files
* invent new route families
* invent missing validators
* merge unnamed phase logic heuristically
* preserve historical naming if it conflicts with control rules

Every final file below has one of these statuses only:

* `materialize-from-phase`
* `materialize-by-merging-explicit-sources`
* `materialize-as-thin-adapter`
* `create-later`
* `retire`

No other interpretation is allowed.

### 7. Thin-adapter rule

When status is `materialize-as-thin-adapter`, the file must contain only the minimum code required to wire already-resolved canonical modules together while obeying final naming, path, route, and type rules.

This is allowed only for:

* entry-point files
* route registration aggregators
* small frontend composition shells
* small formatting utility files

It is **not** allowed for business logic.

---

## HARD RETIREMENT LEDGER

The following historical files, patterns, and concerns are retired and must not exist in final filesystem.

### A. All backend JavaScript runtime files

Retire all `.js` runtime files under `/server/src`, including but not limited to:

* `server/src/app.js`
* `server/src/server.js`
* `server/src/config/env.js`
* `server/src/db/pool.js`
* `server/src/plugins/error-handler.js`
* `server/src/routes/health.js`
* `server/src/routes/transactions.js`
* `server/src/routes/query-execution.js`
* `server/src/services/transaction-store.js`

### B. Retired duplicate query systems

Retire all of the following historical implementations and names:

* `query-execution.service.ts`
* `query-execution.js`
* `query-execution.routes.ts`
* `queryExecutionRoutes.ts`
* `queryRegistry.ts`
* any route file whose primary concern is `query-execution` instead of final `query.ts`

### C. Retired duplicate transaction systems

Retire all of the following historical implementations and names:

* `transactions.js`
* `transactionStore.ts`
* `transaction-store.js`
* `transaction-routes.ts`
* any file using plural route ownership for transactions

### D. Retired duplicate grid / modification systems

Retire all of the following historical names as standalone final files:

* `dataModificationRoutes.ts`
* `dataModificationService.ts`
* `dataModification.ts`
* `filterSchemas.ts`
* `filter-builder.ts`
* `filter-builder.examples.ts`
* `data-grid.service.ts`
* `data-grid.ts` when not mapped to final canonical path

Their logic survives only where explicitly merged into final canonical files below.

### E. Retired duplicate history / snippets systems

Retire the following standalone historical names as final files:

* `history.routes.ts`
* `history.validators.ts`
* `query-history.service.ts`
* `query-execution.service.ts` inside Phase 9

Their logic survives only where explicitly merged into final canonical files below.

### F. Retired frontend API and store drift

Retire:

* `client/src/lib/api.ts`
* `client/src/services/data-grid-api.ts`
* `client/src/stores/inlineEditDraftStore.ts`
* any direct fetch helper outside `client/src/api/api.ts`
* any frontend store file not present in `docs/planning/final-project-tree.md`

### G. Retired route families

Retire all historical implementations of:

* `/api/auth/*`
* `/api/query/*`
* `/api/explorer/*`
* `/api/history`
* `/api/snippets`
* `/api/export/*`
* `/api/analysis/*`
* `/api/transactions/*`
* `/metadata/*`
* `/data/*`
* `/health`

Only `/api/v1/...` routes are allowed in final code.

### H. Retired response shapes

Retire all query response variants using any of the following as final contract keys:

* `queryId`
* `statementType`
* `truncated`
* `durationMs`
* nested `result`

Final query response contract is locked to:

```json
{
  "executionId": "string",
  "command": "string",
  "rowCount": 0,
  "rows": [],
  "affectedCount": 0,
  "executionTimeMs": 0,
  "limited": false
}
```

---

## FINAL FILE RESOLUTION TABLE

For each file below:

* `status` defines exact materialization behavior
* `source` lists the only allowed historical inputs
* `must-include` lists required logic that must survive into final file
* `must-exclude` lists logic that must not survive

No other phase artifact may be used.

---

# CLIENT FILES

## 1. client/package.json

* status: `materialize-from-phase`
* source: `Phase13Test.md`
* must-include:

  * React + Vite + TypeScript toolchain
  * Monaco editor dependency
  * Zustand dependency
* must-exclude:

  * any dependency for retired API clients
  * any dependency that implies alternate state libraries

## 2. client/tsconfig.json

* status: `materialize-from-phase`
* source: `Phase13Test.md`

## 3. client/tsconfig.app.json

* status: `materialize-from-phase`
* source: `Phase13Test.md`

## 4. client/tsconfig.node.json

* status: `materialize-from-phase`
* source: `Phase13Test.md`

## 5. client/vite.config.ts

* status: `materialize-from-phase`
* source: `Phase13Test.md`

## 6. client/index.html

* status: `materialize-from-phase`
* source: `Phase13Test.md`

## 7. client/src/main.tsx

* status: `materialize-from-phase`
* source: `Phase13Test.md`
* must-exclude:

  * references to `vite-env.d.ts`

## 8. client/src/App.tsx

* status: `materialize-as-thin-adapter`
* source: none
* must-include:

  * import and render `AppLayout`
  * no business logic

## 9. client/src/index.css

* status: `materialize-as-thin-adapter`
* source: none
* must-include:

  * minimal global layout styling only
  * enough styling for auth form, shell panels, editor/results/grid layout
* must-exclude:

  * theme engines
  * framework imports

## 10. client/src/api/api.ts

* status: `materialize-by-merging-explicit-sources`
* source:

  * `Phase13Test.md` → `client/src/lib/api.ts`
  * `Phase14Test.md` → `client/src/services/data-grid-api.ts`
* must-include:

  * single frontend API entry point
  * auth token injection
  * unified request wrapper
  * auth routes
  * `/api/v1/health`
  * `/api/v1/explorer/...`
  * `/api/v1/query/...`
  * `/api/v1/grid/...`
  * `/api/v1/history`
  * `/api/v1/snippets`
  * clear typed helpers for grid browse/update/insert/delete
* must-exclude:

  * any `/api/...` non-versioned paths
  * any `/metadata/*` paths
  * any `/data/*` paths
  * direct fetch helpers elsewhere
  * support for retired query response variants except normalization strictly necessary to final backend output is forbidden

## 11. client/src/components/auth/LoginForm.tsx

* status: `materialize-from-phase`
* source: `Phase13Test.md`
* required-fix-before-materialization:

  * route usage must go through final `client/src/api/api.ts`
  * role assumptions must match `read_only` / `read_write`

## 12. client/src/components/editor/SqlEditorTabs.tsx

* status: `materialize-from-phase`
* source: `Phase13Test.md`
* required-fix-before-materialization:

  * all API calls through final `client/src/api/api.ts`
  * query result handling must align to final query response contract only
  * transaction state updates must use final transaction store naming

## 13. client/src/components/explorer/ObjectExplorerPanel.tsx

* status: `materialize-from-phase`
* source: `Phase13Test.md`
* required-fix-before-materialization:

  * explorer calls must use `/api/v1/explorer/...`
  * must not call `/metadata/schemas`

## 14. client/src/components/grid/DataGridFilterBuilder.tsx

* status: `materialize-from-phase`
* source: `Phase14Test.md`

## 15. client/src/components/grid/DataGridToolbar.tsx

* status: `materialize-from-phase`
* source: `Phase14Test.md`

## 16. client/src/components/grid/DataGridPanel.tsx

* status: `materialize-from-phase`
* source: `Phase14Test.md`
* required-fix-before-materialization:

  * imports must point only to final file paths
  * backend contract must use final `/api/v1/grid/...`
  * any assumptions about separate data-grid API service must be removed

## 17. client/src/components/layout/AppLayout.tsx

* status: `materialize-as-thin-adapter`
* source: none
* must-include:

  * conditional authenticated shell
  * use `LoginForm` when unauthenticated
  * compose explorer, editor, results, and grid panels
  * use final store names only
* must-exclude:

  * direct fetch logic
  * business logic duplication from children

## 18. client/src/components/results/QueryResultsPanel.tsx

* status: `materialize-as-thin-adapter`
* source: none
* must-include:

  * render query result state from final query-result store
  * show rows / counts / execution time / limited flag
  * show errors from store
* must-exclude:

  * custom response normalization
  * direct API calls

## 19. client/src/stores/auth-store.ts

* status: `materialize-from-phase`
* source: `Phase13Test.md` → `client/src/stores/authStore.ts`
* required-fix-before-materialization:

  * rename to final path
  * storage token key may stay stable
  * role type must use `read_only` / `read_write`

## 20. client/src/stores/editor-store.ts

* status: `materialize-from-phase`
* source: `Phase13Test.md` → `client/src/stores/editorStore.ts`
* required-fix-before-materialization:

  * rename to final path only

## 21. client/src/stores/query-result-store.ts

* status: `materialize-from-phase`
* source: `Phase13Test.md` → `client/src/stores/queryResultStore.ts`
* required-fix-before-materialization:

  * rename to final path only
  * final result type must align to final backend response

## 22. client/src/stores/object-explorer-store.ts

* status: `materialize-from-phase`
* source: `Phase13Test.md` → `client/src/stores/objectExplorerStore.ts`
* required-fix-before-materialization:

  * rename to final path only

## 23. client/src/stores/transaction-store.ts

* status: `materialize-from-phase`
* source: `Phase13Test.md` → `client/src/stores/transactionStore.ts`
* required-fix-before-materialization:

  * rename to final path
  * role names and transaction identifiers must align to final backend response names

## 24. client/src/stores/data-grid-store.ts

* status: `materialize-from-phase`
* source: `Phase14Test.md`
* required-fix-before-materialization:

  * must call only final `client/src/api/api.ts`
  * must not import retired `services/data-grid-api.ts`
  * read-only role checks must use `read_only`

## 25. client/src/types/api.ts

* status: `materialize-by-merging-explicit-sources`
* source:

  * `Phase13Test.md` → `client/src/types/api.ts`
  * `Phase01Test.md` → locked route/response contracts
* must-include:

  * `AuthUser`
  * final role values `read_only` / `read_write`
  * login response type
  * health response type
  * final query execution response type with keys:

    * `executionId`
    * `command`
    * `rowCount`
    * `rows`
    * `affectedCount`
    * `executionTimeMs`
    * `limited`
* must-exclude:

  * `statementType`
  * `truncated`
  * `planText` in query result type
  * transaction sub-objects embedded in query result

## 26. client/src/types/data-grid.ts

* status: `materialize-by-merging-explicit-sources`
* source:

  * `Phase14Test.md`
  * `Phase07Test.md` only for backend-aligned naming if needed
* must-include:

  * browse/update/insert/delete request/response contracts used by frontend grid
* must-exclude:

  * route assumptions to `/data/*`

## 27. client/src/utils/format.ts

* status: `materialize-as-thin-adapter`
* source: none
* must-include:

  * pure formatting helpers only if actually used by final components
* must-exclude:

  * API logic
  * store logic

## 28. client/Dockerfile

* status: `create-later`

---

# SERVER FILES

## 29. server/package.json

* status: `materialize-by-merging-explicit-sources`
* source:

  * `Phase10Test.md`
  * `Phase13Test.md` only if frontend-era dependency alignment implies a missing backend package already present in historical backend phases
* must-include:

  * TypeScript build/runtime scripts
  * Fastify
  * pg
  * zod
  * jwt package
  * any backend runtime package actually required by final canonical files
* must-exclude:

  * JavaScript-only startup scripts
  * references to retired JS entrypoints

## 30. server/tsconfig.json

* status: `materialize-as-thin-adapter`
* source: none
* must-include:

  * TypeScript config sufficient for final backend tree
  * module/output settings for `.ts` backend build
* must-exclude:

  * any JS-targeted runtime assumptions

## 31. server/src/app.ts

* status: `materialize-as-thin-adapter`
* source:

  * `Phase03Test.md` → app wiring intent
  * `Phase02Test.md` → baseline Fastify bootstrap intent
* must-include:

  * Fastify instance creation
  * CORS if already implied by historical backend setup
  * JWT plugin registration
  * error handler plugin registration
  * route registration through final `server/src/routes/index.ts`
* must-exclude:

  * direct route declarations inside app file except if strictly necessary for bootstrap health before route index registration is forbidden

## 32. server/src/server.ts

* status: `materialize-as-thin-adapter`
* source:

  * `Phase02Test.md`
* must-include:

  * start server using final `app.ts`
  * env-driven host/port
* must-exclude:

  * embedded business logic

## 33. server/src/config/env.ts

* status: `materialize-from-phase`
* source: `Phase02Test.md` → `server/src/config/env.js`
* required-fix-before-materialization:

  * convert to TypeScript
  * export typed config

## 34. server/src/db/pool.ts

* status: `materialize-from-phase`
* source: `Phase02Test.md` → `server/src/db/pool.js`
* required-fix-before-materialization:

  * convert to TypeScript
  * preserve pool creation and DB health helper

## 35. server/src/middleware/auth-middleware.ts

* status: `materialize-from-phase`
* source: `Phase03Test.md` → `server/src/middleware/auth.ts`
* required-fix-before-materialization:

  * convert naming to final path
  * role types must use final underscore format

## 36. server/src/middleware/role-middleware.ts

* status: `materialize-from-phase`
* source: `Phase03Test.md` → `server/src/middleware/requireRole.ts`
* required-fix-before-materialization:

  * convert naming to final path
  * role map values must use `read_only` / `read_write`

## 37. server/src/plugins/jwt-plugin.ts

* status: `materialize-from-phase`
* source: `Phase03Test.md` → `server/src/plugins/jwt.ts`
* required-fix-before-materialization:

  * convert naming to final path
  * import final auth middleware path
  * no legacy role strings

## 38. server/src/plugins/error-handler.ts

* status: `materialize-from-phase`
* source: `Phase02Test.md` → `server/src/plugins/error-handler.js`
* required-fix-before-materialization:

  * convert to TypeScript
  * preserve sanitized DB/application error mapping

## 39. server/src/routes/index.ts

* status: `materialize-as-thin-adapter`
* source: none
* must-include:

  * register only final route files listed below
  * exactly one registration per route file
* must-exclude:

  * historical route names
  * duplicate registrations

## 40. server/src/routes/auth.ts

* status: `materialize-from-phase`
* source: `Phase03Test.md`
* required-fix-before-materialization:

  * final routes must be `/api/v1/auth/login` and `/api/v1/auth/me`
  * role output in response must be underscore format

## 41. server/src/routes/health.ts

* status: `materialize-from-phase`
* source: `Phase02Test.md` → `server/src/routes/health.js`
* required-fix-before-materialization:

  * final route must be only `GET /api/v1/health`
  * no `/health/db`
  * no unversioned `/health`

## 42. server/src/routes/query.ts

* status: `materialize-by-merging-explicit-sources`
* source:

  * `Phase04Test.md`
  * `Phase09Test.md` only for cancel/history integration details that belong to query route family
* must-include:

  * execute endpoint
  * cancel endpoint
  * final `/api/v1/query/execute`
  * final `/api/v1/query/cancel`
  * final query response contract
* must-exclude:

  * `/api/query/*`
  * embedded history route ownership
  * response fields `queryId`, `statementType`, `truncated`

## 43. server/src/routes/transaction.ts

* status: `materialize-by-merging-explicit-sources`
* source:

  * `Phase12Test.md`
  * `Phase01Test.md` only for final route contract shape
* must-include:

  * begin / commit / rollback / status
  * final routes:

    * `POST /api/v1/transaction/begin`
    * `POST /api/v1/transaction/commit`
    * `POST /api/v1/transaction/rollback`
    * `GET /api/v1/transaction/status`
  * write-role enforcement using `read_write`
* must-exclude:

  * `/api/transactions/*`
  * plural naming
  * hyphenated role names

## 44. server/src/routes/explorer.ts

* status: `materialize-from-phase`
* source: `Phase05Test.md`
* required-fix-before-materialization:

  * all routes must be remapped under `/api/v1/explorer/...`
  * only final explorer endpoints that fit final architecture may survive
  * no stray `/api/explorer/*`

## 45. server/src/routes/grid.ts

* status: `materialize-by-merging-explicit-sources`
* source:

  * `Phase07Test.md`
  * `Phase08Test.md`
* must-include:

  * browse/data endpoint
  * capabilities endpoint if required by final grid UI
  * update endpoint
  * insert endpoint
  * delete endpoint
  * safety checks for key-based modification
  * final prefix `/api/v1/grid/...`
* must-exclude:

  * `/data/*`
  * separate standalone modification route families

## 46. server/src/routes/history.ts

* status: `materialize-from-phase`
* source: `Phase09Test.md` → `server/src/routes/history.routes.ts`
* required-fix-before-materialization:

  * final path must be `server/src/routes/history.ts`
  * final route family must be `/api/v1/history`
  * snippet routes must be removed from this file if separated into final `snippets.ts`

## 47. server/src/routes/snippets.ts

* status: `materialize-from-phase`
* source: `Phase09Test.md`
* required-fix-before-materialization:

  * final route family must be `/api/v1/snippets`
  * snippet CRUD only

## 48. server/src/routes/export.ts

* status: `materialize-from-phase`
* source: `Phase10Test.md`
* required-fix-before-materialization:

  * final route family must be `/api/v1/export/...`
  * route file must use final validator/service paths only

## 49. server/src/routes/analysis.ts

* status: `materialize-from-phase`
* source: `Phase11Test.md` → `server/src/routes/query-analysis.ts`
* required-fix-before-materialization:

  * final path rename only
  * final route family must be `/api/v1/analysis/...`

## 50. server/src/services/auth-service.ts

* status: `materialize-from-phase`
* source: `Phase03Test.md` → `server/src/services/authService.ts`
* required-fix-before-materialization:

  * final path rename
  * role strings must be underscore format

## 51. server/src/services/query-service.ts

* status: `materialize-by-merging-explicit-sources`
* source:

  * `Phase04Test.md` → main query execution logic
  * `Phase09Test.md` → active cancellation handling only if needed
* must-include:

  * single statement enforcement
  * SQL safety checks
  * timeout support
  * cancellation support
  * row limiting
  * role enforcement
  * final response contract generation
* must-exclude:

  * separate `queryRegistry.ts` file in final filesystem
  * query history persistence logic unless route/service explicitly calls history service after execution
  * any final output using retired field names

## 52. server/src/services/transaction-service.ts

* status: `materialize-by-merging-explicit-sources`
* source:

  * `Phase12Test.md` → `server/src/services/transaction-store.js`
  * `Phase01Test.md` only for final transaction contract intent
* must-include:

  * pinned connection store
  * begin
  * status lookup
  * commit
  * rollback
  * rollback expired sessions
  * rollback all
* must-exclude:

  * final filename `transaction-store.*`
  * hyphenated roles

## 53. server/src/services/explorer-service.ts

* status: `materialize-from-phase`
* source: `Phase05Test.md`
* required-fix-before-materialization:

  * final path naming only
  * use information_schema and pg_catalog only
  * preserve function `identityArguments` support

## 54. server/src/services/data-grid-service.ts

* status: `materialize-by-merging-explicit-sources`
* source:

  * `Phase07Test.md` → browse/pagination/sort/filter logic
  * `Phase08Test.md` → update/insert/delete logic
  * `Phase06Test.md` → safe filter-building logic
* must-include:

  * server-side pagination
  * sorting
  * filtering
  * key detection
  * safe update/insert/delete logic
  * identifier safety
* must-exclude:

  * separate final services for modification/filter builder
  * `/data/*` assumptions

## 55. server/src/services/history-service.ts

* status: `materialize-by-merging-explicit-sources`
* source:

  * `Phase09Test.md` → `query-history.service.ts`
* must-include:

  * query history storage
  * snippet storage
  * user-key partitioning
* must-exclude:

  * embedded query execution engine logic

## 56. server/src/services/export-service.ts

* status: `materialize-from-phase`
* source: `Phase10Test.md` → `server/src/services/export.service.ts`
* required-fix-before-materialization:

  * final path rename
  * preserve streaming-safe export behavior
  * route names and validator imports must align to final canonical paths

## 57. server/src/services/query-analysis-service.ts

* status: `materialize-from-phase`
* source: `Phase11Test.md` → `server/src/services/query-analysis-service.ts`
* required-fix-before-materialization:

  * preserve single-statement analysis logic
  * preserve EXPLAIN / EXPLAIN ANALYZE restrictions

## 58. server/src/validators/auth-validator.ts

* status: `materialize-from-phase`
* source: `Phase03Test.md` → `server/src/validators/auth.ts`
* required-fix-before-materialization:

  * final path rename only

## 59. server/src/validators/query-validator.ts

* status: `materialize-by-merging-explicit-sources`
* source:

  * `Phase04Test.md` → `server/src/validators/query.ts`
  * `Phase09Test.md` → `executeQueryBodySchema` and `cancelQueryBodySchema` only if needed to complete final query and cancel contracts
  * `Phase10Test.md` → export validator fragments must **not** be merged here
* must-include:

  * execute-query body schema
  * cancel-query schema
* must-exclude:

  * history/snippet schemas
  * export schemas

## 60. server/src/validators/grid-validator.ts

* status: `materialize-by-merging-explicit-sources`
* source:

  * `Phase07Test.md` → `server/src/validators/data-grid.ts`
  * `Phase08Test.md` → `server/src/validators/dataModification.ts`
  * `Phase06Test.md` → `server/src/validators/filterSchemas.ts`
* must-include:

  * browse/filter/sort validation
  * update validation
  * insert validation
  * delete validation
* must-exclude:

  * split final validator files for same concern

## 61. server/src/validators/history-validator.ts

* status: `materialize-from-phase`
* source: `Phase09Test.md` → `server/src/validators/history.validators.ts`
* required-fix-before-materialization:

  * final path rename
  * retain history/snippet schemas only
  * remove query-execution schemas that belong in query-validator if duplicated

## 62. server/src/validators/analysis-validator.ts

* status: `materialize-from-phase`
* source: `Phase11Test.md` → `server/src/validators/query-analysis.ts`
* required-fix-before-materialization:

  * final path rename only

## 63. server/src/types/auth.ts

* status: `materialize-from-phase`
* source: `Phase03Test.md`
* required-fix-before-materialization:

  * role values must be `read_only` / `read_write`

## 64. server/src/types/query.ts

* status: `materialize-as-thin-adapter`
* source:

  * `Phase04Test.md`
  * `Phase01Test.md` final contract intent
* must-include:

  * final request/response interfaces for query execution and cancellation only
* must-exclude:

  * retired response keys

## 65. server/src/types/data-grid.ts

* status: `materialize-by-merging-explicit-sources`
* source:

  * `Phase07Test.md`
  * `Phase08Test.md` only for modification request/response type alignment
* must-include:

  * browse contracts
  * modification contracts
* must-exclude:

  * split modification-only final types files

## 66. server/src/types/history.ts

* status: `materialize-from-phase`
* source: `Phase09Test.md`

## 67. server/src/utils/sql-safety.ts

* status: `materialize-from-phase`
* source: `Phase04Test.md` → `server/src/utils/sqlSafety.ts`
* required-fix-before-materialization:

  * final path rename

## 68. server/src/utils/request-user.ts

* status: `materialize-from-phase`
* source: `Phase09Test.md`

## 69. server/Dockerfile

* status: `create-later`

---

# ROOT / INFRA FILES

## 70. .env.example

* status: `materialize-from-phase`
* source: `Phase02Test.md`

## 71. docker/postgres/init.sql

* status: `create-later`

## 72. docker-compose.yml

* status: `create-later`

## 73. README.md

* status: `create-later`

---

## MANDATORY CROSS-FILE NORMALIZATION RULES

These rules apply during materialization of all files above.

### A. Route normalization

All historical route declarations must be rewritten to final versioned families:

* `/api/auth/login` → `/api/v1/auth/login`
* `/api/auth/me` → `/api/v1/auth/me`
* `/api/query/execute` → `/api/v1/query/execute`
* `/api/query/cancel` → `/api/v1/query/cancel`
* `/api/history` → `/api/v1/history`
* `/api/snippets` → `/api/v1/snippets`
* `/api/export/...` → `/api/v1/export/...`
* `/api/explorer/...` → `/api/v1/explorer/...`
* `/api/transactions/...` → `/api/v1/transaction/...`
* `/health` → `/api/v1/health`
* `/metadata/*` → corresponding `/api/v1/explorer/*` or final canonical route family
* `/data/*` → corresponding `/api/v1/grid/*`

If a historical route does not map cleanly to a final canonical route, it is retired.

### B. Role normalization

Global replacement is mandatory in all files:

* `read-only` → `read_only`
* `read-write` → `read_write`

### C. Naming normalization

Mandatory final backend filenames:

* kebab-case only

Mandatory final frontend store filenames:

* exactly as listed in `docs/planning/final-project-tree.md`

Mandatory React component filenames:

* exactly as listed in `docs/planning/final-project-tree.md`

### D. Import normalization

All imports must be rewritten to final canonical file paths only.

Imports to any retired file must be rewritten or removed.

### E. Query contract normalization

Any query result produced by backend or consumed by frontend must use only:

* `executionId`
* `command`
* `rowCount`
* `rows`
* `affectedCount`
* `executionTimeMs`
* `limited`

### F. Validator ownership normalization

Final validator ownership is locked as:

* auth → `auth-validator.ts`
* query → `query-validator.ts`
* grid + modifications + filters → `grid-validator.ts`
* history + snippets → `history-validator.ts`
* analysis → `analysis-validator.ts`

No extra final validator files may be created.

---

## MATERIALIZATION CHECKLIST (CLI AI MUST PASS)

Before writing files, CLI AI must verify all of the following:

1. Every file it is about to create exists in `docs/planning/final-project-tree.md`
2. Every file it is about to create is listed in this file
3. No `create-later` file is written
4. No retired file is written
5. No backend `.js` runtime file is written
6. No route remains outside `/api/v1/...`
7. No role value remains hyphenated
8. No import references retired files
9. No final query response uses retired keys
10. No extra validator file exists beyond locked tree

If any check fails, build must stop.

---

## FINAL EXECUTION INSTRUCTION

CLI AI must materialize only the files above using only the declared status and declared sources.

If a file is marked:

* `materialize-from-phase` → use that one source file only, with required normalization rules applied
* `materialize-by-merging-explicit-sources` → merge only the named source files and only for the concern stated
* `materialize-as-thin-adapter` → write minimal non-business-logic glue only
* `create-later` → do not create now

No other interpretation is allowed.

If uncertainty remains for any file after applying this document, the build must stop instead of guessing.
