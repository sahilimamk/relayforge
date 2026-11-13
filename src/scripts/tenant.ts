import { randomBytes, randomUUID } from 'node:crypto';
import { pool, transaction } from '../core/db.js';
import { hash } from '../core/crypto.js';
const name = process.argv[2]?.trim();
if (!name || name.length > 80) throw new Error('Usage: npm run tenant:create -- "Workspace name"');
try {
  const id = randomUUID();
  const token = `rf_${randomBytes(32).toString('hex')}`;
  await transaction(async (db) => {
    await db.query('INSERT INTO tenants(id,name) VALUES($1,$2)', [id, name]);
    await db.query(
      `INSERT INTO api_keys(id,tenant_id,name,token_hash) VALUES($1,$2,'Initial operator key',$3)`,
      [randomUUID(), id, hash(token)],
    );
  });
  console.log(
    JSON.stringify(
      {
        tenant_id: id,
        name,
        api_key: token,
        note: 'Save this key securely. It is shown only now.',
      },
      null,
      2,
    ),
  );
} finally {
  await pool.end();
}
