PHASE 5 – OBJECT EXPLORER
1. Route Contract
These are the exact backend routes for Phase 5.

Explorer root
GET /api/explorer/tree

Returns grouped metadata for the full explorer tree.

Query params:

schema optional

includeSystem=false default

Response:

{
  "schemas": [
    {
      "name": "public",
      "owner": "postgres",
      "objects": {
        "tables": [{ "schema": "public", "name": "customers" }],
        "views": [],
        "materializedViews": [],
        "functions": [],
        "triggers": [],
        "sequences": [],
        "domains": [],
        "indexes": []
      }
    }
  ]
}
Schemas list
GET /api/explorer/schemas

Response:

{
  "items": [
    {
      "name": "public",
      "owner": "postgres",
      "isSystem": false
    }
  ]
}
Tables
GET /api/explorer/tables?schema=public

Response:

{
  "items": [
    {
      "schema": "public",
      "name": "customers",
      "type": "table",
      "owner": "postgres",
      "estimatedRows": 20,
      "hasPrimaryKey": true
    }
  ]
}
Views
GET /api/explorer/views?schema=public

Response:

{
  "items": [
    {
      "schema": "public",
      "name": "active_customers",
      "type": "view",
      "owner": "postgres"
    }
  ]
}
Materialized views
GET /api/explorer/materialized-views?schema=public

Response:

{
  "items": [
    {
      "schema": "public",
      "name": "customer_order_summary",
      "type": "materialized_view",
      "owner": "postgres"
    }
  ]
}
Indexes
GET /api/explorer/indexes?schema=public&table=customers

table optional

if omitted, returns all indexes in schema

Response:

{
  "items": [
    {
      "schema": "public",
      "table": "customers",
      "name": "customers_email_idx",
      "isUnique": true,
      "isPrimary": false,
      "definition": "CREATE UNIQUE INDEX ..."
    }
  ]
}
Functions
GET /api/explorer/functions?schema=public

Response:

{
  "items": [
    {
      "schema": "public",
      "name": "touch_updated_at",
      "identityArguments": "",
      "resultType": "trigger",
      "language": "plpgsql"
    }
  ]
}
Triggers
GET /api/explorer/triggers?schema=public&table=customers

table optional

Response:

{
  "items": [
    {
      "schema": "public",
      "table": "customers",
      "name": "customers_set_updated_at",
      "timing": "BEFORE",
      "events": ["UPDATE"],
      "functionName": "touch_updated_at"
    }
  ]
}
Sequences
GET /api/explorer/sequences?schema=public

Response:

{
  "items": [
    {
      "schema": "public",
      "name": "customers_id_seq",
      "dataType": "integer",
      "startValue": "1",
      "minimumValue": "1",
      "maximumValue": "2147483647",
      "increment": "1",
      "cycle": false
    }
  ]
}
Domains
GET /api/explorer/domains?schema=public

Response:

{
  "items": [
    {
      "schema": "public",
      "name": "email_domain",
      "dataType": "text",
      "nullable": true,
      "defaultValue": null,
      "checkClause": "CHECK ..."
    }
  ]
}
Object definition
GET /api/explorer/definition?type=table&schema=public&name=customers

Supported type values:

table

view

materialized_view

index

function

trigger

sequence

domain

Response:

{
  "type": "table",
  "schema": "public",
  "name": "customers",
  "definition": "CREATE TABLE public.customers (...);"
}
Table columns
GET /api/explorer/table-columns?schema=public&table=customers

Response:

{
  "items": [
    {
      "columnName": "id",
      "dataType": "integer",
      "isNullable": false,
      "columnDefault": "nextval('customers_id_seq'::regclass)",
      "isPrimaryKey": true
    }
  ]
}
2. Backend Module Additions
These are the Phase 5-only server additions.

New files
server/src/routes/explorer.ts
server/src/services/explorer.service.ts
server/src/db/explorer.queries.ts
server/src/validators/explorer.validator.ts
server/src/utils/identifier.ts
server/src/types/explorer.ts
3. Validation Rules
Phase 5 must validate identifiers safely before metadata queries touch PostgreSQL. Human beings love turning object names into injection payloads, so we do not indulge that hobby.

Identifier rule
Allowed pattern:

/^[A-Za-z_][A-Za-z0-9_]*$/
Type enum
Allowed:

[
  "table",
  "view",
  "materialized_view",
  "index",
  "function",
  "trigger",
  "sequence",
  "domain"
]
Query param rules
schema: required on object-specific list routes

name: required on definition route

table: optional where applicable

