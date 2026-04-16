import fp from 'fastify-plugin';
import type { FastifyError, FastifyReply, FastifyRequest } from 'fastify';

const PG_ERROR_CODE_MAP: Record<string, string> = {
  '23502': 'NOT_NULL_VIOLATION',
  '23503': 'FOREIGN_KEY_VIOLATION',
  '23505': 'UNIQUE_VIOLATION',
  '23514': 'CHECK_VIOLATION',
  '22P02': 'INVALID_TEXT_REPRESENTATION',
  '42601': 'SYNTAX_ERROR',
  '42501': 'INSUFFICIENT_PRIVILEGE',
  '57014': 'QUERY_CANCELED',
};

function isPgError(error: FastifyError): error is FastifyError & { code: string } {
  return typeof (error as FastifyError & { code?: string }).code === 'string';
}

function getPublicMessage(error: FastifyError): string {
  const statusCode = (error as FastifyError & { statusCode?: number }).statusCode;

  if (isPgError(error)) {
    switch (error.code) {
      case '23505':
        return 'Unique constraint violation.';
      case '23503':
        return 'Foreign key constraint violation.';
      case '23502':
        return 'Required value is missing.';
      case '22P02':
        return 'Invalid input value.';
      case '42601':
        return 'Invalid SQL syntax.';
      case '42501':
        return 'Database permission denied.';
      case '57014':
        return 'Query canceled or timed out.';
      default:
        return 'Database operation failed.';
    }
  }

  if ((error as FastifyError & { validation?: unknown }).validation) {
    return 'Request validation failed.';
  }

  if (statusCode === 401) return 'Unauthorized.';
  if (statusCode === 403) return 'Forbidden.';
  if (statusCode === 404) return 'Not found.';
  return 'Internal server error.';
}

function getStatusCode(error: FastifyError): number {
  if ((error as FastifyError & { validation?: unknown }).validation) {
    return 400;
  }

  if (typeof error.statusCode === 'number' && error.statusCode >= 400 && error.statusCode < 600) {
    return error.statusCode;
  }

  if (isPgError(error)) {
    if (error.code === '42501') return 403;
    if (error.code === '42601' || error.code === '22P02') return 400;
    if (error.code === '57014') return 408;
    return 400;
  }

  return 500;
}

function getErrorCode(error: FastifyError): string {
  const statusCode = (error as FastifyError & { statusCode?: number }).statusCode;

  if (isPgError(error)) {
    return PG_ERROR_CODE_MAP[error.code] ?? 'DATABASE_ERROR';
  }

  if ((error as FastifyError & { validation?: unknown }).validation) {
    return 'VALIDATION_ERROR';
  }

  if (statusCode === 401) return 'UNAUTHORIZED';
  if (statusCode === 403) return 'FORBIDDEN';
  if (statusCode === 404) return 'NOT_FOUND';
  return 'INTERNAL_ERROR';
}

export default fp(async function errorHandlerPlugin(fastify) {
  fastify.setErrorHandler((error: FastifyError, request: FastifyRequest, reply: FastifyReply) => {
    request.log.error({ err: error, route: request.routeOptions?.url, method: request.method });

    reply.status(getStatusCode(error)).send({
      error: getPublicMessage(error),
      code: getErrorCode(error),
    });
  });
});
