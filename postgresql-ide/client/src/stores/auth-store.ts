import { create } from 'zustand';
import type { AuthUser } from '../types/api';

const TOKEN_STORAGE_KEY = 'postgresql-ide-token';

type AuthStatus = 'idle' | 'loading' | 'authenticated' | 'unauthenticated';

interface AuthState {
  token: string | null;
  user: AuthUser | null;
  status: AuthStatus;
  error: string | null;
  bootstrapped: boolean;
  initializeFromStorage: () => void;
  setSession: (token: string, user: AuthUser) => void;
  clearSession: () => void;
  setStatus: (status: AuthStatus) => void;
  setError: (error: string | null) => void;
  setUser: (user: AuthUser) => void;
}

export const useAuthStore = create<AuthState>((set) => ({
  token: null,
  user: null,
  status: 'idle',
  error: null,
  bootstrapped: false,
  initializeFromStorage: () => {
    const storedToken = window.localStorage.getItem(TOKEN_STORAGE_KEY);

    set({
      token: storedToken,
      user: null,
      error: null,
      status: storedToken ? 'loading' : 'unauthenticated',
      bootstrapped: true,
    });
  },
  setSession: (token, user) => {
    window.localStorage.setItem(TOKEN_STORAGE_KEY, token);
    set({ token, user, error: null, status: 'authenticated' });
  },
  clearSession: () => {
    window.localStorage.removeItem(TOKEN_STORAGE_KEY);
    set({ token: null, user: null, error: null, status: 'unauthenticated' });
  },
  setStatus: (status) => set({ status }),
  setError: (error) => set({ error }),
  setUser: (user) => set({ user, status: 'authenticated', error: null }),
}));

export function getStoredToken(): string | null {
  return window.localStorage.getItem(TOKEN_STORAGE_KEY);
}
