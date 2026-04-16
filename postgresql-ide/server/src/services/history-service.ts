import { randomUUID } from 'node:crypto';
import type {
  CreateSnippetInput,
  QueryHistoryEntry,
  QuerySnippet,
  UpdateSnippetInput,
} from '../types/history';

interface UserHistoryStore {
  history: QueryHistoryEntry[];
  snippets: QuerySnippet[];
}

interface AddHistoryEntryInput {
  executionId: string;
  sql: string;
  executionTimeMs: number;
  rowCount: number;
  affectedCount: number;
  status: 'success' | 'error';
  error?: string;
}

const MAX_HISTORY_ITEMS = 100;
const MAX_SNIPPETS = 200;

export class HistoryService {
  private readonly store = new Map<string, UserHistoryStore>();

  private getUserStore(userKey: string): UserHistoryStore {
    const existing = this.store.get(userKey);
    if (existing) {
      return existing;
    }

    const created: UserHistoryStore = { history: [], snippets: [] };
    this.store.set(userKey, created);
    return created;
  }

  private buildSummary(sql: string): string {
    const normalized = sql.replace(/\s+/g, ' ').trim();
    return normalized.length <= 120 ? normalized : `${normalized.slice(0, 117)}...`;
  }

  addHistoryEntry(userKey: string, input: AddHistoryEntryInput): QueryHistoryEntry {
    const userStore = this.getUserStore(userKey);
    const entry: QueryHistoryEntry = {
      id: randomUUID(),
      executionId: input.executionId,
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
    return this.getUserStore(userKey).history.slice(0, limit);
  }

  clearHistory(userKey: string): void {
    this.getUserStore(userKey).history = [];
  }

  listSnippets(userKey: string): QuerySnippet[] {
    return [...this.getUserStore(userKey).snippets].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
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
      throw new Error('Snippet not found');
    }

    if (typeof input.name === 'string') {
      snippet.name = input.name.trim();
    }
    if (typeof input.sql === 'string') {
      snippet.sql = input.sql.trim();
    }
    if (Object.prototype.hasOwnProperty.call(input, 'description')) {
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
      throw new Error('Snippet not found');
    }
  }
}

export const historyService = new HistoryService();