includeSystem: boolean string "true" or "false"

4. Type Definitions
export type ExplorerObjectType =
  | "table"
  | "view"
  | "materialized_view"
  | "index"
  | "function"
  | "trigger"
  | "sequence"
  | "domain";

export interface SchemaItem {
  name: string;
  owner: string;
  isSystem: boolean;
}

export interface TableItem {
  schema: string;
  name: string;
  type: "table";
  owner: string;
  estimatedRows: number | null;
  hasPrimaryKey: boolean;
}

export interface ViewItem {
  schema: string;
  name: string;
  type: "view";
  owner: string;
}

export interface MaterializedViewItem {
  schema: string;
  name: string;
  type: "materialized_view";
  owner: string;
}

export interface IndexItem {
  schema: string;
  table: string;
  name: string;
  isUnique: boolean;
  isPrimary: boolean;
  definition: string;
}

export interface FunctionItem {
  schema: string;
  name: string;
  identityArguments: string;
  resultType: string;
  language: string;
}

export interface TriggerItem {
  schema: string;
  table: string;
  name: string;
  timing: string;
  events: string[];
  functionName: string | null;
}

export interface SequenceItem {
  schema: string;
  name: string;
  dataType: string;
  startValue: string;
  minimumValue: string;
  maximumValue: string;
  increment: string;
  cycle: boolean;
}

export interface DomainItem {
  schema: string;
  name: string;
  dataType: string;
  nullable: boolean;
  defaultValue: string | null;
  checkClause: string | null;
}

export interface ObjectDefinitionResult {
  type: ExplorerObjectType;
  schema: string;
  name: string;
  definition: string;
}
5. Metadata SQL – Implementation Queries
These queries are Phase 5’s core. They use information_schema and pg_catalog, as required by the locked prompt. 


5.1 Schemas
SELECT
  n.nspname AS name,
  pg_catalog.pg_get_userbyid(n.nspowner) AS owner,
  CASE
    WHEN n.nspname IN ('pg_catalog', 'information_schema')
      OR n.nspname LIKE 'pg_toast%'
      OR n.nspname LIKE 'pg_temp_%'
    THEN TRUE
    ELSE FALSE
  END AS is_system
FROM pg_catalog.pg_namespace n
WHERE ($1::boolean = TRUE)
   OR (
        n.nspname NOT IN ('pg_catalog', 'information_schema')
    AND n.nspname NOT LIKE 'pg_toast%'
    AND n.nspname NOT LIKE 'pg_temp_%'
   )
ORDER BY n.nspname;
5.2 Tables
SELECT
  t.table_schema AS schema,
  t.table_name AS name,
  'table' AS type,
  pg_catalog.pg_get_userbyid(c.relowner) AS owner,
  c.reltuples::bigint AS estimated_rows,
  EXISTS (
    SELECT 1
    FROM information_schema.table_constraints tc
    WHERE tc.table_schema = t.table_schema
      AND tc.table_name = t.table_name
      AND tc.constraint_type = 'PRIMARY KEY'
  ) AS has_primary_key
FROM information_schema.tables t
JOIN pg_catalog.pg_class c
  ON c.relname = t.table_name
JOIN pg_catalog.pg_namespace n
  ON n.oid = c.relnamespace
 AND n.nspname = t.table_schema
WHERE t.table_type = 'BASE TABLE'
  AND t.table_schema = $1
ORDER BY t.table_name;
5.3 Views
SELECT
  v.table_schema AS schema,
  v.table_name AS name,
  'view' AS type,
  pg_catalog.pg_get_userbyid(c.relowner) AS owner
FROM information_schema.views v
JOIN pg_catalog.pg_class c
  ON c.relname = v.table_name
JOIN pg_catalog.pg_namespace n
  ON n.oid = c.relnamespace
 AND n.nspname = v.table_schema
WHERE v.table_schema = $1
  AND c.relkind = 'v'
ORDER BY v.table_name;
5.4 Materialized views
SELECT
  n.nspname AS schema,
  c.relname AS name,
  'materialized_view' AS type,
  pg_catalog.pg_get_userbyid(c.relowner) AS owner
FROM pg_catalog.pg_class c
JOIN pg_catalog.pg_namespace n
  ON n.oid = c.relnamespace
WHERE c.relkind = 'm'
  AND n.nspname = $1
ORDER BY c.relname;
5.5 Indexes
SELECT
  schemaname AS schema,
  tablename AS table,
  indexname AS name,
  indexdef ILIKE 'CREATE UNIQUE INDEX%' AS is_unique,
  indexdef ILIKE '%PRIMARY KEY%' AS is_primary,
  indexdef AS definition
