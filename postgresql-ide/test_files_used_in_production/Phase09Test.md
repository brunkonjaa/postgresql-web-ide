Phase 9 – Query History & Snippets. No verified dependency break in DONE phases needed broader surgery, so this stays lean instead of the usual human hobby of rebuilding half the house to hang one shelf. 

 


===== FILE: server/src/types/history.ts =====
export type QueryExecutionStatus = "success" | "error";

export interface QueryHistoryEntry {
id: string;
queryId: string;
sql: string;
summary: string;
executedAt: string;
executionTimeMs: number;
rowCount: number;
affectedCount: number;
status: QueryExecutionStatus;
error?: string;
}

export interface QuerySnippet {
id: string;
name: string;
sql: string;
description: string | null;
createdAt: string;
updatedAt: string;
}

export interface CreateSnippetInput {
name: string;
sql: string;
description?: string | null;
}

export interface UpdateSnippetInput {
name?: string;
sql?: string;
description?: string | null;
}
===== END FILE =====

===== FILE: server/src/utils/request-user.ts =====
import type { FastifyRequest } from "fastify";

type RequestUser = {
sub?: string;
username?: string;
role?: string;
};

export function getRequestUser(request: FastifyRequest): RequestUser {
const candidate = (request as FastifyRequest & { user?: RequestUser }).user;

if (!candidate) {
return {};
}

return candidate;
}

export function getRequestUserKey(request: FastifyRequest): string {
const user = getRequestUser(request);

if (user.sub && user.sub.trim().length > 0) {
return user.sub.trim();
}

if (user.username && user.username.trim().length > 0) {
return user.username.trim().toLowerCase();
}

return "anonymous";
}
===== END FILE =====

===== FILE: server/src/validators/history.validators.ts =====
import { z } from "zod";

const optionalTrimmedString = z
.string()
.trim()
.max(500, "Value is too long")
.optional();

export const historyListQuerySchema = z.object({
limit: z.coerce.number().int().min(1).max(100).default(25),
});

export const createSnippetSchema = z.object({
name: z
.string()
.trim()
.min(1, "Snippet name is required")
.max(120, "Snippet name is too long"),
sql: z
.string()
.trim()
.min(1, "SQL is required")
.max(50000, "SQL is too long"),
description: optionalTrimmedString.nullable().optional(),
});

export const updateSnippetParamsSchema = z.object({
id: z.string().uuid("Snippet id must be a valid UUID"),
});

export const updateSnippetSchema = z
.object({
name: z
.string()
.trim()
.min(1, "Snippet name cannot be empty")
.max(120, "Snippet name is too long")
.optional(),
sql: z
.string()
.trim()
.min(1, "SQL cannot be empty")
.max(50000, "SQL is too long")
.optional(),
description: optionalTrimmedString.nullable().optional(),
})
.refine((value) => Object.keys(value).length > 0, {
message: "At least one field must be provided",
});

export const deleteSnippetParamsSchema = z.object({
id: z.string().uuid("Snippet id must be a valid UUID"),
});

export const executeQueryBodySchema = z.object({
sql: z.string().trim().min(1, "SQL is required").max(100000, "SQL is too long"),
params: z.array(z.unknown()).max(500, "Too many parameters").optional().default([]),
maxRows: z.coerce.number().int().min(1).max(10000).optional(),
});

export const cancelQueryBodySchema = z.object({
queryId: z.string().uuid("queryId must be a valid UUID"),
});
===== END FILE =====

===== FILE: server/src/services/query-history.service.ts =====
import { randomUUID } from "node:crypto";
import type {
CreateSnippetInput,
QueryHistoryEntry,
QuerySnippet,
UpdateSnippetInput,
} from "../types/history";

interface UserHistoryStore {
history: QueryHistoryEntry[];
snippets: QuerySnippet[];
}

