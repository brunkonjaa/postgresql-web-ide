import { create } from 'zustand';
import type { QueryExecutionResponse } from '../types/api';

interface QueryResultState {
  isRunning: boolean;
  result: QueryExecutionResponse | null;
  error: string | null;
  setRunning: (isRunning: boolean) => void;
  setResult: (result: QueryExecutionResponse | null) => void;
  setError: (error: string | null) => void;
  clear: () => void;
}

export const useQueryResultStore = create<QueryResultState>((set) => ({
  isRunning: false,
  result: null,
  error: null,
  setRunning: (isRunning) => set({ isRunning }),
  setResult: (result) => set({ result, error: null, isRunning: false }),
  setError: (error) => set({ error, result: null, isRunning: false }),
  clear: () => set({ result: null, error: null, isRunning: false }),
}));
