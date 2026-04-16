export type UserRole = 'read_only' | 'read_write';

export type QueryValue =
  | string
  | number
  | boolean
  | null
  | QueryValue[];

export interface AuthUser {
  id: string;
  username: string;
  role: UserRole;
}

export interface LoginResponse {
  token: string;
  user: AuthUser;
}

export interface QueryExecutionRequest {
  sql: string;
  params?: QueryValue[];
  confirmDangerous?: boolean;
}

export interface QueryExecutionResponse {
  executionId: string;
  command: string;
  rowCount: number;
  rows: Record<string, unknown>[];
  affectedCount: number;
  executionTimeMs: number;
  limited: boolean;
}

export interface HealthResponse {
  status: string;
  database?: string;
  serverTime?: string;
}

export interface ExplorerRelationItem {
  schema: string;
  name: string;
  type: string;
  owner?: string;
  estimatedRows?: number | null;
  hasPrimaryKey?: boolean;
}

export interface ExplorerFunctionItem {
  schema: string;
  name: string;
  identityArguments: string;
  resultType: string;
  language: string;
}

export interface ExplorerTriggerItem {
  schema: string;
  table: string;
  name: string;
  timing: string;
  events: string[];
  functionName: string | null;
}

export interface ExplorerSchemaNode {
  name: string;
  owner: string;
  isSystem: boolean;
  objects: {
    tables: ExplorerRelationItem[];
    views: ExplorerRelationItem[];
    materializedViews: ExplorerRelationItem[];
    indexes: ExplorerRelationItem[];
    functions: ExplorerFunctionItem[];
    triggers: ExplorerTriggerItem[];
    sequences: ExplorerRelationItem[];
    domains: ExplorerRelationItem[];
  };
}

export interface TransactionStatus {
  active: boolean;
  transactionId: string | null;
  startedAt: string | null;
  lastSeenAt: string | null;
  idleTimeoutMs: number;
  alreadyActive?: boolean;
}

export interface QueryHistoryEntry {
  id: string;
  executionId: string;
  sql: string;
  summary: string;
  executedAt: string;
  executionTimeMs: number;
  rowCount: number;
  affectedCount: number;
  status: 'success' | 'error';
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

export interface AnalysisResponse {
  mode: 'EXPLAIN' | 'EXPLAIN_ANALYZE';
  statementType: string;
  executionTimeMs: number;
  warning: string | null;
  plan: unknown;
}

export type ExportFormat = 'csv' | 'json' | 'sql' | 'xlsx';

export interface ApiErrorPayload {
  error: string;
  code?: string;
}
