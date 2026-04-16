import { create } from 'zustand';
import {
browseTableData,
deleteTableRow,
insertTableRow,
updateTableRow,
} from '../api/api';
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

key[column] = row[column];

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

set({
  columns: response.columns,
  rows: response.rows,
  totalRows: response.totalRows,
  keyColumns: response.keyColumns,
  capabilities: response.capabilities,
  loading: false,
  rowDrafts: {},
});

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

await loadPageIntoStore(set, get);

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

set((state) => ({
  rowDrafts: {
    ...state.rowDrafts,
    [rowKey]: {
      ...(state.rowDrafts[rowKey] ?? {}),
      [column]: value,
    },
  },
}));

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

},

deleteRow: async (row) => {
const state = get();
const key = getRowIdentity(row, state.keyColumns);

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

},

openInsertDraft: () => {
const { columns } = get();
const initialValues: Record<string, unknown> = {};

for (const column of columns) {
  initialValues[column.name] = '';
}

set({
  insertDraft: {
    open: true,
    values: initialValues,
  },
});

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

},
}));
