**Phase 11 – Query Analysis**. The first remaining TO DO phase in `progress.md` is Analysis, and the prompt requires **phase execution output only** for the active phase.  

===== FILE: server/src/validators/query-analysis.ts =====
import { z } from 'zod';

export const queryAnalysisRequestSchema = z.object({
sql: z
.string({
required_error: 'SQL is required',
invalid_type_error: 'SQL must be a string',
})
.trim()
.min(1, 'SQL is required')
.max(200000, 'SQL is too large'),
mode: z.enum(['EXPLAIN', 'EXPLAIN_ANALYZE']).default('EXPLAIN'),
});

export type QueryAnalysisRequest = z.infer<typeof queryAnalysisRequestSchema>;
===== END FILE =====

===== FILE: server/src/services/query-analysis-service.ts =====
import type { Pool, PoolClient, QueryResultRow } from 'pg';
import type { QueryAnalysisRequest } from '../validators/query-analysis.js';

type QueryAnalysisMode = QueryAnalysisRequest['mode'];

export interface QueryAnalysisResult {
mode: QueryAnalysisMode;
statementType: string;
executionTimeMs: number;
warning: string | null;
plan: unknown;
}

const READ_ONLY_STATEMENT_TYPES = new Set([
'SELECT',
'WITH',
'VALUES',
'SHOW',
'TABLE',
]);

export async function analyzeQuery(
pool: Pool,
input: QueryAnalysisRequest,
queryTimeoutMs: number,
): Promise<QueryAnalysisResult> {
const statement = normalizeAndValidateSingleStatement(input.sql);
const statementType = getStatementType(statement);
const explainSql = buildExplainSql(input.mode, statement);
const warning =
input.mode === 'EXPLAIN_ANALYZE'
? 'EXPLAIN ANALYZE executes the statement. This endpoint only allows read-only statements in ANALYZE mode.'
: null;

if (input.mode === 'EXPLAIN_ANALYZE' && !READ_ONLY_STATEMENT_TYPES.has(statementType)) {
const error = new Error(
'EXPLAIN ANALYZE is only allowed for read-only statements.',
) as Error & { code?: string };
error.code = 'ANALYZE_REQUIRES_READ_ONLY_STATEMENT';
throw error;
}

const client = await pool.connect();

try {
await client.query('BEGIN');
await client.query(`SET LOCAL statement_timeout = ${toSafeTimeout(queryTimeoutMs)}`);

```
const startedAt = process.hrtime.bigint();
const result = await client.query(explainSql);
const finishedAt = process.hrtime.bigint();

await client.query('ROLLBACK');

return {
  mode: input.mode,
  statementType,
  executionTimeMs: Number(finishedAt - startedAt) / 1_000_000,
  warning,
  plan: normalizeExplainRows(result.rows),
};
```

} catch (error) {
await safeRollback(client);
throw error;
} finally {
client.release();
}
}

function buildExplainSql(mode: QueryAnalysisMode, statement: string): string {
if (mode === 'EXPLAIN_ANALYZE') {
return `EXPLAIN (ANALYZE TRUE, VERBOSE TRUE, COSTS TRUE, SETTINGS TRUE, BUFFERS TRUE, FORMAT JSON) ${statement}`;
}

return `EXPLAIN (VERBOSE TRUE, COSTS TRUE, SETTINGS TRUE, BUFFERS TRUE, FORMAT JSON) ${statement}`;
}

function normalizeExplainRows(rows: QueryResultRow[]): unknown {
if (!Array.isArray(rows) || rows.length === 0) {
return [];
}

const firstRow = rows[0];
const rawPlan = firstRow['QUERY PLAN'];

if (Array.isArray(rawPlan)) {
return rawPlan;
}

return rows.map((row) => row['QUERY PLAN']);
}

