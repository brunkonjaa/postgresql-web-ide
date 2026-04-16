import type { FastifyPluginAsync } from 'fastify';
import { requireRole } from '../middleware/role-middleware';
import { DataGridService } from '../services/data-grid-service';
import {
  gridBrowseSchema,
  gridDeleteSchema,
  gridInsertSchema,
  gridUpdateSchema,
} from '../validators/grid-validator';

const gridRoutes: FastifyPluginAsync = async (fastify) => {
  const service = new DataGridService(fastify.dbPool);

  fastify.post('/api/v1/grid/browse', { preHandler: [fastify.authenticate] }, async (request, reply) => {
    const parsed = gridBrowseSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'Invalid grid browse payload', code: 'VALIDATION_ERROR' });
    }

    try {
      return reply.send(await service.browse(parsed.data, { role: request.user.role }));
    } catch (error) {
      return reply.code(400).send({
        error: error instanceof Error ? error.message : 'Failed to load table data',
        code: 'GRID_QUERY_FAILED',
      });
    }
  });

  fastify.patch('/api/v1/grid/update', { preHandler: [fastify.authenticate, requireRole('read_write')] }, async (request, reply) => {
    const parsed = gridUpdateSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'Invalid update payload', code: 'VALIDATION_ERROR' });
    }

    try {
      return reply.send(await service.update(parsed.data));
    } catch (error) {
      return reply.code(400).send({ error: error instanceof Error ? error.message : 'Update failed', code: 'GRID_UPDATE_FAILED' });
    }
  });

  fastify.post('/api/v1/grid/insert', { preHandler: [fastify.authenticate, requireRole('read_write')] }, async (request, reply) => {
    const parsed = gridInsertSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'Invalid insert payload', code: 'VALIDATION_ERROR' });
    }

    try {
      return reply.send(await service.insert(parsed.data));
    } catch (error) {
      return reply.code(400).send({ error: error instanceof Error ? error.message : 'Insert failed', code: 'GRID_INSERT_FAILED' });
    }
  });

  fastify.delete('/api/v1/grid/delete', { preHandler: [fastify.authenticate, requireRole('read_write')] }, async (request, reply) => {
    const parsed = gridDeleteSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ error: 'Invalid delete payload', code: 'VALIDATION_ERROR' });
    }

    try {
      return reply.send(await service.delete(parsed.data));
    } catch (error) {
      return reply.code(400).send({ error: error instanceof Error ? error.message : 'Delete failed', code: 'GRID_DELETE_FAILED' });
    }
  });
};

export default gridRoutes;
