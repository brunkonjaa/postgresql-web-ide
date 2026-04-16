Phase 7 deliverable
Files added or updated for this phase
server/src/types/data-grid.ts
server/src/validators/data-grid.ts
server/src/services/data-grid.service.ts
server/src/routes/data-grid.ts
server/src/routes/index.ts
===== FILE: server/src/types/data-grid.ts =====

export type GridColumnType =
  | 'text'
  | 'number'
  | 'boolean'
  | 'date'
  | 'datetime'
  | 'time'
  | 'json'
  | 'uuid'
  | 'unknown';

export type GridFilterOperator =
  | '='
  | '!='
  | '>'
  | '<'
  | '>='
  | '<='
  | 'LIKE'
  | 'ILIKE'
  | 'IN'
  | 'BETWEEN'
  | 'IS NULL'
  | 'IS NOT NULL';

export interface GridColumn {
  name: string;
  dbType: string;
  gridType: GridColumnType;
  nullable: boolean;
  defaultValue: string | null;
  ordinalPosition: number;
}

export interface GridSort {
  column: string;
  direction: 'asc' | 'desc';
}

export interface GridFilter {
  column: string;
  operator: GridFilterOperator;
  value?: unknown;
  valueTo?: unknown;
  values?: unknown[];
}

export interface GridRowIdentity {
  mode: 'primary' | 'unique' | 'none';
  columns: string[];
  canUpdate: boolean;
  canDelete: boolean;
}

export interface GridQueryInput {
  schema: string;
  table: string;
  page: number;
  pageSize: number;
  sorts: GridSort[];
  filters: GridFilter[];
}

export interface GridQueryResult {
  schema: string;
  table: string;
  page: number;
  pageSize: number;
  totalRows: number;
  totalPages: number;
  columns: GridColumn[];
  rowIdentity: GridRowIdentity;
  rows: Record<string, unknown>[];
}
===== END FILE =====

===== FILE: server/src/validators/data-grid.ts =====

import { z } from 'zod';

const IDENTIFIER_REGEX = /^[A-Za-z_][A-Za-z0-9_$]*$/;

const identifierSchema = z
  .string()
  .min(1)
  .max(63)
  .regex(IDENTIFIER_REGEX, 'Invalid SQL identifier');

export const gridParamsSchema = z.object({
  schema: identifierSchema,
  table: identifierSchema,
});

export const gridSortSchema = z.object({
  column: identifierSchema,
  direction: z.enum(['asc', 'desc']).default('asc'),
});

export const gridFilterSchema = z
  .object({
    column: identifierSchema,
    operator: z.enum([
      '=',
      '!=',
      '>',
      '<',
      '>=',
      '<=',
      'LIKE',
      'ILIKE',
      'IN',
      'BETWEEN',
      'IS NULL',
      'IS NOT NULL',
    ]),
    value: z.unknown().optional(),
    valueTo: z.unknown().optional(),
    values: z.array(z.unknown()).optional(),
  })
  .superRefine((filter, ctx) => {
    if (filter.operator === 'IN') {
      if (!Array.isArray(filter.values) || filter.values.length === 0) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'IN filter requires a non-empty values array',
          path: ['values'],
        });
      }
    }

    if (filter.operator === 'BETWEEN') {
      if (typeof filter.value === 'undefined' || typeof filter.valueTo === 'undefined') {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: 'BETWEEN filter requires value and valueTo',
        });
      }
    }

    if (
      !['IN', 'BETWEEN', 'IS NULL', 'IS NOT NULL'].includes(filter.operator) &&
      typeof filter.value === 'undefined'
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: `${filter.operator} filter requires value`,
        path: ['value'],
      });
    }
  });

export const gridQueryBodySchema = z.object({
  page: z.number().int().min(1).default(1),
  pageSize: z.number().int().min(1).max(200).default(50),
  sorts: z.array(gridSortSchema).max(3).default([]),
  filters: z.array(gridFilterSchema).max(20).default([]),
});

