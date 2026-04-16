import { useMemo } from 'react';
import { useQueryResultStore } from '../../stores/query-result-store';
import { formatCellValue, formatDurationMs } from '../../utils/format';

export default function QueryResultsPanel() {
  const isRunning = useQueryResultStore((state) => state.isRunning);
  const result = useQueryResultStore((state) => state.result);
  const error = useQueryResultStore((state) => state.error);

  const columns = useMemo(() => {
    if (!result || result.rows.length === 0) {
      return [] as string[];
    }

    return Object.keys(result.rows[0]);
  }, [result]);

  return (
    <section className="panel panel-results">
      <div className="panel-header">
        <h2>Query Results</h2>
        {result ? (
          <span className="panel-meta">
            {result.command} · {result.rowCount} rows · {formatDurationMs(result.executionTimeMs)}
          </span>
        ) : null}
      </div>

      {isRunning ? <div className="empty-state">Executing query...</div> : null}
      {!isRunning && error ? <div className="panel-error">{error}</div> : null}
      {!isRunning && !error && !result ? (
        <div className="empty-state">Run a query to populate the results panel.</div>
      ) : null}

      {!isRunning && !error && result ? (
        <div className="results-content">
          <div className="result-summary">
            <span>Execution ID: {result.executionId}</span>
            <span>Affected rows: {result.affectedCount}</span>
            <span>{result.limited ? 'Row cap applied' : 'Full result returned'}</span>
          </div>

          {columns.length > 0 ? (
            <div className="result-table-wrapper">
              <table className="result-table">
                <thead>
                  <tr>
                    {columns.map((column) => (
                      <th key={column}>{column}</th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {result.rows.map((row, index) => (
                    <tr key={`${result.executionId}-${index}`}>
                      {columns.map((column) => (
                        <td key={`${index}-${column}`}>{formatCellValue(row[column])}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="empty-state">Statement completed without returning rows.</div>
          )}
        </div>
      ) : null}
    </section>
  );
}
