import pg, { type PoolClient } from 'pg';
import { config } from './config.js';
export const pool = new pg.Pool({
  connectionString: config.DATABASE_URL,
  max: 16,
  connectionTimeoutMillis: 5000,
  idleTimeoutMillis: 30000,
  statement_timeout: 10000,
  application_name: 'relayforge',
});
pool.on('error', (error) =>
  console.error(JSON.stringify({ level: 'error', event: 'pool_error', message: error.message })),
);
export async function transaction<T>(fn: (client: PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}