FROM pg_catalog.pg_indexes
WHERE schemaname = $1
  AND ($2::text IS NULL OR tablename = $2)
ORDER BY tablename, indexname;
5.6 Functions
SELECT
  n.nspname AS schema,
  p.proname AS name,
  pg_catalog.pg_get_function_identity_arguments(p.oid) AS identity_arguments,
  pg_catalog.pg_get_function_result(p.oid) AS result_type,
  l.lanname AS language
FROM pg_catalog.pg_proc p
JOIN pg_catalog.pg_namespace n
  ON n.oid = p.pronamespace
JOIN pg_catalog.pg_language l
  ON l.oid = p.prolang
WHERE n.nspname = $1
ORDER BY p.proname, pg_catalog.pg_get_function_identity_arguments(p.oid);
5.7 Triggers
SELECT
  event_object_schema AS schema,
  event_object_table AS table,
  trigger_name AS name,
  action_timing AS timing,
  string_to_array(event_manipulation, ',') AS events,
  action_statement AS action_statement
FROM information_schema.triggers
WHERE trigger_schema = $1
  AND ($2::text IS NULL OR event_object_table = $2)
ORDER BY event_object_table, trigger_name;
To extract function name robustly from trigger definition:

SELECT
  n.nspname AS schema,
  c.relname AS table,
  t.tgname AS name,
  CASE
    WHEN (t.tgtype & 2) <> 0 THEN 'BEFORE'
    WHEN (t.tgtype & 64) <> 0 THEN 'INSTEAD OF'
    ELSE 'AFTER'
  END AS timing,
  array_remove(ARRAY[
    CASE WHEN (t.tgtype & 4) <> 0 THEN 'INSERT' END,
    CASE WHEN (t.tgtype & 8) <> 0 THEN 'DELETE' END,
    CASE WHEN (t.tgtype & 16) <> 0 THEN 'UPDATE' END,
    CASE WHEN (t.tgtype & 32) <> 0 THEN 'TRUNCATE' END
  ], NULL) AS events,
  p.proname AS function_name
FROM pg_catalog.pg_trigger t
JOIN pg_catalog.pg_class c
  ON c.oid = t.tgrelid
JOIN pg_catalog.pg_namespace n
  ON n.oid = c.relnamespace
JOIN pg_catalog.pg_proc p
  ON p.oid = t.tgfoid
WHERE NOT t.tgisinternal
  AND n.nspname = $1
  AND ($2::text IS NULL OR c.relname = $2)
ORDER BY c.relname, t.tgname;
Use the second one.

5.8 Sequences
SELECT
  sequence_schema AS schema,
  sequence_name AS name,
  data_type,
  start_value,
  minimum_value,
  maximum_value,
  increment,
  cycle_option = 'YES' AS cycle
FROM information_schema.sequences
WHERE sequence_schema = $1
ORDER BY sequence_name;
5.9 Domains
SELECT
  d.domain_schema AS schema,
  d.domain_name AS name,
  d.data_type,
  d.is_nullable = 'YES' AS nullable,
  d.domain_default AS default_value,
  cc.check_clause
FROM information_schema.domains d
LEFT JOIN information_schema.domain_constraints dc
  ON dc.domain_schema = d.domain_schema
 AND dc.domain_name = d.domain_name
LEFT JOIN information_schema.check_constraints cc
  ON cc.constraint_schema = dc.constraint_schema
 AND cc.constraint_name = dc.constraint_name
WHERE d.domain_schema = $1
ORDER BY d.domain_name;
5.10 Table columns
SELECT
  c.column_name,
  c.data_type,
  c.is_nullable = 'YES' AS is_nullable,
  c.column_default,
  EXISTS (
    SELECT 1
    FROM information_schema.table_constraints tc
    JOIN information_schema.key_column_usage kcu
      ON tc.constraint_name = kcu.constraint_name
     AND tc.table_schema = kcu.table_schema
    WHERE tc.constraint_type = 'PRIMARY KEY'
      AND tc.table_schema = c.table_schema
      AND tc.table_name = c.table_name
      AND kcu.column_name = c.column_name
  ) AS is_primary_key
FROM information_schema.columns c
WHERE c.table_schema = $1
  AND c.table_name = $2
ORDER BY c.ordinal_position;
6. Object Definition Strategy
Each object type needs a real definition fetch path.

