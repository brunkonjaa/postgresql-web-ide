**Phase 14 – Frontend Grid**. This output implements the frontend data grid with TanStack Table using manual server-side pagination/sorting/filtering, and Zustand for shared grid state, which matches the locked stack and frontend state rules. ([tanstack.com][1])

===== FILE: client/src/types/data-grid.ts =====
export type SortDirection = 'asc' | 'desc';

export type FilterOperator =
| '='
| '!='
| '>'
| '<'
| '>='
| '<='
| 'LIKE'
| 'ILIKE'
| 'IN'
| 'BETWEEN'
| 'IS NULL'
| 'IS NOT NULL';

export interface GridColumnMeta {
name: string;
dataType: string;
nullable: boolean;
editable: boolean;
hasDefault: boolean;
isPrimaryKey: boolean;
isUnique: boolean;
}

export interface GridRelationRef {
schema: string;
table: string;
}

export interface GridSort {
column: string;
direction: SortDirection;
}

export interface GridFilter {
id: string;
column: string;
operator: FilterOperator;
value?: string;
values?: string[];
from?: string;
to?: string;
}

export interface GridCapabilities {
canEdit: boolean;
canInsert: boolean;
canDelete: boolean;
safeUpdate: boolean;
safeDelete: boolean;
}

export interface GridBrowseRequest {
relation: GridRelationRef;
limit: number;
offset: number;
sort?: GridSort | null;
filters: GridFilter[];
}

export interface GridBrowseResponse {
relation: GridRelationRef;
columns: GridColumnMeta[];
rows: Record<string, unknown>[];
totalRows: number;
limit: number;
offset: number;
keyColumns: string[];
capabilities: GridCapabilities;
}

export interface GridUpdateRequest {
relation: GridRelationRef;
key: Record<string, unknown>;
values: Record<string, unknown>;
}

export interface GridInsertRequest {
relation: GridRelationRef;
values: Record<string, unknown>;
}

export interface GridDeleteRequest {
relation: GridRelationRef;
key: Record<string, unknown>;
}

export interface QueryResultPayload {
columns: string[];
rows: Record<string, unknown>[];
rowCount: number;
executionTimeMs: number;
affectedRows?: number;
}

export interface ExplainResultPayload {
format: 'text' | 'json';
plan: unknown;
executionTimeMs: number;
}
===== END FILE =====

===== FILE: client/src/services/data-grid-api.ts =====
import type {
GridBrowseRequest,
GridBrowseResponse,
GridDeleteRequest,
GridInsertRequest,
GridUpdateRequest,
} from '../types/data-grid';

const API_BASE = import.meta.env.VITE_API_BASE_URL ?? '/api';

function getAuthToken(): string | null {
return localStorage.getItem('postgresql_ide_token');
}

async function apiRequest<T>(path: string, init: RequestInit): Promise<T> {
const token = getAuthToken();

const response = await fetch(`${API_BASE}${path}`, {
...init,
headers: {
'Content-Type': 'application/json',
...(token ? { Authorization: `Bearer ${token}` } : {}),
...(init.headers ?? {}),
},
});

if (!response.ok) {
let payload: { error?: string; code?: string } | null = null;

```
try {
  payload = (await response.json()) as { error?: string; code?: string };
} catch {
  payload = null;
}

throw new Error(payload?.error || `Request failed with status ${response.status}`);
```

}

if (response.status === 204) {
return undefined as T;
}

return (await response.json()) as T;
}

export async function browseTableData(payload: GridBrowseRequest): Promise<GridBrowseResponse> {
return apiRequest<GridBrowseResponse>('/data/browse', {
method: 'POST',
body: JSON.stringify(payload),
});
}

export async function updateTableRow(payload: GridUpdateRequest): Promise<{ updated: boolean }> {
return apiRequest<{ updated: boolean }>('/data/update', {
method: 'PATCH',
body: JSON.stringify(payload),
});
}

export async function insertTableRow(payload: GridInsertRequest): Promise<{ inserted: boolean }> {
return apiRequest<{ inserted: boolean }>('/data/insert', {
method: 'POST',
body: JSON.stringify(payload),
});
}

