import type { FastifyPluginAsync } from 'fastify';
import { requireRole } from '../middleware/role-middleware';

const transactionRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get(
    '/api/v1/transaction/status',
    { preHandler: [fastify.authenticate] },
    async (request) => fastify.transactionService.getStatus(request.user),
  );

  fastify.post(
    '/api/v1/transaction/begin',
    { preHandler: [fastify.authenticate, requireRole('read_write')] },
    async (request, reply) => {
      const status = await fastify.transactionService.begin(request.user);
      reply.code(status.alreadyActive ? 200 : 201);
      return status;
    },
  );

  fastify.post(
    '/api/v1/transaction/commit',
    { preHandler: [fastify.authenticate, requireRole('read_write')] },
    async (request) => fastify.transactionService.commit(request.user),
  );

  fastify.post(
    '/api/v1/transaction/rollback',
    { preHandler: [fastify.authenticate, requireRole('read_write')] },
    async (request) => fastify.transactionService.rollback(request.user),
  );
};

export default transactionRoutes;
