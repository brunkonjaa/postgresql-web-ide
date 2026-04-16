import type { Pool } from 'pg';
import type {
  GridBrowseRequest,
  GridBrowseResponse,
  GridCapabilities,
  GridColumnMeta,
  GridContext,
  GridDeleteRequest,
  GridFilter,
  GridInsertRequest,
  GridRelationRef,
  GridUpdateRequest,
} from '../types/data-grid';

const IDENTIFIER_REGEX = /^[A-Za-z_][A-Za-z0-9_]*$/;

interface ColumnRow {
  column_name: string;
  data_type: string;
  is_nullable: 'YES' | 'NO';
  column_default: string | null;
  is_identity: 'YES' | 'NO';
  is_generated: 'ALWAYS' | 'NEVER';
  ordinal_position: number;
}

interface KeyRow {
  constraint_name: string;
  constraint_type: 'PRIMARY KEY' | 'UNIQUE';
  column_name: string;
  ordinal_position: number;
}

function assertIdentifier(value: string) {
  if (!IDENTIFIER_REGEX.test(value)) {
    throw new Error('Invalid identifier');
  }
}

function quoteIdentifier(value: string): string {
  assertIdentifier(value);
  return `"${value}"`;
}

function quoteRelation(relation: GridRelationRef): string {
  return `${quoteIdentifier(relation.schema)}.${quoteIdentifier(relation.table)}`;
}

export class DataGridService {
  constructor(private readonly pool: Pool) {}

  private async getColumns(relation: GridRelationRef): Promise<ColumnRow[]> {
    const result = await this.pool.query<ColumnRow>(
      `
        SELECT column_name, data_type, is_nullable, column_default, is_identity, is_generated, ordinal_position
        FROM information_schema.columns
        WHERE table_schema = $1 AND table_name = $2
        ORDER BY ordinal_position
      `,
      [relation.schema, relation.table],
    );

    if (result.rowCount === 0) {
      throw new Error('Table not found');
    }

    return result.rows;
  }

  private async getKeys(relation: GridRelationRef): Promise<KeyRow[]> {
    const result = await this.pool.query<KeyRow>(
      `
        SELECT tc.constraint_name, tc.constraint_type, kcu.column_name, kcu.ordinal_position
        FROM information_schema.table_constraints tc
        JOIN information_schema.key_column_usage kcu
          ON tc.constraint_name = kcu.constraint_name
         AND tc.table_schema = kcu.table_schema
         AND tc.table_name = kcu.table_name
        WHERE tc.table_schema = $1
          AND tc.table_name = $2
          AND tc.constraint_type IN ('PRIMARY KEY', 'UNIQUE')
        ORDER BY CASE WHEN tc.constraint_type = 'PRIMARY KEY' THEN 0 ELSE 1 END,
                 tc.constraint_name,
                 kcu.ordinal_position
      `,
      [relation.schema, relation.table],
    );
    return result.rows;
  }

  private getPreferredKey(keys: KeyRow[]): string[] {
    const grouped = new Map<string, { type: string; columns: string[] }>();
    for (const row of keys) {
      const group = grouped.get(row.constraint_name) ?? { type: row.constraint_type, columns: [] };
      group.columns.push(row.column_name);
      grouped.set(row.constraint_name, group);
    }

    const primary = Array.from(grouped.values()).find((entry) => entry.type === 'PRIMARY KEY');
    if (primary) {
      return primary.columns;
    }

    return Array.from(grouped.values())[0]?.columns ?? [];
  }

  private buildColumnMeta(columns: ColumnRow[], keyColumns: string[], keys: KeyRow[]): GridColumnMeta[] {
    const uniqueColumns = new Set(keys.map((row) => row.column_name));
    return columns.map((column) => ({
      name: column.column_name,
      dataType: column.data_type,
      nullable: column.is_nullable === 'YES',
      editable: column.is_generated === 'NEVER',
      hasDefault: column.column_default !== null || column.is_identity === 'YES',
      isPrimaryKey: keyColumns.includes(column.column_name),
      isUnique: uniqueColumns.has(column.column_name),
    }));
  }

  private buildCapabilities(role: GridContext['role'], keyColumns: string[]): GridCapabilities {
    const canWrite = role === 'read_write';
    const safeMutation = canWrite && keyColumns.length > 0;
    return {
      canEdit: canWrite,
      canInsert: canWrite,
      canDelete: canWrite,
      safeUpdate: safeMutation,
      safeDelete: safeMutation,
    };
  }

