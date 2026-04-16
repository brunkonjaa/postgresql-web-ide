import { z } from 'zod';
import { getStoredToken, useAuthStore } from '../stores/auth-store';
import type {
  AnalysisResponse,
  ApiErrorPayload,
  AuthUser,
  ExplorerSchemaNode,
  ExportFormat,
  HealthResponse,
  LoginResponse,
  QueryExecutionRequest,
  QueryExecutionResponse,
  QueryHistoryEntry,
  QuerySnippet,
  TransactionStatus,
} from '../types/api';
import type {
  GridBrowseRequest,
  GridBrowseResponse,
  GridDeleteRequest,
  GridInsertRequest,
  GridUpdateRequest,
} from '../types/data-grid';

const API_BASE_URL = (import.meta.env.VITE_API_BASE_URL ?? '/api/v1').replace(/\/$/, '');

const authUserSchema = z.object({
  id: z.string().min(1),
  username: z.string().min(1),
  role: z.union([z.literal('read_only'), z.literal('read_write')]),
});

const loginSchema = z.object({
  token: z.string().min(1),
  user: authUserSchema,
});

const apiErrorSchema = z.object({
  error: z.string().min(1),
  code: z.string().optional(),
});

export class ApiError extends Error {
  code?: string;

  constructor(message: string, code?: string) {
    super(message);
    this.name = 'ApiError';
    this.code = code;
  }
}

async function parseResponseBody(response: Response): Promise<unknown> {
  const contentType = response.headers.get('content-type') ?? '';

  if (contentType.includes('application/json')) {
    return response.json();
  }

  if (contentType.includes('application/octet-stream')) {
    return response.blob();
  }

  const text = await response.text();
  return text ? { error: text } : {};
}

async function request<T>(path: string, init: RequestInit = {}, skipAuth = false): Promise<T> {
  const token = getStoredToken();
  const headers = new Headers(init.headers);

  if (!headers.has('Content-Type') && init.body && !(init.body instanceof FormData)) {
    headers.set('Content-Type', 'application/json');
  }

  if (!skipAuth && token) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...init,
    headers,
  });

  const body = await parseResponseBody(response);

  if (!response.ok) {
    const parsed = apiErrorSchema.safeParse(body);
    const payload: ApiErrorPayload = parsed.success
      ? parsed.data
      : { error: 'Request failed' };

    if (response.status === 401) {
      useAuthStore.getState().clearSession();
    }

    throw new ApiError(payload.error, payload.code);
  }

  return body as T;
}

export const api = {
  async login(username: string, password: string): Promise<LoginResponse> {
    const response = await request<unknown>(
      '/auth/login',
      {
        method: 'POST',
        body: JSON.stringify({ username, password }),
      },
      true,
    );

    return loginSchema.parse(response);
  },

  async me(): Promise<AuthUser> {
    const response = await request<unknown>('/auth/me');
    return authUserSchema.parse((response as { user?: unknown }).user ?? response);
  },

  async getHealth(): Promise<HealthResponse> {
    return request<HealthResponse>('/health');
  },

  async getExplorerTree(schema?: string, includeSystem = false): Promise<ExplorerSchemaNode[]> {
    const params = new URLSearchParams();
    if (schema) params.set('schema', schema);
    if (includeSystem) params.set('includeSystem', 'true');
    const query = params.toString();
    const response = await request<{ schemas: ExplorerSchemaNode[] }>(
      `/explorer/tree${query ? `?${query}` : ''}`,
    );
    return response.schemas;
  },

  async executeSql(
    payload: QueryExecutionRequest,
    signal?: AbortSignal,
  ): Promise<QueryExecutionResponse> {
    return request<QueryExecutionResponse>('/query/execute', {
      method: 'POST',
      body: JSON.stringify(payload),
      signal,
    });
  },

  async cancelQuery(executionId: string): Promise<{ cancelled: boolean; executionId: string }> {
    return request<{ cancelled: boolean; executionId: string }>('/query/cancel', {
      method: 'POST',
      body: JSON.stringify({ executionId }),
    });
  },

  async browseTableData(payload: GridBrowseRequest): Promise<GridBrowseResponse> {
    return request<GridBrowseResponse>('/grid/browse', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async updateTableRow(payload: GridUpdateRequest): Promise<{ updated: boolean }> {
    return request<{ updated: boolean }>('/grid/update', {
      method: 'PATCH',
      body: JSON.stringify(payload),
    });
  },

  async insertTableRow(payload: GridInsertRequest): Promise<{ inserted: boolean }> {
    return request<{ inserted: boolean }>('/grid/insert', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },

  async deleteTableRow(payload: GridDeleteRequest): Promise<{ deleted: boolean }> {
    return request<{ deleted: boolean }>('/grid/delete', {
      method: 'DELETE',
      body: JSON.stringify(payload),
    });
  },

  async getTransactionStatus(): Promise<TransactionStatus> {
    return request<TransactionStatus>('/transaction/status');
  },

  async beginTransaction(): Promise<TransactionStatus> {
    return request<TransactionStatus>('/transaction/begin', { method: 'POST' });
  },

  async commitTransaction(): Promise<TransactionStatus> {
    return request<TransactionStatus>('/transaction/commit', { method: 'POST' });
  },

  async rollbackTransaction(): Promise<TransactionStatus> {
    return request<TransactionStatus>('/transaction/rollback', { method: 'POST' });
  },

  async getHistory(limit = 25): Promise<QueryHistoryEntry[]> {
    const response = await request<{ items: QueryHistoryEntry[] }>(`/history?limit=${limit}`);
    return response.items;
  },

  async getSnippets(): Promise<QuerySnippet[]> {
    const response = await request<{ items: QuerySnippet[] }>('/snippets');
    return response.items;
  },

  async analyzeExplain(sql: string): Promise<AnalysisResponse> {
    return request<AnalysisResponse>('/analysis/explain', {
      method: 'POST',
      body: JSON.stringify({ sql }),
    });
  },

  async analyzeExplainAnalyze(sql: string): Promise<AnalysisResponse> {
    return request<AnalysisResponse>('/analysis/explain-analyze', {
      method: 'POST',
      body: JSON.stringify({ sql }),
    });
  },

  async exportData(format: ExportFormat, payload: Record<string, unknown>): Promise<Blob> {
    return request<Blob>(`/export/${format}`, {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  },
};

export const browseTableData = api.browseTableData;
export const updateTableRow = api.updateTableRow;
export const insertTableRow = api.insertTableRow;
export const deleteTableRow = api.deleteTableRow;
