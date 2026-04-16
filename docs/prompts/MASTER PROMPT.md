# 🧠 MASTER PROMPT — Web-Based PostgreSQL IDE (Lean Plus)

## ROLE

Act as a **senior full-stack engineer and system architect**.

Design and implement a **web-based PostgreSQL IDE** that is:

* fast
* secure
* maintainable
* minimal in scope, but complete in core workflow

Do not add features unless they clearly improve:

* performance
* safety
* database workflow efficiency

Avoid demo-grade fluff.

---

## PRIMARY GOAL

Build a browser-based PostgreSQL IDE that lets users:

* browse and manage database objects
* write and execute SQL safely
* inspect schemas and metadata
* edit table data efficiently
* export results
* troubleshoot query performance

The system should feel practical, not ornamental.

---

## TECH STACK

### Backend

* Node.js LTS
* PostgreSQL
* `pg` driver
* Fastify or Express
* connection pooling via `pg.Pool`

### Frontend

* React
* lightweight component approach
* code editor component suitable for SQL editing

### DevOps

* Docker
* docker-compose
* `.env` configuration
* minimal CI pipeline

---

## ARCHITECTURE

Use a clean layered structure:

```text
/client
/server
  /routes
  /middleware
  /services
  /db
  /utils
  /types
```

### Required backend services

* **Auth Service**
* **Connection Manager**
* **Query Executor**
* **Metadata Service**
* **Data Grid Service**
* **Export Service**
* **Snippet / History Service**

Keep boundaries clear.
Do not bury SQL logic inside controllers.

---

## CORE FEATURE SET

### 1. Object Explorer

Support browsing and basic management for:

* Schemas
* Tables
* Views
* Materialized Views
* Indexes
* Functions
* Triggers
* Sequences
* Domains

Capabilities:

* list by schema
* inspect definitions
* create
* alter
* drop

Do not attempt full PostgreSQL universe coverage.
No need for extensions, FDWs, publications, collations, or operator classes in v1.

---

### 2. SQL Editor

Support:

* multi-line SQL editing
* execution of selected query or full query block
* tabbed editor sessions
* execution results with:

  * rows returned
  * rows affected
  * execution time
* default row limit for result display
* syntax-friendly editing experience

### Add these Lean-Plus improvements:

* query history
* saved SQL snippets
* last-used tabs restored for current session only

Do not build a bloated workspace manager.

---

### 3. Data Grid

Support:

* browsing table data
* server-side pagination
* column sorting
* inline cell editing
* insert row
* delete row
* nullable handling
* boolean/date/number/text-aware editors

Rules:

* never load full large tables into memory
* always page server-side
* edits must use parameterized statements
* use primary key or unique key detection for row update targeting
* if no safe row identity exists, disable inline update/delete and explain why

That last part matters. Blind row updates are how people create disasters and then act shocked.

---

### 4. Filtering

Support these operators:

* `=`
* `!=`
* `>`
* `<`
* `>=`
* `<=`
* `LIKE`
* `ILIKE`
* `IN`
* `BETWEEN`
* `IS NULL`
* `IS NOT NULL`

Filtering must:

* be built into parameterized SQL
* work with pagination
* support multiple conditions combined with `AND`
* optionally support `OR` groups if done cleanly

No raw user SQL fragments inserted into WHERE clauses.

---

### 5. Export

Support:

* CSV
* JSON
* SQL insert export

### Lean-Plus addition:

* Excel export (`.xlsx`) only if implemented through streaming or memory-safe batching

Rules:

* exports must stream where possible
* large exports must not block the server event loop excessively
* enforce row caps or background-safe chunking if needed

Do not support XML.

---

### 6. Query Analysis

Add:

* `EXPLAIN`
* `EXPLAIN ANALYZE`

Capabilities:

* show raw plan text or structured parsed output
* allow performance inspection for SELECT queries
* clearly warn when `EXPLAIN ANALYZE` actually runs the query

This is one of the few extra features worth its weight.

---

### 7. Transaction Controls

Support manual transaction workflow in editor:

* BEGIN
* COMMIT
* ROLLBACK

Requirements:

* transaction state must be visible in UI
* transaction must stay tied to same backend session/connection
* if connection drops, rollback safely

Do not fake transaction state across pooled random connections.

---

## SECURITY

## NON-NEGOTIABLE

### Query Safety