interface AddHistoryEntryInput {
queryId: string;
sql: string;
executionTimeMs: number;
rowCount: number;
affectedCount: number;
status: "success" | "error";
error?: string;
}

const MAX_HISTORY_ITEMS = 100;
const MAX_SNIPPETS = 200;

export class QueryHistoryService {
private readonly store = new Map<string, UserHistoryStore>();

private getUserStore(userKey: string): UserHistoryStore {
const existing = this.store.get(userKey);

if (existing) {
  return existing;
}

const created: UserHistoryStore = {
  history: [],
  snippets: [],
};

this.store.set(userKey, created);

return created;
}

private buildSummary(sql: string): string {
const normalized = sql.replace(/\s+/g, " ").trim();

if (normalized.length <= 120) {
  return normalized;
}

return `${normalized.slice(0, 117)}...`;
}

addHistoryEntry(userKey: string, input: AddHistoryEntryInput): QueryHistoryEntry {
const userStore = this.getUserStore(userKey);

const entry: QueryHistoryEntry = {
  id: randomUUID(),
  queryId: input.queryId,
  sql: input.sql.trim(),
  summary: this.buildSummary(input.sql),
  executedAt: new Date().toISOString(),
  executionTimeMs: input.executionTimeMs,
  rowCount: input.rowCount,
  affectedCount: input.affectedCount,
  status: input.status,
  error: input.error,
};

userStore.history.unshift(entry);

if (userStore.history.length > MAX_HISTORY_ITEMS) {
  userStore.history.length = MAX_HISTORY_ITEMS;
}

return entry;
}

listHistory(userKey: string, limit: number): QueryHistoryEntry[] {
const userStore = this.getUserStore(userKey);
return userStore.history.slice(0, limit);
}

clearHistory(userKey: string): void {
const userStore = this.getUserStore(userKey);
userStore.history = [];
}

listSnippets(userKey: string): QuerySnippet[] {
const userStore = this.getUserStore(userKey);

return [...userStore.snippets].sort((a, b) => {
  return b.updatedAt.localeCompare(a.updatedAt);
});
}

createSnippet(userKey: string, input: CreateSnippetInput): QuerySnippet {
const userStore = this.getUserStore(userKey);

if (userStore.snippets.length >= MAX_SNIPPETS) {
  throw new Error(`Snippet limit reached (${MAX_SNIPPETS})`);
}

const now = new Date().toISOString();

const snippet: QuerySnippet = {
  id: randomUUID(),
  name: input.name.trim(),
  sql: input.sql.trim(),
  description: input.description?.trim() || null,
  createdAt: now,
  updatedAt: now,
};

userStore.snippets.unshift(snippet);

return snippet;
}

updateSnippet(userKey: string, snippetId: string, input: UpdateSnippetInput): QuerySnippet {
const userStore = this.getUserStore(userKey);
const snippet = userStore.snippets.find((item) => item.id === snippetId);

if (!snippet) {
  throw new Error("Snippet not found");
}

if (typeof input.name === "string") {
  snippet.name = input.name.trim();
}

if (typeof input.sql === "string") {
  snippet.sql = input.sql.trim();
}

if (Object.prototype.hasOwnProperty.call(input, "description")) {
  snippet.description = input.description?.trim() || null;
}

snippet.updatedAt = new Date().toISOString();

return snippet;
}

deleteSnippet(userKey: string, snippetId: string): void {
const userStore = this.getUserStore(userKey);
const previousLength = userStore.snippets.length;

userStore.snippets = userStore.snippets.filter((item) => item.id !== snippetId);

if (userStore.snippets.length === previousLength) {
  throw new Error("Snippet not found");
}
}
}

export const queryHistoryService = new QueryHistoryService();
===== END FILE =====

===== FILE: server/src/services/query-execution.service.ts =====
import { pool } from "../db/pool";

export interface ExecuteQueryInput {
queryId: string;
sql: string;
params: unknown[];
maxRows?: number;
}

