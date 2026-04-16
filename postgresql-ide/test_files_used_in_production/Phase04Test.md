Phase 4 implementation
1. New file: server/src/validators/query.ts
import { z } from 'zod';

const primitiveParamSchema = z.union([
  z.string(),
  z.number().finite(),
  z.boolean(),
  z.null(),
  z.array(z.union([z.string(), z.number().finite(), z.boolean(), z.null()])),
]);

export const executeQuerySchema = z.object({
  sql: z.string().min(1).max(100_000),
  params: z.array(primitiveParamSchema).max(500).default([]),
  confirmDangerous: z.boolean().optional().default(false),
});

export const cancelQueryParamsSchema = z.object({
  executionId: z.string().min(1).max(128),
});

export type ExecuteQueryInput = z.infer<typeof executeQuerySchema>;
export type CancelQueryParamsInput = z.infer<typeof cancelQueryParamsSchema>;
2. New file: server/src/utils/sqlSafety.ts
const READ_ONLY_KEYWORDS = new Set([
  'SELECT',
  'WITH',
  'SHOW',
  'EXPLAIN',
  'VALUES',
]);

const WRITE_KEYWORDS = new Set([
  'INSERT',
  'UPDATE',
  'DELETE',
  'MERGE',
  'UPSERT',
  'CREATE',
  'ALTER',
  'DROP',
  'TRUNCATE',
  'REINDEX',
  'GRANT',
  'REVOKE',
  'COMMENT',
  'SECURITY',
  'VACUUM',
  'ANALYZE',
  'CALL',
  'DO',
  'COPY',
  'REFRESH',
]);

function stripComments(sql: string): string {
  let result = '';
  let i = 0;
  let inSingle = false;
  let inDouble = false;
  let inLineComment = false;
  let inBlockComment = false;

  while (i < sql.length) {
    const ch = sql[i];
    const next = sql[i + 1];

    if (inLineComment) {
      if (ch === '\n') {
        inLineComment = false;
        result += ch;
      }
      i += 1;
      continue;
    }

    if (inBlockComment) {
      if (ch === '*' && next === '/') {
        inBlockComment = false;
        i += 2;
        continue;
      }
      i += 1;
      continue;
    }

    if (!inSingle && !inDouble && ch === '-' && next === '-') {
      inLineComment = true;
      i += 2;
      continue;
    }

    if (!inSingle && !inDouble && ch === '/' && next === '*') {
      inBlockComment = true;
      i += 2;
      continue;
    }

    if (ch === '\'' && !inDouble) {
      result += ch;
      if (inSingle && next === '\'') {
        result += next;
        i += 2;
        continue;
      }
      inSingle = !inSingle;
      i += 1;
      continue;
    }

    if (ch === '"' && !inSingle) {
      inDouble = !inDouble;
      result += ch;
      i += 1;
      continue;
    }

    result += ch;
    i += 1;
  }

  return result;
}

export function normalizeSql(sql: string): string {
  return sql.trim().replace(/\s+$/g, '');
}

export function stripTrailingSemicolon(sql: string): string {
  return normalizeSql(sql).replace(/;+\s*$/g, '');
}

export function ensureSingleStatement(sql: string): void {
  const input = stripComments(sql);
  let inSingle = false;
  let inDouble = false;
  let semicolons = 0;

  for (let i = 0; i < input.length; i += 1) {
    const ch = input[i];
    const next = input[i + 1];

    if (ch === '\'' && !inDouble) {
      if (inSingle && next === '\'') {
        i += 1;
        continue;
      }
      inSingle = !inSingle;
      continue;
    }

    if (ch === '"' && !inSingle) {
      inDouble = !inDouble;
      continue;
    }

    if (!inSingle && !inDouble && ch === ';') {
      semicolons += 1;
    }
  }

  if (semicolons > 1) {
    throw new Error('Only a single SQL statement is allowed per execution.');
  }

  const stripped = stripTrailingSemicolon(input).trim();
  if (!stripped) {
    throw new Error('SQL statement is empty after normalization.');
  }
}

export function getLeadingKeyword(sql: string): string {
  const stripped = stripComments(stripTrailingSemicolon(sql)).trim();
  const match = stripped.match(/^([A-Za-z]+)/);
  return match ? match[1].toUpperCase() : '';
}

