import { randomUUID } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';
import type { AuthUser } from '../types/auth';

const DEFAULT_IDLE_TIMEOUT_MS = 15 * 60 * 1000;

interface TransactionSession {
  userKey: string;
  client: PoolClient;
  transactionId: string;
  startedAt: string;
  lastSeenAt: string;
  idleTimeoutMs: number;
}

export interface TransactionStatus {
  active: boolean;
  transactionId: string | null;
  startedAt: string | null;
  lastSeenAt: string | null;
  idleTimeoutMs: number;
  alreadyActive?: boolean;
}

export class TransactionService {
  private readonly sessions = new Map<string, TransactionSession>();
  private readonly idleTimeoutMs: number;

  constructor(private readonly pool: Pool, idleTimeoutMs = DEFAULT_IDLE_TIMEOUT_MS) {
    this.idleTimeoutMs = idleTimeoutMs;
  }

  private getUserKey(user: AuthUser): string {
    return user.id || user.username;
  }

  private toPublicStatus(session: TransactionSession): TransactionStatus {
    return {
      active: true,
      transactionId: session.transactionId,
      startedAt: session.startedAt,
      lastSeenAt: session.lastSeenAt,
      idleTimeoutMs: session.idleTimeoutMs,
    };
  }

  private async safeRollback(client: PoolClient) {
    try {
      await client.query('ROLLBACK');
    } catch {
      // Best effort cleanup only.
    }
  }

  private async safeRelease(client: PoolClient) {
    try {
      client.release();
    } catch {
      // Best effort cleanup only.
    }
  }

  getSession(user: AuthUser): TransactionSession | null {
    const session = this.sessions.get(this.getUserKey(user)) ?? null;
    if (session) {
      session.lastSeenAt = new Date().toISOString();
    }
    return session;
  }

  async begin(user: AuthUser): Promise<TransactionStatus> {
    const userKey = this.getUserKey(user);
    const existing = this.sessions.get(userKey);
    if (existing) {
      return { ...this.toPublicStatus(existing), alreadyActive: true };
    }

    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const session: TransactionSession = {
        userKey,
        client,
        transactionId: randomUUID(),
        startedAt: new Date().toISOString(),
        lastSeenAt: new Date().toISOString(),
        idleTimeoutMs: this.idleTimeoutMs,
      };
      this.sessions.set(userKey, session);
      return { ...this.toPublicStatus(session), alreadyActive: false };
    } catch (error) {
      await this.safeRelease(client);
      throw error;
    }
  }

  getStatus(user: AuthUser): TransactionStatus {
    const session = this.getSession(user);
    if (!session) {
      return {
        active: false,
        transactionId: null,
        startedAt: null,
        lastSeenAt: null,
        idleTimeoutMs: this.idleTimeoutMs,
      };
    }
    return this.toPublicStatus(session);
  }

  async commit(user: AuthUser): Promise<TransactionStatus> {
    const userKey = this.getUserKey(user);
    const session = this.sessions.get(userKey);
    if (!session) {
      return this.getStatus(user);
    }

    try {
      await session.client.query('COMMIT');
    } finally {
      this.sessions.delete(userKey);
      await this.safeRelease(session.client);
    }

    return this.getStatus(user);
  }

  async rollback(user: AuthUser): Promise<TransactionStatus> {
    const userKey = this.getUserKey(user);
    const session = this.sessions.get(userKey);
    if (!session) {
      return this.getStatus(user);
    }

    try {
      await session.client.query('ROLLBACK');
    } finally {
      this.sessions.delete(userKey);
      await this.safeRelease(session.client);
    }

    return this.getStatus(user);
  }

  async rollbackExpiredSessions(): Promise<number> {
    const now = Date.now();
    const expired = Array.from(this.sessions.values()).filter((session) => {
      return now - new Date(session.lastSeenAt).getTime() > session.idleTimeoutMs;
    });

    for (const session of expired) {
      this.sessions.delete(session.userKey);
      await this.safeRollback(session.client);
      await this.safeRelease(session.client);
    }

    return expired.length;
  }

  async rollbackAll(): Promise<number> {
    const active = Array.from(this.sessions.values());
    this.sessions.clear();
    for (const session of active) {
      await this.safeRollback(session.client);
      await this.safeRelease(session.client);
    }
    return active.length;
  }
}
