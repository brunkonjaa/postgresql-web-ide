**Phase 12 – Transaction System**. `master_prompt.md` locks this turn into **phase execution output only**, so below are only the files required to implement Phase 12 without reopening earlier phases humans already managed to survive.  

===== FILE: server/src/services/transaction-store.js =====

```js
'use strict';

const crypto = require('node:crypto');

const DEFAULT_IDLE_TIMEOUT_MS = 15 * 60 * 1000;

function createTransactionStore(pool, options = {}) {
  const idleTimeoutMs = Number(options.idleTimeoutMs || DEFAULT_IDLE_TIMEOUT_MS);
  const sessions = new Map();

  function getUserKey(user) {
    if (!user || typeof user !== 'object') {
      throw new Error('Authenticated user context is required');
    }

    if (user.sub) return String(user.sub);
    if (user.id) return String(user.id);
    if (user.username) return String(user.username);

    throw new Error('User identity is missing');
  }

  function getPublicSession(session) {
    return {
      transactionId: session.transactionId,
      startedAt: session.startedAt,
      lastSeenAt: session.lastSeenAt,
      idleTimeoutMs: session.idleTimeoutMs,
      active: true,
    };
  }

  async function safeRollback(client) {
    try {
      await client.query('ROLLBACK');
    } catch {
      // Ignore rollback failures during cleanup.
    }
  }

  async function safeRelease(client) {
    try {
      client.release();
    } catch {
      // Ignore release failures during cleanup.
    }
  }

  async function rollbackSession(session) {
    await safeRollback(session.client);
    await safeRelease(session.client);
  }

  async function begin(user) {
    const userKey = getUserKey(user);

    if (sessions.has(userKey)) {
      const existing = sessions.get(userKey);
      return {
        alreadyActive: true,
        ...getPublicSession(existing),
      };
    }

    const client = await pool.connect();

    try {
      await client.query('BEGIN');

      const session = {
        userKey,
        client,
        transactionId: crypto.randomUUID(),
        startedAt: new Date().toISOString(),
        lastSeenAt: new Date().toISOString(),
        idleTimeoutMs,
      };

      sessions.set(userKey, session);

      client.on?.('error', async () => {
        const active = sessions.get(userKey);
        if (!active || active.client !== client) {
          return;
        }

        sessions.delete(userKey);
        await safeRelease(client);
      });

      return {
        alreadyActive: false,
        ...getPublicSession(session),
      };
    } catch (error) {
      await safeRelease(client);
      throw error;
    }
  }

  function get(user) {
    const userKey = getUserKey(user);
    const session = sessions.get(userKey);

    if (!session) {
      return null;
    }

    session.lastSeenAt = new Date().toISOString();
    return session;
  }

  function getStatus(user) {
    const session = get(user);

    if (!session) {
      return {
        active: false,
        transactionId: null,
        startedAt: null,
        lastSeenAt: null,
        idleTimeoutMs,
      };
    }

    return getPublicSession(session);
  }

  async function commit(user) {
    const userKey = getUserKey(user);
    const session = sessions.get(userKey);

    if (!session) {
      return { committed: false, reason: 'NO_ACTIVE_TRANSACTION' };
    }

    try {
      await session.client.query('COMMIT');
      return { committed: true, transactionId: session.transactionId };
    } finally {
      sessions.delete(userKey);
      await safeRelease(session.client);
    }
  }

  async function rollback(user) {
    const userKey = getUserKey(user);
    const session = sessions.get(userKey);

    if (!session) {
      return { rolledBack: false, reason: 'NO_ACTIVE_TRANSACTION' };
    }

    try {
      await session.client.query('ROLLBACK');
      return { rolledBack: true, transactionId: session.transactionId };
    } finally {
      sessions.delete(userKey);
      await safeRelease(session.client);
    }
  }

  async function rollbackExpiredSessions() {
    const now = Date.now();
    const expiredSessions = [];

    for (const session of sessions.values()) {
      const lastSeen = new Date(session.lastSeenAt).getTime();
      if (now - lastSeen > session.idleTimeoutMs) {
        expiredSessions.push(session);
      }
    }

    for (const session of expiredSessions) {
      sessions.delete(session.userKey);
      await rollbackSession(session);
    }

    return expiredSessions.length;
  }

  async function rollbackAll() {
    const activeSessions = Array.from(sessions.values());
    sessions.clear();

    for (const session of activeSessions) {
      await rollbackSession(session);
    }

    return activeSessions.length;
  }

  return {
    begin,
    get,
    getStatus,
    commit,
    rollback,
    rollbackExpiredSessions,
    rollbackAll,
  };
}

module.exports = {
  createTransactionStore,
};
```