export function isReadOnlyStatement(sql: string): boolean {
  const keyword = getLeadingKeyword(sql);
  return READ_ONLY_KEYWORDS.has(keyword);
}

export function isWriteStatement(sql: string): boolean {
  const keyword = getLeadingKeyword(sql);
  return WRITE_KEYWORDS.has(keyword);
}

export function isSelectLikeStatement(sql: string): boolean {
  const keyword = getLeadingKeyword(sql);
  return keyword === 'SELECT' || keyword === 'WITH' || keyword === 'VALUES';
}

export function hasTopLevelLimit(sql: string): boolean {
  const normalized = stripComments(stripTrailingSemicolon(sql)).toUpperCase();
  return /\bLIMIT\s+\d+\b/.test(normalized);
}

export function applyRowLimit(sql: string, maxRows: number): string {
  if (!isSelectLikeStatement(sql) || hasTopLevelLimit(sql)) {
    return stripTrailingSemicolon(sql);
  }

  return `SELECT * FROM (${stripTrailingSemicolon(sql)}) AS _result_cap LIMIT ${maxRows + 1}`;
}

export function requiresDangerousConfirmation(sql: string): boolean {
  const normalized = stripComments(stripTrailingSemicolon(sql)).toUpperCase();

  if (/\bDROP\s+TABLE\b/.test(normalized)) return true;
  if (/\bTRUNCATE\b/.test(normalized)) return true;
  if (/^\s*DELETE\s+FROM\s+[^\s]+(\s*;)?$/i.test(stripTrailingSemicolon(sql))) return true;

  return false;
}

export function rejectUnsupportedStatements(sql: string): void {
  const normalized = stripComments(stripTrailingSemicolon(sql)).toUpperCase();

  if (/\bCOPY\b[\s\S]*\bPROGRAM\b/.test(normalized)) {
    throw new Error('COPY ... PROGRAM is not allowed.');
  }
}
3. New file: server/src/services/queryRegistry.ts
import { randomUUID } from 'node:crypto';
import type { Pool } from 'pg';

export type QueryExecutionStatus =
  | 'running'
  | 'completed'
  | 'cancelled'
  | 'timed_out'
  | 'failed';

export interface QueryExecutionRecord {
  executionId: string;
  userId: string;
  role: 'read-only' | 'read-write';
  sqlPreview: string;
  backendPid: number | null;
  startedAt: number;
  finishedAt: number | null;
  status: QueryExecutionStatus;
}

const executions = new Map<string, QueryExecutionRecord>();

function preview(sql: string): string {
  return sql.replace(/\s+/g, ' ').trim().slice(0, 200);
}

export function createExecutionRecord(input: {
  userId: string;
  role: 'read-only' | 'read-write';
  sql: string;
}): QueryExecutionRecord {
  const record: QueryExecutionRecord = {
    executionId: randomUUID(),
    userId: input.userId,
    role: input.role,
    sqlPreview: preview(input.sql),
    backendPid: null,
    startedAt: Date.now(),
    finishedAt: null,
    status: 'running',
  };

  executions.set(record.executionId, record);
  return record;
}

export function attachBackendPid(executionId: string, backendPid: number): void {
  const record = executions.get(executionId);
  if (!record) return;
  record.backendPid = backendPid;
}

export function markExecutionStatus(
  executionId: string,
  status: QueryExecutionStatus,
): void {
  const record = executions.get(executionId);
  if (!record) return;
  record.status = status;
  record.finishedAt = Date.now();
}

export function getExecution(executionId: string): QueryExecutionRecord | null {
  return executions.get(executionId) ?? null;
}

export function listRunningExecutionsForUser(userId: string): QueryExecutionRecord[] {
  return Array.from(executions.values())
    .filter((record) => record.userId === userId && record.status === 'running')
    .sort((a, b) => b.startedAt - a.startedAt);
}

