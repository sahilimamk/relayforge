import { z } from 'zod';
import { pool, transaction } from '../core/db.js';
import { config } from '../core/config.js';
import { encrypt, hash } from '../core/crypto.js';
const env = z
  .object({
    DEMO_API_KEY: z.string().min(30),
    SECOND_API_KEY: z.string().min(30),
    DEMO_SIGNING_SECRET: z.string().min(30),
  })
  .parse(process.env);
try {
  await transaction(async (db) => {
    const tenants = [
      [
        '10000000-0000-4000-8000-000000000001',
        'Acme Commerce',
        env.DEMO_API_KEY,
        '20000000-0000-4000-8000-000000000001',
      ],
      [
        '10000000-0000-4000-8000-000000000002',
        'Orbit Logistics',
        env.SECOND_API_KEY,
        '20000000-0000-4000-8000-000000000002',
      ],
    ];
    for (const [id, name, key, keyId] of tenants) {
      await db.query('INSERT INTO tenants(id,name) VALUES($1,$2) ON CONFLICT(id) DO NOTHING', [
        id,
        name,
      ]);
      await db.query(
        `INSERT INTO api_keys(id,tenant_id,name,token_hash) VALUES($1,$2,'Local demo',$3) ON CONFLICT(id) DO NOTHING`,
        [keyId, id, hash(key!)],
      );
    }
    const origin = config.ALLOWED_DESTINATIONS.split(',')[0]!.trim().replace(/\/$/, '');
    for (const [i, name, path] of [
      [1, 'Order confirmation', '/ok'],
      [2, 'Unstable warehouse', '/flaky'],
      [3, 'Offline partner', '/fail'],
    ] as const) {
      await db.query(
        `INSERT INTO endpoints(id,tenant_id,name,url,secret_cipher) VALUES($1,$2,$3,$4,$5) ON CONFLICT(id) DO NOTHING`,
        [
          `30000000-0000-4000-8000-00000000000${i}`,
          tenants[0]![0],
          name,
          `${origin}${path}`,
          encrypt(env.DEMO_SIGNING_SECRET, config.MASTER_KEY),
        ],
      );
    }
  });
  console.log('Seeded two isolated tenants and three local receivers. API keys stay in .env.');
} finally {
  await pool.end();
}