export type GridParamsInput = z.infer<typeof gridParamsSchema>;
export type GridQueryBodyInput = z.infer<typeof gridQueryBodySchema>;
===== END FILE =====

===== FILE: server/src/services/data-grid.service.ts =====

import type { Pool } from 'pg';
import type {
  GridColumn,
  GridColumnType,
  GridFilter,
  GridQueryInput,
  GridQueryResult,
  GridRowIdentity,
  GridSort,
} from '../types/data-grid.js';

interface FilterBuildResult {
  clause: string;
  params: unknown[];
}

interface CountResultRow {
  total: string;
}

interface ColumnRow {
  column_name: string;
  data_type: string;
  udt_name: string;
  is_nullable: 'YES' | 'NO';
  column_default: string | null;
  ordinal_position: number;
}

interface KeyRow {
  constraint_name: string;
  constraint_type: 'PRIMARY KEY' | 'UNIQUE';
  column_name: string;
  ordinal_position: number;
}

const IDENTIFIER_REGEX = /^[A-Za-z_][A-Za-z0-9_$]*$/;

function assertIdentifier(value: string): void {
  if (!IDENTIFIER_REGEX.test(value)) {
    throw new Error('Invalid identifier');
  }
}

function quoteIdentifier(value: string): string {
  assertIdentifier(value);
  return `"${value.replace(/"/g, '""')}"`;
}

function mapGridType(dataType: string, udtName: string): GridColumnType {
  const normalized = dataType.toLowerCase();
  const udt = udtName.toLowerCase();

  if (
    normalized.includes('int') ||
    normalized === 'numeric' ||
    normalized === 'decimal' ||
    normalized === 'real' ||
    normalized === 'double precision' ||
    normalized === 'smallint' ||
    normalized === 'bigint'
  ) {
    return 'number';
  }

  if (normalized === 'boolean') {
    return 'boolean';
  }

  if (normalized === 'date') {
    return 'date';
  }

  if (normalized.includes('timestamp')) {
    return 'datetime';
  }

  if (normalized === 'time without time zone' || normalized === 'time with time zone') {
    return 'time';
  }

  if (normalized === 'json' || normalized === 'jsonb') {
    return 'json';
  }

  if (udt === 'uuid') {
    return 'uuid';
  }

  if (
    normalized.includes('char') ||
    normalized.includes('text') ||
    normalized === 'character varying' ||
    normalized === 'character'
  ) {
    return 'text';
  }

  return 'unknown';
}

async function getColumns(pool: Pool, schema: string, table: string): Promise<GridColumn[]> {
  const sql = `
    SELECT
      c.column_name,
      c.data_type,
      c.udt_name,
      c.is_nullable,
      c.column_default,
      c.ordinal_position
    FROM information_schema.columns c
    WHERE c.table_schema = $1
      AND c.table_name = $2
    ORDER BY c.ordinal_position ASC
  `;

  const result = await pool.query<ColumnRow>(sql, [schema, table]);

  return result.rows.map((row) => ({
    name: row.column_name,
    dbType: row.data_type,
    gridType: mapGridType(row.data_type, row.udt_name),
    nullable: row.is_nullable === 'YES',
    defaultValue: row.column_default,
    ordinalPosition: row.ordinal_position,
  }));
}