6.1 Table definition
Use a generated DDL builder from metadata. PostgreSQL has no single clean built-in SHOW CREATE TABLE, because apparently pain builds character.

Definition assembly sources:

information_schema.columns

information_schema.table_constraints

information_schema.key_column_usage

information_schema.constraint_column_usage

pg_catalog.pg_indexes

Return at least:

column definitions

defaults

nullability

primary key

unique constraints

foreign keys

indexes as separate statements

Output shape
CREATE TABLE "public"."customers" (
  "id" integer NOT NULL DEFAULT nextval('customers_id_seq'::regclass),
  "email" text NOT NULL,
  "name" text NOT NULL,
  CONSTRAINT "customers_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "customers_email_idx" ON "public"."customers" ("email");
6.2 View definition
SELECT pg_catalog.pg_get_viewdef($1::regclass, true) AS definition;
Pass:

`${schema}.${name}`
only after identifier validation.

Wrap returned SQL:

CREATE VIEW "schema"."name" AS
<view_sql>;
6.3 Materialized view definition
SELECT pg_catalog.pg_get_viewdef($1::regclass, true) AS definition;
Wrap as:

CREATE MATERIALIZED VIEW "schema"."name" AS
<sql>;
6.4 Index definition
SELECT pg_catalog.pg_get_indexdef(i.indexrelid) AS definition
FROM pg_catalog.pg_index i
JOIN pg_catalog.pg_class idx ON idx.oid = i.indexrelid
JOIN pg_catalog.pg_namespace n ON n.oid = idx.relnamespace
WHERE n.nspname = $1
  AND idx.relname = $2;
6.5 Function definition
SELECT pg_catalog.pg_get_functiondef(p.oid) AS definition
FROM pg_catalog.pg_proc p
JOIN pg_catalog.pg_namespace n
  ON n.oid = p.pronamespace
WHERE n.nspname = $1
  AND p.proname = $2
ORDER BY p.oid
LIMIT 1;
Note: overloaded functions exist. Safer production route includes identityArguments; Phase 5 contract should therefore support:
GET /api/explorer/definition?type=function&schema=public&name=foo&identityArguments=text,integer

That avoids ambiguity and should be considered mandatory for function definitions.

6.6 Trigger definition
PostgreSQL does not expose a one-call CREATE TRIGGER string for every friendly case, so build from catalogs:

SELECT pg_catalog.pg_get_triggerdef(t.oid, true) AS definition
FROM pg_catalog.pg_trigger t
JOIN pg_catalog.pg_class c ON c.oid = t.tgrelid
JOIN pg_catalog.pg_namespace n ON n.oid = c.relnamespace
WHERE NOT t.tgisinternal
  AND n.nspname = $1
  AND t.tgname = $2
  AND ($3::text IS NULL OR c.relname = $3)
LIMIT 1;
6.7 Sequence definition
SELECT
  'CREATE SEQUENCE '
  || quote_ident(sequence_schema) || '.' || quote_ident(sequence_name)
  || ' AS ' || data_type
  || ' START WITH ' || start_value
  || ' INCREMENT BY ' || increment
  || ' MINVALUE ' || minimum_value
  || ' MAXVALUE ' || maximum_value
  || CASE WHEN cycle_option = 'YES' THEN ' CYCLE' ELSE ' NO CYCLE' END
  || ';' AS definition
FROM information_schema.sequences
WHERE sequence_schema = $1
  AND sequence_name = $2;
6.8 Domain definition
SELECT
  'CREATE DOMAIN '
  || quote_ident(d.domain_schema) || '.' || quote_ident(d.domain_name)
  || ' AS ' || d.data_type
  || CASE WHEN d.domain_default IS NOT NULL THEN ' DEFAULT ' || d.domain_default ELSE '' END
  || CASE WHEN d.is_nullable = 'NO' THEN ' NOT NULL' ELSE '' END
  || CASE WHEN cc.check_clause IS NOT NULL THEN ' CHECK (' || cc.check_clause || ')' ELSE '' END
  || ';' AS definition
FROM information_schema.domains d
LEFT JOIN information_schema.domain_constraints dc
  ON dc.domain_schema = d.domain_schema
 AND dc.domain_name = d.domain_name
LEFT JOIN information_schema.check_constraints cc
  ON cc.constraint_schema = dc.constraint_schema
 AND cc.constraint_name = dc.constraint_name
WHERE d.domain_schema = $1
  AND d.domain_name = $2;
7. Service Layer Contract
interface ExplorerService {
  listSchemas(includeSystem: boolean): Promise<SchemaItem[]>;
  listTables(schema: string): Promise<TableItem[]>;
  listViews(schema: string): Promise<ViewItem[]>;
  listMaterializedViews(schema: string): Promise<MaterializedViewItem[]>;
  listIndexes(schema: string, table?: string): Promise<IndexItem[]>;
  listFunctions(schema: string): Promise<FunctionItem[]>;
  listTriggers(schema: string, table?: string): Promise<TriggerItem[]>;
  listSequences(schema: string): Promise<SequenceItem[]>;
  listDomains(schema: string): Promise<DomainItem[]>;
  listTableColumns(schema: string, table: string): Promise<TableColumnItem[]>;
  getDefinition(input: {
    type: ExplorerObjectType;
    schema: string;
    name: string;
    table?: string;
    identityArguments?: string;
  }): Promise<ObjectDefinitionResult>;
  getTree(input: {
    schema?: string;
    includeSystem: boolean;
  }): Promise<ExplorerTreeResult>;
}
8. Fastify Route Registration Shape
fastify.get("/api/explorer/schemas", schemaValidator, controller.listSchemas);
fastify.get("/api/explorer/tables", tableListValidator, controller.listTables);
fastify.get("/api/explorer/views", schemaValidator, controller.listViews);
fastify.get("/api/explorer/materialized-views", schemaValidator, controller.listMaterializedViews);
fastify.get("/api/explorer/indexes", indexListValidator, controller.listIndexes);
fastify.get("/api/explorer/functions", schemaValidator, controller.listFunctions);
fastify.get("/api/explorer/triggers", triggerListValidator, controller.listTriggers);
fastify.get("/api/explorer/sequences", schemaValidator, controller.listSequences);
fastify.get("/api/explorer/domains", schemaValidator, controller.listDomains);
fastify.get("/api/explorer/table-columns", tableColumnsValidator, controller.listTableColumns);
fastify.get("/api/explorer/definition", definitionValidator, controller.getDefinition);
fastify.get("/api/explorer/tree", treeValidator, controller.getTree);
All routes are protected with auth middleware from Phase 3.

Read-only role:

allowed for all Phase 5 routes

Read-write role:

also allowed for all Phase 5 routes

No mutation routes are part of Phase 5.

9. Tree Assembly Logic
GET /api/explorer/tree

If schema is provided
Return one schema node only:

schema

tables

views

materialized views

indexes

functions

triggers

sequences

domains

If schema is omitted
Return all schemas, each with grouped child arrays.

Assembly order
load schemas

for each schema load child lists

sort all objects alphabetically

return stable shape

To keep it lean and safe:

run child queries sequentially per schema or with bounded concurrency

do not cache forever

TTL cache allowed: 15 to 30 seconds max

10. Metadata Cache Rules
Phase 5 may implement short TTL metadata caching because the master prompt requires it. 


Safe cache scope
Cache only:

schema list

object lists

definitions

Do not cache
auth state

transaction state

query results from arbitrary SQL execution

Cache key examples
schemas:false
tables:public
indexes:public:customers
definition:view:public:active_customers
TTL
15000 // 15 seconds
Invalidate on
future create/drop phase

future refresh request

manual explorer reload from UI

11. Error Contract
Phase 5 errors must follow the existing backend error contract from the master prompt. 


Examples
invalid identifier
{
  "error": "Invalid identifier",
  "code": "VALIDATION_ERROR"
}
unsupported type
{
  "error": "Unsupported object type",
  "code": "VALIDATION_ERROR"
}
object not found
{
  "error": "Object definition not found",
  "code": "NOT_FOUND"
}
internal db failure
{
  "error": "Failed to load explorer metadata",
  "code": "EXPLORER_METADATA_ERROR"
}
No stack traces.
No raw PostgreSQL internals in responses.
Because leaking internals is a charming way to help attackers with their homework.

12. Verification for Phase 5
Required manual verification path from progress.md is:

query metadata from information_schema + pg_catalog 


Verification checklist
GET /api/explorer/schemas

GET /api/explorer/tables?schema=public

GET /api/explorer/views?schema=public

GET /api/explorer/materialized-views?schema=public

GET /api/explorer/functions?schema=public

GET /api/explorer/triggers?schema=public

GET /api/explorer/sequences?schema=public

GET /api/explorer/domains?schema=public

GET /api/explorer/definition?type=table&schema=public&name=customers

GET /api/explorer/tree?schema=public

Completion result
all object groups return

definitions load

no undefined object category remains

explorer contract is now fully specified for backend implementation

PHASE 5 COMPLETED
