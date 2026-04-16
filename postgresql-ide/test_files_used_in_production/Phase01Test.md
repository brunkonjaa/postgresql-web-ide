Phase 1 – Architecture Lock
1. Locked Project Tree
/postgresql-ide
  /client
    /src
      /api
        auth.ts
        explorer.ts
        query.ts
        grid.ts
        history.ts
        snippets.ts
        export.ts
        analysis.ts
        transaction.ts
      /components
        layout/
        explorer/
        editor/
        results/
        grid/
        auth/
        common/
      /hooks
      /types
      /utils
      App.tsx
      main.tsx
    package.json
    vite.config.ts
    tsconfig.json
    Dockerfile

  /server
    /src
      app.ts
      server.ts
      /routes
        auth.ts
        health.ts
        explorer.ts
        query.ts
        grid.ts
        history.ts
        snippets.ts
        export.ts
        analysis.ts
        transaction.ts
      /middleware
        auth.ts
        role.ts
        error-handler.ts
      /services
        auth-service.ts
        explorer-service.ts
        query-service.ts
        grid-service.ts
        history-service.ts
        snippet-service.ts
        export-service.ts
        analysis-service.ts
        transaction-service.ts
      /db
        pool.ts
        metadata-cache.ts
        sessions.ts
      /utils
        env.ts
        errors.ts
        identifiers.ts
        sql-builder.ts
        stream.ts
      /types
        auth.ts
        api.ts
        db.ts
        grid.ts
        transaction.ts
      /validators
        auth.ts
        explorer.ts
        query.ts
        grid.ts
        export.ts
        transaction.ts
      /sql
        metadata.sql
        definitions.sql
    package.json
    tsconfig.json
    Dockerfile

  /docker
    /postgres
      init.sql

  docker-compose.yml
  .env.example
  README.md
2. Locked API Route Map
All routes are versioned under:

/api/v1
Health
Method	Route	Auth	Role	Purpose
GET	/health	No	None	Service health and DB connectivity check
Authentication
Method	Route	Auth	Role	Purpose
POST	/auth/login	No	None	Authenticate user and issue JWT
GET	/auth/me	Yes	Any	Return current user profile and role
Object Explorer
Method	Route	Auth	Role	Purpose
GET	/explorer/schemas	Yes	Any	List visible schemas
GET	/explorer/objects	Yes	Any	List objects in a schema by type
GET	/explorer/object-definition	Yes	Any	Fetch object DDL/source
POST	/explorer/create-object	Yes	Read-write	Create supported object types
POST	/explorer/drop-object	Yes	Read-write	Drop supported object types safely
Query Execution
Method	Route	Auth	Role	Purpose
POST	/query/execute	Yes	Any	Execute SQL or selected SQL
POST	/query/cancel	Yes	Any	Cancel long-running query
GET	/query/history	Yes	Any	Read recent query history
POST	/query/history	Yes	Any	Persist query history entry
Data Grid
Method	Route	Auth	Role	Purpose
POST	/grid/data	Yes	Any	Paginated, sortable, filterable table data
GET	/grid/capabilities	Yes	Any	Detect editable/deletable status and key columns
POST	/grid/update	Yes	Read-write	Inline cell update
POST	/grid/insert	Yes	Read-write	Insert row
POST	/grid/delete	Yes	Read-write	Delete row safely
Snippets
Method	Route	Auth	Role	Purpose
GET	/snippets	Yes	Any	List saved snippets
POST	/snippets	Yes	Any	Save snippet
PUT	/snippets/:id	Yes	Any	Update snippet
DELETE	/snippets/:id	Yes	Any	Delete snippet
Export
Method	Route	Auth	Role	Purpose
POST	/export/csv	Yes	Any	Stream CSV
POST	/export/json	Yes	Any	Stream JSON
POST	/export/sql	Yes	Any	Stream SQL INSERT export
POST	/export/xlsx	Yes	Any	Stream XLSX safely
Query Analysis
Method	Route	Auth	Role	Purpose
POST	/analysis/explain	Yes	Any	Run EXPLAIN
POST	/analysis/explain-analyze	Yes	Any	Run EXPLAIN ANALYZE with explicit warning flag
Transactions
Method	Route	Auth	Role	Purpose
POST	/transaction/begin	Yes	Read-write	Start transaction on pinned connection
POST	/transaction/commit	Yes	Read-write	Commit active transaction
POST	/transaction/rollback	Yes	Read-write	Roll back active transaction
GET	/transaction/status	Yes	Any	Return active transaction state
3. Route Request/Response Contracts
3.1 POST /api/v1/auth/login
Request

