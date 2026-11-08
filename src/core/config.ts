import { z } from 'zod';
const boolean = z.enum(['true', 'false']).transform((v) => v === 'true');
const schema = z.object({
  DATABASE_URL: z.string().min(1),
  PORT: z.coerce.number().int().min(1).max(65535).default(4300),
  MASTER_KEY: z.string().regex(/^[a-f0-9]{64}$/i, 'MASTER_KEY must be 32 random bytes in hex'),
  ALLOWED_DESTINATIONS: z.string().min(1),
  ALLOW_PRIVATE_DESTINATIONS: boolean.default(false),
  WORKER_CONCURRENCY: z.coerce.number().int().min(1).max(32).default(4),
  POLL_MS: z.coerce.number().int().min(20).default(250),
  LEASE_MS: z.coerce.number().int().min(1000).default(15000),
  REQUEST_TIMEOUT_MS: z.coerce.number().int().min(100).default(4000),
  RETRY_BASE_MS: z.coerce.number().int().min(10).default(1000),
  MAX_ATTEMPTS: z.coerce.number().int().min(1).max(20).default(5),
});
export const config = schema.parse(process.env);
if (config.LEASE_MS <= config.REQUEST_TIMEOUT_MS * 2) {
  throw new Error('LEASE_MS must exceed twice REQUEST_TIMEOUT_MS');
}
export const allowedOrigins = new Set(
  config.ALLOWED_DESTINATIONS.split(',').map((s) => {
    const url = new URL(s.trim());
    if (url.username || url.password || url.pathname !== '/' || url.search || url.hash) {
      throw new Error('ALLOWED_DESTINATIONS entries must be origins, not paths or credentials');
    }
    return url.origin;
  }),
);
