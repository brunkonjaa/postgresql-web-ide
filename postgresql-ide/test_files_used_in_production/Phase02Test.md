Phase 2 Output Only
PROJECT TREE (Phase 2 scope only)
/postgresql-ide
  /.env.example
  /server
    /package.json
    /src
      /app.js
      /server.js
      /config
        env.js
      /db
        pool.js
      /plugins
        error-handler.js
      /routes
        health.js
ALL FILES
===== FILE: .env.example =====

DB_HOST=postgres
DB_PORT=5432
DB_USER=postgres
DB_PASSWORD=postgres
DB_NAME=postgres_ide
JWT_SECRET=change_this_in_production
QUERY_TIMEOUT_MS=15000
MAX_RESULT_ROWS=1000
SERVER_HOST=0.0.0.0
SERVER_PORT=3000
NODE_ENV=development
===== END FILE =====

===== FILE: server/package.json =====

{
  "name": "postgresql-ide-server",
  "version": "1.0.0",
  "private": true,
  "description": "Backend core foundation for PostgreSQL IDE",
  "main": "src/server.js",
  "type": "module",
  "scripts": {
    "dev": "node --watch src/server.js",
    "start": "node src/server.js",
    "test": "node --test"
  },
  "engines": {
    "node": ">=20.0.0"
  },
  "dependencies": {
    "dotenv": "^16.6.1",
    "fastify": "^5.6.1",
    "pg": "^8.16.3",
    "zod": "^4.1.11"
  }
}
===== END FILE =====

===== FILE: server/src/config/env.js =====

import dotenv from 'dotenv';
import { z } from 'zod';

dotenv.config();

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  SERVER_HOST: z.string().min(1).default('0.0.0.0'),
  SERVER_PORT: z.coerce.number().int().min(1).max(65535).default(3000),

  DB_HOST: z.string().min(1),
  DB_PORT: z.coerce.number().int().min(1).max(65535),
  DB_USER: z.string().min(1),
  DB_PASSWORD: z.string(),
  DB_NAME: z.string().min(1),

  JWT_SECRET: z.string().min(16, 'JWT_SECRET must be at least 16 characters long'),
  QUERY_TIMEOUT_MS: z.coerce.number().int().min(1000).max(120000),
  MAX_RESULT_ROWS: z.coerce.number().int().min(1).max(100000)
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  const formatted = parsed.error.issues.map((issue) => ({
    path: issue.path.join('.'),
    message: issue.message
  }));

  throw new Error(`Invalid environment configuration: ${JSON.stringify(formatted)}`);
}

export const env = Object.freeze(parsed.data);
===== END FILE =====

===== FILE: server/src/db/pool.js =====

import pg from 'pg';
import { env } from '../config/env.js';

const { Pool } = pg;

export const pool = new Pool({
  host: env.DB_HOST,
  port: env.DB_PORT,
  user: env.DB_USER,
  password: env.DB_PASSWORD,
  database: env.DB_NAME,
  max: 20,
  idleTimeoutMillis: 30000,
  connectionTimeoutMillis: 5000,
  allowExitOnIdle: false,
  application_name: 'postgresql-ide-server'
});

pool.on('error', (error) => {
  console.error('[pg-pool-error]', error.message);
});

export async function checkDatabaseHealth() {
  const client = await pool.connect();

  try {
    const timeoutMs = Math.min(env.QUERY_TIMEOUT_MS, 5000);
    await client.query(`SET statement_timeout TO ${timeoutMs}`);
    const result = await client.query('SELECT current_database() AS database, NOW() AS server_time');
    return {
      ok: true,
      database: result.rows[0].database,
      serverTime: result.rows[0].server_time
    };
  } finally {
    client.release();
  }
}

export async function closePool() {
  await pool.end();
}
===== END FILE =====

===== FILE: server/src/plugins/error-handler.js =====

const PG_ERROR_CODE_MAP = {
  '23502': 'NOT_NULL_VIOLATION',
  '23503': 'FOREIGN_KEY_VIOLATION',
  '23505': 'UNIQUE_VIOLATION',
  '23514': 'CHECK_VIOLATION',
  '22P02': 'INVALID_TEXT_REPRESENTATION',
  '42601': 'SYNTAX_ERROR',
  '42501': 'INSUFFICIENT_PRIVILEGE',
  '57014': 'QUERY_CANCELED'
};

function isPgError(error) {
  return Boolean(error && typeof error.code === 'string');
}