export async function deleteTableRow(payload: GridDeleteRequest): Promise<{ deleted: boolean }> {
return apiRequest<{ deleted: boolean }>('/data/delete', {
method: 'DELETE',
body: JSON.stringify(payload),
});
}
===== END FILE =====

===== FILE: client/src/stores/data-grid-store.ts =====
import { create } from 'zustand';
import {
browseTableData,
deleteTableRow,
insertTableRow,
updateTableRow,
} from '../services/data-grid-api';
import type {
GridBrowseRequest,
GridBrowseResponse,
GridCapabilities,
GridColumnMeta,
GridFilter,
GridRelationRef,
GridSort,
} from '../types/data-grid';

type DraftMap = Record<string, Record<string, unknown>>;

interface InsertDraftState {
open: boolean;
values: Record<string, unknown>;
}

interface DataGridState {
relation: GridRelationRef | null;
columns: GridColumnMeta[];
rows: Record<string, unknown>[];
totalRows: number;
pageIndex: number;
pageSize: number;
sort: GridSort | null;
filters: GridFilter[];
keyColumns: string[];
capabilities: GridCapabilities | null;
loading: boolean;
saving: boolean;
deleting: boolean;
inserting: boolean;
error: string | null;
insertDraft: InsertDraftState;
rowDrafts: DraftMap;
readOnlyRole: boolean;
setReadOnlyRole: (value: boolean) => void;
setRelation: (relation: GridRelationRef | null) => Promise<void>;
refresh: () => Promise<void>;
setPageIndex: (pageIndex: number) => Promise<void>;
setPageSize: (pageSize: number) => Promise<void>;
setSort: (sort: GridSort | null) => Promise<void>;
addFilter: () => void;
updateFilter: (id: string, partial: Partial<GridFilter>) => void;
removeFilter: (id: string) => void;
applyFilters: () => Promise<void>;
clearFilters: () => Promise<void>;
updateCellDraft: (row: Record<string, unknown>, column: string, value: unknown) => void;
discardRowDraft: (row: Record<string, unknown>) => void;
saveRowDraft: (row: Record<string, unknown>) => Promise<void>;
deleteRow: (row: Record<string, unknown>) => Promise<void>;
openInsertDraft: () => void;
closeInsertDraft: () => void;
updateInsertDraft: (column: string, value: unknown) => void;
submitInsertDraft: () => Promise<void>;
}

const DEFAULT_CAPABILITIES: GridCapabilities = {
canEdit: false,
canInsert: false,
canDelete: false,
safeUpdate: false,
safeDelete: false,
};