export interface ExecuteQueryResult {
queryId: string;
rows: Record<string, unknown>[];
rowCount: number;
affectedCount: number;
executionTimeMs: number;
command: string;
capped: boolean;
}

interface ActiveQuery {
backendPid: number;
startedAt: number;
}

const activeQueries = new Map<string, ActiveQuery>();

function getTimeoutMs(): number {
const raw = Number(process.env.QUERY_TIMEOUT_MS ?? "10000");

if (!Number.isFinite(raw) || raw <= 0) {
return 10000;
}

return Math.floor(raw);
}

function getMaxResultRows(): number {
const raw = Number(process.env.MAX_RESULT_ROWS ?? "500");

if (!Number.isFinite(raw) || raw <= 0) {
return 500;
}

return Math.floor(raw);
}

function stripTrailingSemicolons(sql: string): string {
return sql.replace(/;+$/u, "").trim();
}

function isRowReturningQuery(sql: string): boolean {
const normalized = stripTrailingSemicolons(sql).toUpperCase();

return (
normalized.startsWith("SELECT ") ||
normalized.startsWith("WITH ") ||
normalized.startsWith("VALUES ") ||
normalized.startsWith("TABLE ")
);
}

function applyRowCap(sql: string, maxRows?: number): { sql: string; capped: boolean } {
const trimmed = stripTrailingSemicolons(sql);
const cap = Math.min(maxRows ?? getMaxResultRows(), getMaxResultRows());

if (!isRowReturningQuery(trimmed)) {
return {
sql: trimmed,
capped: false,
};
}

const limitedSql = SELECT * FROM (${trimmed}) AS __postgresql_ide_result LIMIT ${cap};

return {
sql: limitedSql,
capped: true,
};
}

function sanitizeDatabaseError(error: unknown): { error: string; code?: string } {
if (
typeof error === "object" &&
error !== null &&
"code" in error &&
"message" in error
) {
const candidate = error as { code?: string; message?: string };

const safeMessage =
  typeof candidate.message === "string" && candidate.message.trim().length > 0
    ? candidate.message.replace(/\s+/g, " ").trim()
    : "Database query failed";

return {
  error: safeMessage,
  code: candidate.code,
};
}

return {
error: "Database query failed",
};
}

export class QueryExecutionService {
async execute(input: ExecuteQueryInput): Promise<ExecuteQueryResult> {
const client = await pool.connect();
const startedAt = Date.now();

try {
  const timeoutMs = getTimeoutMs();
  await client.query("SELECT set_config('statement_timeout', $1, false)", [
    String(timeoutMs),
  ]);

  const pidResult = await client.query<{ pid: number }>("SELECT pg_backend_pid() AS pid");
  const backendPid = pidResult.rows[0]?.pid;

  if (!backendPid) {
    throw new Error("Failed to obtain backend pid");
  }

  activeQueries.set(input.queryId, {
    backendPid,
    startedAt,
  });

  const cappedQuery = applyRowCap(input.sql, input.maxRows);
  const result = await client.query(cappedQuery.sql, input.params);

  return {
    queryId: input.queryId,
    rows: result.rows as Record<string, unknown>[],
    rowCount: result.rowCount ?? result.rows.length,
    affectedCount:
      result.command === "SELECT" ? 0 : (result.rowCount ?? 0),
    executionTimeMs: Date.now() - startedAt,
    command: result.command,
    capped: cappedQuery.capped,
  };
} catch (error) {
  throw sanitizeDatabaseError(error);
} finally {
  activeQueries.delete(input.queryId);
  client.release();
}
}

async cancel(queryId: string): Promise<boolean> {
const active = activeQueries.get(queryId);

if (!active) {
  return false;
}

await pool.query("SELECT pg_cancel_backend($1)", [active.backendPid]);
return true;
}
}

export const queryExecutionService = new QueryExecutionService();
===== END FILE =====

