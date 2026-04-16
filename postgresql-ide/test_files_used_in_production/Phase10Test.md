===== FILE: server/package.json =====
{
  "name": "postgresql-ide-server",
  "version": "1.0.0",
  "private": true,
  "type": "module",
  "scripts": {
    "dev": "tsx watch src/server.ts",
    "build": "tsc -p tsconfig.json",
    "start": "node dist/server.js",
    "test": "vitest run"
  },
  "dependencies": {
    "@fastify/cors": "^10.0.1",
    "@fastify/jwt": "^9.1.0",
    "dotenv": "^16.4.5",
    "exceljs": "^4.4.0",
    "fastify": "^5.0.0",
    "fastify-plugin": "^5.0.1",
    "pg": "^8.13.1",
    "pg-query-stream": "^4.7.0",
    "zod": "^3.23.8"
  },
  "devDependencies": {
    "@types/node": "^22.9.0",
    "tsx": "^4.19.2",
    "typescript": "^5.6.3",
    "vitest": "^2.1.5"
  }
}
===== END FILE =====

===== FILE: server/src/validators/export.ts =====
import { z } from "zod";

const IDENTIFIER_REGEX = /^[A-Za-z_][A-Za-z0-9_]*$/;
const FILE_NAME_REGEX = /^[A-Za-z0-9._-]+$/;

const identifierSchema = z
  .string()
  .min(1)
  .max(63)
  .regex(IDENTIFIER_REGEX, "Invalid identifier");

const scalarValueSchema = z.union([
  z.string(),
  z.number().finite(),
  z.boolean(),
  z.null(),
]);

const sortDirectionSchema = z.enum(["asc", "desc"]);

const filterOperatorSchema = z.enum([
  "=",
  "!=",
  ">",
  "<",
  ">=",
  "<=",
  "LIKE",
  "ILIKE",
  "IN",
  "BETWEEN",
  "IS NULL",
  "IS NOT NULL",
]);

export const exportFormatSchema = z.enum(["csv", "json", "sql", "xlsx"]);

export const exportFilterSchema = z
  .object({
    column: identifierSchema,
    operator: filterOperatorSchema,
    value: z.union([scalarValueSchema, z.array(scalarValueSchema)]).optional(),
    secondValue: scalarValueSchema.optional(),
  })
  .superRefine((filter, ctx) => {
    if (filter.operator === "IS NULL" || filter.operator === "IS NOT NULL") {
      if (typeof filter.value !== "undefined" || typeof filter.secondValue !== "undefined") {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `${filter.operator} must not include values`,
        });
      }
      return;
    }

    if (filter.operator === "BETWEEN") {
      if (typeof filter.value === "undefined" || typeof filter.secondValue === "undefined") {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "BETWEEN requires value and secondValue",
        });
      }
      return;
    }

    if (filter.operator === "IN") {
      if (!Array.isArray(filter.value) || filter.value.length === 0) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: "IN requires a non-empty array value",
        });
      }
      return;
    }

    if (typeof filter.value === "undefined") {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: `${filter.operator} requires value`,
      });
    }
  });

export const exportSortSchema = z.object({
  column: identifierSchema,
  direction: sortDirectionSchema,
});

export const exportRequestSchema = z.object({
  schema: identifierSchema,
  table: identifierSchema,
  columns: z.array(identifierSchema).min(1).optional(),
  filters: z.array(exportFilterSchema).max(25).default([]),
  sort: z.array(exportSortSchema).max(5).default([]),
  fileName: z
    .string()
    .trim()
    .min(1)
    .max(120)
    .regex(FILE_NAME_REGEX, "Invalid file name")
    .optional(),
});

export type ExportFormat = z.infer<typeof exportFormatSchema>;
export type ExportFilter = z.infer<typeof exportFilterSchema>;
export type ExportSort = z.infer<typeof exportSortSchema>;
export type ExportRequest = z.infer<typeof exportRequestSchema>;
===== END FILE =====

