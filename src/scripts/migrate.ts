import { readdir, readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pool, transaction } from '../core/db.js';
import { hash } from '../core/crypto.js';
try {
  await transaction(async (db) => {
    await db.query('SELECT pg_advisory_xact_lock(7319042)');
    await db.query(
      `CREATE TABLE IF NOT EXISTS schema_migrations(name text PRIMARY KEY,checksum text NOT NULL,applied_at timestamptz NOT NULL DEFAULT now())`,
    );
    for (const name of (await readdir('db')).filter((n) => /^\d+.*\.sql$/.test(n)).sort()) {
      const sql = await readFile(resolve('db', name), 'utf8');
      const checksum = hash(sql);
      const previous = (
        await db.query('SELECT checksum FROM schema_migrations WHERE name=$1', [name])
      ).rows[0];
      if (previous) {
        if (previous.checksum !== checksum)
          throw new Error(`Applied migration changed: ${name}. Add a new migration instead.`);
        continue;
      }
      await db.query(sql);
      await db.query('INSERT INTO schema_migrations(name,checksum) VALUES($1,$2)', [
        name,
        checksum,
      ]);
      console.log(`Applied ${name}`);
    }
  });
} finally {
  await pool.end();
}
