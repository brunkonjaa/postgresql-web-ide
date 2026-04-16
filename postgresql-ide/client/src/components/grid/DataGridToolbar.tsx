import { useMemo } from 'react';
import { useDataGridStore } from '../../stores/data-grid-store';

interface DataGridToolbarProps {
selectedRow: Record<string, unknown> | null;
}

export function DataGridToolbar({ selectedRow }: DataGridToolbarProps) {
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

if (keyColumns.length === 0) {
  return JSON.stringify(selectedRow);
}

return keyColumns.map((column) => `${column}:${String(selectedRow[column])}`).join('|');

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

);
}