===== END FILE =====

===== FILE: server/src/routes/transactions.js =====

```js
'use strict';

const { z } = require('zod');

function transactionRoutes(fastify, _options, done) {
  const writeRoleSchema = z.enum(['read-write']);

  function ensureWriteRole(request, reply) {
    const result = writeRoleSchema.safeParse(request.user?.role);

    if (!result.success) {
      reply.code(403).send({
        error: 'Write access is required for transaction control',
        code: 'FORBIDDEN',
      });
      return false;
    }

    return true;
  }

  fastify.get('/api/transactions/status', {
    preHandler: [fastify.authenticate],
  }, async (request) => {
    return fastify.transactionStore.getStatus(request.user);
  });

  fastify.post('/api/transactions/begin', {
    preHandler: [fastify.authenticate],
  }, async (request, reply) => {
    if (!ensureWriteRole(request, reply)) {
      return;
    }

    const status = await fastify.transactionStore.begin(request.user);

    reply.code(status.alreadyActive ? 200 : 201);
    return status;
  });

  fastify.post('/api/transactions/commit', {
    preHandler: [fastify.authenticate],
  }, async (request, reply) => {
    if (!ensureWriteRole(request, reply)) {
      return;
    }

    const result = await fastify.transactionStore.commit(request.user);

    if (!result.committed) {
      reply.code(409).send({
        error: 'No active transaction to commit',
        code: 'NO_ACTIVE_TRANSACTION',
      });
      return;
    }

    return result;
  });

  fastify.post('/api/transactions/rollback', {
    preHandler: [fastify.authenticate],
  }, async (request, reply) => {
    if (!ensureWriteRole(request, reply)) {
      return;
    }

    const result = await fastify.transactionStore.rollback(request.user);

    if (!result.rolledBack) {
      reply.code(409).send({
        error: 'No active transaction to rollback',
        code: 'NO_ACTIVE_TRANSACTION',
      });
      return;
    }

    return result;
  });

  done();
}

module.exports = transactionRoutes;
```

===== END FILE =====

===== FILE: server/src/routes/query-execution.js =====

```js
'use strict';

const { z } = require('zod');

const executeBodySchema = z.object({
  sql: z.string().min(1),
  params: z.array(z.union([
    z.string(),
    z.number(),
    z.boolean(),
    z.null(),
  ])).default([]),
  mode: z.enum(['all', 'selected']).default('all'),
});

const TX_CONTROL_SQL = /^\s*(BEGIN|START\s+TRANSACTION|COMMIT|ROLLBACK)\b/i;

function isMutatingStatement(sql) {
  return /^\s*(INSERT|UPDATE|DELETE|MERGE|CREATE|ALTER|DROP|TRUNCATE|REINDEX|GRANT|REVOKE|COMMENT|ANALYZE|VACUUM)\b/i.test(sql);
}

function sanitizeSqlForExecution(sql) {
  const trimmed = sql.trim();

  if (!trimmed) {
    return null;
  }

  if (TX_CONTROL_SQL.test(trimmed)) {
    const error = new Error('Transaction control statements must use the dedicated transaction endpoints');
    error.statusCode = 400;
    error.code = 'TRANSACTION_CONTROL_NOT_ALLOWED';
    throw error;
  }

  return trimmed;
}

async function queryExecutionRoutes(fastify, _options) {
  fastify.post('/api/query/execute', {
    preHandler: [fastify.authenticate],
  }, async (request, reply) => {
    const parsed = executeBodySchema.safeParse(request.body);

    if (!parsed.success) {
      return reply.code(400).send({
        error: 'Invalid query payload',
        code: 'VALIDATION_ERROR',
      });
    }

    const sql = sanitizeSqlForExecution(parsed.data.sql);
    const params = parsed.data.params;

    if (request.user?.role === 'read-only' && isMutatingStatement(sql)) {
      return reply.code(403).send({
        error: 'Read-only users cannot execute mutating statements',
        code: 'FORBIDDEN',
      });
    }

    const startedAt = process.hrtime.bigint();
    const txSession = fastify.transactionStore.get(request.user);
    const executor = txSession ? txSession.client : fastify.db.pool;
    const timeoutMs = fastify.config.queryTimeoutMs;
    const rowCap = fastify.config.maxResultRows;
    const limitedSql = /^\s*select\b/i.test(sql)
      ? `SELECT * FROM (${sql}) AS _pgsql_ide_limited_result LIMIT ${rowCap}`
      : sql;

    const timeoutHandle = setTimeout(async () => {
      if (executor && typeof executor.query === 'function') {
        try {
          await fastify.db.pool.query('SELECT pg_cancel_backend($1)', [executor.processID]);
        } catch {
          // Ignore cancellation race conditions.
        }
      }
    }, timeoutMs);

    try {
      const result = await executor.query({
        text: limitedSql,
        values: params,
      });

      const finishedAt = process.hrtime.bigint();
      const durationMs = Number(finishedAt - startedAt) / 1_000_000;

      return {
        transaction: fastify.transactionStore.getStatus(request.user),
        rowCount: result.rowCount ?? 0,
        rows: result.rows ?? [],
        fields: Array.isArray(result.fields) ? result.fields.map((field) => field.name) : [],
        executionTimeMs: Number(durationMs.toFixed(3)),
      };
    } catch (error) {
      const statusCode = error.statusCode || 400;
      return reply.code(statusCode).send({
        error: error.code === '57014' ? 'Query cancelled or timed out' : 'Query execution failed',
        code: error.code || 'QUERY_EXECUTION_FAILED',
      });
    } finally {
      clearTimeout(timeoutHandle);
    }
  });
}

module.exports = queryExecutionRoutes;
```

