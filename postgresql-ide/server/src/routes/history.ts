import type { FastifyPluginAsync } from 'fastify';
import { historyService } from '../services/history-service';
import { getRequestUserKey } from '../utils/request-user';
import { historyListQuerySchema } from '../validators/history-validator';

const historyRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get('/api/v1/history', { preHandler: [fastify.authenticate] }, async (request, reply) => {
    const parsed = historyListQuerySchema.safeParse(request.query);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'Invalid history query', code: 'VALIDATION_ERROR' });
    }

    return reply.send({ items: historyService.listHistory(getRequestUserKey(request), parsed.data.limit) });
  });

  fastify.delete('/api/v1/history', { preHandler: [fastify.authenticate] }, async (request, reply) => {
    historyService.clearHistory(getRequestUserKey(request));
    return reply.send({ success: true });
  });
};

export default historyRoutes;