===== FILE: server/src/routes/history.routes.ts =====
import type { FastifyPluginAsync, FastifyReply } from "fastify";
import { ZodError } from "zod";
import { queryHistoryService } from "../services/query-history.service";
import { getRequestUserKey, getRequestUser } from "../utils/request-user";
import {
createSnippetSchema,
deleteSnippetParamsSchema,
historyListQuerySchema,
updateSnippetParamsSchema,
updateSnippetSchema,
} from "../validators/history.validators";

function sendValidationError(reply: FastifyReply, error: ZodError) {
return reply.code(400).send({
error: error.issues[0]?.message ?? "Validation failed",
code: "VALIDATION_ERROR",
});
}

export const historyRoutes: FastifyPluginAsync = async (fastify) => {
fastify.get("/api/history", async (request, reply) => {
const parsed = historyListQuerySchema.safeParse(request.query);

if (!parsed.success) {
  return sendValidationError(reply, parsed.error);
}

const userKey = getRequestUserKey(request);

return reply.send({
  items: queryHistoryService.listHistory(userKey, parsed.data.limit),
});
});

fastify.delete("/api/history", async (request, reply) => {
const userKey = getRequestUserKey(request);
queryHistoryService.clearHistory(userKey);

return reply.send({
  success: true,
});
});

fastify.get("/api/snippets", async (request, reply) => {
const userKey = getRequestUserKey(request);

return reply.send({
  items: queryHistoryService.listSnippets(userKey),
});
});

fastify.post("/api/snippets", async (request, reply) => {
const parsed = createSnippetSchema.safeParse(request.body);

if (!parsed.success) {
  return sendValidationError(reply, parsed.error);
}

const user = getRequestUser(request);

if (user.role === "read-only") {
  return reply.code(403).send({
    error: "Read-only users cannot create snippets",
    code: "FORBIDDEN",
  });
}

try {
  const userKey = getRequestUserKey(request);
  const snippet = queryHistoryService.createSnippet(userKey, parsed.data);

  return reply.code(201).send(snippet);
} catch (error) {
  return reply.code(400).send({
    error: error instanceof Error ? error.message : "Failed to create snippet",
    code: "SNIPPET_CREATE_FAILED",
  });
}
});

fastify.put("/api/snippets/:id", async (request, reply) => {
const paramsParsed = updateSnippetParamsSchema.safeParse(request.params);

if (!paramsParsed.success) {
  return sendValidationError(reply, paramsParsed.error);
}

const bodyParsed = updateSnippetSchema.safeParse(request.body);

if (!bodyParsed.success) {
  return sendValidationError(reply, bodyParsed.error);
}

const user = getRequestUser(request);

if (user.role === "read-only") {
  return reply.code(403).send({
    error: "Read-only users cannot update snippets",
    code: "FORBIDDEN",
  });
}

try {
  const userKey = getRequestUserKey(request);
  const snippet = queryHistoryService.updateSnippet(
    userKey,
    paramsParsed.data.id,
    bodyParsed.data,
  );

  return reply.send(snippet);
} catch (error) {
  const message = error instanceof Error ? error.message : "Failed to update snippet";
  const statusCode = message === "Snippet not found" ? 404 : 400;

  return reply.code(statusCode).send({
    error: message,
    code: "SNIPPET_UPDATE_FAILED",
  });
}
});

fastify.delete("/api/snippets/:id", async (request, reply) => {
const parsed = deleteSnippetParamsSchema.safeParse(request.params);

if (!parsed.success) {
  return sendValidationError(reply, parsed.error);
}

const user = getRequestUser(request);

if (user.role === "read-only") {
  return reply.code(403).send({
    error: "Read-only users cannot delete snippets",
    code: "FORBIDDEN",
  });
}

try {
  const userKey = getRequestUserKey(request);
  queryHistoryService.deleteSnippet(userKey, parsed.data.id);

  return reply.send({
    success: true,
  });
} catch (error) {
  const message = error instanceof Error ? error.message : "Failed to delete snippet";
  const statusCode = message === "Snippet not found" ? 404 : 400;

  return reply.code(statusCode).send({
    error: message,
    code: "SNIPPET_DELETE_FAILED",
  });
}
});
};