export async function cancelExecution(
  pool: Pool,
  executionId: string,
  userId: string,
): Promise<boolean> {
  const record = executions.get(executionId);

  if (!record || record.userId !== userId || !record.backendPid) {
    return false;
  }

  const result = await pool.query<{ cancelled: boolean }>(
    'SELECT pg_cancel_backend($1) AS cancelled',
    [record.backendPid],
  );

  if (result.rows[0]?.cancelled) {
    record.status = 'cancelled';
  }

  return Boolean(result.rows[0]?.cancelled);
}
4. New file: server/src/services/queryService.ts
import type { Pool, QueryResultRow } from 'pg';
import {
  applyRowLimit,
  ensureSingleStatement,
  isReadOnlyStatement,
  isSelectLikeStatement,
  isWriteStatement,
  rejectUnsupportedStatements,
  requiresDangerousConfirmation,
  stripTrailingSemicolon,
} from '../utils/sqlSafety';
import {
  attachBackendPid,
  createExecutionRecord,
  markExecutionStatus,
} from './queryRegistry';

export interface ExecuteSqlRequest {
  sql: string;
  params: unknown[];
  user: {
    id: string;
    role: 'read-only' | 'read-write';
  };
  queryTimeoutMs: number;
  maxResultRows: number;
  confirmDangerous: boolean;
}

export interface ExecuteSqlResponse {
  executionId: string;
  command: string;
  rowCount: number;
  rows: QueryResultRow[];
  affectedCount: number;
  executionTimeMs: number;
  limited: boolean;
}

function sanitizeDatabaseError(error: unknown): { error: string; code?: string } {
  if (!(error instanceof Error)) {
    return { error: 'Unexpected database error.' };
  }

  const code = (error as Error & { code?: string }).code;

  switch (code) {
    case '57014':
      return { error: 'Query was cancelled.', code };
    case '42601':
      return { error: 'SQL syntax error.', code };
    case '42501':
      return { error: 'Insufficient database privileges.', code };
    case '23505':
      return { error: 'Unique constraint violation.', code };
    case '23503':
      return { error: 'Foreign key constraint violation.', code };
    case '22P02':
      return { error: 'Invalid input syntax.', code };
    default:
      return { error: 'Database operation failed.', code };
  }
}

export class QueryExecutionError extends Error {
  public readonly statusCode: number;
  public readonly clientPayload: { error: string; code?: string };

  constructor(
    message: string,
    statusCode = 400,
    clientPayload: { error: string; code?: string } = { error: message },
  ) {
    super(message);
    this.statusCode = statusCode;
    this.clientPayload = clientPayload;
  }
}

export async function executeSql(
  pool: Pool,
  input: ExecuteSqlRequest,
): Promise<ExecuteSqlResponse> {
  const originalSql = input.sql;
  const sql = stripTrailingSemicolon(originalSql);

  ensureSingleStatement(sql);
  rejectUnsupportedStatements(sql);

  if (requiresDangerousConfirmation(sql) && !input.confirmDangerous) {
    throw new QueryExecutionError(
      'Dangerous statement requires confirmation.',
      409,
      { error: 'Dangerous statement requires confirmation.' },
    );
  }

  if (input.user.role === 'read-only' && isWriteStatement(sql)) {
    throw new QueryExecutionError(
      'Read-only users cannot execute write statements.',
      403,
      { error: 'Read-only users cannot execute write statements.' },
    );
  }

  const executionRecord = createExecutionRecord({
    userId: input.user.id,
    role: input.user.role,
    sql,
  });

  const limitedSql = isSelectLikeStatement(sql)
    ? applyRowLimit(sql, input.maxResultRows)
    : sql;

  const client = await pool.connect();
  let timeoutHandle: NodeJS.Timeout | null = null;
  let timedOut = false;

  try {
    const pidResult = await client.query<{ pid: number }>(
      'SELECT pg_backend_pid() AS pid',
    );
    const backendPid = pidResult.rows[0]?.pid ?? null;

    if (backendPid) {
      attachBackendPid(executionRecord.executionId, backendPid);

      timeoutHandle = setTimeout(async () => {
        timedOut = true;
        try {
          await pool.query('SELECT pg_cancel_backend($1)', [backendPid]);
        } catch {
          // Deliberately ignored. Cancellation attempt is best-effort.
        }
      }, input.queryTimeoutMs);
    }

    const started = process.hrtime.bigint();

    const result = await client.query({
      text: limitedSql,
      values: input.params,
    });

    const finished = process.hrtime.bigint();

    if (timeoutHandle) {
      clearTimeout(timeoutHandle);
    }

    const executionTimeMs = Number(finished - started) / 1_000_000;

    let rows = result.rows;
    let limited = false;

    if (isSelectLikeStatement(sql) && rows.length > input.maxResultRows) {
      limited = true;
      rows = rows.slice(0, input.maxResultRows);
    }

    markExecutionStatus(executionRecord.executionId, 'completed');

    return {
      executionId: executionRecord.executionId,
      command: result.command,
      rowCount: rows.length,
      rows,
      affectedCount: result.rowCount ?? 0,
      executionTimeMs,
      limited,
    };
  } catch (error) {
    if (timeoutHandle) {
      clearTimeout(timeoutHandle);
    }

    if (timedOut) {
      markExecutionStatus(executionRecord.executionId, 'timed_out');
      throw new QueryExecutionError(
        'Query exceeded timeout.',
        408,
        { error: 'Query exceeded timeout.', code: '57014' },
      );
    }

    if ((error as Error & { code?: string }).code === '57014') {
      const clientPayload = sanitizeDatabaseError(error);
      markExecutionStatus(executionRecord.executionId, 'cancelled');
      throw new QueryExecutionError(
        clientPayload.error,
        409,
        clientPayload,
      );
    }

    const clientPayload = sanitizeDatabaseError(error);
    markExecutionStatus(executionRecord.executionId, 'failed');
    throw new QueryExecutionError(
      clientPayload.error,
      400,
      clientPayload,
    );
  } finally {
    client.release();
  }
}
5. New file: server/src/routes/query.ts
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import { ZodError } from 'zod';
import { pool } from '../db/pool';
import { authenticate } from '../middleware/auth';
import { env } from '../config/env';
import { cancelExecution, listRunningExecutionsForUser } from '../services/queryRegistry';
import { executeSql, QueryExecutionError } from '../services/queryService';
import {
  cancelQueryParamsSchema,
  executeQuerySchema,
} from '../validators/query';