function makeFilterId(): string {
return `${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

function emptyFilter(): GridFilter {
return {
id: makeFilterId(),
column: '',
operator: '=',
value: '',
};
}

function normalizeFilters(filters: GridFilter[]): GridFilter[] {
return filters
.filter((filter) => filter.column.trim() !== '')
.map((filter) => {
if (filter.operator === 'IS NULL' || filter.operator === 'IS NOT NULL') {
return {
id: filter.id,
column: filter.column,
operator: filter.operator,
};
}

```
  if (filter.operator === 'BETWEEN') {
    return {
      id: filter.id,
      column: filter.column,
      operator: filter.operator,
      from: filter.from ?? '',
      to: filter.to ?? '',
    };
  }

  if (filter.operator === 'IN') {
    return {
      id: filter.id,
      column: filter.column,
      operator: filter.operator,
      values: (filter.values ?? []).filter((value) => value.trim() !== ''),
    };
  }

  return {
    id: filter.id,
    column: filter.column,
    operator: filter.operator,
    value: filter.value ?? '',
  };
});
```

}

function buildRequest(state: DataGridState): GridBrowseRequest {
if (!state.relation) {
throw new Error('No relation selected');
}

return {
relation: state.relation,
limit: state.pageSize,
offset: state.pageIndex * state.pageSize,
sort: state.sort,
filters: normalizeFilters(state.filters),
};
}

function getRowKey(row: Record<string, unknown>, keyColumns: string[]): string {
if (keyColumns.length === 0) {
return JSON.stringify(row);
}

return keyColumns.map((column) => `${column}:${String(row[column])}`).join('|');
}

function getRowIdentity(
row: Record<string, unknown>,
keyColumns: string[],
): Record<string, unknown> | null {
if (keyColumns.length === 0) {
return null;
}

const key: Record<string, unknown> = {};

for (const column of keyColumns) {
if (!(column in row)) {
return null;
}

```
key[column] = row[column];
```

}

return key;
}

async function loadPageIntoStore(
set: (partial: Partial<DataGridState>) => void,
get: () => DataGridState,
): Promise<void> {
const state = get();

if (!state.relation) {
set({
columns: [],
rows: [],
totalRows: 0,
keyColumns: [],
capabilities: DEFAULT_CAPABILITIES,
error: null,
loading: false,
});
return;
}

set({ loading: true, error: null });

try {
const response: GridBrowseResponse = await browseTableData(buildRequest(state));

```
set({
  columns: response.columns,
  rows: response.rows,
  totalRows: response.totalRows,
  keyColumns: response.keyColumns,
  capabilities: response.capabilities,
  loading: false,
  rowDrafts: {},
});
```

} catch (error) {
set({
loading: false,
error: error instanceof Error ? error.message : 'Failed to load table data',
});
}
}

export const useDataGridStore = create<DataGridState>((set, get) => ({
relation: null,
columns: [],
rows: [],
totalRows: 0,
pageIndex: 0,
pageSize: 25,
sort: null,
filters: [],
keyColumns: [],
capabilities: DEFAULT_CAPABILITIES,
loading: false,
saving: false,
deleting: false,
inserting: false,
error: null,
insertDraft: {
open: false,
values: {},
},
rowDrafts: {},
readOnlyRole: false,

setReadOnlyRole: (value) => {
set({ readOnlyRole: value });
},

setRelation: async (relation) => {
set({
relation,
pageIndex: 0,
sort: null,
filters: [],
error: null,
rowDrafts: {},
insertDraft: {
open: false,
values: {},
},
});

```
await loadPageIntoStore(set, get);
```

},

refresh: async () => {
await loadPageIntoStore(set, get);
},

setPageIndex: async (pageIndex) => {
set({ pageIndex });
await loadPageIntoStore(set, get);
},

setPageSize: async (pageSize) => {
set({ pageSize, pageIndex: 0 });
await loadPageIntoStore(set, get);
},

setSort: async (sort) => {
set({ sort, pageIndex: 0 });
await loadPageIntoStore(set, get);
},

addFilter: () => {
set((state) => ({
filters: [...state.filters, emptyFilter()],
}));
},

updateFilter: (id, partial) => {
set((state) => ({
filters: state.filters.map((filter) =>
filter.id === id
? {
...filter,
...partial,
...(partial.operator && partial.operator !== 'IN' ? { values: undefined } : {}),
...(partial.operator && partial.operator !== 'BETWEEN'
? { from: undefined, to: undefined }
: {}),
...(partial.operator &&
(partial.operator === 'IS NULL' || partial.operator === 'IS NOT NULL')
? { value: undefined, values: undefined, from: undefined, to: undefined }
: {}),
}
: filter,
),
}));
},

removeFilter: (id) => {
set((state) => ({
filters: state.filters.filter((filter) => filter.id !== id),
}));
},

applyFilters: async () => {
set({ pageIndex: 0 });
await loadPageIntoStore(set, get);
},

clearFilters: async () => {
set({ filters: [], pageIndex: 0 });
await loadPageIntoStore(set, get);
},

updateCellDraft: (row, column, value) => {
const { keyColumns } = get();
const rowKey = getRowKey(row, keyColumns);

```
set((state) => ({
  rowDrafts: {
    ...state.rowDrafts,
    [rowKey]: {
      ...(state.rowDrafts[rowKey] ?? {}),
      [column]: value,
    },
  },
}));
```

},

discardRowDraft: (row) => {
const { keyColumns, rowDrafts } = get();
const rowKey = getRowKey(row, keyColumns);
const nextDrafts = { ...rowDrafts };
delete nextDrafts[rowKey];
set({ rowDrafts: nextDrafts });
},

saveRowDraft: async (row) => {
const state = get();
const key = getRowIdentity(row, state.keyColumns);
const rowKey = getRowKey(row, state.keyColumns);
const draftValues = state.rowDrafts[rowKey];

```
if (!state.relation || !draftValues || Object.keys(draftValues).length === 0) {
  return;
}

