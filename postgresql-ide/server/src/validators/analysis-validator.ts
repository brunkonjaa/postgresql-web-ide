import { z } from 'zod';

export const queryAnalysisRequestSchema = z.object({
  sql: z.string().trim().min(1, 'SQL is required').max(200000, 'SQL is too large'),
  mode: z.enum(['EXPLAIN', 'EXPLAIN_ANALYZE']).default('EXPLAIN'),
});

export type QueryAnalysisRequest = z.infer<typeof queryAnalysisRequestSchema>;