function getPublicMessage(error) {
  if (isPgError(error)) {
    switch (error.code) {
      case '23505':
        return 'Unique constraint violation.';
      case '23503':
        return 'Foreign key constraint violation.';
      case '23502':
        return 'Required value is missing.';
      case '22P02':
        return 'Invalid input value.';
      case '42601':
        return 'Invalid SQL syntax.';
      case '42501':
        return 'Database permission denied.';
      case '57014':
        return 'Query canceled or timed out.';
      default:
        return 'Database operation failed.';
    }
  }

  if (error?.validation) {
    return 'Request validation failed.';
  }

  if (error?.statusCode === 401) {
    return 'Unauthorized.';
  }

  if (error?.statusCode === 403) {
    return 'Forbidden.';
  }

  if (error?.statusCode === 404) {
    return 'Not found.';
  }

  return 'Internal server error.';
}

function getStatusCode(error) {
  if (error?.validation) {
    return 400;
  }

  if (typeof error?.statusCode === 'number' && error.statusCode >= 400 && error.statusCode < 600) {
    return error.statusCode;
  }

  if (isPgError(error)) {
    if (error.code === '42501') {
      return 403;
    }

    if (error.code === '42601' || error.code === '22P02') {
      return 400;
    }

    if (error.code === '57014') {
      return 408;
    }

    return 400;
  }

  return 500;
}

function getErrorCode(error) {
  if (isPgError(error)) {
    return PG_ERROR_CODE_MAP[error.code] ?? 'DATABASE_ERROR';
  }

  if (error?.validation) {
    return 'VALIDATION_ERROR';
  }

  if (error?.statusCode === 401) {
    return 'UNAUTHORIZED';
  }

  if (error?.statusCode === 403) {
    return 'FORBIDDEN';
  }

  if (error?.statusCode === 404) {
    return 'NOT_FOUND';
  }

  return 'INTERNAL_ERROR';
}

export async function errorHandler(error, request, reply) {
  request.log.error({
    err: error,
    route: request.routeOptions?.url,
    method: request.method
  });

  const statusCode = getStatusCode(error);
  const response = {
    error: getPublicMessage(error),
    code: getErrorCode(error)
  };

  if (error?.validation) {
    response.details = error.validation.map((item) => ({
      field: item.instancePath || item.params?.missingProperty || '',
      message: item.message
    }));
  }

  reply.status(statusCode).send(response);
}
===== END FILE =====

===== FILE: server/src/routes/health.js =====

import { checkDatabaseHealth } from '../db/pool.js';

export default async function healthRoutes(fastify) {
  fastify.get('/health', async () => {
    return { ok: true, service: 'postgresql-ide-server' };
  });

  fastify.get('/health/db', async () => {
    const db = await checkDatabaseHealth();

    return {
      ok: true,
      service: 'postgresql-ide-server',
      database: db.database,
      serverTime: db.serverTime
    };
  });
}
===== END FILE =====

===== FILE: server/src/app.js =====

import Fastify from 'fastify';
import { env } from './config/env.js';
import { errorHandler } from './plugins/error-handler.js';
import healthRoutes from './routes/health.js';

export function buildApp() {
  const app = Fastify({
    logger: env.NODE_ENV !== 'test'
  });

  app.setErrorHandler(errorHandler);

  app.setNotFoundHandler((request, reply) => {
    reply.status(404).send({
      error: 'Not found.',
      code: 'NOT_FOUND'
    });
  });

  app.register(healthRoutes, { prefix: '/api' });

  return app;
}
===== END FILE =====

===== FILE: server/src/server.js =====

import { buildApp } from './app.js';
import { env } from './config/env.js';
import { checkDatabaseHealth, closePool } from './db/pool.js';

const app = buildApp();

async function start() {
  try {
    await checkDatabaseHealth();

    await app.listen({
      host: env.SERVER_HOST,
      port: env.SERVER_PORT
    });

    app.log.info(`Server listening on ${env.SERVER_HOST}:${env.SERVER_PORT}`);
  } catch (error) {
    app.log.error(error);
    process.exit(1);
  }
}

async function shutdown(signal) {
  try {
    app.log.info(`${signal} received, shutting down`);
    await app.close();
    await closePool();
    process.exit(0);
  } catch (error) {
    app.log.error(error);
    process.exit(1);
  }
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));

start();
===== END FILE =====

RUN INSTRUCTIONS
Create the root folder structure exactly as shown.

Copy the files into place.

From /postgresql-ide/server, install dependencies:

npm install
From /postgresql-ide, create .env from .env.example.

Start the server:

npm --prefix server start
Verify the required Phase 2 endpoints:

curl http://localhost:3000/api/health
curl http://localhost:3000/api/health/db
ZIP INSTRUCTIONS
From the parent directory of postgresql-ide:

zip -r postgresql-ide-phase-2.zip postgresql-ide

