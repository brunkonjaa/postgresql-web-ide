import type { FastifyPluginAsync } from 'fastify';
import { z } from 'zod';
import { ExplorerService } from '../services/explorer-service';

const identifierSchema = z.string().regex(/^[A-Za-z_][A-Za-z0-9_]*$/);
const definitionSchema = z.object({
  type: z.enum(['table', 'view', 'materialized_view', 'index', 'function', 'trigger', 'sequence', 'domain']),
  schema: identifierSchema,
  name: identifierSchema,
  table: identifierSchema.optional(),
  identityArguments: z.string().optional(),
});
const schemaOnly = z.object({ schema: identifierSchema });
const schemaTable = z.object({ schema: identifierSchema, table: identifierSchema.optional() });
const treeSchema = z.object({ schema: identifierSchema.optional(), includeSystem: z.enum(['true', 'false']).optional() });

const explorerRoutes: FastifyPluginAsync = async (fastify) => {
  const service = new ExplorerService(fastify.dbPool);
  const auth = { preHandler: [fastify.authenticate] };

  fastify.get('/api/v1/explorer/tree', auth, async (request, reply) => {
    const parsed = treeSchema.safeParse(request.query ?? {});
    if (!parsed.success) {
      return reply.code(400).send({ error: 'Invalid explorer query', code: 'VALIDATION_ERROR' });
    }
    return reply.send(await service.getTree({ schema: parsed.data.schema, includeSystem: parsed.data.includeSystem === 'true' }));
  });

  fastify.get('/api/v1/explorer/schemas', auth, async (request, reply) => {
    const parsed = treeSchema.safeParse(request.query ?? {});
    if (!parsed.success) {
      return reply.code(400).send({ error: 'Invalid explorer query', code: 'VALIDATION_ERROR' });
    }
            return reply.send({ items: await service.listSchemas(parsed.data.includeSystem === 'true') });
  });

  fastify.get('/api/v1/explorer/tables', auth, async (request, reply) => {
    const parsed = schemaOnly.safeParse(request.query ?? {});
    if (!parsed.success) return reply.code(400).send({ error: 'Invalid schema', code: 'VALIDATION_ERROR' });
    return reply.send({ items: await service.listTables(parsed.data.schema) });
  });

  fastify.get('/api/v1/explorer/views', auth, async (request, reply) => {
    const parsed = schemaOnly.safeParse(request.query ?? {});
    if (!parsed.success) return reply.code(400).send({ error: 'Invalid schema', code: 'VALIDATION_ERROR' });
    return reply.send({ items: await service.listViews(parsed.data.schema) });
  });

  fastify.get('/api/v1/explorer/materialized-views', auth, async (request, reply) => {
    const parsed = schemaOnly.safeParse(request.query ?? {});
    if (!parsed.success) return reply.code(400).send({ error: 'Invalid schema', code: 'VALIDATION_ERROR' });
    return reply.send({ items: await service.listMaterializedViews(parsed.data.schema) });
  });

  fastify.get('/api/v1/explorer/indexes', auth, async (request, reply) => {
    const parsed = schemaTable.safeParse(request.query ?? {});
    if (!parsed.success) return reply.code(400).send({ error: 'Invalid schema', code: 'VALIDATION_ERROR' });
    return reply.send({ items: await service.listIndexes(parsed.data.schema, parsed.data.table) });
  });

  fastify.get('/api/v1/explorer/functions', auth, async (request, reply) => {
    const parsed = schemaOnly.safeParse(request.query ?? {});
    if (!parsed.success) return reply.code(400).send({ error: 'Invalid schema', code: 'VALIDATION_ERROR' });
    return reply.send({ items: await service.listFunctions(parsed.data.schema) });
  });

  fastify.get('/api/v1/explorer/triggers', auth, async (request, reply) => {
    const parsed = schemaTable.safeParse(request.query ?? {});
    if (!parsed.success) return reply.code(400).send({ error: 'Invalid schema', code: 'VALIDATION_ERROR' });
    return reply.send({ items: await service.listTriggers(parsed.data.schema, parsed.data.table) });
  });

  fastify.get('/api/v1/explorer/sequences', auth, async (request, reply) => {
    const parsed = schemaOnly.safeParse(request.query ?? {});
    if (!parsed.success) return reply.code(400).send({ error: 'Invalid schema', code: 'VALIDATION_ERROR' });
    return reply.send({ items: await service.listSequences(parsed.data.schema) });
  });

  fastify.get('/api/v1/explorer/domains', auth, async (request, reply) => {
    const parsed = schemaOnly.safeParse(request.query ?? {});
    if (!parsed.success) return reply.code(400).send({ error: 'Invalid schema', code: 'VALIDATION_ERROR' });
    return reply.send({ items: await service.listDomains(parsed.data.schema) });
  });

  fastify.get('/api/v1/explorer/table-columns', auth, async (request, reply) => {
    const parsed = z.object({ schema: identifierSchema, table: identifierSchema }).safeParse(request.query ?? {});
    if (!parsed.success) return reply.code(400).send({ error: 'Invalid table query', code: 'VALIDATION_ERROR' });
    return reply.send({ items: await service.listTableColumns(parsed.data.schema, parsed.data.table) });
  });

  fastify.get('/api/v1/explorer/definition', auth, async (request, reply) => {
    const parsed = definitionSchema.safeParse(request.query ?? {});
    if (!parsed.success) return reply.code(400).send({ error: 'Invalid definition query', code: 'VALIDATION_ERROR' });
    try {
      return reply.send(await service.getDefinition(parsed.data));
    } catch (error) {
      return reply.code(404).send({ error: error instanceof Error ? error.message : 'Object definition not found', code: 'NOT_FOUND' });
    }
  });
};

export default explorerRoutes;