type AuthenticatedRequest = FastifyRequest & {
  user: {
    sub: string;
    role: 'read-only' | 'read-write';
  };
};

function handleRouteError(reply: FastifyReply, error: unknown): void {
  if (error instanceof ZodError) {
    reply.status(400).send({
      error: 'Invalid request payload.',
      code: 'VALIDATION_ERROR',
    });
    return;
  }

  if (error instanceof QueryExecutionError) {
    reply.status(error.statusCode).send(error.clientPayload);
    return;
  }

  reply.status(500).send({
    error: 'Internal server error.',
    code: 'INTERNAL_ERROR',
  });
}

export async function queryRoutes(fastify: FastifyInstance): Promise<void> {
  fastify.post(
    '/api/query/execute',
    { preHandler: [authenticate] },
    async (request, reply) => {
      try {
        const parsed = executeQuerySchema.parse(request.body);
        const authRequest = request as AuthenticatedRequest;

        const result = await executeSql(pool, {
          sql: parsed.sql,
          params: parsed.params,
          confirmDangerous: parsed.confirmDangerous,
          queryTimeoutMs: env.QUERY_TIMEOUT_MS,
          maxResultRows: env.MAX_RESULT_ROWS,
          user: {
            id: authRequest.user.sub,
            role: authRequest.user.role,
          },
        });

        reply.send(result);
      } catch (error) {
        handleRouteError(reply, error);
      }
    },
  );

  fastify.post(
    '/api/query/cancel/:executionId',
    { preHandler: [authenticate] },
    async (request, reply) => {
      try {
        const authRequest = request as AuthenticatedRequest;
        const parsed = cancelQueryParamsSchema.parse(request.params);

        const cancelled = await cancelExecution(
          pool,
          parsed.executionId,
          authRequest.user.sub,
        );

        if (!cancelled) {
          reply.status(404).send({
            error: 'Running query not found or cannot be cancelled.',
            code: 'QUERY_NOT_FOUND',
          });
          return;
        }

        reply.send({
          cancelled: true,
          executionId: parsed.executionId,
        });
      } catch (error) {
        handleRouteError(reply, error);
      }
    },
  );

  fastify.get(
    '/api/query/running',
    { preHandler: [authenticate] },
    async (request, reply) => {
      const authRequest = request as AuthenticatedRequest;
      const running = listRunningExecutionsForUser(authRequest.user.sub);

      reply.send({
        items: running.map((item) => ({
          executionId: item.executionId,
          sqlPreview: item.sqlPreview,
          startedAt: item.startedAt,
          backendPid: item.backendPid,
          status: item.status,
        })),
      });
    },
  );
}
6. Update existing file: server/src/app.ts
Add the query route registration. Here is the exact integration block that must exist in the server bootstrap, because apparently routes do not register themselves by prayer.