async function getRowIdentity(pool: Pool, schema: string, table: string): Promise<GridRowIdentity> {
  const sql = `
    SELECT
      tc.constraint_name,
      tc.constraint_type,
      kcu.column_name,
      kcu.ordinal_position
    FROM information_schema.table_constraints tc
    JOIN information_schema.key_column_usage kcu
      ON tc.constraint_name = kcu.constraint_name
     AND tc.table_schema = kcu.table_schema
     AND tc.table_name = kcu.table_name
    WHERE tc.table_schema = $1
      AND tc.table_name = $2
      AND tc.constraint_type IN ('PRIMARY KEY', 'UNIQUE')
    ORDER BY
      CASE tc.constraint_type
        WHEN 'PRIMARY KEY' THEN 0
        ELSE 1
      END,
      tc.constraint_name ASC,
      kcu.ordinal_position ASC
  `;

  const result = await pool.query<KeyRow>(sql, [schema, table]);

  if (result.rows.length === 0) {
    return {
      mode: 'none',
      columns: [],
      canUpdate: false,
      canDelete: false,
    };
  }

  const grouped = new Map<string, { type: 'PRIMARY KEY' | 'UNIQUE'; columns: string[] }>();

  for (const row of result.rows) {
    const existing = grouped.get(row.constraint_name);
    if (existing) {
      existing.columns.push(row.column_name);
      continue;
    }

    grouped.set(row.constraint_name, {
      type: row.constraint_type,
      columns: [row.column_name],
    });
  }

  for (const [, group] of grouped) {
    if (group.type === 'PRIMARY KEY') {
      return {
        mode: 'primary',
        columns: group.columns,
        canUpdate: true,
        canDelete: true,
      };
    }
  }

  const firstUnique = Array.from(grouped.values()).find((group) => group.type === 'UNIQUE');

  if (!firstUnique) {
    return {
      mode: 'none',
      columns: [],
      canUpdate: false,
      canDelete: false,
    };
  }

  return {
    mode: 'unique',
    columns: firstUnique.columns,
    canUpdate: true,
    canDelete: true,
  };
}

function getColumnMap(columns: GridColumn[]): Map<string, GridColumn> {
  return new Map(columns.map((column) => [column.name, column]));
}

function normalizeFilterValue(column: GridColumn, value: unknown): unknown {
  if (value === null || typeof value === 'undefined') {
    return value;
  }

  switch (column.gridType) {
    case 'number':
      if (typeof value === 'number') {
        return value;
      }
      if (typeof value === 'string' && value.trim() !== '') {
        const parsed = Number(value);
        if (!Number.isNaN(parsed)) {
          return parsed;
        }
      }
      break;

    case 'boolean':
      if (typeof value === 'boolean') {
        return value;
      }
      if (typeof value === 'string') {
        const lower = value.trim().toLowerCase();
        if (lower === 'true') {
          return true;
        }
        if (lower === 'false') {
          return false;
        }
      }
      break;

    default:
      return value;
  }

  return value;
}

function buildFilterClause(filters: GridFilter[], columnMap: Map<string, GridColumn>): FilterBuildResult {
  if (filters.length === 0) {
    return { clause: '', params: [] };
  }

  const params: unknown[] = [];
  const clauses: string[] = [];

  for (const filter of filters) {
    const column = columnMap.get(filter.column);

    if (!column) {
      throw new Error(`Unknown filter column: ${filter.column}`);
    }

    const columnSql = quoteIdentifier(filter.column);

    switch (filter.operator) {
      case '=':
      case '!=':
      case '>':
      case '<':
      case '>=':
      case '<=':
      case 'LIKE':
      case 'ILIKE': {
        params.push(normalizeFilterValue(column, filter.value));
        clauses.push(`${columnSql} ${filter.operator} $${params.length}`);
        break;
      }

      case 'IN': {
        const values = Array.isArray(filter.values) ? filter.values : [];
        if (values.length === 0) {
          throw new Error(`IN filter for ${filter.column} requires non-empty values`);
        }

        const placeholders = values.map((value) => {
          params.push(normalizeFilterValue(column, value));
          return `$${params.length}`;
        });

        clauses.push(`${columnSql} IN (${placeholders.join(', ')})`);
        break;
      }

      case 'BETWEEN': {
        params.push(normalizeFilterValue(column, filter.value));
        const startRef = `$${params.length}`;
        params.push(normalizeFilterValue(column, filter.valueTo));
        const endRef = `$${params.length}`;
        clauses.push(`${columnSql} BETWEEN ${startRef} AND ${endRef}`);
        break;
      }

      case 'IS NULL':
      case 'IS NOT NULL': {
        clauses.push(`${columnSql} ${filter.operator}`);
        break;
      }

      default:
        throw new Error(`Unsupported operator: ${String(filter.operator)}`);
    }
  }

  return {
    clause: clauses.length > 0 ? `WHERE ${clauses.join(' AND ')}` : '',
    params,
  };
}