===== FILE: server/src/services/export.service.ts =====
import ExcelJS from "exceljs";
import QueryStream from "pg-query-stream";
import type { PoolClient } from "pg";
import { pool } from "../db/pool";
import type { ExportFilter, ExportFormat, ExportRequest, ExportSort } from "../validators/export";

const IDENTIFIER_REGEX = /^[A-Za-z_][A-Za-z0-9_]*$/;
const EXPORT_BATCH_SIZE = 500;
const DEFAULT_EXPORT_MAX_ROWS = 100000;

const OPERATOR_MAP: Record<string, string> = {
  "=": "=",
  "!=": "!=",
  ">": ">",
  "<": "<",
  ">=": ">=",
  "<=": "<=",
  "LIKE": "LIKE",
  "ILIKE": "ILIKE",
};

type ExportQueryParts = {
  sql: string;
  params: unknown[];
  selectedColumns: string[];
};

type ReplyLike = {
  raw: NodeJS.WritableStream & {
    destroy: (error?: Error) => void;
    end: (chunk?: unknown) => void;
    write: (chunk: unknown) => boolean;
  };
  header: (name: string, value: string) => unknown;
};

function assertSafeIdentifier(value: string): void {
  if (!IDENTIFIER_REGEX.test(value)) {
    throw new Error("Invalid identifier");
  }
}

function quoteIdentifier(identifier: string): string {
  assertSafeIdentifier(identifier);
  return `"${identifier}"`;
}

function quoteQualifiedName(schema: string, table: string): string {
  return `${quoteIdentifier(schema)}.${quoteIdentifier(table)}`;
}

function getExportMaxRows(): number {
  const configured = Number(process.env.EXPORT_MAX_ROWS ?? DEFAULT_EXPORT_MAX_ROWS);

  if (!Number.isFinite(configured) || configured <= 0) {
    return DEFAULT_EXPORT_MAX_ROWS;
  }

  return Math.floor(configured);
}

function buildAttachmentFileName(fileName: string, format: ExportFormat): string {
  const baseName = fileName.replace(/\.[A-Za-z0-9]+$/, "").slice(0, 100);
  return `${baseName || "export"}.${format}`;
}

function escapeCsvCell(value: unknown): string {
  if (value === null || value === undefined) {
    return "";
  }

  let text = String(value);

  if (/^[=+\-@]/.test(text)) {
    text = `'${text}`;
  }

  if (/[",

]/.test(text)) {
    return `"${text.replace(/"/g, '""')}"`;
  }

  return text;
}

function toSqlLiteral(value: unknown): string {
  if (value === null || value === undefined) {
    return "NULL";
  }

  if (value instanceof Date) {
    return `'${value.toISOString().replace(/'/g, "''")}'`;
  }

  if (typeof value === "number") {
    if (!Number.isFinite(value)) {
      throw new Error("Cannot export non-finite numeric value");
    }
    return String(value);
  }

  if (typeof value === "boolean") {
    return value ? "TRUE" : "FALSE";
  }

  if (typeof value === "object") {
    return `'${JSON.stringify(value).replace(/'/g, "''")}'::jsonb`;
  }

  return `'${String(value).replace(/'/g, "''")}'`;
}

async function getAvailableColumns(schema: string, table: string): Promise<string[]> {
  const result = await pool.query<{ column_name: string }>(
    `
      SELECT column_name
      FROM information_schema.columns
      WHERE table_schema = $1
        AND table_name = $2
      ORDER BY ordinal_position
    `,
    [schema, table],
  );

  if (result.rowCount === 0) {
    throw new Error("Requested table does not exist or has no visible columns");
  }

  return result.rows.map((row) => row.column_name);
}

async function resolveSelectedColumns(
  schema: string,
  table: string,
  requestedColumns?: string[],
): Promise<string[]> {
  const availableColumns = await getAvailableColumns(schema, table);
  const allowed = new Set(availableColumns);

  if (!requestedColumns || requestedColumns.length === 0) {
    return availableColumns;
  }

  for (const column of requestedColumns) {
    if (!allowed.has(column)) {
      throw new Error(`Unknown column requested for export: ${column}`);
    }
  }

  return requestedColumns;
}

