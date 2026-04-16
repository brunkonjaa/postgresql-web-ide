import ExcelJS from "exceljs";
import QueryStream from "pg-query-stream";
import type { PoolClient } from "pg";
import { pool } from "../db/pool";
export type ExportFormat = 'csv' | 'json' | 'sql' | 'xlsx';

export interface ExportFilter {
  column: string;
  operator:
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
  value?: string | number | boolean | null | Array<string | number | boolean | null>;
  secondValue?: string | number | boolean | null;
}

export interface ExportSort {
  column: string;
  direction: 'asc' | 'desc';
}

export interface ExportRequest {
  schema: string;
  table: string;
  columns?: string[];
  filters: ExportFilter[];
  sort: ExportSort[];
  fileName?: string;
}

const IDENTIFIER_REGEX = /^[A-Za-z_][A-Za-z0-9_]*$/;
const EXPORT_BATCH_SIZE = 500;
const DEFAULT_EXPORT_MAX_ROWS = 100000;

const OPERATOR_MAP: Record<string, string> = {
  "=": "=",
  "!=": "!=",
  ">": ">",
  "<": "<",
  ">=": ">=",
  "<=": "<=",
  "LIKE": "LIKE",
  "ILIKE": "ILIKE",
};

type ExportQueryParts = {
  sql: string;
  params: unknown[];
  selectedColumns: string[];
};

type ReplyLike = {
  raw: NodeJS.WritableStream & {
    destroy: (error?: Error) => void;
    end: (chunk?: unknown) => void;
    write: (chunk: unknown) => boolean;
  };
  header: (name: string, value: string) => unknown;
};

function assertSafeIdentifier(value: string): void {
  if (!IDENTIFIER_REGEX.test(value)) {
    throw new Error("Invalid identifier");
  }
}

function quoteIdentifier(identifier: string): string {
  assertSafeIdentifier(identifier);
  return `"${identifier}"`;
}

function quoteQualifiedName(schema: string, table: string): string {
  return `${quoteIdentifier(schema)}.${quoteIdentifier(table)}`;
}

function getExportMaxRows(): number {
  const configured = Number(process.env.EXPORT_MAX_ROWS ?? DEFAULT_EXPORT_MAX_ROWS);

  if (!Number.isFinite(configured) || configured <= 0) {
    return DEFAULT_EXPORT_MAX_ROWS;
  }

  return Math.floor(configured);
}

function buildAttachmentFileName(fileName: string, format: ExportFormat): string {
  const baseName = fileName.replace(/\.[A-Za-z0-9]+$/, "").slice(0, 100);
  return `${baseName || "export"}.${format}`;
}