function buildOrderByClause(sorts: GridSort[], columnMap: Map<string, GridColumn>): string {
  if (sorts.length === 0) {
    return '';
  }

  const parts: string[] = [];

  for (const sort of sorts) {
    if (!columnMap.has(sort.column)) {
      throw new Error(`Unknown sort column: ${sort.column}`);
    }

    const direction = sort.direction.toUpperCase() === 'DESC' ? 'DESC' : 'ASC';
    parts.push(`${quoteIdentifier(sort.column)} ${direction}`);
  }

  return parts.length > 0 ? `ORDER BY ${parts.join(', ')}` : '';
}

function buildPaginationClause(page: number, pageSize: number, baseParamCount: number): {
  clause: string;
  params: number[];
} {
  const offset = (page - 1) * pageSize;
  return {
    clause: `LIMIT $${baseParamCount + 1} OFFSET $${baseParamCount + 2}`,
    params: [pageSize, offset],
  };
}

export async function queryTableGrid(pool: Pool, input: GridQueryInput): Promise<GridQueryResult> {
  const schema = input.schema;
  const table = input.table;

  assertIdentifier(schema);
  assertIdentifier(table);

  const columns = await getColumns(pool, schema, table);

  if (columns.length === 0) {
    throw new Error('Table not found or has no visible columns');
  }

  const columnMap = getColumnMap(columns);
  const rowIdentity = await getRowIdentity(pool, schema, table);
  const where = buildFilterClause(input.filters, columnMap);
  const orderBy = buildOrderByClause(input.sorts, columnMap);

  const tableSql = `${quoteIdentifier(schema)}.${quoteIdentifier(table)}`;

  const countSql = `
    SELECT COUNT(*)::text AS total
    FROM ${tableSql}
    ${where.clause}
  `;

  const countResult = await pool.query<CountResultRow>(countSql, where.params);
  const totalRows = Number(countResult.rows[0]?.total ?? '0');

  const pagination = buildPaginationClause(input.page, input.pageSize, where.params.length);

  const dataSql = `
    SELECT *
    FROM ${tableSql}
    ${where.clause}
    ${orderBy}
    ${pagination.clause}
  `;

  const dataParams = [...where.params, ...pagination.params];
  const dataResult = await pool.query<Record<string, unknown>>(dataSql, dataParams);

  return {
    schema,
    table,
    page: input.page,
    pageSize: input.pageSize,
    totalRows,
    totalPages: totalRows === 0 ? 0 : Math.ceil(totalRows / input.pageSize),
    columns,
    rowIdentity,
    rows: dataResult.rows,
  };
}

export async function getTableGridMeta(
  pool: Pool,
  schema: string,
  table: string,
): Promise<{
  schema: string;
  table: string;
  columns: GridColumn[];
  rowIdentity: GridRowIdentity;
}> {
  assertIdentifier(schema);
  assertIdentifier(table);

  const columns = await getColumns(pool, schema, table);

  if (columns.length === 0) {
    throw new Error('Table not found or has no visible columns');
  }

  const rowIdentity = await getRowIdentity(pool, schema, table);

  return {
    schema,
    table,
    columns,
    rowIdentity,
  };
}
===== END FILE =====

===== FILE: server/src/routes/data-grid.ts =====

import type { FastifyPluginAsync } from 'fastify';
import { ZodError } from 'zod';
import { pool } from '../db/pool.js';
import { getTableGridMeta, queryTableGrid } from '../services/data-grid.service.js';
import { gridParamsSchema, gridQueryBodySchema } from '../validators/data-grid.js';