{
  "username": "admin",
  "password": "admin123"
}
Response

{
  "token": "jwt-token",
  "user": {
    "id": 1,
    "username": "admin",
    "role": "read_write"
  }
}
3.2 GET /api/v1/auth/me
Response

{
  "user": {
    "id": 1,
    "username": "admin",
    "role": "read_write"
  }
}
3.3 GET /api/v1/explorer/schemas
Response

{
  "schemas": [
    { "name": "public" },
    { "name": "sample" }
  ]
}
3.4 GET /api/v1/explorer/objects?schema=sample&type=table
Allowed type values:

table

view

materialized_view

index

function

trigger

sequence

domain

Response

{
  "schema": "sample",
  "type": "table",
  "objects": [
    {
      "name": "customers",
      "qualifiedName": "sample.customers"
    }
  ]
}
3.5 GET /api/v1/explorer/object-definition?schema=sample&type=table&name=customers
Response

{
  "schema": "sample",
  "type": "table",
  "name": "customers",
  "definition": "CREATE TABLE sample.customers (...)"
}
3.6 POST /api/v1/query/execute
Request

{
  "sql": "SELECT * FROM sample.customers WHERE city = $1",
  "params": ["Dublin"],
  "maxRows": 200,
  "transactionMode": "auto"
}
transactionMode:

auto

session

Response for SELECT

{
  "mode": "select",
  "columns": [
    { "name": "id", "dataType": "integer" },
    { "name": "full_name", "dataType": "text" }
  ],
  "rows": [
    { "id": 1, "full_name": "Alice Doyle" }
  ],
  "rowCount": 1,
  "executionTimeMs": 12,
  "truncated": false,
  "queryId": "q_abc123"
}
Response for mutation

{
  "mode": "mutation",
  "command": "UPDATE",
  "affectedRows": 3,
  "executionTimeMs": 18,
  "queryId": "q_def456"
}
3.7 POST /api/v1/query/cancel
Request

{
  "queryId": "q_abc123"
}
Response

{
  "cancelled": true
}
3.8 POST /api/v1/grid/data
Request

{
  "schema": "sample",
  "table": "customers",
  "page": 1,
  "pageSize": 50,
  "sort": [
    { "column": "created_at", "direction": "desc" }
  ],
  "filters": [
    { "column": "city", "operator": "ILIKE", "value": "%dub%" },
    { "column": "active", "operator": "=", "value": true }
  ]
}
Response

{
  "schema": "sample",
  "table": "customers",
  "columns": [
    { "name": "id", "dataType": "integer", "nullable": false, "editable": false },
    { "name": "full_name", "dataType": "text", "nullable": false, "editable": true }
  ],
  "rows": [
    { "id": 1, "full_name": "Alice Doyle", "city": "Dublin", "active": true }
  ],
  "page": 1,
  "pageSize": 50,
  "totalRows": 128,
  "primaryKey": ["id"],
  "editable": true,
  "deletable": true
}
3.9 GET /api/v1/grid/capabilities?schema=sample&table=customers
Response

{
  "schema": "sample",
  "table": "customers",
  "primaryKey": ["id"],
  "uniqueKeys": [["email"]],
  "editable": true,
  "insertable": true,
  "deletable": true,
  "safeKeyColumns": ["id"]
}
3.10 POST /api/v1/grid/update
Request

{
  "schema": "sample",
  "table": "customers",
  "key": {
    "id": 1
  },
  "changes": {
    "city": "Cork"
  }
}
Response

{
  "updated": true,
  "rowCount": 1
}
3.11 POST /api/v1/grid/insert
Request

{
  "schema": "sample",
  "table": "customers",
  "values": {
    "full_name": "New User",
    "email": "new@example.com",
    "city": "Galway",
    "active": true
  }
}
Response