function escapeCsvCell(value: unknown): string {
  if (value === null || value === undefined) {
    return "";
  }

  let text = String(value);

  if (/^[=+\-@]/.test(text)) {
    text = `'${text}`;
  }

  if (/[",\n]/.test(text)) {
    return `"${text.replace(/"/g, '""')}"`;
  }

  return text;
}

function toSqlLiteral(value: unknown): string {
  if (value === null || value === undefined) {
    return "NULL";
  }

  if (value instanceof Date) {
    return `'${value.toISOString().replace(/'/g, "''")}'`;
  }

  if (typeof value === "number") {
    if (!Number.isFinite(value)) {
      throw new Error("Cannot export non-finite numeric value");
    }
    return String(value);
  }

  if (typeof value === "boolean") {
    return value ? "TRUE" : "FALSE";
  }

  if (typeof value === "object") {
    return `'${JSON.stringify(value).replace(/'/g, "''")}'::jsonb`;
  }

  return `'${String(value).replace(/'/g, "''")}'`;
}

async function getAvailableColumns(schema: string, table: string): Promise<string[]> {
  const result = await pool.query<{ column_name: string }>(
    `
      SELECT column_name
      FROM information_schema.columns
      WHERE table_schema = $1
        AND table_name = $2
      ORDER BY ordinal_position
    `,
    [schema, table],
  );

  if (result.rowCount === 0) {
    throw new Error("Requested table does not exist or has no visible columns");
  }

  return result.rows.map((row) => row.column_name);
}

async function resolveSelectedColumns(
  schema: string,
  table: string,
  requestedColumns?: string[],
): Promise<string[]> {
  const availableColumns = await getAvailableColumns(schema, table);
  const allowed = new Set(availableColumns);

  if (!requestedColumns || requestedColumns.length === 0) {
    return availableColumns;
  }

  for (const column of requestedColumns) {
    if (!allowed.has(column)) {
      throw new Error(`Unknown column requested for export: ${column}`);
    }
  }

  return requestedColumns;
}

function buildWhereClause(filters: ExportFilter[]): { clause: string; params: unknown[] } {
  if (filters.length === 0) {
    return { clause: "", params: [] };
  }

  const params: unknown[] = [];
  const parts: string[] = [];

  for (const filter of filters) {
    const columnSql = quoteIdentifier(filter.column);

    if (filter.operator === "IS NULL" || filter.operator === "IS NOT NULL") {
      parts.push(`${columnSql} ${filter.operator}`);
      continue;
    }

    if (filter.operator === "IN") {
      const values = Array.isArray(filter.value) ? filter.value : [];

      if (values.length === 0) {
        throw new Error("IN filter requires a non-empty array");
      }

      const placeholders = values.map((value) => {
        params.push(value);
        return `$${params.length}`;
      });

      parts.push(`${columnSql} IN (${placeholders.join(", ")})`);
      continue;
    }

    if (filter.operator === "BETWEEN") {
      params.push(filter.value);
      const firstRef = `$${params.length}`;
      params.push(filter.secondValue);
      const secondRef = `$${params.length}`;
      parts.push(`${columnSql} BETWEEN ${firstRef} AND ${secondRef}`);
      continue;
    }

    const sqlOperator = OPERATOR_MAP[filter.operator];

    if (!sqlOperator) {
      throw new Error(`Unsupported filter operator: ${filter.operator}`);
    }

    params.push(filter.value);
    const valueRef = `$${params.length}`;
    parts.push(`${columnSql} ${sqlOperator} ${valueRef}`);
  }

  return {
    clause: `WHERE ${parts.join(" AND ")}`,
    params,
  };
}

function buildOrderByClause(sort: ExportSort[], selectedColumns: string[]): string {
  if (sort.length === 0) {
    return "";
  }

  const allowed = new Set(selectedColumns);
  const parts: string[] = [];

  for (const item of sort) {
    if (!allowed.has(item.column)) {
      throw new Error(`Cannot sort by unknown or unselected column: ${item.column}`);
    }

    parts.push(`${quoteIdentifier(item.column)} ${item.direction.toUpperCase()}`);
  }

  return `ORDER BY ${parts.join(", ")}`;
}

async function buildExportQuery(request: ExportRequest): Promise<ExportQueryParts> {
  const selectedColumns = await resolveSelectedColumns(request.schema, request.table, request.columns);
  const selectList = selectedColumns.map(quoteIdentifier).join(", ");
  const fromClause = quoteQualifiedName(request.schema, request.table);
  const where = buildWhereClause(request.filters);
  const orderBy = buildOrderByClause(request.sort, selectedColumns);
  const maxRows = getExportMaxRows();
  const limitParamRef = `$${where.params.length + 1}`;

  return {
    sql: [
      `SELECT ${selectList} FROM ${fromClause}`,
      where.clause,
      orderBy,
      `LIMIT ${limitParamRef}`,
    ]
      .filter(Boolean)
      .join(" "),
    params: [...where.params, maxRows],
    selectedColumns,
  };
}

async function createQueryStream(client: PoolClient, request: ExportRequest) {
  const query = await buildExportQuery(request);
  const stream = client.query(
    new QueryStream(query.sql, query.params, {
      batchSize: EXPORT_BATCH_SIZE,
    }),
  );

  return {
    stream,
    selectedColumns: query.selectedColumns,
  };
}

function setDownloadHeaders(reply: ReplyLike, format: ExportFormat, fileName: string): void {
  const resolved = buildAttachmentFileName(fileName, format);

  const contentTypeMap: Record<ExportFormat, string> = {
    csv: "text/csv; charset=utf-8",
    json: "application/json; charset=utf-8",
    sql: "application/sql; charset=utf-8",
    xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  };

  reply.header("Content-Type", contentTypeMap[format]);
  reply.header("Content-Disposition", `attachment; filename="${resolved}"`);
  reply.header("Cache-Control", "no-store");
}

export async function streamCsvExport(reply: ReplyLike, request: ExportRequest): Promise<void> {
  const client = await pool.connect();

  try {
    const { stream, selectedColumns } = await createQueryStream(client, request);

    setDownloadHeaders(reply, "csv", request.fileName ?? `${request.schema}_${request.table}_export`);
    reply.raw.write(`${selectedColumns.map(escapeCsvCell).join(",")}
`);

    for await (const row of stream as AsyncIterable<Record<string, unknown>>) {
      const line = `${selectedColumns.map((column) => escapeCsvCell(row[column])).join(",")}
`;
      reply.raw.write(line);
    }

    reply.raw.end();
  } catch (error) {
    reply.raw.destroy(error as Error);
    throw error;
  } finally {
    client.release();
  }
}

export async function streamJsonExport(reply: ReplyLike, request: ExportRequest): Promise<void> {
  const client = await pool.connect();

  try {
    const { stream } = await createQueryStream(client, request);

    setDownloadHeaders(reply, "json", request.fileName ?? `${request.schema}_${request.table}_export`);
    reply.raw.write("[");

    let first = true;

    for await (const row of stream as AsyncIterable<Record<string, unknown>>) {
      reply.raw.write(`${first ? "" : ","}${JSON.stringify(row)}`);
      first = false;
    }

    reply.raw.write("]");
    reply.raw.end();
  } catch (error) {
    reply.raw.destroy(error as Error);
    throw error;
  } finally {
    client.release();
  }
}

export async function streamSqlInsertExport(reply: ReplyLike, request: ExportRequest): Promise<void> {
  const client = await pool.connect();

  try {
    const { stream, selectedColumns } = await createQueryStream(client, request);
    const qualifiedTable = quoteQualifiedName(request.schema, request.table);
    const columnList = selectedColumns.map(quoteIdentifier).join(", ");

    setDownloadHeaders(reply, "sql", request.fileName ?? `${request.schema}_${request.table}_export`);

    for await (const row of stream as AsyncIterable<Record<string, unknown>>) {
      const values = selectedColumns.map((column) => toSqlLiteral(row[column])).join(", ");
      reply.raw.write(`INSERT INTO ${qualifiedTable} (${columnList}) VALUES (${values});
`);
    }

    reply.raw.end();
  } catch (error) {
    reply.raw.destroy(error as Error);
    throw error;
  } finally {
    client.release();
  }
}

export async function streamXlsxExport(reply: ReplyLike, request: ExportRequest): Promise<void> {
  const client = await pool.connect();

  try {
    const { stream, selectedColumns } = await createQueryStream(client, request);

    setDownloadHeaders(reply, "xlsx", request.fileName ?? `${request.schema}_${request.table}_export`);

    const workbook = new ExcelJS.stream.xlsx.WorkbookWriter({
      stream: reply.raw as any,
      useStyles: false,
      useSharedStrings: false,
    });

    const worksheet = workbook.addWorksheet("Export");
    worksheet.columns = selectedColumns.map((column) => ({
      header: column,
      key: column,
    }));

    for await (const row of stream as AsyncIterable<Record<string, unknown>>) {
      worksheet.addRow(row).commit();
    }

    worksheet.commit();
    await workbook.commit();
  } catch (error) {
    reply.raw.destroy(error as Error);
    throw error;
  } finally {
    client.release();
  }
}

export async function exportTableData(
  reply: ReplyLike,
  format: ExportFormat,
  request: ExportRequest,
): Promise<void> {
  if (format === "csv") {
    await streamCsvExport(reply, request);
    return;
  }

  if (format === "json") {
    await streamJsonExport(reply, request);
    return;
  }

  if (format === "sql") {
    await streamSqlInsertExport(reply, request);
    return;
  }

  if (format === "xlsx") {
    await streamXlsxExport(reply, request);
    return;
  }

  throw new Error(`Unsupported export format: ${format}`);
}
