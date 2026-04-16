import type { FastifyPluginAsync } from 'fastify';
import { analyzeQuery } from '../services/query-analysis-service';
import { queryAnalysisRequestSchema } from '../validators/analysis-validator';

const analysisRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.post('/api/v1/analysis/explain', { preHandler: [fastify.authenticate] }, async (request, reply) => {
    const parsed = queryAnalysisRequestSchema.safeParse({ ...(request.body as object), mode: 'EXPLAIN' });
    if (!parsed.success) {
      return reply.code(400).send({ error: 'Invalid analysis payload', code: 'VALIDATION_ERROR' });
    }

    try {
      return reply.send(await analyzeQuery(fastify.dbPool, parsed.data, fastify.config.QUERY_TIMEOUT_MS));
    } catch (error) {
      return reply.code(400).send({ error: error instanceof Error ? error.message : 'Analysis failed', code: 'QUERY_ANALYSIS_FAILED' });
    }
  });

  fastify.post('/api/v1/analysis/explain-analyze', { preHandler: [fastify.authenticate] }, async (request, reply) => {
    if (request.user.role !== 'read_write') {
      return reply.code(403).send({ error: 'EXPLAIN ANALYZE requires read_write access.', code: 'FORBIDDEN' });
    }

    const parsed = queryAnalysisRequestSchema.safeParse({ ...(request.body as object), mode: 'EXPLAIN_ANALYZE' });
    if (!parsed.success) {
      return reply.code(400).send({ error: 'Invalid analysis payload', code: 'VALIDATION_ERROR' });
    }

    try {
      return reply.send(await analyzeQuery(fastify.dbPool, parsed.data, fastify.config.QUERY_TIMEOUT_MS));
    } catch (error) {
      return reply.code(400).send({ error: error instanceof Error ? error.message : 'Analysis failed', code: 'QUERY_ANALYSIS_FAILED' });
    }
  });
};

export default analysisRoutes;
