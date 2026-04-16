import type { FastifyPluginAsync } from 'fastify';
import { authenticateUser } from '../services/auth-service';
import { loginSchema } from '../validators/auth-validator';

const authRoutes: FastifyPluginAsync = async (fastify) => {
  fastify.post('/api/v1/auth/login', async (request, reply) => {
    const parsed = loginSchema.safeParse(request.body);

    if (!parsed.success) {
      return reply.status(400).send({
        error: 'Invalid login payload',
        code: 'INVALID_LOGIN_PAYLOAD',
      });
    }

    const user = await authenticateUser(parsed.data);
    if (!user) {
      return reply.status(401).send({
        error: 'Invalid username or password',
        code: 'INVALID_CREDENTIALS',
      });
    }

    const token = await reply.jwtSign(user);
    return reply.send({ token, user });
  });

  fastify.get(
    '/api/v1/auth/me',
    { preHandler: [fastify.authenticate] },
    async (request) => ({ user: request.user }),
  );
};

export default authRoutes;