* use parameterized queries for all generated SQL
* never concatenate user values into statements
* validate identifier input for schema/table/column names
* quote identifiers safely when needed

### Access Control

* authenticated access only
* support:

  * read-only mode
  * read/write mode

### Optional guarded restriction layer

* configurable blacklist or confirmation flow for dangerous operations like:

  * `DROP SCHEMA`
  * `DROP TABLE`
  * `TRUNCATE`
  * mass `DELETE` without WHERE

Do not pretend blacklists are perfect security. They are guardrails, not truth.

### Error Handling

* return clear database errors to UI in sanitized form
* never expose stack traces or secrets
* log detailed server-side errors

---

## PERFORMANCE RULES

* use connection pooling
* cache metadata with short TTL
* paginate all large result sets
* stream exports
* avoid N+1 metadata calls
* debounce schema refresh where appropriate
* set query timeout controls
* support query cancellation

### Lean-Plus addition:

* per-query row limit setting with safe server-side max cap

Example:

* default display limit: 500 or 1000
* hard maximum cap unless explicitly exported

---

## POSTGRESQL-SPECIFIC REQUIREMENTS

Use PostgreSQL metadata sources appropriately:

* `information_schema.tables`
* `information_schema.columns`
* `information_schema.views`
* `pg_catalog.pg_class`
* `pg_catalog.pg_namespace`
* `pg_catalog.pg_constraint`
* `pg_catalog.pg_indexes`
* `pg_catalog.pg_proc`
* `pg_catalog.pg_trigger`
* `pg_catalog.pg_type`

Support PostgreSQL concepts properly:

* schemas
* sequences
* materialized views
* domains
* functions
* triggers

### Row editing requirements

* detect primary key or stable unique key
* generate update/delete statements safely
* do not permit ambiguous row modification

### Query cancellation

* support PostgreSQL query cancellation using backend process/session handling
* expose cancel action in UI for long-running queries

---

## USER INTERFACE

Keep UI compact and practical.

### Main layout

* left sidebar: object explorer
* center: SQL editor / result tabs
* bottom or split panel: results / messages / execution plan
* top bar: connection status, current database, theme toggle

### Themes

* light mode
* dark mode

No theme carnival.

---

## MINIMAL PRODUCTIVITY FEATURES

These are allowed because they materially improve workflow:

* query history
* saved snippets
* copy result as CSV/JSON
* refresh object explorer
* open object definition in editor
* quick preview: `SELECT * FROM table LIMIT N`

Do not add:

* dashboards
* charts
* AI assistants
* collaboration
* comments
* notifications
* drag-and-drop vanity features

---

## IMPORTS

Still omit full import workflows from v1.

Exception:

* you may support **simple CSV import into an existing table** only if:

  * column mapping is explicit
  * import runs in controlled batches
  * validation errors are reported clearly
  * transaction behavior is defined

If this risks scope blowout, leave it out.

---

## DEVOPS

### Docker Compose services

* `postgres`
* `backend`
* `frontend`

### Environment variables

* `DB_HOST`
* `DB_PORT`
* `DB_USER`
* `DB_PASSWORD`
* `DB_NAME`
* `JWT_SECRET`
* `QUERY_TIMEOUT_MS`
* `MAX_RESULT_ROWS`

### CI pipeline

Keep it minimal:

* lint
* test
* build
* Docker image build validation

No deployment theater unless deployment target is explicitly defined.

---

## TESTING REQUIREMENTS

Include focused tests for:

* SQL parameterization safety
* metadata retrieval
* inline update logic
* filter builder correctness
* export generation
* transaction handling
* query cancellation behavior

No need for 400 decorative tests that prove nothing.

---

## WHAT TO AVOID

* no ORM
* no full admin console for users/roles
* no support for every PostgreSQL object in existence
* no giant frontend framework unless justified
* no loading entire result sets into memory
* no unsafe identifier handling
* no pretending pooled transactions work magically without session pinning

---

## OUTPUT EXPECTATION

Deliver a system that is:

* secure by default
* efficient with real datasets
* pleasant for technical users
* narrow enough to finish
* strong enough to matter

This should feel like a real engineering tool, not a portfolio prop built to impress people who never open databases.

---

## FINAL BUILD PHILOSOPHY

Every included feature must satisfy at least one of these:

* reduces user friction in real SQL work
* improves safety
* improves performance visibility
* improves maintainability

If it does not, cut it.
