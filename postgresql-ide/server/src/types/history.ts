export type QueryExecutionStatus = 'success' | 'error';

export interface QueryHistoryEntry {
  id: string;
  executionId: string;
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
