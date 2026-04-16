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

export function DataGridFilterBuilder() {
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

);
}
