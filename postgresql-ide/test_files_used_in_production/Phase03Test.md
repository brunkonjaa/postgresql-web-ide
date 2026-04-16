Phase 3 implementation
Assumed Phase 2 baseline
This phase assumes Phase 2 already exists and provides:

Fastify server bootstrap

environment loader

PostgreSQL pool

sanitized global error handling

That matches the progress state where Phase 2 is already marked done. 


Files to add or update
1. server/src/types/auth.ts
export type UserRole = 'read-only' | 'read-write';

export interface AuthUser {
  username: string;
  role: UserRole;
}

export interface LoginBody {
  username: string;
  password: string;
}

export interface JwtPayload {
  username: string;
  role: UserRole;
}
2. server/src/validators/auth.ts
import { z } from 'zod';

export const loginSchema = z.object({
  username: z
    .string()
    .trim()
    .min(3, 'Username must be at least 3 characters')
    .max(50, 'Username must be at most 50 characters'),
  password: z
    .string()
    .min(8, 'Password must be at least 8 characters')
    .max(128, 'Password must be at most 128 characters'),
});

export type LoginSchema = z.infer<typeof loginSchema>;
3. server/src/services/authService.ts
import bcrypt from 'bcryptjs';
import type { LoginBody, UserRole } from '../types/auth';

type StoredUser = {
  username: string;
  passwordHash: string;
  role: UserRole;
};

const USERS: StoredUser[] = [
  {
    username: 'readonly',
    passwordHash: bcrypt.hashSync('ReadonlyPass123!', 10),
    role: 'read-only',
  },
  {
    username: 'admin',
    passwordHash: bcrypt.hashSync('AdminPass123!', 10),
    role: 'read-write',
  },
];

export async function authenticateUser(credentials: LoginBody) {
  const username = credentials.username.trim().toLowerCase();

  const user = USERS.find(
    (entry) => entry.username.toLowerCase() === username
  );

  if (!user) {
    return null;
  }

  const validPassword = await bcrypt.compare(
    credentials.password,
    user.passwordHash
  );

  if (!validPassword) {
    return null;
  }

  return {
    username: user.username,
    role: user.role,
  };
}
4. server/src/middleware/auth.ts
import type { FastifyReply, FastifyRequest } from 'fastify';

export async function authenticateRequest(
  request: FastifyRequest,
  reply: FastifyReply
) {
  try {
    await request.jwtVerify();
  } catch {
    return reply.status(401).send({
      error: 'Unauthorized',
      code: 'AUTH_REQUIRED',
    });
  }
}
5. server/src/middleware/requireRole.ts
import type { FastifyReply, FastifyRequest } from 'fastify';
import type { UserRole } from '../types/auth';

const roleOrder: Record<UserRole, number> = {
  'read-only': 1,
  'read-write': 2,
};

