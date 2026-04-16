import type { FastifyPluginAsync } from 'fastify';
import { requireRole } from '../middleware/role-middleware';
import { historyService } from '../services/history-service';
import { getRequestUserKey } from '../utils/request-user';
import {
  createSnippetSchema,
  deleteSnippetParamsSchema,
  updateSnippetParamsSchema,
  updateSnippetSchema,
} from '../validators/history-validator';

const snippetsRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.get('/api/v1/snippets', { preHandler: [fastify.authenticate] }, async (request, reply) => {
    return reply.send({ items: historyService.listSnippets(getRequestUserKey(request)) });
  });

  fastify.post(
    '/api/v1/snippets',
    { preHandler: [fastify.authenticate, requireRole('read_write')] },
    async (request, reply) => {
      const parsed = createSnippetSchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.code(400).send({ error: 'Invalid snippet payload', code: 'VALIDATION_ERROR' });
      }

      const snippet = historyService.createSnippet(getRequestUserKey(request), parsed.data);
      return reply.code(201).send(snippet);
    },
  );

  fastify.put(
    '/api/v1/snippets/:id',
    { preHandler: [fastify.authenticate, requireRole('read_write')] },
    async (request, reply) => {
      const params = updateSnippetParamsSchema.safeParse(request.params);
      const body = updateSnippetSchema.safeParse(request.body);
      if (!params.success || !body.success) {
        return reply.code(400).send({ error: 'Invalid snippet payload', code: 'VALIDATION_ERROR' });
      }

      try {
        const snippet = historyService.updateSnippet(getRequestUserKey(request), params.data.id, body.data);
        return reply.send(snippet);
      } catch (error) {
        return reply.code(404).send({ error: error instanceof Error ? error.message : 'Snippet not found', code: 'NOT_FOUND' });
      }
    },
  );

  fastify.delete(
    '/api/v1/snippets/:id',
    { preHandler: [fastify.authenticate, requireRole('read_write')] },
    async (request, reply) => {
      const parsed = deleteSnippetParamsSchema.safeParse(request.params);
      if (!parsed.success) {
        return reply.code(400).send({ error: 'Invalid snippet id', code: 'VALIDATION_ERROR' });
      }

      try {
        historyService.deleteSnippet(getRequestUserKey(request), parsed.data.id);
        return reply.send({ success: true });
      } catch (error) {
        return reply.code(404).send({ error: error instanceof Error ? error.message : 'Snippet not found', code: 'NOT_FOUND' });
      }
    },
  );
};

export default snippetsRoutes;