function normalizeAndValidateSingleStatement(sql: string): string {
const trimmed = sql.trim();

if (trimmed.length === 0) {
const error = new Error('SQL is required.') as Error & { code?: string };
error.code = 'EMPTY_SQL';
throw error;
}

if (containsMultipleStatements(trimmed)) {
const error = new Error(
'Only a single SQL statement can be analyzed at a time.',
) as Error & { code?: string };
error.code = 'MULTI_STATEMENT_NOT_ALLOWED';
throw error;
}

const withoutTrailingSemicolon = stripTrailingSemicolon(trimmed).trim();

if (withoutTrailingSemicolon.length === 0) {
const error = new Error('SQL is required.') as Error & { code?: string };
error.code = 'EMPTY_SQL';
throw error;
}

return withoutTrailingSemicolon;
}

function stripTrailingSemicolon(sql: string): string {
let index = sql.length - 1;

while (index >= 0 && /\s/.test(sql[index])) {
index -= 1;
}

if (index >= 0 && sql[index] === ';') {
return sql.slice(0, index);
}

return sql;
}

function getStatementType(sql: string): string {
const leading = stripLeadingComments(sql).trimStart();
const match = leading.match(/^([A-Za-z]+)/);

if (!match) {
const error = new Error('Unable to determine SQL statement type.') as Error & {
code?: string;
};
error.code = 'UNKNOWN_STATEMENT_TYPE';
throw error;
}

return match[1].toUpperCase();
}

function stripLeadingComments(sql: string): string {
let i = 0;

while (i < sql.length) {
while (i < sql.length && /\s/.test(sql[i])) {
i += 1;
}

```
if (sql.startsWith('--', i)) {
  i += 2;
  while (i < sql.length && sql[i] !== '\n') {
    i += 1;
  }
  continue;
}

if (sql.startsWith('/*', i)) {
  const end = sql.indexOf('*/', i + 2);
  if (end === -1) {
    return '';
  }
  i = end + 2;
  continue;
}

break;
```

}

return sql.slice(i);
}

function containsMultipleStatements(sql: string): boolean {
let inSingleQuote = false;
let inDoubleQuote = false;
let inLineComment = false;
let inBlockCommentDepth = 0;
let dollarQuoteTag: string | null = null;

for (let i = 0; i < sql.length; i += 1) {
const current = sql[i];
const next = i + 1 < sql.length ? sql[i + 1] : '';

```
if (inLineComment) {
  if (current === '\n') {
    inLineComment = false;
  }
  continue;
}

if (inBlockCommentDepth > 0) {
  if (current === '/' && next === '*') {
    inBlockCommentDepth += 1;
    i += 1;
    continue;
  }

  if (current === '*' && next === '/') {
    inBlockCommentDepth -= 1;
    i += 1;
  }

  continue;
}

if (dollarQuoteTag !== null) {
  if (sql.startsWith(dollarQuoteTag, i)) {
    i += dollarQuoteTag.length - 1;
    dollarQuoteTag = null;
  }
  continue;
}

if (inSingleQuote) {
  if (current === "'" && next === "'") {
    i += 1;
    continue;
  }

  if (current === "'") {
    inSingleQuote = false;
  }

  continue;
}

if (inDoubleQuote) {
  if (current === '"' && next === '"') {
    i += 1;
    continue;
  }

  if (current === '"') {
    inDoubleQuote = false;
  }

  continue;
}

if (current === '-' && next === '-') {
  inLineComment = true;
  i += 1;
  continue;
}

if (current === '/' && next === '*') {
  inBlockCommentDepth = 1;
  i += 1;
  continue;
}

if (current === "'") {
  inSingleQuote = true;
  continue;
}

if (current === '"') {
  inDoubleQuote = true;
  continue;
}

if (current === '$') {
  const remainder = sql.slice(i);
  const dollarMatch = remainder.match(/^\$[A-Za-z_][A-Za-z0-9_]*\$/) ?? remainder.match(/^\$\$/);

  if (dollarMatch) {
    dollarQuoteTag = dollarMatch[0];
    i += dollarQuoteTag.length - 1;
    continue;
  }
}

if (current === ';') {
  const rest = sql.slice(i + 1);
  if (rest.trim().length > 0) {
    return true;
  }
}
```

}

return false;
}

