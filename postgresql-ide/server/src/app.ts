import Fastify from 'fastify';
import cors from '@fastify/cors';
import { env } from './config/env';
import { pool } from './db/pool';
import errorHandlerPlugin from './plugins/error-handler';
import jwtPlugin from './plugins/jwt-plugin';
import routes from './routes';
import { TransactionService } from './services/transaction-service';

export function buildApp() {
  const app = Fastify({ logger: env.NODE_ENV !== 'test' });
  const transactionService = new TransactionService(pool);

  app.decorate('config', env);
  app.decorate('dbPool', pool);
  app.decorate('transactionService', transactionService);

  app.register(cors, { origin: true });
  app.register(jwtPlugin);
  app.register(errorHandlerPlugin);

  app.setNotFoundHandler((_request, reply) => {
    reply.status(404).send({ error: 'Not found.', code: 'NOT_FOUND' });
  });

  app.register(routes);

  const cleanupTimer = setInterval(async () => {
    try {
      await transactionService.rollbackExpiredSessions();
    } catch (error) {
      app.log.error(error);
    }
  }, 60000);
  cleanupTimer.unref();

  app.addHook('onClose', async () => {
    clearInterval(cleanupTimer);
    await transactionService.rollbackAll();
  });

  return app;
}