===== END FILE =====

===== FILE: server/src/app.js =====

```js
'use strict';

const Fastify = require('fastify');
const cors = require('@fastify/cors');
const jwt = require('@fastify/jwt');

const { createPool } = require('./db/pool');
const authRoutes = require('./routes/auth');
const queryExecutionRoutes = require('./routes/query-execution');
const objectExplorerRoutes = require('./routes/object-explorer');
const dataGridRoutes = require('./routes/data-grid');
const historyRoutes = require('./routes/history');
const exportRoutes = require('./routes/export');
const analysisRoutes = require('./routes/analysis');
const transactionRoutes = require('./routes/transactions');
const { createTransactionStore } = require('./services/transaction-store');

function createApp(config) {
  const app = Fastify({
    logger: true,
  });

  const pool = createPool({
    host: config.dbHost,
    port: config.dbPort,
    user: config.dbUser,
    password: config.dbPassword,
    database: config.dbName,
    max: 10,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 10_000,
  });

  const transactionStore = createTransactionStore(pool, {
    idleTimeoutMs: 15 * 60 * 1000,
  });

  const cleanupTimer = setInterval(async () => {
    try {
      await transactionStore.rollbackExpiredSessions();
    } catch (error) {
      app.log.error(error, 'transaction cleanup failed');
    }
  }, 60_000);

  cleanupTimer.unref();

  app.decorate('config', {
    queryTimeoutMs: Number(config.queryTimeoutMs),
    maxResultRows: Number(config.maxResultRows),
  });

  app.decorate('db', {
    pool,
  });

  app.decorate('transactionStore', transactionStore);

  app.register(cors, {
    origin: true,
  });

  app.register(jwt, {
    secret: config.jwtSecret,
  });

  app.decorate('authenticate', async function authenticate(request, reply) {
    try {
      await request.jwtVerify();
    } catch {
      return reply.code(401).send({
        error: 'Unauthorized',
        code: 'UNAUTHORIZED',
      });
    }
  });

  app.setErrorHandler((error, _request, reply) => {
    app.log.error(error);

    const statusCode = Number.isInteger(error.statusCode) ? error.statusCode : 500;
    const payload = {
      error: statusCode >= 500 ? 'Internal server error' : (error.message || 'Request failed'),
      code: error.code || 'INTERNAL_ERROR',
    };

    reply.code(statusCode).send(payload);
  });

  app.get('/health', async () => {
    await pool.query('SELECT 1');
    return {
      ok: true,
      transactionCleanup: 'enabled',
    };
  });

  app.register(authRoutes);
  app.register(queryExecutionRoutes);
  app.register(objectExplorerRoutes);
  app.register(dataGridRoutes);
  app.register(historyRoutes);
  app.register(exportRoutes);
  app.register(analysisRoutes);
  app.register(transactionRoutes);

  app.addHook('onClose', async () => {
    clearInterval(cleanupTimer);
    await transactionStore.rollbackAll();
    await pool.end();
  });

  return app;
}

module.exports = {
  createApp,
};
```

===== END FILE =====

PHASE 12 COMPLETED