function buildWhereClause(filters: ExportFilter[]): { clause: string; params: unknown[] } {
  if (filters.length === 0) {
    return { clause: "", params: [] };
  }

  const params: unknown[] = [];
  const parts: string[] = [];

  for (const filter of filters) {
    const columnSql = quoteIdentifier(filter.column);

    if (filter.operator === "IS NULL" || filter.operator === "IS NOT NULL") {
      parts.push(`${columnSql} ${filter.operator}`);
      continue;
    }

    if (filter.operator === "IN") {
      const values = Array.isArray(filter.value) ? filter.value : [];

      if (values.length === 0) {
        throw new Error("IN filter requires a non-empty array");
      }

      const placeholders = values.map((value) => {
        params.push(value);
        return `$${params.length}`;
      });

      parts.push(`${columnSql} IN (${placeholders.join(", ")})`);
      continue;
    }

    if (filter.operator === "BETWEEN") {
      params.push(filter.value);
      const firstRef = `$${params.length}`;
      params.push(filter.secondValue);
      const secondRef = `$${params.length}`;
      parts.push(`${columnSql} BETWEEN ${firstRef} AND ${secondRef}`);
      continue;
    }

    const sqlOperator = OPERATOR_MAP[filter.operator];

    if (!sqlOperator) {
      throw new Error(`Unsupported filter operator: ${filter.operator}`);
    }

    params.push(filter.value);
    const valueRef = `$${params.length}`;
    parts.push(`${columnSql} ${sqlOperator} ${valueRef}`);
  }

  return {
    clause: `WHERE ${parts.join(" AND ")}`,
    params,
  };
}

function buildOrderByClause(sort: ExportSort[], selectedColumns: string[]): string {
  if (sort.length === 0) {
    return "";
  }

  const allowed = new Set(selectedColumns);
  const parts: string[] = [];

  for (const item of sort) {
    if (!allowed.has(item.column)) {
      throw new Error(`Cannot sort by unknown or unselected column: ${item.column}`);
    }

    parts.push(`${quoteIdentifier(item.column)} ${item.direction.toUpperCase()}`);
  }

  return `ORDER BY ${parts.join(", ")}`;
}

async function buildExportQuery(request: ExportRequest): Promise<ExportQueryParts> {
  const selectedColumns = await resolveSelectedColumns(request.schema, request.table, request.columns);
  const selectList = selectedColumns.map(quoteIdentifier).join(", ");
  const fromClause = quoteQualifiedName(request.schema, request.table);
  const where = buildWhereClause(request.filters);
  const orderBy = buildOrderByClause(request.sort, selectedColumns);
  const maxRows = getExportMaxRows();
  const limitParamRef = `$${where.params.length + 1}`;

  return {
    sql: [
      `SELECT ${selectList} FROM ${fromClause}`,
      where.clause,
      orderBy,
      `LIMIT ${limitParamRef}`,
    ]
      .filter(Boolean)
      .join(" "),
    params: [...where.params, maxRows],
    selectedColumns,
  };
}

async function createQueryStream(client: PoolClient, request: ExportRequest) {
  const query = await buildExportQuery(request);
  const stream = client.query(
    new QueryStream(query.sql, query.params, {
      batchSize: EXPORT_BATCH_SIZE,
    }),
  );

  return {
    stream,
    selectedColumns: query.selectedColumns,
  };
}

function setDownloadHeaders(reply: ReplyLike, format: ExportFormat, fileName: string): void {
  const resolved = buildAttachmentFileName(fileName, format);

  const contentTypeMap: Record<ExportFormat, string> = {
    csv: "text/csv; charset=utf-8",
    json: "application/json; charset=utf-8",
    sql: "application/sql; charset=utf-8",
    xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  };

  reply.header("Content-Type", contentTypeMap[format]);
  reply.header("Content-Disposition", `attachment; filename="${resolved}"`);
  reply.header("Cache-Control", "no-store");
}

