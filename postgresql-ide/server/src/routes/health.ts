import type { FastifyPluginAsync } from 'fastify';
import { checkDatabaseHealth } from '../db/pool';

const healthRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get('/api/v1/health', async () => {
    const db = await checkDatabaseHealth();
    return {
      status: db.ok ? 'ok' : 'error',
      database: db.database,
      serverTime: db.serverTime,
    };
  });
};

export default healthRoutes;
