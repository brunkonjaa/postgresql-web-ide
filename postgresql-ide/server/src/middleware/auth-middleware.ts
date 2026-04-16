import type { FastifyReply, FastifyRequest } from 'fastify';

export async function authenticateRequest(request: FastifyRequest, reply: FastifyReply) {
  try {
    await request.jwtVerify();
  } catch {
    return reply.status(401).send({
      error: 'Unauthorized',
      code: 'AUTH_REQUIRED',
    });
  }
}
