import dotenv from 'dotenv';
import { z } from 'zod';

dotenv.config();

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  SERVER_HOST: z.string().min(1).default('0.0.0.0'),
  SERVER_PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  DB_HOST: z.string().min(1),
  DB_PORT: z.coerce.number().int().min(1).max(65535),
  DB_USER: z.string().min(1),
  DB_PASSWORD: z.string(),
  DB_NAME: z.string().min(1),
  JWT_SECRET: z.string().min(16),
  QUERY_TIMEOUT_MS: z.coerce.number().int().min(1000).max(120000),
  MAX_RESULT_ROWS: z.coerce.number().int().min(1).max(100000),
  EXPORT_MAX_ROWS: z.coerce.number().int().min(1).max(250000).default(100000),
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  const issues = parsed.error.issues.map((issue) => ({
    path: issue.path.join('.'),
    message: issue.message,
  }));
  throw new Error(`Invalid environment configuration: ${JSON.stringify(issues)}`);
}

export type Env = z.infer<typeof envSchema>;
export const env: Env = Object.freeze(parsed.data);
