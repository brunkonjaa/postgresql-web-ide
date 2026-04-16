import { z } from 'zod';

const primitiveParamSchema = z.union([
  z.string(),
  z.number().finite(),
  z.boolean(),
  z.null(),
  z.array(z.union([z.string(), z.number().finite(), z.boolean(), z.null()])),
]);

export const executeQueryBodySchema = z.object({
  sql: z.string().min(1).max(100000),
  params: z.array(primitiveParamSchema).max(500).default([]),
  confirmDangerous: z.boolean().default(false),
});

export const cancelQueryBodySchema = z.object({
  executionId: z.string().min(1).max(128),
});