export function requireRole(requiredRole: UserRole) {
  return async function roleGuard(
    request: FastifyRequest,
    reply: FastifyReply
  ) {
    const user = request.user as { username: string; role: UserRole } | undefined;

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
6. server/src/routes/auth.ts
import type { FastifyInstance } from 'fastify';
import { loginSchema } from '../validators/auth';
import { authenticateUser } from '../services/authService';

export async function authRoutes(fastify: FastifyInstance) {
  fastify.post('/api/auth/login', async (request, reply) => {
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

    const token = await reply.jwtSign({
      username: user.username,
      role: user.role,
    });

    return reply.send({
      token,
      user,
    });
  });

  fastify.get(
    '/api/auth/me',
    {
      preHandler: [fastify.authenticate],
    },
    async (request) => {
      return {
        user: request.user,
      };
    }
  );
}
7. server/src/plugins/jwt.ts
import fp from 'fastify-plugin';
import jwt from '@fastify/jwt';
import type { FastifyInstance } from 'fastify';
import { authenticateRequest } from '../middleware/auth';

export default fp(async function jwtPlugin(fastify: FastifyInstance) {
  const secret = process.env.JWT_SECRET;

  if (!secret) {
    throw new Error('JWT_SECRET is not set');
  }

  await fastify.register(jwt, {
    secret,
  });

  fastify.decorate('authenticate', authenticateRequest);
});
8. server/src/types/fastify.d.ts
import '@fastify/jwt';
import 'fastify';
import type { AuthUser } from './auth';

declare module '@fastify/jwt' {
  interface FastifyJWT {
    payload: AuthUser;
    user: AuthUser;
  }
}

declare module 'fastify' {
  interface FastifyInstance {
    authenticate: (request: FastifyRequest, reply: FastifyReply) => Promise<void>;
  }
}
9. server/src/routes/protected-example.ts
This file exists to verify role behavior now, instead of humans pretending verification is a spiritual exercise.

import type { FastifyInstance } from 'fastify';
import { requireRole } from '../middleware/requireRole';

export async function protectedExampleRoutes(fastify: FastifyInstance) {
  fastify.get(
    '/api/protected/read',
    {
      preHandler: [fastify.authenticate],
    },
    async (request) => {
      return {
        message: 'Read access granted',
        user: request.user,
      };
    }
  );

  fastify.get(
    '/api/protected/write',
    {
      preHandler: [fastify.authenticate, requireRole('read-write')],
    },
    async (request) => {
      return {
        message: 'Write access granted',
        user: request.user,
      };
    }
  );
}
10. Update server/src/app.ts
If your existing Phase 2 app file uses a different name, apply the same wiring there. Humans do love naming the same thing three different ways.

import Fastify from 'fastify';
import cors from '@fastify/cors';
import jwtPlugin from './plugins/jwt';
import { authRoutes } from './routes/auth';
import { protectedExampleRoutes } from './routes/protected-example';

export function buildApp() {
  const app = Fastify({
    logger: true,
  });

  app.register(cors, {
    origin: true,
  });

  app.register(jwtPlugin);
  app.register(authRoutes);
  app.register(protectedExampleRoutes);

  app.get('/health', async () => {
    return { status: 'ok' };
  });

  return app;
}
11. Update server/package.json
Add only the auth-related dependencies if not already present.

{
  "dependencies": {
    "@fastify/cors": "^10.0.1",
    "@fastify/jwt": "^9.0.3",
    "bcryptjs": "^2.4.3",
    "fastify": "^5.0.0",
    "fastify-plugin": "^5.0.1",
    "zod": "^3.23.8"
  }
}
12. Update .env.example
DB_HOST=postgres
DB_PORT=5432
DB_USER=postgres
DB_PASSWORD=postgres
DB_NAME=postgres_ide
JWT_SECRET=change_this_to_a_long_random_secret
QUERY_TIMEOUT_MS=15000
MAX_RESULT_ROWS=1000
Verification steps for Phase 3
These directly match the Phase 3 completion criteria from progress.md. 


1. Login as read-only
Request

POST /api/auth/login
Content-Type: application/json

{
  "username": "readonly",
  "password": "ReadonlyPass123!"
}
Expected

200 OK

returns JWT token

returns user role read-only

2. Login as read-write
Request

POST /api/auth/login
Content-Type: application/json

{
  "username": "admin",
  "password": "AdminPass123!"
}
Expected

200 OK

returns JWT token

returns user role read-write

3. Protected route without token
Request

GET /api/protected/read
Expected

401 Unauthorized

4. Read-only token on read route
Request

GET /api/protected/read
Authorization: Bearer <readonly_token>
Expected

200 OK

5. Read-only token on write route
Request

GET /api/protected/write
Authorization: Bearer <readonly_token>
Expected

403 Forbidden

6. Read-write token on write route
Request

GET /api/protected/write
Authorization: Bearer <admin_token>
Expected

200 OK

Completion check
Phase 3 required:

login endpoint

JWT generation

auth middleware

role enforcement (read-only, read-write) 


All four are now fully defined and wired. This is consistent with the locked stack and structure in master_prompt.md, specifically Fastify, JWT authentication, and Zod validation. 


PHASE 3 COMPLETED