if (state.readOnlyRole || !state.capabilities?.canEdit || !state.capabilities.safeUpdate) {
  set({ error: 'Editing is disabled for this table or role' });
  return;
}

if (!key) {
  set({ error: 'Cannot safely update a row without a primary or unique key' });
  return;
}

set({ saving: true, error: null });

try {
  await updateTableRow({
    relation: state.relation,
    key,
    values: draftValues,
  });

  const nextDrafts = { ...get().rowDrafts };
  delete nextDrafts[rowKey];

  set({
    saving: false,
    rowDrafts: nextDrafts,
  });

  await loadPageIntoStore(set, get);
} catch (error) {
  set({
    saving: false,
    error: error instanceof Error ? error.message : 'Failed to update row',
  });
}
```

},

deleteRow: async (row) => {
const state = get();
const key = getRowIdentity(row, state.keyColumns);

```
if (!state.relation) {
  return;
}

if (state.readOnlyRole || !state.capabilities?.canDelete || !state.capabilities.safeDelete) {
  set({ error: 'Delete is disabled for this table or role' });
  return;
}

if (!key) {
  set({ error: 'Cannot safely delete a row without a primary or unique key' });
  return;
}

set({ deleting: true, error: null });

try {
  await deleteTableRow({
    relation: state.relation,
    key,
  });

  set({ deleting: false });
  await loadPageIntoStore(set, get);
} catch (error) {
  set({
    deleting: false,
    error: error instanceof Error ? error.message : 'Failed to delete row',
  });
}
```

},

openInsertDraft: () => {
const { columns } = get();
const initialValues: Record<string, unknown> = {};

```
for (const column of columns) {
  initialValues[column.name] = '';
}

set({
  insertDraft: {
    open: true,
    values: initialValues,
  },
});
```

},

closeInsertDraft: () => {
set({
insertDraft: {
open: false,
values: {},
},
});
},

updateInsertDraft: (column, value) => {
set((state) => ({
insertDraft: {
...state.insertDraft,
values: {
...state.insertDraft.values,
[column]: value,
},
},
}));
},

submitInsertDraft: async () => {
const state = get();

```
if (!state.relation) {
  return;
}

if (state.readOnlyRole || !state.capabilities?.canInsert) {
  set({ error: 'Insert is disabled for this table or role' });
  return;
}

set({ inserting: true, error: null });