function toSafeError(error: unknown): { statusCode: number; body: { error: string; code?: string } } {
  if (error instanceof ZodError) {
    return {
      statusCode: 400,
      body: {
        error: 'Invalid request',
        code: 'VALIDATION_ERROR',
      },
    };
  }

  if (error instanceof Error) {
    if (
      error.message.includes('Invalid identifier') ||
      error.message.includes('Unknown filter column') ||
      error.message.includes('Unknown sort column') ||
      error.message.includes('requires non-empty values') ||
      error.message.includes('Table not found')
    ) {
      return {
        statusCode: 400,
        body: {
          error: error.message,
          code: 'BAD_REQUEST',
        },
      };
    }
  }

  return {
    statusCode: 500,
    body: {
      error: 'Failed to load grid data',
      code: 'GRID_QUERY_FAILED',
    },
  };
}

const dataGridRoutes: FastifyPluginAsync = async (app) => {
  app.get('/:schema/:table/meta', async (request, reply) => {
    try {
      const { schema, table } = gridParamsSchema.parse(request.params);
      const result = await getTableGridMeta(pool, schema, table);
      return reply.send(result);
    } catch (error) {
      const safe = toSafeError(error);
      return reply.status(safe.statusCode).send(safe.body);
    }
  });

  app.post('/:schema/:table/query', async (request, reply) => {
    try {
      const { schema, table } = gridParamsSchema.parse(request.params);
      const body = gridQueryBodySchema.parse(request.body ?? {});

      const result = await queryTableGrid(pool, {
        schema,
        table,
        page: body.page,
        pageSize: body.pageSize,
        sorts: body.sorts,
        filters: body.filters,
      });

      return reply.send(result);
    } catch (error) {
      const safe = toSafeError(error);
      return reply.status(safe.statusCode).send(safe.body);
    }
  });
};

export default dataGridRoutes;
===== END FILE =====

===== FILE: server/src/routes/index.ts =====

import type { FastifyPluginAsync } from 'fastify';
import dataGridRoutes from './data-grid.js';

const routes: FastifyPluginAsync = async (app) => {
  app.register(dataGridRoutes, { prefix: '/api/grid' });
};

export default routes;
===== END FILE =====

What this phase now covers
Server-side pagination via LIMIT/OFFSET

Server-side sorting with validated column names only

Filter integration with safe AND-combined SQL generation

Primary key / unique key detection

Safe row-identity metadata for later update/delete work in Phase 8

Unsafe table mutation detection basis

if no PK/unique key exists, response returns:

mode: "none"

canUpdate: false

canDelete: false

API surface for Phase 7
1. Get grid metadata
GET /api/grid/:schema/:table/meta

Response:

{
  "schema": "app",
  "table": "customers",
  "columns": [
    {
      "name": "id",
      "dbType": "integer",
      "gridType": "number",
      "nullable": false,
      "defaultValue": "nextval('app.customers_id_seq'::regclass)",
      "ordinalPosition": 1
    }
  ],
  "rowIdentity": {
    "mode": "primary",
    "columns": ["id"],
    "canUpdate": true,
    "canDelete": true
  }
}
2. Query paginated grid data
POST /api/grid/:schema/:table/query

Request:

{
  "page": 1,
  "pageSize": 50,
  "sorts": [
    { "column": "created_at", "direction": "desc" }
  ],
  "filters": [
    { "column": "status", "operator": "=", "value": "active" },
    { "column": "email", "operator": "ILIKE", "value": "%gmail.com%" }
  ]
}
Response:

{
  "schema": "app",
  "table": "customers",
  "page": 1,
  "pageSize": 50,
  "totalRows": 17,
  "totalPages": 1,
  "columns": [],
  "rowIdentity": {
    "mode": "primary",
    "columns": ["id"],
    "canUpdate": true,
    "canDelete": true
  },
  "rows": []
}
Verification for this phase
Manual verification path, because apparently humans enjoy proving the obvious:

Call GET /api/grid/app/customers/meta

Confirm columns are returned

Confirm PK or unique columns are detected

Call POST /api/grid/app/customers/query

Test:

page 1 / page 2

sort by a real column

filter with =, ILIKE, BETWEEN, IN

Confirm:

row count is correct

returned rows are paginated

invalid sort/filter column is rejected

tables without PK/unique key return canUpdate: false, canDelete: false