export async function streamCsvExport(reply: ReplyLike, request: ExportRequest): Promise<void> {
  const client = await pool.connect();

  try {
    const { stream, selectedColumns } = await createQueryStream(client, request);

    setDownloadHeaders(reply, "csv", request.fileName ?? `${request.schema}_${request.table}_export`);
    reply.raw.write(`${selectedColumns.map(escapeCsvCell).join(",")}
`);

    for await (const row of stream as AsyncIterable<Record<string, unknown>>) {
      const line = `${selectedColumns.map((column) => escapeCsvCell(row[column])).join(",")}
`;
      reply.raw.write(line);
    }

    reply.raw.end();
  } catch (error) {
    reply.raw.destroy(error as Error);
    throw error;
  } finally {
    client.release();
  }
}

export async function streamJsonExport(reply: ReplyLike, request: ExportRequest): Promise<void> {
  const client = await pool.connect();

  try {
    const { stream } = await createQueryStream(client, request);

    setDownloadHeaders(reply, "json", request.fileName ?? `${request.schema}_${request.table}_export`);
    reply.raw.write("[");

    let first = true;

    for await (const row of stream as AsyncIterable<Record<string, unknown>>) {
      reply.raw.write(`${first ? "" : ","}${JSON.stringify(row)}`);
      first = false;
    }

    reply.raw.write("]");
    reply.raw.end();
  } catch (error) {
    reply.raw.destroy(error as Error);
    throw error;
  } finally {
    client.release();
  }
}

export async function streamSqlInsertExport(reply: ReplyLike, request: ExportRequest): Promise<void> {
  const client = await pool.connect();

  try {
    const { stream, selectedColumns } = await createQueryStream(client, request);
    const qualifiedTable = quoteQualifiedName(request.schema, request.table);
    const columnList = selectedColumns.map(quoteIdentifier).join(", ");

    setDownloadHeaders(reply, "sql", request.fileName ?? `${request.schema}_${request.table}_export`);

    for await (const row of stream as AsyncIterable<Record<string, unknown>>) {
      const values = selectedColumns.map((column) => toSqlLiteral(row[column])).join(", ");
      reply.raw.write(`INSERT INTO ${qualifiedTable} (${columnList}) VALUES (${values});
`);
    }

    reply.raw.end();
  } catch (error) {
    reply.raw.destroy(error as Error);
    throw error;
  } finally {
    client.release();
  }
}

export async function streamXlsxExport(reply: ReplyLike, request: ExportRequest): Promise<void> {
  const client = await pool.connect();

  try {
    const { stream, selectedColumns } = await createQueryStream(client, request);

    setDownloadHeaders(reply, "xlsx", request.fileName ?? `${request.schema}_${request.table}_export`);

    const workbook = new ExcelJS.stream.xlsx.WorkbookWriter({
      stream: reply.raw,
      useStyles: false,
      useSharedStrings: false,
    });

    const worksheet = workbook.addWorksheet("Export");
    worksheet.columns = selectedColumns.map((column) => ({
      header: column,
      key: column,
    }));

    for await (const row of stream as AsyncIterable<Record<string, unknown>>) {
      worksheet.addRow(row).commit();
    }

    worksheet.commit();
    await workbook.commit();
  } catch (error) {
    reply.raw.destroy(error as Error);
    throw error;
  } finally {
    client.release();
  }
}

export async function exportTableData(
  reply: ReplyLike,
  format: ExportFormat,
  request: ExportRequest,
): Promise<void> {
  if (format === "csv") {
    await streamCsvExport(reply, request);
    return;
  }

  if (format === "json") {
    await streamJsonExport(reply, request);
    return;
  }

  if (format === "sql") {
    await streamSqlInsertExport(reply, request);
    return;
  }

  if (format === "xlsx") {
    await streamXlsxExport(reply, request);
    return;
  }

  throw new Error(`Unsupported export format: ${format}`);
}
===== END FILE =====

