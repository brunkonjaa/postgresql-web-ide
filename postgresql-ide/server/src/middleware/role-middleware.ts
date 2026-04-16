import type { FastifyReply, FastifyRequest } from 'fastify';
import type { UserRole } from '../types/auth';

const roleOrder: Record<UserRole, number> = {
  read_only: 1,
  read_write: 2,
};

export function requireRole(requiredRole: UserRole) {
  return async function roleGuard(request: FastifyRequest, reply: FastifyReply) {
    const user = request.user;

    if (!user) {
      return reply.status(401).send({
        error: 'Unauthorized',
        code: 'AUTH_REQUIRED',
      });
    }

    if (roleOrder[user.role] < roleOrder[requiredRole]) {
      return reply.status(403).send({
        error: 'Forbidden',
        code: 'INSUFFICIENT_ROLE',
      });
    }
  };
}