try {
  const values = Object.fromEntries(
    Object.entries(state.insertDraft.values).filter(([, value]) => value !== ''),
  );

  await insertTableRow({
    relation: state.relation,
    values,
  });

  set({
    inserting: false,
    insertDraft: {
      open: false,
      values: {},
    },
  });

  await loadPageIntoStore(set, get);
} catch (error) {
  set({
    inserting: false,
    error: error instanceof Error ? error.message : 'Failed to insert row',
  });
}
```

},
}));
===== END FILE =====

===== FILE: client/src/components/data-grid/DataGridFilterBuilder.tsx =====
import type { ChangeEvent } from 'react';
import { useMemo } from 'react';
import { useDataGridStore } from '../../stores/data-grid-store';
import type { FilterOperator } from '../../types/data-grid';

const OPERATORS: FilterOperator[] = [
'=',
'!=',
'>',
'<',
'>=',
'<=',
'LIKE',
'ILIKE',
'IN',
'BETWEEN',
'IS NULL',
'IS NOT NULL',
];

export function DataGridFilterBuilder(): JSX.Element {
const columns = useDataGridStore((state) => state.columns);
const filters = useDataGridStore((state) => state.filters);
const addFilter = useDataGridStore((state) => state.addFilter);
const updateFilter = useDataGridStore((state) => state.updateFilter);
const removeFilter = useDataGridStore((state) => state.removeFilter);
const applyFilters = useDataGridStore((state) => state.applyFilters);
const clearFilters = useDataGridStore((state) => state.clearFilters);
const loading = useDataGridStore((state) => state.loading);

const columnNames = useMemo(() => columns.map((column) => column.name), [columns]);

const onInValueChange = (id: string, value: string) => {
updateFilter(id, {
values: value
.split(',')
.map((entry) => entry.trim())
.filter(Boolean),
});
};

const onDefaultValueChange = (id: string, event: ChangeEvent<HTMLInputElement>) => {
updateFilter(id, { value: event.target.value });
};

return ( <section className="data-grid-filter-builder"> <div className="data-grid-filter-builder__header"> <strong>Filters</strong> <div className="data-grid-filter-builder__actions">
<button type="button" onClick={addFilter} disabled={loading || columnNames.length === 0}>
Add filter </button>
<button type="button" onClick={() => void applyFilters()} disabled={loading}>
Apply </button>
<button type="button" onClick={() => void clearFilters()} disabled={loading}>
Clear </button> </div> </div>

```
  {filters.length === 0 ? (
    <div className="data-grid-filter-builder__empty">No active filters</div>
  ) : null}

  {filters.map((filter) => (
    <div key={filter.id} className="data-grid-filter-builder__row">
      <select
        value={filter.column}
        onChange={(event) => updateFilter(filter.id, { column: event.target.value })}
      >
        <option value="">Select column</option>
        {columnNames.map((columnName) => (
          <option key={columnName} value={columnName}>
            {columnName}
          </option>
        ))}
      </select>

      <select
        value={filter.operator}
        onChange={(event) =>
          updateFilter(filter.id, { operator: event.target.value as FilterOperator })
        }
      >
        {OPERATORS.map((operator) => (
          <option key={operator} value={operator}>
            {operator}
          </option>
        ))}
      </select>

      {filter.operator === 'BETWEEN' ? (
        <>
          <input
            type="text"
            placeholder="From"
            value={filter.from ?? ''}
            onChange={(event) => updateFilter(filter.id, { from: event.target.value })}
          />
          <input
            type="text"
            placeholder="To"
            value={filter.to ?? ''}
            onChange={(event) => updateFilter(filter.id, { to: event.target.value })}
          />
        </>
      ) : null}

      {filter.operator === 'IN' ? (
        <input
          type="text"
          placeholder="Comma-separated values"
          value={(filter.values ?? []).join(', ')}
          onChange={(event) => onInValueChange(filter.id, event.target.value)}
        />
      ) : null}

      {filter.operator !== 'BETWEEN' &&
      filter.operator !== 'IN' &&
      filter.operator !== 'IS NULL' &&
      filter.operator !== 'IS NOT NULL' ? (
        <input
          type="text"
          placeholder="Value"
          value={filter.value ?? ''}
          onChange={(event) => onDefaultValueChange(filter.id, event)}
        />
      ) : null}

      <button type="button" onClick={() => removeFilter(filter.id)} aria-label="Remove filter">
        Remove
      </button>
    </div>
  ))}
</section>
```

);
}
===== END FILE =====

===== FILE: client/src/components/data-grid/DataGridToolbar.tsx =====
import { useMemo } from 'react';
import { useDataGridStore } from '../../stores/data-grid-store';

interface DataGridToolbarProps {
selectedRow: Record<string, unknown> | null;
}

export function DataGridToolbar({ selectedRow }: DataGridToolbarProps): JSX.Element {
const relation = useDataGridStore((state) => state.relation);
const capabilities = useDataGridStore((state) => state.capabilities);
const readOnlyRole = useDataGridStore((state) => state.readOnlyRole);
const rowDrafts = useDataGridStore((state) => state.rowDrafts);
const keyColumns = useDataGridStore((state) => state.keyColumns);
const openInsertDraft = useDataGridStore((state) => state.openInsertDraft);
const saveRowDraft = useDataGridStore((state) => state.saveRowDraft);
const discardRowDraft = useDataGridStore((state) => state.discardRowDraft);
const deleteRow = useDataGridStore((state) => state.deleteRow);
const refresh = useDataGridStore((state) => state.refresh);
const loading = useDataGridStore((state) => state.loading);
const saving = useDataGridStore((state) => state.saving);
const deleting = useDataGridStore((state) => state.deleting);
const inserting = useDataGridStore((state) => state.inserting);

const selectedRowKey = useMemo(() => {
if (!selectedRow) {
return null;
}

```
if (keyColumns.length === 0) {
  return JSON.stringify(selectedRow);
}

