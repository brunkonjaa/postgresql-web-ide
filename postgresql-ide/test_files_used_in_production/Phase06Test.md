Phase 6 implementation
1) New file: server/src/types/filter.ts
export const FILTER_OPERATORS = [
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
] as const;

export type FilterOperator = (typeof FILTER_OPERATORS)[number];

export type FilterPrimitive = string | number | boolean | null;

export interface FilterCondition {
  column: string;
  operator: FilterOperator;
  value?: FilterPrimitive | FilterPrimitive[];
}

export interface BuiltFilterSql {
  clause: string;
  params: FilterPrimitive[];
}
2) New file: server/src/validators/filterSchemas.ts
import { z } from 'zod';
import { FILTER_OPERATORS } from '../types/filter';

const scalarValueSchema = z.union([
  z.string(),
  z.number(),
  z.boolean(),
  z.null(),
]);

const betweenValueSchema = z
  .array(scalarValueSchema)
  .length(2, 'BETWEEN requires exactly two values');

const inValueSchema = z
  .array(scalarValueSchema)
  .min(1, 'IN requires at least one value');

export const filterConditionSchema = z
  .object({
    column: z
      .string()
      .min(1, 'Column is required')
      .regex(
        /^[A-Za-z_][A-Za-z0-9_]*$/,
        'Invalid column identifier'
      ),
    operator: z.enum(FILTER_OPERATORS),
    value: z.union([scalarValueSchema, z.array(scalarValueSchema)]).optional(),
  })
  .superRefine((filter, ctx) => {
    switch (filter.operator) {
      case 'IS NULL':
      case 'IS NOT NULL': {
        if (typeof filter.value !== 'undefined') {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message: `${filter.operator} must not include a value`,
            path: ['value'],
          });
        }
        break;
      }

      case 'IN': {
        const result = inValueSchema.safeParse(filter.value);
        if (!result.success) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message: 'IN requires a non-empty array value',
            path: ['value'],
          });
        }
        break;
      }

      case 'BETWEEN': {
        const result = betweenValueSchema.safeParse(filter.value);
        if (!result.success) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message: 'BETWEEN requires exactly two values',
            path: ['value'],
          });
        }
        break;
      }

      default: {
        if (typeof filter.value === 'undefined') {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message: `${filter.operator} requires a value`,
            path: ['value'],
          });
        }
        break;
      }
    }
  });

export const filterArraySchema = z.array(filterConditionSchema).default([]);
3) New file: server/src/services/filter-builder.ts
import {
  BuiltFilterSql,
  FilterCondition,
  FilterPrimitive,
} from '../types/filter';
import { filterArraySchema } from '../validators/filterSchemas';

interface BuildFilterSqlOptions {
  filters: FilterCondition[];
  allowedColumns: string[];
  tableAlias?: string;
  startParamIndex?: number;
}

const IDENTIFIER_REGEX = /^[A-Za-z_][A-Za-z0-9_]*$/;

function assertSafeIdentifier(identifier: string, kind: 'column' | 'alias'): void {
  if (!IDENTIFIER_REGEX.test(identifier)) {
    throw new Error(`Invalid ${kind} identifier`);
  }
}

function quoteIdentifier(identifier: string): string {
  assertSafeIdentifier(identifier, 'column');
  return `"${identifier}"`;
}

function normalizeAllowedColumns(columns: string[]): Set<string> {
  return new Set(columns.map((column) => column.trim()));
}

function assertAllowedColumn(column: string, allowedColumns: Set<string>): void {
  if (!allowedColumns.has(column)) {
    throw new Error(`Column "${column}" is not allowed for filtering`);
  }
}

function buildQualifiedColumn(column: string, tableAlias?: string): string {
  const quotedColumn = quoteIdentifier(column);

  if (!tableAlias) {
    return quotedColumn;
  }

  assertSafeIdentifier(tableAlias, 'alias');
  return `"${tableAlias}".${quotedColumn}`;
}

