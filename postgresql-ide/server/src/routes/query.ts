import { randomUUID } from 'node:crypto';
import type { FastifyPluginAsync } from 'fastify';
import { cancelExecution, executeQuery, QueryExecutionError } from '../services/query-service';
import { historyService } from '../services/history-service';
import { getRequestUserKey } from '../utils/request-user';
import { cancelQueryBodySchema, executeQueryBodySchema } from '../validators/query-validator';

const queryRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.post(
    '/api/v1/query/execute',
    { preHandler: [fastify.authenticate] },
    async (request, reply) => {
      const parsed = executeQueryBodySchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.status(400).send({ error: 'Invalid query payload', code: 'VALIDATION_ERROR' });
      }

      const userKey = getRequestUserKey(request);
      const startedAt = Date.now();

      try {
        const txSession = fastify.transactionService.getSession(request.user);
        const result = await executeQuery({
          pool: fastify.dbPool,
          client: txSession?.client,
          user: request.user,
          sql: parsed.data.sql,
          params: parsed.data.params,
          confirmDangerous: parsed.data.confirmDangerous,
          queryTimeoutMs: fastify.config.QUERY_TIMEOUT_MS,
          maxResultRows: fastify.config.MAX_RESULT_ROWS,
        });

        historyService.addHistoryEntry(userKey, {
          executionId: result.executionId,
          sql: parsed.data.sql,
          executionTimeMs: result.executionTimeMs,
          rowCount: result.rowCount,
          affectedCount: result.affectedCount,
          status: 'success',
        });

        return reply.send(result);
      } catch (error) {
        const duration = Date.now() - startedAt;
        const message = error instanceof QueryExecutionError ? error.clientPayload.error : 'Query execution failed';
                historyService.addHistoryEntry(userKey, {
                  executionId: randomUUID(),
          sql: parsed.data.sql,
          executionTimeMs: duration,
          rowCount: 0,
          affectedCount: 0,
          status: 'error',
          error: message,
        });

        if (error instanceof QueryExecutionError) {
          return reply.status(error.statusCode).send(error.clientPayload);
        }

        request.log.error(error);
        return reply.status(500).send({ error: 'Query execution failed', code: 'QUERY_EXECUTION_FAILED' });
      }
    },
  );

  fastify.post(
    '/api/v1/query/cancel',
    { preHandler: [fastify.authenticate] },
    async (request, reply) => {
      const parsed = cancelQueryBodySchema.safeParse(request.body);
      if (!parsed.success) {
        return reply.status(400).send({ error: 'Invalid cancel payload', code: 'VALIDATION_ERROR' });
      }

      const cancelled = await cancelExecution(fastify.dbPool, parsed.data.executionId, request.user.id);
      if (!cancelled) {
        return reply.status(404).send({
          error: 'Running query not found or cannot be cancelled.',
          code: 'QUERY_NOT_FOUND',
        });
      }

      return reply.send({ cancelled: true, executionId: parsed.data.executionId });
    },
  );
};

export default queryRoutes;