{
  "inserted": true,
  "rowCount": 1,
  "returning": {
    "id": 21
  }
}
3.12 POST /api/v1/grid/delete
Request

{
  "schema": "sample",
  "table": "customers",
  "key": {
    "id": 21
  }
}
Response

{
  "deleted": true,
  "rowCount": 1
}
3.13 GET /api/v1/query/history
Response

{
  "items": [
    {
      "id": "hist_1",
      "sql": "SELECT * FROM sample.customers",
      "executedAt": "2026-04-15T12:00:00.000Z"
    }
  ]
}
3.14 POST /api/v1/query/history
Request

{
  "sql": "SELECT * FROM sample.orders",
  "summary": "Manual query execution"
}
Response

{
  "saved": true
}
3.15 Snippets
GET /api/v1/snippets
{
  "items": [
    {
      "id": 1,
      "name": "Active customers",
      "sql": "SELECT * FROM sample.customers WHERE active = true",
      "createdAt": "2026-04-15T12:00:00.000Z",
      "updatedAt": "2026-04-15T12:00:00.000Z"
    }
  ]
}
POST /api/v1/snippets
{
  "name": "Recent orders",
  "sql": "SELECT * FROM sample.orders ORDER BY created_at DESC LIMIT 10"
}
PUT /api/v1/snippets/:id
{
  "name": "Recent paid orders",
  "sql": "SELECT * FROM sample.orders WHERE status = 'paid' ORDER BY created_at DESC LIMIT 10"
}
DELETE /api/v1/snippets/:id
{
  "deleted": true
}
3.16 Export
All export routes accept the same selection payload:

{
  "source": {
    "type": "table",
    "schema": "sample",
    "table": "customers"
  },
  "filters": [],
  "sort": [],
  "columns": ["id", "full_name", "email"]
}
Responses are streamed files with content type matching format.

3.17 Analysis
POST /api/v1/analysis/explain
{
  "sql": "SELECT * FROM sample.customers WHERE active = true",
  "params": []
}
Response

{
  "plan": [
    "Seq Scan on customers  (cost=0.00..10.50 rows=3 width=128)"
  ]
}
POST /api/v1/analysis/explain-analyze
{
  "sql": "SELECT * FROM sample.customers WHERE active = true",
  "params": [],
  "confirmExecution": true
}
Response

{
  "plan": [
    "Seq Scan on customers  (cost=0.00..10.50 rows=3 width=128) (actual time=0.020..0.030 rows=3 loops=1)"
  ]
}
3.18 Transactions
POST /api/v1/transaction/begin
{
  "isolationLevel": "read committed"
}
Response

{
  "active": true,
  "transactionId": "tx_123",
  "isolationLevel": "read committed"
}
POST /api/v1/transaction/commit
{
  "transactionId": "tx_123"
}
Response

{
  "committed": true
}
POST /api/v1/transaction/rollback
{
  "transactionId": "tx_123"
}
Response

{
  "rolledBack": true
}
GET /api/v1/transaction/status
Response

{
  "active": true,
  "transactionId": "tx_123",
  "startedAt": "2026-04-15T12:00:00.000Z",
  "isolationLevel": "read committed"
}
4. Locked DB Schema
4.1 Application Tables
These are used by the IDE itself, not by the sample user data.

