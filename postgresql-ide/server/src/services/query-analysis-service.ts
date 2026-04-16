import type { Pool, PoolClient, QueryResultRow } from 'pg';
import type { QueryAnalysisRequest } from '../validators/analysis-validator';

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