===== FILE: server/src/routes/export.ts =====
import type { FastifyPluginAsync } from "fastify";
import { ZodError } from "zod";
import { exportTableData } from "../services/export.service";
import { exportFormatSchema, exportRequestSchema } from "../validators/export";

const exportRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.post(
    "/api/v1/export/:format",
    {
      preHandler: [fastify.authenticate],
    },
    async (request, reply) => {
      try {
        const format = exportFormatSchema.parse((request.params as { format?: string }).format);
        const body = exportRequestSchema.parse(request.body);

        await exportTableData(reply, format, body);
        return reply;
      } catch (error) {
        if (error instanceof ZodError) {
          return reply.code(400).send({
            error: "Invalid export request",
            code: "EXPORT_VALIDATION_ERROR",
          });
        }

        request.log.error(error);

        if (!reply.sent) {
          return reply.code(400).send({
            error: "Export failed",
            code: "EXPORT_FAILED",
          });
        }

        reply.raw.destroy(error as Error);
        return reply;
      }
    },
  );
};

export default exportRoutes;
===== END FILE =====

===== FILE: progress.md =====
# PostgreSQL IDE – Progress Playbook (Linear Execution Model)

## Purpose

This document defines a strict, linear execution path from 0 → 100 for building a production-grade PostgreSQL IDE.

No jumping between phases.
No parallel chaos.
Each phase unlocks the next.

Rules:

* Work strictly top → bottom
* A phase is ONLY complete when its validation passes
* No partial completion allowed
* After each session → update status

Execution note:

* Always read both DONE and TO DO before starting
* Treat DONE phases as locked project state
* Do NOT re-implement a DONE phase unless the current active phase requires fixing a verified dependency-critical inconsistency

...

## GLOBAL RULE (NON-NEGOTIABLE)

If a phase fails verification → go back immediately. No progressing.

---

# EXECUTION FLOW (STRICT ORDER)

## Phase 1 – Architecture Lock

### Tasks

* [ ] Define ALL API routes (full list, no gaps)
* [ ] Define DB schema (tables, indexes, seed data)
* [ ] Define backend module structure
* [ ] Define frontend ↔ backend contract
* [ ] Define transaction handling strategy (connection pinning)

### Completion Criteria

* Full system map exists
* Every frontend action maps to a backend route
* DB schema supports all required features
* No undefined components remain

### Verification

* Manually trace 1 full flow:
  login → query → edit → commit

---

## Phase 2 – Backend Core Foundation

### Tasks

* [ ] Fastify server setup
* [ ] Environment config loader (.env)
* [ ] PostgreSQL pool (pg.Pool)
* [ ] Global error handler (sanitized responses)

### Completion Criteria

* Server starts without crash
* DB connection succeeds
* Errors return structured JSON

### Verification

* Start server
* Hit health endpoint

---

## Phase 3 – Authentication System

### Tasks

* [ ] Login endpoint
* [ ] JWT generation
* [ ] Auth middleware
* [ ] Role enforcement (read-only / read-write)

### Completion Criteria

* Login returns valid token
* Protected routes reject unauthorized access
* Roles correctly restrict actions

### Verification

* Login → access protected route → validate role behavior

---

## Phase 4 – Query Execution Engine

### Tasks

* [ ] Execute SQL endpoint
* [ ] Parameterized query system
* [ ] Query timeout enforcement
* [ ] Query cancellation support

### Completion Criteria

* Queries execute correctly
* Long queries are stopped
* No raw SQL injection possible

### Verification

* Run SELECT, INSERT, UPDATE
* Trigger timeout manually

---

## Phase 5 – Object Explorer

### Tasks

* [ ] List schemas
* [ ] List tables
* [ ] List views / materialized views
* [ ] List functions
* [ ] List triggers
* [ ] List sequences
* [ ] List domains
* [ ] Fetch object definitions