export default historyRoutes;
===== END FILE =====

===== FILE: server/src/routes/query.routes.ts =====
import { randomUUID } from "node:crypto";
import type { FastifyPluginAsync, FastifyReply } from "fastify";
import { ZodError } from "zod";
import { queryExecutionService } from "../services/query-execution.service";
import { queryHistoryService } from "../services/query-history.service";
import { getRequestUser, getRequestUserKey } from "../utils/request-user";
import {
cancelQueryBodySchema,
executeQueryBodySchema,
} from "../validators/history.validators";

function sendValidationError(reply: FastifyReply, error: ZodError) {
return reply.code(400).send({
error: error.issues[0]?.message ?? "Validation failed",
code: "VALIDATION_ERROR",
});
}

function isReadOnlySql(sql: string): boolean {
const normalized = sql.replace(/^\s+|\s+$/gu, "").replace(/;+$/u, "").toUpperCase();

return (
normalized.startsWith("SELECT ") ||
normalized.startsWith("WITH ") ||
normalized.startsWith("VALUES ") ||
normalized.startsWith("SHOW ") ||
normalized.startsWith("EXPLAIN ")
);
}

export const queryRoutes: FastifyPluginAsync = async (fastify) => {
fastify.post("/api/query/execute", async (request, reply) => {
const parsed = executeQueryBodySchema.safeParse(request.body);

if (!parsed.success) {
  return sendValidationError(reply, parsed.error);
}

const user = getRequestUser(request);

if (user.role === "read-only" && !isReadOnlySql(parsed.data.sql)) {
  return reply.code(403).send({
    error: "Read-only users can execute read-only SQL only",
    code: "FORBIDDEN",
  });
}

const queryId = randomUUID();
const userKey = getRequestUserKey(request);
const startedAt = Date.now();

try {
  const result = await queryExecutionService.execute({
    queryId,
    sql: parsed.data.sql,
    params: parsed.data.params,
    maxRows: parsed.data.maxRows,
  });

  queryHistoryService.addHistoryEntry(userKey, {
    queryId,
    sql: parsed.data.sql,
    executionTimeMs: result.executionTimeMs,
    rowCount: result.rowCount,
    affectedCount: result.affectedCount,
    status: "success",
  });

  return reply.send(result);
} catch (error) {
  const executionTimeMs = Date.now() - startedAt;
  const message =
    typeof error === "object" &&
    error !== null &&
    "error" in error &&
    typeof (error as { error?: unknown }).error === "string"
      ? ((error as { error: string }).error)
      : "Database query failed";

  const code =
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    typeof (error as { code?: unknown }).code === "string"
      ? ((error as { code: string }).code)
      : "QUERY_EXECUTION_FAILED";

  queryHistoryService.addHistoryEntry(userKey, {
    queryId,
    sql: parsed.data.sql,
    executionTimeMs,
    rowCount: 0,
    affectedCount: 0,
    status: "error",
    error: message,
  });

  return reply.code(400).send({
    error: message,
    code,
  });
}
});

fastify.post("/api/query/cancel", async (request, reply) => {
const parsed = cancelQueryBodySchema.safeParse(request.body);

if (!parsed.success) {
  return sendValidationError(reply, parsed.error);
}

const cancelled = await queryExecutionService.cancel(parsed.data.queryId);

if (!cancelled) {
  return reply.code(404).send({
    error: "Query not found or already finished",
    code: "QUERY_NOT_FOUND",
  });
}

return reply.send({
  success: true,
});
});
};

export default queryRoutes;
===== END FILE =====

Phase 9 completed.