  private buildWhereClause(filters: GridFilter[], allowedColumns: Set<string>, params: unknown[] = []): string {
    if (filters.length === 0) {
      return '';
    }

    const clauses = filters.map((filter) => {
      if (!allowedColumns.has(filter.column)) {
        throw new Error('Unknown filter column');
      }

      const columnSql = quoteIdentifier(filter.column);
      if (filter.operator === 'IS NULL' || filter.operator === 'IS NOT NULL') {
        return `${columnSql} ${filter.operator}`;
      }

      if (filter.operator === 'IN') {
        const values = filter.values ?? [];
        if (values.length === 0) {
          throw new Error('IN requires values');
        }
        const refs = values.map((value) => {
          params.push(value);
          return `$${params.length}`;
        });
        return `${columnSql} IN (${refs.join(', ')})`;
      }

      if (filter.operator === 'BETWEEN') {
        params.push(filter.from, filter.to);
        return `${columnSql} BETWEEN $${params.length - 1} AND $${params.length}`;
      }

      params.push(filter.value);
      return `${columnSql} ${filter.operator} $${params.length}`;
    });

    return `WHERE ${clauses.join(' AND ')}`;
  }

  async browse(input: GridBrowseRequest, context: GridContext): Promise<GridBrowseResponse> {
    const columns = await this.getColumns(input.relation);
    const keys = await this.getKeys(input.relation);
    const keyColumns = this.getPreferredKey(keys);
    const allowedColumns = new Set(columns.map((column) => column.column_name));
    const params: unknown[] = [];
    const whereClause = this.buildWhereClause(input.filters, allowedColumns, params);
    const orderBy = input.sort
      ? `ORDER BY ${quoteIdentifier(input.sort.column)} ${input.sort.direction.toUpperCase()}`
      : '';
    const relationSql = quoteRelation(input.relation);

    const countResult = await this.pool.query<{ total: string }>(
      `SELECT COUNT(*)::text AS total FROM ${relationSql} ${whereClause}`,
      params,
    );

    params.push(input.limit, input.offset);
    const dataResult = await this.pool.query<Record<string, unknown>>(
      `SELECT * FROM ${relationSql} ${whereClause} ${orderBy} LIMIT $${params.length - 1} OFFSET $${params.length}`,
      params,
    );

    return {
      relation: input.relation,
      columns: this.buildColumnMeta(columns, keyColumns, keys),
      rows: dataResult.rows,
      totalRows: Number(countResult.rows[0]?.total ?? 0),
      limit: input.limit,
      offset: input.offset,
      keyColumns,
      capabilities: this.buildCapabilities(context.role, keyColumns),
    };
  }

  async update(input: GridUpdateRequest): Promise<{ updated: boolean }> {
    const columns = await this.getColumns(input.relation);
    const keys = await this.getKeys(input.relation);
    const keyColumns = this.getPreferredKey(keys);
    if (keyColumns.length === 0) {
      throw new Error('Cannot safely update without a primary or unique key');
    }

    const columnMeta = new Map(columns.map((column) => [column.column_name, column]));
    const valueEntries = Object.entries(input.values);
    if (valueEntries.length === 0) {
      throw new Error('No values provided for update');
    }

    const params: unknown[] = [];
    const setClause = valueEntries
      .map(([column, value]) => {
        if (!columnMeta.has(column)) {
          throw new Error('Unknown update column');
        }
        params.push(value);
        return `${quoteIdentifier(column)} = $${params.length}`;
      })
      .join(', ');

    const whereClause = keyColumns
      .map((column) => {
        params.push(input.key[column]);
        return `${quoteIdentifier(column)} = $${params.length}`;
      })
      .join(' AND ');

    const result = await this.pool.query(
      `UPDATE ${quoteRelation(input.relation)} SET ${setClause} WHERE ${whereClause}`,
      params,
    );
    return { updated: (result.rowCount ?? 0) > 0 };
  }

  async insert(input: GridInsertRequest): Promise<{ inserted: boolean }> {
    const entries = Object.entries(input.values);
    if (entries.length === 0) {
      throw new Error('No values provided for insert');
    }

    const columns = entries.map(([column]) => quoteIdentifier(column)).join(', ');
    const params = entries.map(([, value]) => value);
    const placeholders = params.map((_, index) => `$${index + 1}`).join(', ');
    const result = await this.pool.query(
      `INSERT INTO ${quoteRelation(input.relation)} (${columns}) VALUES (${placeholders})`,
      params,
    );
    return { inserted: (result.rowCount ?? 0) >= 0 };
  }

  async delete(input: GridDeleteRequest): Promise<{ deleted: boolean }> {
    const keys = await this.getKeys(input.relation);
    const keyColumns = this.getPreferredKey(keys);
    if (keyColumns.length === 0) {
      throw new Error('Cannot safely delete without a primary or unique key');
    }

    const params: unknown[] = [];
    const whereClause = keyColumns
      .map((column) => {
        params.push(input.key[column]);
        return `${quoteIdentifier(column)} = $${params.length}`;
      })
      .join(' AND ');

    const result = await this.pool.query(
      `DELETE FROM ${quoteRelation(input.relation)} WHERE ${whereClause}`,
      params,
    );
    return { deleted: (result.rowCount ?? 0) > 0 };
  }
}
