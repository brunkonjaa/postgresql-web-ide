import pg from 'pg';
import { env } from '../config/env';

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
  application_name: 'postgresql-ide-server',
});

pool.on('error', (error) => {
  console.error('[pg-pool-error]', error.message);
});

export async function checkDatabaseHealth() {
  const client = await pool.connect();
  try {
    const timeoutMs = Math.min(env.QUERY_TIMEOUT_MS, 5000);
    await client.query(`SET statement_timeout TO ${timeoutMs}`);
    const result = await client.query<{ database: string; server_time: string }>(
      'SELECT current_database() AS database, NOW()::text AS server_time',
    );
    return {
      ok: true,
      database: result.rows[0]?.database,
      serverTime: result.rows[0]?.server_time,
    };
  } finally {
    client.release();
  }
}

export async function closePool() {
  await pool.end();
}
