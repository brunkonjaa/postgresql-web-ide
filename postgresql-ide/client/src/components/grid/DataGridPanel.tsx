import { useEffect, useMemo, useState } from 'react';
import {
flexRender,
getCoreRowModel,
useReactTable,
type ColumnDef,
type PaginationState,
type SortingState,
} from '@tanstack/react-table';
import { useDataGridStore } from '../../stores/data-grid-store';
import type {
ExplainResultPayload,
GridColumnMeta,
GridRelationRef,
QueryResultPayload,
} from '../../types/data-grid';
import { DataGridFilterBuilder } from './DataGridFilterBuilder';
import { DataGridToolbar } from './DataGridToolbar';

interface DataGridPanelProps {
selectedRelation: GridRelationRef | null;
readOnlyRole?: boolean;
queryResult?: QueryResultPayload | null;
explainResult?: ExplainResultPayload | null;
}

function formatCellValue(value: unknown): string {
if (value === null || value === undefined) {
return '';
}

if (typeof value === 'object') {
return JSON.stringify(value);
}

return String(value);
}

function EditableCell({
row,
column,
}: {
row: Record<string, unknown>;
column: GridColumnMeta;
}) {
const keyColumns = useDataGridStore((state) => state.keyColumns);
const rowDrafts = useDataGridStore((state) => state.rowDrafts);
const capabilities = useDataGridStore((state) => state.capabilities);
const readOnlyRole = useDataGridStore((state) => state.readOnlyRole);
const updateCellDraft = useDataGridStore((state) => state.updateCellDraft);

const rowKey =
keyColumns.length === 0
? JSON.stringify(row)
: keyColumns.map((keyColumn) => `${keyColumn}:${String(row[keyColumn])}`).join('|');

const draftValue = rowDrafts[rowKey]?.[column.name];
const value = draftValue ?? row[column.name];
const editable =
!readOnlyRole &&
Boolean(capabilities?.canEdit) &&
Boolean(capabilities?.safeUpdate) &&
column.editable &&
!column.isPrimaryKey &&
keyColumns.length > 0;

if (!editable) {
return <span>{formatCellValue(value) || <em>NULL</em>}</span>;
}

return (
<input
className="data-grid-cell-input"
type="text"
value={formatCellValue(value)}
onChange={(event) => updateCellDraft(row, column.name, event.target.value)}
/>
);
}

function InsertRowModal() {
const insertDraft = useDataGridStore((state) => state.insertDraft);
const columns = useDataGridStore((state) => state.columns);
const closeInsertDraft = useDataGridStore((state) => state.closeInsertDraft);
const updateInsertDraft = useDataGridStore((state) => state.updateInsertDraft);
const submitInsertDraft = useDataGridStore((state) => state.submitInsertDraft);
const inserting = useDataGridStore((state) => state.inserting);

if (!insertDraft.open) {
return null;
}

return ( <div className="data-grid-modal-backdrop"> <div className="data-grid-modal"> <div className="data-grid-modal__header"> <strong>Insert row</strong> </div>

    <div className="data-grid-modal__body">
      {columns.map((column) => (
        <label key={column.name} className="data-grid-modal__field">
          <span>
            {column.name}
            {column.isPrimaryKey ? ' (key)' : ''}
          </span>
          <input
            type="text"
            value={formatCellValue(insertDraft.values[column.name])}
            onChange={(event) => updateInsertDraft(column.name, event.target.value)}
            disabled={inserting}
          />
        </label>
      ))}
    </div>

    <div className="data-grid-modal__footer">
      <button type="button" onClick={closeInsertDraft} disabled={inserting}>
        Cancel
      </button>
      <button type="button" onClick={() => void submitInsertDraft()} disabled={inserting}>
        Insert
      </button>
    </div>
  </div>
</div>

);
}

