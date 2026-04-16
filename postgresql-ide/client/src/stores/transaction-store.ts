import { create } from 'zustand';
import type { TransactionStatus } from '../types/api';

interface TransactionState extends TransactionStatus {
  setStatus: (status: TransactionStatus) => void;
  reset: () => void;
}

const initialState: TransactionStatus = {
  active: false,
  transactionId: null,
  startedAt: null,
  lastSeenAt: null,
  idleTimeoutMs: 900000,
};

export const useTransactionStore = create<TransactionState>((set) => ({
  ...initialState,
  setStatus: (status) => set(status),
  reset: () => set(initialState),
}));
