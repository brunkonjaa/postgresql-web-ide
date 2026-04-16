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