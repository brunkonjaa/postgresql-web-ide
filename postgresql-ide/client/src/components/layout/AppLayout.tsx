import { useEffect, useMemo, useState } from 'react';
import { api, ApiError } from '../../api/api';
import { useAuthStore } from '../../stores/auth-store';
import { useObjectExplorerStore } from '../../stores/object-explorer-store';
import { useQueryResultStore } from '../../stores/query-result-store';
import { useTransactionStore } from '../../stores/transaction-store';
import LoginForm from '../auth/LoginForm';
import SqlEditorTabs from '../editor/SqlEditorTabs';
import ObjectExplorerPanel from '../explorer/ObjectExplorerPanel';
import { DataGridPanel } from '../grid/DataGridPanel';
import QueryResultsPanel from '../results/QueryResultsPanel';

type ConnectionState = 'checking' | 'connected' | 'error';

export default function AppLayout() {
  const token = useAuthStore((state) => state.token);
  const user = useAuthStore((state) => state.user);
  const status = useAuthStore((state) => state.status);
  const bootstrapped = useAuthStore((state) => state.bootstrapped);
  const initializeFromStorage = useAuthStore((state) => state.initializeFromStorage);
  const setUser = useAuthStore((state) => state.setUser);
  const setStatus = useAuthStore((state) => state.setStatus);
  const setError = useAuthStore((state) => state.setError);
  const clearSession = useAuthStore((state) => state.clearSession);

  const selectedRelation = useObjectExplorerStore((state) => state.selectedRelation);
  const queryResult = useQueryResultStore((state) => state.result);
  const transactionActive = useTransactionStore((state) => state.active);
  const setTransactionStatus = useTransactionStore((state) => state.setStatus);
  const resetTransaction = useTransactionStore((state) => state.reset);

  const [connectionState, setConnectionState] = useState<ConnectionState>('checking');
  const [shellError, setShellError] = useState<string | null>(null);

  useEffect(() => {
    initializeFromStorage();
  }, [initializeFromStorage]);

  useEffect(() => {
    let mounted = true;

    async function hydrateSession() {
      if (!bootstrapped || !token || user) {
        return;
      }

      try {
        const [currentUser, txStatus] = await Promise.all([api.me(), api.getTransactionStatus()]);

        if (!mounted) {
          return;
        }

        setUser(currentUser);
        setTransactionStatus(txStatus);
      } catch (errorValue) {
        if (!mounted) {
          return;
        }

        const message =
          errorValue instanceof ApiError ? errorValue.message : 'Session validation failed';

        setError(message);
        clearSession();
        resetTransaction();
      }
    }

    if (bootstrapped && !token) {
      setStatus('unauthenticated');
      return;
    }

    void hydrateSession();
    return () => {
      mounted = false;
    };
  }, [bootstrapped, clearSession, resetTransaction, setError, setStatus, setTransactionStatus, setUser, token, user]);

  useEffect(() => {
    let mounted = true;

    async function checkHealth() {
      try {
        await api.getHealth();
        if (mounted) {
          setConnectionState('connected');
        }
      } catch {
        if (mounted) {
          setConnectionState('error');
        }
      }
    }

    void checkHealth();
    const timer = window.setInterval(() => {
      void checkHealth();
    }, 15000);

    return () => {
      mounted = false;
      window.clearInterval(timer);
    };
  }, []);

  const queryPreview = useMemo(() => {
    if (!queryResult) {
      return null;
    }

    const columns = queryResult.rows.length > 0 ? Object.keys(queryResult.rows[0]) : [];
    return {
      columns,
      rows: queryResult.rows,
      rowCount: queryResult.rowCount,
      executionTimeMs: queryResult.executionTimeMs,
      affectedRows: queryResult.affectedCount,
    };
  }, [queryResult]);

  async function runTransactionAction(action: 'begin' | 'commit' | 'rollback') {
    setShellError(null);
    try {
      const status =
        action === 'begin'
          ? await api.beginTransaction()
          : action === 'commit'
            ? await api.commitTransaction()
            : await api.rollbackTransaction();

      setTransactionStatus(status);
    } catch (errorValue) {
      const message = errorValue instanceof ApiError ? errorValue.message : 'Transaction request failed';
      setShellError(message);
    }
  }

  if (!bootstrapped || (token && status === 'loading' && !user)) {
    return (
      <div className="boot-screen">
        <div className="boot-card">Loading workspace...</div>
      </div>
    );
  }

  if (!token || !user) {
    return <LoginForm />;
  }

  const readOnlyRole = user.role === 'read_only';

  return (
    <div className="app-shell">
      <header className="topbar">
        <div className="topbar-left">
          <div className="brand">PostgreSQL IDE</div>
          <span className={`status-pill status-${connectionState}`}>
            DB {connectionState === 'checking' ? 'Checking' : connectionState === 'connected' ? 'Connected' : 'Unavailable'}
          </span>
          <span className={transactionActive ? 'status-pill status-connected' : 'status-pill'}>
            Tx {transactionActive ? 'Active' : 'Idle'}
          </span>
        </div>

        <div className="topbar-right">
          <span className="user-label">
            {user.username} · {user.role}
          </span>
          {!readOnlyRole ? (
            <>
              <button className="secondary-button" onClick={() => void runTransactionAction('begin')} type="button">
                Begin Tx
              </button>
              <button className="secondary-button" onClick={() => void runTransactionAction('commit')} type="button">
                Commit
              </button>
              <button className="secondary-button" onClick={() => void runTransactionAction('rollback')} type="button">
                Rollback
              </button>
            </>
          ) : null}
          <button className="secondary-button" onClick={clearSession} type="button">
            Sign out
          </button>
        </div>
      </header>

      {shellError ? <div className="workspace-banner">{shellError}</div> : null}

      <main className="workspace">
        <ObjectExplorerPanel />
        <SqlEditorTabs />
        <QueryResultsPanel />
        <section className="panel panel-grid">
          <DataGridPanel
            selectedRelation={selectedRelation}
            readOnlyRole={readOnlyRole}
            queryResult={queryPreview}
          />
        </section>
      </main>
    </div>
  );
}
