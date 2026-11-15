import { randomUUID } from 'node:crypto';
import { transaction } from './db.js';
import { config } from './config.js';
import { canonical, hash } from './crypto.js';
import { HttpError } from './policy.js';

export type EventInput = { endpoint_id: string; type: string; data: Record<string, unknown> };
export async function enqueue(tenant: string, key: string, input: EventInput) {
  return transaction(async (db) => {
    const endpoint = await db.query(
      'SELECT id FROM endpoints WHERE id=$1 AND tenant_id=$2 AND enabled',
      [input.endpoint_id, tenant],
    );
    if (!endpoint.rowCount) throw new HttpError(404, 'Enabled endpoint not found');
    const eventId = randomUUID();
    const requestHash = hash(canonical(input));
    const body = JSON.stringify({ id: eventId, type: input.type, data: input.data });
    const inserted = await db.query(
      `INSERT INTO events(id,tenant_id,endpoint_id,idempotency_key,request_hash,event_type,payload,body)
      VALUES($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT(tenant_id,idempotency_key) DO NOTHING RETURNING id`,
      [eventId, tenant, input.endpoint_id, key, requestHash, input.type, input.data, body],
    );
    if (!inserted.rowCount) {
      const existing = (
        await db.query(
          `SELECT e.id,e.request_hash,d.id AS delivery_id FROM events e
        JOIN deliveries d ON d.event_id=e.id AND d.replay_of IS NULL
        WHERE e.tenant_id=$1 AND e.idempotency_key=$2`,
          [tenant, key],
        )
      ).rows[0];
      if (!existing || existing.request_hash !== requestHash)
        throw new HttpError(409, 'Idempotency key was used with a different request');
      return {
        event_id: existing.id as string,
        delivery_id: existing.delivery_id as string,
        duplicate: true,
      };
    }
    const deliveryId = randomUUID();
    await db.query(
      `INSERT INTO deliveries(id,tenant_id,event_id,endpoint_id,max_attempts) VALUES($1,$2,$3,$4,$5)`,
      [deliveryId, tenant, eventId, input.endpoint_id, config.MAX_ATTEMPTS],
    );
    await db.query(
      `INSERT INTO audit_log(tenant_id,action,resource_id) VALUES($1,'event.accepted',$2)`,
      [tenant, eventId],
    );
    return { event_id: eventId, delivery_id: deliveryId, duplicate: false };
  });
}
