import { z } from 'zod';

const identifierSchema = z.string().regex(/^[A-Za-z_][A-Za-z0-9_]*$/);
const scalarSchema = z.union([z.string(), z.number(), z.boolean(), z.null()]);
const filterOperatorSchema = z.enum([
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
]);

export const gridRelationSchema = z.object({
  schema: identifierSchema,
  table: identifierSchema,
});

export const gridFilterSchema = z
  .object({
    column: identifierSchema,
    operator: filterOperatorSchema,
    value: scalarSchema.optional(),
    values: z.array(scalarSchema).optional(),
    from: scalarSchema.optional(),
    to: scalarSchema.optional(),
  })
  .superRefine((filter, ctx) => {
    if (filter.operator === 'IS NULL' || filter.operator === 'IS NOT NULL') {
      return;
    }

    if (filter.operator === 'IN' && (!filter.values || filter.values.length === 0)) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'IN requires values', path: ['values'] });
    }

    if (filter.operator === 'BETWEEN' && (typeof filter.from === 'undefined' || typeof filter.to === 'undefined')) {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'BETWEEN requires from and to' });
    }

    if (!['IN', 'BETWEEN', 'IS NULL', 'IS NOT NULL'].includes(filter.operator) && typeof filter.value === 'undefined') {
      ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Filter value is required', path: ['value'] });
    }
  });

export const gridBrowseSchema = z.object({
  relation: gridRelationSchema,
  limit: z.number().int().min(1).max(200),
  offset: z.number().int().min(0),
  sort: z.object({ column: identifierSchema, direction: z.enum(['asc', 'desc']) }).nullable().optional(),
  filters: z.array(gridFilterSchema).max(20).default([]),
});

const recordSchema = z.record(z.string(), z.unknown());

export const gridUpdateSchema = z.object({
  relation: gridRelationSchema,
  key: recordSchema,
  values: recordSchema,
});

export const gridInsertSchema = z.object({
  relation: gridRelationSchema,
  values: recordSchema,
});

export const gridDeleteSchema = z.object({
  relation: gridRelationSchema,
  key: recordSchema,
});