### Completion Criteria

* All objects visible per schema
* Definitions load correctly

### Verification

* Query metadata from information_schema + pg_catalog

---

## Phase 6 – Filter Engine

### Tasks

* [ ] Implement operators (=, !=, >, <, >=, <=)
* [ ] LIKE / ILIKE
* [ ] IN / BETWEEN
* [ ] IS NULL / IS NOT NULL
* [ ] Safe SQL builder
* [ ] Parameter injection

### Completion Criteria

* Filters generate valid SQL
* No string concatenation vulnerabilities

### Verification

* Generate SQL + run against DB

---

## Phase 7 – Data Grid Backend

### Tasks

* [ ] Pagination (server-side)
* [ ] Sorting
* [ ] Filtering integration
* [ ] Detect primary/unique key
* [ ] Safe WHERE clause generation

### Completion Criteria

* Only paginated data returned
* Sorting + filtering works together

### Verification

* Fetch pages with filters + sorting

---

## Phase 8 – Data Modification Engine

### Tasks

* [ ] Inline update logic
* [ ] Insert row logic
* [ ] Delete row logic
* [ ] Safety checks (disable unsafe ops)

### Completion Criteria

* Updates affect correct rows only
* Unsafe operations blocked

### Verification

* Modify rows and confirm DB state

---

## Phase 9 – Query History & Snippets

### Tasks

* [ ] Store recent queries
* [ ] Save snippets

### Completion Criteria

* Queries persist during session
* Snippets reusable

### Verification

* Execute → retrieve history

---

## Phase 10 – Export System

### Tasks

* [ ] CSV export (streaming)
* [ ] JSON export
* [ ] SQL INSERT export
* [ ] XLSX export (safe)

### Completion Criteria

* Large datasets do not crash system
* Files are valid

### Verification

* Export large dataset

---

## Phase 11 – Query Analysis

### Tasks

* [ ] EXPLAIN
* [ ] EXPLAIN ANALYZE (with warning)

### Completion Criteria

* Plans returned correctly

### Verification

* Run explain on sample queries

---

## Phase 12 – Transaction System

### Tasks

* [ ] BEGIN
* [ ] COMMIT
* [ ] ROLLBACK
* [ ] Connection pinning
* [ ] Auto rollback on failure/disconnect

### Completion Criteria

* Same connection used across transaction
* Rollback works reliably

### Verification

* Begin → modify → rollback → confirm state

---

## Phase 13 – Frontend Core

### Tasks

* [ ] Layout (explorer / editor / results)
* [ ] Monaco editor integration
* [ ] API wiring

### Completion Criteria

* UI loads without crash
* Editor executes queries

### Verification

* Run query from UI

---

## Phase 14 – Frontend Data Grid

### Tasks

* [ ] Table rendering (TanStack)
* [ ] Inline edit UI
* [ ] Filtering UI

### Completion Criteria

* UI reflects backend correctly

### Verification

* Edit → save → DB updated

---

## Phase 15 – Testing

### Tasks

* [ ] SQL safety tests
* [ ] Filter tests
* [ ] Transaction tests
* [ ] API tests

### Completion Criteria

* Tests fail on incorrect logic
* Tests pass on correct system

### Verification

* Run npm test

---

## Phase 16 – Docker & Deployment

### Tasks

* [ ] Backend Dockerfile
* [ ] Frontend Dockerfile
* [ ] docker-compose
* [ ] DB init script (schema + seed)

### Completion Criteria

* System runs via docker-compose only
* DB auto-initialized

### Verification

* docker-compose up --build
* Confirm all services start successfully
* Confirm backend connects to PostgreSQL
* Confirm database schema and seed data load correctly

---

## Phase 17 – Final Validation

### Tasks

* [ ] Full system run check
* [ ] No crashes
* [ ] All features verified

### Completion Criteria

* Everything works end-to-end

### Verification

* Full manual walkthrough

---

**PHASE 10 COMPLETED**
