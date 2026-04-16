import { buildApp } from './app';
import { env } from './config/env';
import { checkDatabaseHealth, closePool } from './db/pool';

const app = buildApp();

async function start() {
  try {
    await checkDatabaseHealth();
    await app.listen({ host: env.SERVER_HOST, port: env.SERVER_PORT });
    app.log.info(`Server listening on ${env.SERVER_HOST}:${env.SERVER_PORT}`);
  } catch (error) {
    app.log.error(error);
    process.exit(1);
  }
}

async function shutdown(signal: string) {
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

process.on('SIGINT', () => void shutdown('SIGINT'));
process.on('SIGTERM', () => void shutdown('SIGTERM'));

void start();