return keyColumns.map((column) => `${column}:${String(selectedRow[column])}`).join('|');
```

}, [keyColumns, selectedRow]);

const hasDraft = selectedRowKey ? Boolean(rowDrafts[selectedRowKey]) : false;

const canInsert = Boolean(relation) && !readOnlyRole && Boolean(capabilities?.canInsert);
const canEdit =
Boolean(relation) &&
Boolean(selectedRow) &&
!readOnlyRole &&
Boolean(capabilities?.canEdit) &&
Boolean(capabilities?.safeUpdate);
const canDelete =
Boolean(relation) &&
Boolean(selectedRow) &&
!readOnlyRole &&
Boolean(capabilities?.canDelete) &&
Boolean(capabilities?.safeDelete);

return ( <div className="data-grid-toolbar"> <div className="data-grid-toolbar__left"> <strong>Table Data</strong>
{relation ? ( <span className="data-grid-toolbar__relation">
{relation.schema}.{relation.table} </span>
) : ( <span className="data-grid-toolbar__relation">No table selected</span>
)} </div>

```
  <div className="data-grid-toolbar__right">
    <button type="button" onClick={() => void refresh()} disabled={!relation || loading}>
      Refresh
    </button>
    <button
      type="button"
      onClick={openInsertDraft}
      disabled={!canInsert || loading || saving || deleting || inserting}
    >
      Insert row
    </button>
    <button
      type="button"
      onClick={() => selectedRow && void saveRowDraft(selectedRow)}
      disabled={!canEdit || !hasDraft || saving || deleting || inserting}
    >
      Save row
    </button>
    <button
      type="button"
      onClick={() => selectedRow && discardRowDraft(selectedRow)}
      disabled={!canEdit || !hasDraft || saving || deleting || inserting}
    >
      Discard changes
    </button>
    <button
      type="button"
      onClick={() => selectedRow && void deleteRow(selectedRow)}
      disabled={!canDelete || loading || saving || deleting || inserting}
    >
      Delete row
    </button>
  </div>