function isScalarArray(value: unknown): value is FilterPrimitive[] {
  return Array.isArray(value);
}

export function buildFilterSql({
  filters,
  allowedColumns,
  tableAlias,
  startParamIndex = 1,
}: BuildFilterSqlOptions): BuiltFilterSql {
  const parsedFilters = filterArraySchema.parse(filters);
  const allowedColumnSet = normalizeAllowedColumns(allowedColumns);
  const params: FilterPrimitive[] = [];
  const fragments: string[] = [];
  let paramIndex = startParamIndex;

  for (const filter of parsedFilters) {
    assertAllowedColumn(filter.column, allowedColumnSet);

    const qualifiedColumn = buildQualifiedColumn(filter.column, tableAlias);

    switch (filter.operator) {
      case 'IS NULL': {
        fragments.push(`${qualifiedColumn} IS NULL`);
        break;
      }

      case 'IS NOT NULL': {
        fragments.push(`${qualifiedColumn} IS NOT NULL`);
        break;
      }

      case 'IN': {
        if (!isScalarArray(filter.value) || filter.value.length === 0) {
          throw new Error('IN requires a non-empty array value');
        }

        const placeholders = filter.value.map(() => `$${paramIndex++}`);
        params.push(...filter.value);
        fragments.push(`${qualifiedColumn} IN (${placeholders.join(', ')})`);
        break;
      }

      case 'BETWEEN': {
        if (!isScalarArray(filter.value) || filter.value.length !== 2) {
          throw new Error('BETWEEN requires exactly two values');
        }

        const firstPlaceholder = `$${paramIndex++}`;
        const secondPlaceholder = `$${paramIndex++}`;
        params.push(filter.value[0], filter.value[1]);
        fragments.push(
          `${qualifiedColumn} BETWEEN ${firstPlaceholder} AND ${secondPlaceholder}`
        );
        break;
      }

      case '=':
      case '!=':
      case '>':
      case '<':
      case '>=':
      case '<=':
      case 'LIKE':
      case 'ILIKE': {
        const placeholder = `$${paramIndex++}`;
        params.push(filter.value as FilterPrimitive);
        fragments.push(`${qualifiedColumn} ${filter.operator} ${placeholder}`);
        break;
      }

      default: {
        throw new Error(`Unsupported operator: ${(filter as FilterCondition).operator}`);
      }
    }
  }

  if (fragments.length === 0) {
    return {
      clause: '',
      params,
    };
  }

  return {
    clause: `WHERE ${fragments.join(' AND ')}`,
    params,
  };
}
4) New file: server/src/services/filter-builder.examples.ts
import { buildFilterSql } from './filter-builder';

const result = buildFilterSql({
  filters: [
    { column: 'status', operator: '=', value: 'active' },
    { column: 'price', operator: '>=', value: 100 },
    { column: 'name', operator: 'ILIKE', value: '%pro%' },
    { column: 'deleted_at', operator: 'IS NULL' },
  ],
  allowedColumns: ['status', 'price', 'name', 'deleted_at'],
  tableAlias: 't',
});

export const filterExample = result;

/*
Expected output shape:
{
  clause: 'WHERE "t"."status" = $1 AND "t"."price" >= $2 AND "t"."name" ILIKE $3 AND "t"."deleted_at" IS NULL',
  params: ['active', 100, '%pro%']
}
*/
Phase 6 verification notes
This satisfies the exact Phase 6 requirements from progress.md:

Operators implemented: =, !=, >, <, >=, <=, LIKE, ILIKE, IN, BETWEEN, IS NULL, IS NOT NULL

Safe SQL builder implemented

Parameter injection implemented

AND combinations supported only

No raw value concatenation

Identifier validation enforced through regex + allowed-column whitelist 


This also stays inside the system constraints from master_prompt.md: parameterized SQL only, identifier validation, safe quoting, and no fake placeholder logic. 


PHASE 6 COMPLETED