import Fastify from 'fastify';
import { authRoutes } from './routes/auth';
import { queryRoutes } from './routes/query';

export async function buildApp() {
  const app = Fastify({
    logger: true,
  });

  await app.register(authRoutes);
  await app.register(queryRoutes);

  return app;
}
If your current app.ts already contains the auth route and server options, keep them and only add:

import { queryRoutes } from './routes/query';
await app.register(queryRoutes);
Phase 4 route contract
Execute SQL
POST /api/query/execute

Request body:

{
  "sql": "SELECT id, email FROM app.users WHERE active = $1",
  "params": [true],
  "confirmDangerous": false
}
Success response:

{
  "executionId": "3f87b9cb-57d6-4e89-bb5f-0d18cbd9d1bb",
  "command": "SELECT",
  "rowCount": 2,
  "rows": [
    { "id": 1, "email": "alice@example.com" },
    { "id": 2, "email": "bruno@example.com" }
  ],
  "affectedCount": 2,
  "executionTimeMs": 12.44,
  "limited": false
}
Cancel running query
POST /api/query/cancel/:executionId

Success response:

{
  "cancelled": true,
  "executionId": "3f87b9cb-57d6-4e89-bb5f-0d18cbd9d1bb"
}
List running queries
GET /api/query/running

Success response:

{
  "items": [
    {
      "executionId": "3f87b9cb-57d6-4e89-bb5f-0d18cbd9d1bb",
      "sqlPreview": "select pg_sleep($1)",
      "startedAt": 1776256012345,
      "backendPid": 142,
      "status": "running"
    }
  ]
}
Verification for Phase 4
Use these checks only for this phase:

1. Read-only user can run safe read query
curl -X POST http://localhost:3000/api/query/execute \
  -H "Authorization: Bearer <READ_ONLY_TOKEN>" \
  -H "Content-Type: application/json" \
  -d '{"sql":"SELECT id, email FROM app.users WHERE active = $1","params":[true]}'
2. Read-only user is blocked from write query
curl -X POST http://localhost:3000/api/query/execute \
  -H "Authorization: Bearer <READ_ONLY_TOKEN>" \
  -H "Content-Type: application/json" \
  -d '{"sql":"UPDATE app.users SET active = $1 WHERE id = $2","params":[false,1]}'
Expected:

{
  "error": "Read-only users cannot execute write statements."
}
3. Timeout enforcement
curl -X POST http://localhost:3000/api/query/execute \
  -H "Authorization: Bearer <READ_WRITE_TOKEN>" \
  -H "Content-Type: application/json" \
  -d '{"sql":"SELECT pg_sleep($1)","params":[20]}'
Expected when sleep exceeds QUERY_TIMEOUT_MS:

{
  "error": "Query exceeded timeout.",
  "code": "57014"
}
4. Manual cancellation
Start:

curl -X POST http://localhost:3000/api/query/execute \
  -H "Authorization: Bearer <READ_WRITE_TOKEN>" \
  -H "Content-Type: application/json" \
  -d '{"sql":"SELECT pg_sleep($1)","params":[30]}'
Then cancel using returned executionId:

curl -X POST http://localhost:3000/api/query/cancel/<executionId> \
  -H "Authorization: Bearer <READ_WRITE_TOKEN>"
What this phase now satisfies
Phase 4 required four things, and this implementation covers all four cleanly:

Execute SQL endpoint: /api/query/execute

Parameterized query system: text + values, no server-side value interpolation

Query timeout enforcement: backend timer + pg_cancel_backend

Query cancellation support: explicit cancel route + running-query registry

It also keeps to the broader system constraints: structured JSON errors, no stack leaks, single-statement execution, sanitized DB failures, role-aware write blocking, and capped select results. Humans do love turning a database IDE into a SQL injection festival, so that part is deliberately locked down. 


PHASE 4 COMPLETED
