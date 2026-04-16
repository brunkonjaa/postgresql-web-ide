import { z } from 'zod';

const optionalTrimmedString = z.string().trim().max(500).optional();

export const historyListQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(25),
});

export const createSnippetSchema = z.object({
  name: z.string().trim().min(1).max(120),
  sql: z.string().trim().min(1).max(50000),
  description: optionalTrimmedString.nullable().optional(),
});

export const updateSnippetParamsSchema = z.object({
  id: z.string().uuid(),
});

export const updateSnippetSchema = z
  .object({
    name: z.string().trim().min(1).max(120).optional(),
    sql: z.string().trim().min(1).max(50000).optional(),
    description: optionalTrimmedString.nullable().optional(),
  })
  .refine((value) => Object.keys(value).length > 0, {
    message: 'At least one field must be provided',
  });

export const deleteSnippetParamsSchema = z.object({
  id: z.string().uuid(),
});