app_users
CREATE TABLE app_users (
  id BIGSERIAL PRIMARY KEY,
  username TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('read_only', 'read_write')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
Indexes

CREATE UNIQUE INDEX idx_app_users_username ON app_users (username);
saved_snippets
CREATE TABLE saved_snippets (
  id BIGSERIAL PRIMARY KEY,
  user_id BIGINT NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  sql_text TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
Indexes

CREATE INDEX idx_saved_snippets_user_id ON saved_snippets (user_id);
CREATE INDEX idx_saved_snippets_updated_at ON saved_snippets (updated_at DESC);
query_history
CREATE TABLE query_history (
  id BIGSERIAL PRIMARY KEY,
  user_id BIGINT NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
  sql_text TEXT NOT NULL,
  summary TEXT,
  executed_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
Indexes

CREATE INDEX idx_query_history_user_id_executed_at
  ON query_history (user_id, executed_at DESC);
4.2 Sample Schema for Immediate Usability
CREATE SCHEMA IF NOT EXISTS sample;
sample.customers
CREATE TABLE sample.customers (
  id BIGSERIAL PRIMARY KEY,
  full_name TEXT NOT NULL,
  email TEXT NOT NULL UNIQUE,
  city TEXT NOT NULL,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  credit_limit NUMERIC(12,2) NOT NULL DEFAULT 0,
  customer_tier TEXT NOT NULL DEFAULT 'standard',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
Indexes

CREATE UNIQUE INDEX idx_customers_email ON sample.customers (email);
CREATE INDEX idx_customers_city ON sample.customers (city);
CREATE INDEX idx_customers_active_created_at ON sample.customers (active, created_at DESC);
sample.orders
CREATE TABLE sample.orders (
  id BIGSERIAL PRIMARY KEY,
  customer_id BIGINT NOT NULL REFERENCES sample.customers(id) ON DELETE RESTRICT,
  order_number TEXT NOT NULL UNIQUE,
  total_amount NUMERIC(12,2) NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('pending', 'paid', 'cancelled')),
  placed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  notes TEXT
);
Indexes

CREATE UNIQUE INDEX idx_orders_order_number ON sample.orders (order_number);
CREATE INDEX idx_orders_customer_id ON sample.orders (customer_id);
CREATE INDEX idx_orders_status_placed_at ON sample.orders (status, placed_at DESC);
4.3 Optional Explorer Metadata Targets Supported
The explorer must support introspection of these PostgreSQL object categories from information_schema and pg_catalog:

Schemas

Tables

Views

Materialized views

Indexes

Functions

Triggers

Sequences

Domains

No fantasy objects, no trendy nonsense.

4.4 Seed Data Requirements
app_users
At least:

admin / admin123 → role read_write

viewer / viewer123 → role read_only

Passwords will be stored as bcrypt hashes in the init script.

sample.customers
Minimum 20 rows

Varied cities

Mixed active/inactive

Mixed credit limits

Mixed customer tiers

sample.orders
Minimum 20 rows

Spread across customers

Mixed statuses

Mixed totals

Some nullable notes

5. Locked Metadata Query Sources
Need	Source
Schemas	information_schema.schemata
Tables / Views	information_schema.tables
Columns	information_schema.columns
Constraints	information_schema.table_constraints, information_schema.key_column_usage
Functions	pg_proc, pg_namespace
Triggers	information_schema.triggers, pg_trigger
Sequences	information_schema.sequences
Domains	information_schema.domains
Indexes	pg_indexes, pg_class, pg_index, pg_attribute
Object definitions	pg_get_viewdef, pg_get_functiondef, pg_get_indexdef, pg_get_triggerdef
6. Locked Backend Module Structure
6.1 Route Layer
Responsibility: HTTP transport only.

Files:

health.ts

auth.ts

explorer.ts

query.ts

grid.ts

history.ts

snippets.ts

export.ts

analysis.ts

transaction.ts

Rules:

Validate request with Zod

Call service

Return structured JSON or stream

Never embed SQL directly in routes

6.2 Service Layer
Responsibility: business logic and DB orchestration.

Files:

auth-service.ts

explorer-service.ts

query-service.ts

grid-service.ts

history-service.ts

snippet-service.ts

export-service.ts

analysis-service.ts

transaction-service.ts

Rules:

Build SQL safely

Interact with pg.Pool or pinned client

Apply timeout and row caps

Normalize results

6.3 DB Layer
pool.ts
Creates pg.Pool

Applies environment config

Exposes shared pool instance

metadata-cache.ts
Short TTL in-memory cache for explorer metadata

Caches schema/object listings only

Never caches mutable row data

sessions.ts
Tracks query sessions and transaction sessions

Maps user/session → pinned client

Holds active query metadata for cancellation

6.4 Middleware
auth.ts
Verifies JWT

Attaches user to request

role.ts
Enforces read_only / read_write

error-handler.ts
Converts internal exceptions to:

{
  "error": "Readable message",
  "code": "OPTIONAL_CODE"
}
6.5 Validators
Schemas for:

login

query execution

grid fetch

grid update

grid insert

grid delete

export selection

transaction begin/commit/rollback

explorer params

6.6 Utils
env.ts
Parses and validates required env vars:

DB_HOST

DB_PORT

DB_USER

DB_PASSWORD

DB_NAME

JWT_SECRET

QUERY_TIMEOUT_MS

MAX_RESULT_ROWS

errors.ts
App error classes and error codes

identifiers.ts
Strict identifier validation for schema/table/column names

Safe quoting helpers

sql-builder.ts
Shared filter SQL builder

ORDER BY builder

WHERE key builder for safe updates/deletes

stream.ts
Shared helpers for CSV/JSON/SQL/XLSX streaming

7. Locked Frontend ↔ Backend Contract
7.1 Frontend Views
Top Bar
Uses:

GET /auth/me

theme state only

Left Explorer
Uses:

GET /explorer/schemas

GET /explorer/objects

GET /explorer/object-definition

Center SQL Editor
Uses:

POST /query/execute

POST /query/cancel

POST /analysis/explain

POST /analysis/explain-analyze

Bottom Results Panel
Uses:

query result response from /query/execute

analysis result response

history retrieval

Data Grid
Uses:

POST /grid/data

GET /grid/capabilities

POST /grid/update

POST /grid/insert

POST /grid/delete

Snippets Drawer
Uses:

GET /snippets

POST /snippets

PUT /snippets/:id

DELETE /snippets/:id

Export Controls
Uses:

POST /export/csv

POST /export/json

POST /export/sql

POST /export/xlsx

Transaction Controls
Uses:

POST /transaction/begin

POST /transaction/commit

POST /transaction/rollback

GET /transaction/status

7.2 Shared Frontend Data Types
type UserRole = 'read_only' | 'read_write';

type QueryExecuteResponse =
  | {
      mode: 'select';
      columns: Array<{ name: string; dataType: string }>;
      rows: Record<string, unknown>[];
      rowCount: number;
      executionTimeMs: number;
      truncated: boolean;
      queryId: string;
    }
  | {
      mode: 'mutation';
      command: string;
      affectedRows: number;
      executionTimeMs: number;
      queryId: string;
    };

type GridFilter = {
  column: string;
  operator:
    | '=' | '!=' | '>' | '<' | '>=' | '<='
    | 'LIKE' | 'ILIKE'
    | 'IN' | 'BETWEEN'
    | 'IS NULL' | 'IS NOT NULL';
  value?: unknown;
  valueTo?: unknown;
};

type GridSort = {
  column: string;
  direction: 'asc' | 'desc';
};
7.3 Frontend Action Mapping Matrix
Frontend Action	Backend Route
Login	POST /auth/login
Load user	GET /auth/me
Open schemas	GET /explorer/schemas
Expand schema/tables	GET /explorer/objects
Open DDL/source	GET /explorer/object-definition
Run SQL	POST /query/execute
Cancel SQL	POST /query/cancel
Load query history	GET /query/history
Save query history	POST /query/history
Open table in grid	GET /grid/capabilities then POST /grid/data
Edit cell	POST /grid/update
Insert row	POST /grid/insert
Delete row	POST /grid/delete
Save snippet	POST /snippets
Edit snippet	PUT /snippets/:id
Delete snippet	DELETE /snippets/:id
Export file	POST /export/{format}
Explain query	POST /analysis/explain
Explain analyze	POST /analysis/explain-analyze
Begin transaction	POST /transaction/begin
Commit transaction	POST /transaction/commit
Rollback transaction	POST /transaction/rollback
Show tx status	GET /transaction/status
Result: every frontend action is mapped. No gaps.

8. Locked Filter Engine Contract
Supported operators:

=

!=

>

<

>=

<=

LIKE

ILIKE

IN

BETWEEN

IS NULL

IS NOT NULL

Rules:

All column names validated against actual table metadata

All values passed as positional parameters

IN expands to ($1, $2, ...)

BETWEEN requires value and valueTo

Null operators accept no value

Multiple filters combine with AND

No arbitrary SQL fragments from client are accepted

Example generated SQL:

WHERE "city" ILIKE $1
  AND "active" = $2
  AND "credit_limit" BETWEEN $3 AND $4
9. Locked Data Modification Safety Rules
Update/delete operations are allowed only if one of these exists:

primary key

unique key usable as full equality match

Otherwise:

table is marked editable: false

update/delete endpoints reject request

Rules:

keys must cover exactly one row target path

changes cannot include key removal logic

column names validated against metadata

no update/delete allowed against views or materialized views in Phase 1 contract unless later explicitly supported via safe capability detection

10. Locked Transaction Handling Strategy
This is the critical part that people usually fake badly.

10.1 Transaction Session Model
When a user starts a transaction:

Backend checks no active transaction already exists for that user/session

Backend acquires dedicated pg.Client from pg.Pool

Backend executes:

BEGIN
Backend stores transaction session in sessions.ts

Stored session state:

type TransactionSession = {
  transactionId: string;
  userId: number;
  client: PoolClient;
  startedAt: string;
  isolationLevel: 'read committed' | 'repeatable read' | 'serializable';
  active: true;
};
10.2 Query Routing Rule
For /query/execute, /grid/update, /grid/insert, /grid/delete:

if transactionMode = session and user has active transaction:

use pinned PoolClient

otherwise:

use normal pool.query() or short-lived client flow

This guarantees:

BEGIN → all mutation/select statements → COMMIT/ROLLBACK
on the same physical DB connection.

10.3 Commit/Rollback Rule
Commit
use pinned client

execute COMMIT

release client

clear session

Rollback
use pinned client

execute ROLLBACK

release client

clear session

Disconnect/failure
If:

client disconnects

request context dies during active transaction

fatal DB error invalidates transaction

Then backend must:

attempt ROLLBACK

release client

clear session

return inactive status on next /transaction/status

10.4 Active Query Cancellation Model
Each running query gets:

queryId

backend pid from PostgreSQL if available through session client

user/session ownership

Cancellation route:

verifies ownership

issues PostgreSQL cancel using separate connection

marks query as cancelled in server memory

This applies to:

normal pooled queries

pinned transaction queries

11. Locked Error Contract
All backend failures return:

{
  "error": "Readable sanitized message",
  "code": "OPTIONAL_MACHINE_CODE"
}
Examples:

{
  "error": "Authentication failed",
  "code": "AUTH_INVALID"
}
{
  "error": "Unsafe update target",
  "code": "GRID_UNSAFE_TARGET"
}
{
  "error": "Query timed out",
  "code": "QUERY_TIMEOUT"
}
Never returned:

stack traces

SQL internals

raw PostgreSQL error detail beyond safe code/message mapping

credentials

12. Manual Trace Verification
Required flow from progress.md:
login → query → edit → commit

Step 1: Login
Frontend calls:

POST /api/v1/auth/login
Backend validates credentials against app_users, returns JWT and role.

Step 2: Query
Frontend submits:

POST /api/v1/query/execute
for:

SELECT * FROM sample.customers ORDER BY created_at DESC LIMIT 50
Backend uses pooled connection, row cap enforcement, returns rows.

Step 3: Edit
Frontend opens grid:

GET /api/v1/grid/capabilities
POST /api/v1/grid/data
Capabilities detect primary key id, therefore table is safely editable.

User edits city for row id = 1:

POST /api/v1/grid/update
Payload:

{
  "schema": "sample",
  "table": "customers",
  "key": { "id": 1 },
  "changes": { "city": "Cork" }
}
Backend builds safe SQL:

UPDATE "sample"."customers"
SET "city" = $1
WHERE "id" = $2
Step 4: Commit
If in explicit transaction mode:

Frontend starts:

POST /api/v1/transaction/begin
Edit uses pinned session client

Frontend commits:

POST /api/v1/transaction/commit
Backend commits on same connection and releases it.

Verification outcome: full flow is defined end-to-end, and every frontend action maps to a backend route and DB path.

13. Phase 1 Validation Result
Phase 1 completion criteria from progress.md required:

Full system map exists

Every frontend action maps to a backend route

DB schema supports all required features

No undefined components remain

Manual trace exists for login → query → edit → commit

Status: satisfied. 


PHASE 1 COMPLETED
