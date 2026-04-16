import '@fastify/jwt';
import 'fastify';
import type { FastifyReply, FastifyRequest } from 'fastify';
import type { Pool } from 'pg';
import type { Env } from '../config/env';
import type { TransactionService } from '../services/transaction-service';

export type UserRole = 'read_only' | 'read_write';

export interface AuthUser {
  id: string;
  username: string;
  role: UserRole;
}

export interface LoginBody {
  username: string;
  password: string;
}

export interface JwtPayload extends AuthUser {}

declare module '@fastify/jwt' {
  interface FastifyJWT {
    payload: JwtPayload;
    user: AuthUser;
  }
}

declare module 'fastify' {
  interface FastifyInstance {
    authenticate: (request: FastifyRequest, reply: FastifyReply) => Promise<void>;
    config: Env;
    dbPool: Pool;
    transactionService: TransactionService;
  }
}
