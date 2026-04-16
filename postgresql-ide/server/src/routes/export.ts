import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { exportTableData } from '../services/export-service';

const identifierSchema = z.string().regex(/^[A-Za-z_][A-Za-z0-9_]*$/);
const scalarValueSchema = z.union([z.string(), z.number(), z.boolean(), z.null()]);
const exportFormatSchema = z.enum(['csv', 'json', 'sql', 'xlsx']);
const exportFilterSchema = z.object({
  column: identifierSchema,
  operator: z.enum(['=', '!=', '>', '<', '>=', '<=', 'LIKE', 'ILIKE', 'IN', 'BETWEEN', 'IS NULL', 'IS NOT NULL']),
  value: z.union([scalarValueSchema, z.array(scalarValueSchema)]).optional(),
  secondValue: scalarValueSchema.optional(),
});
const exportSortSchema = z.object({
  column: identifierSchema,
  direction: z.enum(['asc', 'desc']),
});
const exportRequestSchema = z.object({
  schema: identifierSchema,
  table: identifierSchema,
  columns: z.array(identifierSchema).min(1).optional(),
  filters: z.array(exportFilterSchema).max(25).default([]),
  sort: z.array(exportSortSchema).max(5).default([]),
  fileName: z.string().trim().min(1).max(120).optional(),
});

const exportRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.post('/api/v1/export/:format', { preHandler: [fastify.authenticate] }, async (request, reply) => {
    const format = exportFormatSchema.safeParse((request.params as { format?: string }).format);
    const body = exportRequestSchema.safeParse(request.body);
    if (!format.success || !body.success) {
      return reply.code(400).send({ error: 'Invalid export request', code: 'EXPORT_VALIDATION_ERROR' });
    }

    try {
      await exportTableData(reply as never, format.data, body.data);
      return reply;
    } catch (error) {
      request.log.error(error);
      if (!reply.sent) {
        return reply.code(400).send({ error: 'Export failed', code: 'EXPORT_FAILED' });
      }
      reply.raw.destroy(error as Error);
      return reply;
    }
  });
};

export default exportRoutes;