function QueryResultTab({ result }: { result: QueryResultPayload | null | undefined }) {
if (!result) {
return <div className="data-grid-placeholder">No query result available</div>;
}

return ( <div className="result-preview"> <div className="result-preview__meta"> <span>Rows: {result.rowCount}</span> <span>Time: {result.executionTimeMs} ms</span>
{typeof result.affectedRows === 'number' ? ( <span>Affected: {result.affectedRows}</span>
) : null} </div>

  <div className="result-preview__table-wrap">
    <table className="result-preview__table">
      <thead>
        <tr>
          {result.columns.map((column) => (
            <th key={column}>{column}</th>
          ))}
        </tr>
      </thead>
      <tbody>
        {result.rows.map((row, index) => (
          <tr key={index}>
            {result.columns.map((column) => (
              <td key={column}>{formatCellValue(row[column])}</td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  </div>
</div>

);
}

function ExplainTab({ result }: { result: ExplainResultPayload | null | undefined }) {
if (!result) {
return <div className="data-grid-placeholder">No explain output available</div>;
}

return ( <div className="explain-preview"> <div className="result-preview__meta"> <span>Format: {result.format}</span> <span>Time: {result.executionTimeMs} ms</span> </div> <pre className="explain-preview__body">
{typeof result.plan === 'string' ? result.plan : JSON.stringify(result.plan, null, 2)} </pre> </div>
);
}

export function DataGridPanel({
selectedRelation,
readOnlyRole = false,
queryResult,
explainResult,
}: DataGridPanelProps) {
const [selectedRowIndex, setSelectedRowIndex] = useState<number | null>(null);
const [activeTab, setActiveTab] = useState<'data' | 'results' | 'explain'>('data');

const relation = useDataGridStore((state) => state.relation);
const rows = useDataGridStore((state) => state.rows);
const columns = useDataGridStore((state) => state.columns);
const totalRows = useDataGridStore((state) => state.totalRows);
const pageIndex = useDataGridStore((state) => state.pageIndex);
const pageSize = useDataGridStore((state) => state.pageSize);
const sort = useDataGridStore((state) => state.sort);
const loading = useDataGridStore((state) => state.loading);
const error = useDataGridStore((state) => state.error);
const setRelation = useDataGridStore((state) => state.setRelation);
const setReadOnlyRole = useDataGridStore((state) => state.setReadOnlyRole);
const setPageIndex = useDataGridStore((state) => state.setPageIndex);
const setPageSize = useDataGridStore((state) => state.setPageSize);
const setSort = useDataGridStore((state) => state.setSort);

useEffect(() => {
setReadOnlyRole(readOnlyRole);
}, [readOnlyRole, setReadOnlyRole]);

useEffect(() => {
void setRelation(selectedRelation);
setSelectedRowIndex(null);
}, [selectedRelation, setRelation]);

const selectedRow =
selectedRowIndex !== null && selectedRowIndex >= 0 && selectedRowIndex < rows.length
? rows[selectedRowIndex]
: null;

const tableColumns = useMemo<ColumnDef<Record<string, unknown>>[]>(
() =>
columns.map((column) => ({
id: column.name,
accessorFn: (row) => row[column.name],
header: () => ( <div className="data-grid-header-cell"> <span>{column.name}</span> <small>{column.dataType}</small> </div>
),
cell: ({ row }) => <EditableCell row={row.original} column={column} />,
})),
[columns],
);

const sortingState = useMemo<SortingState>(() => {
if (!sort) {
return [];
}

return [
  {
    id: sort.column,
    desc: sort.direction === 'desc',
  },
];

}, [sort]);

const paginationState = useMemo<PaginationState>(
() => ({
pageIndex,
pageSize,
}),
[pageIndex, pageSize],
);

const table = useReactTable({
data: rows,
columns: tableColumns,
state: {
sorting: sortingState,
pagination: paginationState,
},
pageCount: Math.max(1, Math.ceil(totalRows / pageSize)),
manualPagination: true,
manualSorting: true,
getCoreRowModel: getCoreRowModel(),
onSortingChange: (updater) => {
const nextSorting = typeof updater === 'function' ? updater(sortingState) : updater;
const next = nextSorting[0];

  if (!next) {
    void setSort(null);
    return;
  }

  void setSort({
    column: next.id,
    direction: next.desc ? 'desc' : 'asc',
  });
},
onPaginationChange: (updater) => {
  const nextPagination =
    typeof updater === 'function' ? updater(paginationState) : updater;

  if (nextPagination.pageSize !== pageSize) {
    void setPageSize(nextPagination.pageSize);
    return;
  }

  if (nextPagination.pageIndex !== pageIndex) {
    void setPageIndex(nextPagination.pageIndex);
  }
},

});

return ( <section className="data-grid-panel"> <div className="data-grid-tabs">
<button
type="button"
className={activeTab === 'data' ? 'active' : ''}
onClick={() => setActiveTab('data')}
>
Data </button>
<button
type="button"
className={activeTab === 'results' ? 'active' : ''}
onClick={() => setActiveTab('results')}
>
Query Results </button>
<button
type="button"
className={activeTab === 'explain' ? 'active' : ''}
onClick={() => setActiveTab('explain')}
>
Explain </button> </div>

  {activeTab === 'data' ? (
    <>
      <DataGridToolbar selectedRow={selectedRow} />
      <DataGridFilterBuilder />

      {!relation ? (
        <div className="data-grid-placeholder">Select a table in Object Explorer</div>
      ) : null}

      {error ? <div className="data-grid-error">{error}</div> : null}

      {relation ? (
        <>
          <div className="data-grid-table-wrap">
            <table className="data-grid-table">
              <thead>
                {table.getHeaderGroups().map((headerGroup) => (
                  <tr key={headerGroup.id}>
                    {headerGroup.headers.map((header) => (
                      <th
                        key={header.id}
                        onClick={header.column.getToggleSortingHandler()}
                        className="data-grid-th"
                      >
                        {flexRender(header.column.columnDef.header, header.getContext())}
                        {{
                          asc: ' ▲',
                          desc: ' ▼',
                        }[header.column.getIsSorted() as string] ?? null}
                      </th>
                    ))}
                  </tr>
                ))}
              </thead>
              <tbody>
                {loading ? (
                  <tr>
                    <td colSpan={Math.max(1, columns.length)} className="data-grid-placeholder">
                      Loading table data...
                    </td>
                  </tr>
                ) : null}

                {!loading && rows.length === 0 ? (
                  <tr>
                    <td colSpan={Math.max(1, columns.length)} className="data-grid-placeholder">
                      No rows returned
                    </td>
                  </tr>
                ) : null}

                {!loading
                  ? table.getRowModel().rows.map((row) => (
                      <tr
                        key={row.id}
                        className={selectedRowIndex === row.index ? 'selected' : ''}
                        onClick={() => setSelectedRowIndex(row.index)}
                      >
                        {row.getVisibleCells().map((cell) => (
                          <td key={cell.id}>
                            {flexRender(cell.column.columnDef.cell, cell.getContext())}
                          </td>
                        ))}
                      </tr>
                    ))
                  : null}
              </tbody>
            </table>
          </div>

          <div className="data-grid-pagination">
            <div className="data-grid-pagination__summary">
              <span>
                Page {pageIndex + 1} of {Math.max(1, Math.ceil(totalRows / pageSize))}
              </span>
              <span>Total rows: {totalRows}</span>
            </div>

            <div className="data-grid-pagination__controls">
              <button
                type="button"
                onClick={() => void setPageIndex(0)}
                disabled={pageIndex === 0 || loading}
              >
                First
              </button>
              <button
                type="button"
                onClick={() => void setPageIndex(Math.max(0, pageIndex - 1))}
                disabled={pageIndex === 0 || loading}
              >
                Prev
              </button>
              <button
                type="button"
                onClick={() =>
                  void setPageIndex(
                    Math.min(Math.max(0, Math.ceil(totalRows / pageSize) - 1), pageIndex + 1),
                  )
                }
                disabled={pageIndex >= Math.ceil(totalRows / pageSize) - 1 || loading}
              >
                Next
              </button>
              <button
                type="button"
                onClick={() =>
                  void setPageIndex(Math.max(0, Math.ceil(totalRows / pageSize) - 1))
                }
                disabled={pageIndex >= Math.ceil(totalRows / pageSize) - 1 || loading}
              >
                Last
              </button>

              <select
                value={pageSize}
                onChange={(event) => void setPageSize(Number(event.target.value))}
                disabled={loading}
              >
                {[10, 25, 50, 100].map((size) => (
                  <option key={size} value={size}>
                    {size} rows
                  </option>
                ))}
              </select>
            </div>
          </div>
        </>
      ) : null}

      <InsertRowModal />
    </>
  ) : null}

  {activeTab === 'results' ? <QueryResultTab result={queryResult} /> : null}
  {activeTab === 'explain' ? <ExplainTab result={explainResult} /> : null}
</section>

);
}
