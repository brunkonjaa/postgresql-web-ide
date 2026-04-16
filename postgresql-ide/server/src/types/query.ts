export type QueryPrimitive = string | number | boolean | null;
export type QueryParam = QueryPrimitive | QueryPrimitive[];

export interface ExecuteQueryRequest {
  sql: string;
  params?: QueryParam[];
  confirmDangerous?: boolean;
}

export interface CancelQueryRequest {
  executionId: string;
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
