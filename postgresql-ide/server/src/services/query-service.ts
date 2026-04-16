import { randomUUID } from 'node:crypto';
import type { Pool, PoolClient, QueryResultRow } from 'pg';
import type { AuthUser } from '../types/auth';
import type { QueryExecutionResponse, QueryParam } from '../types/query';
import {
  applyRowLimit,
  ensureSingleStatement,
  isSelectLikeStatement,
  isWriteStatement,
  rejectUnsupportedStatements,
  requiresDangerousConfirmation,
  stripTrailingSemicolon,
} from '../utils/sql-safety';

type QueryExecutor = Pool | PoolClient;

interface ActiveExecution {
  executionId: string;
  userId: string;
  backendPid: number | null;
  startedAt: number;
}

const activeExecutions = new Map<string, ActiveExecution>();

export class QueryExecutionError extends Error {
  constructor(
    message: string,
    public readonly statusCode = 400,
    public readonly clientPayload: { error: string; code?: string } = { error: message },
  ) {
    super(message);
  }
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

export async function executeQuery(options: {
  pool: Pool;
  client?: PoolClient;
  user: AuthUser;
  sql: string;
  params: QueryParam[];
  queryTimeoutMs: number;
  maxResultRows: number;
  confirmDangerous: boolean;
}): Promise<QueryExecutionResponse> {
  const sql = stripTrailingSemicolon(options.sql);
  ensureSingleStatement(sql);
  rejectUnsupportedStatements(sql);

  if (requiresDangerousConfirmation(sql) && !options.confirmDangerous) {
    throw new QueryExecutionError('Dangerous statement requires confirmation.', 409, {
      error: 'Dangerous statement requires confirmation.',
    });
  }

  if (options.user.role === 'read_only' && isWriteStatement(sql)) {
    throw new QueryExecutionError('Read-only users cannot execute write statements.', 403, {
      error: 'Read-only users cannot execute write statements.',
    });
  }

  const executionId = randomUUID();
  const executor = options.client ?? (await options.pool.connect());
  const releaseOnFinish = !options.client;
  let timeoutHandle: NodeJS.Timeout | null = null;
  let timedOut = false;

  try {
    const pidResult = await executor.query<{ pid: number }>('SELECT pg_backend_pid() AS pid');
    const backendPid = pidResult.rows[0]?.pid ?? null;
    activeExecutions.set(executionId, {
      executionId,
      userId: options.user.id,
      backendPid,
      startedAt: Date.now(),
    });

    if (backendPid) {
      timeoutHandle = setTimeout(async () => {
        timedOut = true;
        try {
          await options.pool.query('SELECT pg_cancel_backend($1)', [backendPid]);
        } catch {
          // Cancellation is best effort.
        }
      }, options.queryTimeoutMs);
    }

    const started = process.hrtime.bigint();
    const text = isSelectLikeStatement(sql) ? applyRowLimit(sql, options.maxResultRows) : sql;
    const result = await executor.query({ text, values: options.params });
    const finished = process.hrtime.bigint();

    if (timeoutHandle) {
      clearTimeout(timeoutHandle);
    }

    let rows = result.rows as QueryResultRow[];
    let limited = false;
    if (isSelectLikeStatement(sql) && rows.length > options.maxResultRows) {
      limited = true;
      rows = rows.slice(0, options.maxResultRows);
    }

    return {
      executionId,
      command: result.command,
      rowCount: rows.length,
      rows: rows as Record<string, unknown>[],
      affectedCount: result.rowCount ?? 0,
      executionTimeMs: Number(finished - started) / 1_000_000,
      limited,
    };
  } catch (error) {
    if (timeoutHandle) {
      clearTimeout(timeoutHandle);
    }

    if (timedOut) {
      throw new QueryExecutionError('Query exceeded timeout.', 408, {
        error: 'Query exceeded timeout.',
        code: '57014',
      });
    }

    const payload = sanitizeDatabaseError(error);
    throw new QueryExecutionError(payload.error, payload.code === '42501' ? 403 : 400, payload);
  } finally {
    activeExecutions.delete(executionId);
    if (releaseOnFinish) {
      executor.release();
    }
  }
}

export async function cancelExecution(pool: Pool, executionId: string, userId: string): Promise<boolean> {
  const active = activeExecutions.get(executionId);
  if (!active || active.userId !== userId || !active.backendPid) {
    return false;
  }

  const result = await pool.query<{ cancelled: boolean }>(
    'SELECT pg_cancel_backend($1) AS cancelled',
    [active.backendPid],
  );
  return Boolean(result.rows[0]?.cancelled);
}