</div>
```

);
}
===== END FILE =====

===== FILE: client/src/components/data-grid/DataGridPanel.tsx =====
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
import './data-grid.css';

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
}): JSX.Element {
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

function InsertRowModal(): JSX.Element | null {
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

```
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
```

);
}

function QueryResultTab({ result }: { result: QueryResultPayload | null | undefined }): JSX.Element {
if (!result) {
return <div className="data-grid-placeholder">No query result available</div>;
}

return ( <div className="result-preview"> <div className="result-preview__meta"> <span>Rows: {result.rowCount}</span> <span>Time: {result.executionTimeMs} ms</span>
{typeof result.affectedRows === 'number' ? ( <span>Affected: {result.affectedRows}</span>
) : null} </div>

```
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
```

);
}

function ExplainTab({ result }: { result: ExplainResultPayload | null | undefined }): JSX.Element {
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
}: DataGridPanelProps): JSX.Element {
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

```
return [
  {
    id: sort.column,
    desc: sort.direction === 'desc',
  },
];
```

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

```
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
```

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

```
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
```

);
}
===== END FILE =====

===== FILE: client/src/components/data-grid/data-grid.css =====
.data-grid-panel {
display: flex;
flex-direction: column;
gap: 12px;
height: 100%;
min-height: 0;
padding: 12px;
background: var(--panel-bg, #111827);
color: var(--panel-fg, #f9fafb);
}

.data-grid-tabs {
display: flex;
gap: 8px;
}

.data-grid-tabs button,
.data-grid-toolbar button,
.data-grid-filter-builder button,
.data-grid-pagination button,
.data-grid-pagination select,
.data-grid-modal button {
border: 1px solid #374151;
background: #1f2937;
color: #f9fafb;
border-radius: 6px;
padding: 8px 10px;
cursor: pointer;
}

.data-grid-tabs button.active {
background: #2563eb;
border-color: #2563eb;
}

.data-grid-toolbar {
display: flex;
justify-content: space-between;
align-items: center;
gap: 12px;
flex-wrap: wrap;
}

.data-grid-toolbar__left,
.data-grid-toolbar__right,
.data-grid-pagination,
.data-grid-pagination__controls,
.data-grid-pagination__summary,
.data-grid-filter-builder__header,
.data-grid-filter-builder__actions {
display: flex;
align-items: center;
gap: 8px;
}

.data-grid-toolbar__relation {
opacity: 0.8;
}

.data-grid-filter-builder {
border: 1px solid #374151;
border-radius: 8px;
padding: 10px;
background: #0f172a;
}

.data-grid-filter-builder__row {
display: grid;
grid-template-columns: minmax(160px, 1fr) minmax(140px, 180px) minmax(180px, 1fr) auto;
gap: 8px;
margin-top: 8px;
}

.data-grid-filter-builder__row input,
.data-grid-filter-builder__row select,
.data-grid-cell-input,
.data-grid-modal__field input {
width: 100%;
border: 1px solid #4b5563;
background: #111827;
color: #f9fafb;
border-radius: 6px;
padding: 8px;
box-sizing: border-box;
}

.data-grid-table-wrap,
.result-preview__table-wrap {
border: 1px solid #374151;
border-radius: 8px;
overflow: auto;
min-height: 0;
flex: 1;
}

.data-grid-table,
.result-preview__table {
width: 100%;
border-collapse: collapse;
}

.data-grid-table th,
.data-grid-table td,
.result-preview__table th,
.result-preview__table td {
border-bottom: 1px solid #1f2937;
padding: 10px;
vertical-align: top;
text-align: left;
}

.data-grid-th {
position: sticky;
top: 0;
background: #0f172a;
cursor: pointer;
user-select: none;
}

.data-grid-header-cell {
display: flex;
flex-direction: column;
gap: 2px;
}

.data-grid-header-cell small {
opacity: 0.7;
font-weight: 400;
}

.data-grid-table tbody tr.selected {
background: rgba(37, 99, 235, 0.15);
}

.data-grid-placeholder,
.data-grid-error {
border: 1px solid #374151;
border-radius: 8px;
padding: 16px;
background: #0f172a;
}

.data-grid-error {
border-color: #7f1d1d;
color: #fecaca;
}

.result-preview,
.explain-preview {
display: flex;
flex-direction: column;
gap: 12px;
min-height: 0;
flex: 1;
}

.result-preview__meta {
display: flex;
gap: 12px;
flex-wrap: wrap;
}

.explain-preview__body {
margin: 0;
padding: 12px;
border: 1px solid #374151;
border-radius: 8px;
background: #0f172a;
overflow: auto;
min-height: 0;
white-space: pre-wrap;
word-break: break-word;
}

.data-grid-modal-backdrop {
position: fixed;
inset: 0;
background: rgba(0, 0, 0, 0.55);
display: flex;
justify-content: center;
align-items: center;
z-index: 30;
}

.data-grid-modal {
width: min(720px, 92vw);
max-height: 80vh;
overflow: auto;
border: 1px solid #374151;
border-radius: 10px;
background: #111827;
color: #f9fafb;
}

.data-grid-modal__header,
.data-grid-modal__footer {
padding: 12px;
border-bottom: 1px solid #1f2937;
}

.data-grid-modal__footer {
border-bottom: 0;
border-top: 1px solid #1f2937;
display: flex;
justify-content: flex-end;
gap: 8px;
}

.data-grid-modal__body {
display: grid;
grid-template-columns: repeat(2, minmax(0, 1fr));
gap: 10px;
padding: 12px;
}

.data-grid-modal__field {
display: flex;
flex-direction: column;
gap: 6px;
}

@media (max-width: 960px) {
.data-grid-filter-builder__row {
grid-template-columns: 1fr;
}

.data-grid-modal__body {
grid-template-columns: 1fr;
}
}
===== END FILE =====

===== FILE: client/src/components/workbench/ResultsPane.tsx =====
import type {
ExplainResultPayload,
GridRelationRef,
QueryResultPayload,
} from '../../types/data-grid';
import { DataGridPanel } from '../data-grid/DataGridPanel';

interface ResultsPaneProps {
selectedRelation: GridRelationRef | null;
queryResult?: QueryResultPayload | null;
explainResult?: ExplainResultPayload | null;
readOnlyRole?: boolean;
}

export function ResultsPane({
selectedRelation,
queryResult,
explainResult,
readOnlyRole = false,
}: ResultsPaneProps): JSX.Element {
return ( <DataGridPanel
   selectedRelation={selectedRelation}
   queryResult={queryResult}
   explainResult={explainResult}
   readOnlyRole={readOnlyRole}
 />
);
}
===== END FILE =====

**PHASE 14 COMPLETED**