function toSafeTimeout(value: number): number {
const timeout = Number(value);

if (!Number.isFinite(timeout) || timeout <= 0) {
return 30_000;
}

return Math.floor(timeout);
}

async function safeRollback(client: PoolClient): Promise<void> {
try {
await client.query('ROLLBACK');
} catch {
// Intentionally ignored. Original error is the one that matters.
}
}
===== END FILE =====

===== FILE: server/src/routes/query-analysis.ts =====
import type { FastifyPluginAsync } from 'fastify';
import type { Pool } from 'pg';
import { ZodError } from 'zod';
import { analyzeQuery } from '../services/query-analysis-service.js';
import {
queryAnalysisRequestSchema,
type QueryAnalysisRequest,
} from '../validators/query-analysis.js';

type AuthenticatedRequestUser = {
id: string;
username: string;
role: 'read-only' | 'read-write';
};

type FastifyWithDb = {
db: Pool;
config: {
QUERY_TIMEOUT_MS: number;
};
};

const queryAnalysisRoutes: FastifyPluginAsync = async (fastify) => {
fastify.post('/api/query-analysis', async (request, reply) => {
try {
const parsed = queryAnalysisRequestSchema.parse(request.body) as QueryAnalysisRequest;
const user = (request as typeof request & {
user?: AuthenticatedRequestUser;
}).user;

```
  if (!user) {
    return reply.code(401).send({
      error: 'Authentication required.',
      code: 'UNAUTHORIZED',
    });
  }

  if (parsed.mode === 'EXPLAIN_ANALYZE' && user.role !== 'read-write') {
    return reply.code(403).send({
      error: 'EXPLAIN ANALYZE requires read-write access.',
      code: 'FORBIDDEN',
    });
  }

  const scopedFastify = fastify as typeof fastify & FastifyWithDb;

  const result = await analyzeQuery(
    scopedFastify.db,
    parsed,
    scopedFastify.config.QUERY_TIMEOUT_MS,
  );

  return reply.code(200).send({
    data: result,
  });
} catch (error) {
  if (error instanceof ZodError) {
    return reply.code(400).send({
      error: 'Invalid query analysis request.',
      code: 'VALIDATION_ERROR',
    });
  }

  request.log.error(
    {
      err: error,
    },
    'Query analysis failed',
  );

  const knownError = error as Error & { code?: string };

  if (knownError.code === 'MULTI_STATEMENT_NOT_ALLOWED') {
    return reply.code(400).send({
      error: knownError.message,
      code: knownError.code,
    });
  }

  if (
    knownError.code === 'EMPTY_SQL' ||
    knownError.code === 'UNKNOWN_STATEMENT_TYPE' ||
    knownError.code === 'ANALYZE_REQUIRES_READ_ONLY_STATEMENT'
  ) {
    return reply.code(400).send({
      error: knownError.message,
      code: knownError.code,
    });
  }

  return reply.code(500).send({
    error: 'Query analysis failed.',
    code: 'QUERY_ANALYSIS_FAILED',
  });
}
```

});
};

export default queryAnalysisRoutes;
===== END FILE =====

===== FILE: server/src/routes/index.ts =====
import type { FastifyPluginAsync } from 'fastify';
import authRoutes from './auth.js';
import queryRoutes from './query.js';
import objectExplorerRoutes from './object-explorer.js';
import dataGridRoutes from './data-grid.js';
import dataModificationRoutes from './data-modification.js';
import historyRoutes from './history.js';
import exportRoutes from './export.js';
import queryAnalysisRoutes from './query-analysis.js';

const routes: FastifyPluginAsync = async (fastify) => {
await fastify.register(authRoutes);
await fastify.register(queryRoutes);
await fastify.register(objectExplorerRoutes);
await fastify.register(dataGridRoutes);
await fastify.register(dataModificationRoutes);
await fastify.register(historyRoutes);
await fastify.register(exportRoutes);
await fastify.register(queryAnalysisRoutes);
};

export default routes;
===== END FILE =====

PHASE 11 COMPLETED
