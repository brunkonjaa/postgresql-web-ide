import type { FastifyRequest } from 'fastify';

export function getRequestUserKey(request: FastifyRequest): string {
  const user = request.user;

  if (!user) {
    return 'anonymous';
  }

  if (user.id && user.id.trim().length > 0) {
    return user.id.trim();
  }

  if (user.username && user.username.trim().length > 0) {
    return user.username.trim().toLowerCase();
  }

  return 'anonymous';
}
