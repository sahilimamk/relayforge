import { randomUUID } from 'node:crypto';
import type { PoolClient } from 'pg';
import { transaction } from './db.js';
import { config } from './config.js';
import { canonical, hash } from './crypto.js';
import { HttpError, retryable, retryDelay } from './policy.js';

export type EventInput = { endpoint_id: string; type: string; data: Record<string, unknown> };

async function findAccepted(db: PoolClient, tenant: string, key: string, requestHash: string) {
  const { rows } = await db.query<{ id: string; request_hash: string; delivery_id: string }>(
    `SELECT e.id,e.request_hash,d.id AS delivery_id FROM events e
    JOIN deliveries d ON d.event_id=e.id AND d.tenant_id=e.tenant_id AND d.replay_of IS NULL
    WHERE e.tenant_id=$1 AND e.idempotency_key=$2`,
    [tenant, key],
  );
  const existing = rows[0];
  if (!existing) return null;
  if (existing.request_hash !== requestHash)
    throw new HttpError(409, 'Idempotency key was used with a different request');
  return { event_id: existing.id, delivery_id: existing.delivery_id, duplicate: true };
}

export async function enqueue(tenant: string, key: string, input: EventInput) {
  const requestHash = hash(canonical(input));
  return transaction(async (db) => {
    const accepted = await findAccepted(db, tenant, key, requestHash);
    if (accepted) return accepted;

    // Concurrent accepts can share this lock. An endpoint pause must wait for them to commit.
    const endpoint = await db.query<{ enabled: boolean }>(
      'SELECT enabled FROM endpoints WHERE id=$1 AND tenant_id=$2 FOR SHARE',
      [input.endpoint_id, tenant],
    );
    if (!endpoint.rows[0]?.enabled) {
      // An accept may have committed while this request was waiting behind the pause.
      const acceptedDuringPause = await findAccepted(db, tenant, key, requestHash);
      if (acceptedDuringPause) return acceptedDuringPause;
      throw new HttpError(404, 'Enabled endpoint not found');
    }
    const eventId = randomUUID();
    const body = JSON.stringify({ id: eventId, type: input.type, data: input.data });
    const inserted = await db.query(
      `INSERT INTO events(id,tenant_id,endpoint_id,idempotency_key,request_hash,event_type,payload,body)
      VALUES($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT(tenant_id,idempotency_key) DO NOTHING RETURNING id`,
      [eventId, tenant, input.endpoint_id, key, requestHash, input.type, input.data, body],
    );
    if (!inserted.rowCount) {
      const winner = await findAccepted(db, tenant, key, requestHash);
      if (!winner) throw new Error('Accepted event is missing its original delivery');
      return winner;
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
export type Claimed = {
  id: string;
  tenant_id: string;
  event_id: string;
  endpoint_id: string;
  lease_token: string;
  attempt_count: number;
  max_attempts: number;
  url: string;
  secret_cipher: string;
  body: string;
};
export async function claim(): Promise<Claimed | null> {
  return transaction(async (db) => {
    // Recover abandoned attempts before claiming. Multiple workers may run this safely.
    const expired = await db.query(`SELECT id,lease_token FROM deliveries WHERE status='processing'
      AND leased_until <= now() ORDER BY leased_until FOR UPDATE SKIP LOCKED LIMIT 100`);
    for (const row of expired.rows) {
      await db.query(
        `UPDATE attempts SET outcome='lease_expired',finished_at=now(),error='Worker lease expired; receiver outcome unknown'
        WHERE delivery_id=$1 AND lease_token=$2 AND outcome='started'`,
        [row.id, row.lease_token],
      );
      await db.query(
        `UPDATE deliveries SET status=CASE WHEN attempt_count>=max_attempts THEN 'dead' ELSE 'retry' END,
        lease_token=NULL,leased_until=NULL,next_attempt_at=now(),last_error='Worker lease expired; receiver outcome unknown',updated_at=now()
        WHERE id=$1`,
        [row.id],
      );
    }
    const candidate = (
      await db.query(`SELECT d.*,e.url,e.secret_cipher,v.body FROM deliveries d
      JOIN endpoints e ON e.id=d.endpoint_id JOIN events v ON v.id=d.event_id
      WHERE d.status IN ('pending','retry') AND d.next_attempt_at<=now() AND e.enabled
      ORDER BY d.next_attempt_at,d.created_at FOR UPDATE OF d SKIP LOCKED LIMIT 1`)
    ).rows[0];
    if (!candidate) return null;
    const lease = randomUUID();
    const attempt = candidate.attempt_count + 1;
    await db.query(
      `UPDATE deliveries SET status='processing',attempt_count=$2,lease_token=$3,
      leased_until=now()+($4::int * interval '1 millisecond'),updated_at=now() WHERE id=$1`,
      [candidate.id, attempt, lease, config.LEASE_MS],
    );
    await db.query(
      `INSERT INTO attempts(id,delivery_id,attempt_no,lease_token) VALUES($1,$2,$3,$4)`,
      [randomUUID(), candidate.id, attempt, lease],
    );
    return { ...candidate, lease_token: lease, attempt_count: attempt } as Claimed;
  });
}
export async function finish(
  job: Claimed,
  status: number | null,
  duration: number,
  error: string | null,
): Promise<boolean> {
  const success = status !== null && status >= 200 && status < 300;
  const state = success
    ? 'delivered'
    : retryable(status) && job.attempt_count < job.max_attempts
      ? 'retry'
      : 'dead';
  return transaction(async (db) => {
    const result = await db.query(
      `UPDATE deliveries SET status=$3,last_status=$4,last_error=$5,
      next_attempt_at=now()+($6::int * interval '1 millisecond'),lease_token=NULL,leased_until=NULL,updated_at=now()
      WHERE id=$1 AND lease_token=$2 AND status='processing' AND leased_until>now() RETURNING id`,
      [
        job.id,
        job.lease_token,
        state,
        status,
        error,
        retryDelay(job.attempt_count, config.RETRY_BASE_MS),
      ],
    );
    if (!result.rowCount) return false; // Fencing rejects a stale worker, even if its HTTP call succeeded.
    await db.query(
      `UPDATE attempts SET finished_at=now(),status_code=$3,duration_ms=$4,error=$5,outcome=$6
      WHERE delivery_id=$1 AND lease_token=$2`,
      [job.id, job.lease_token, status, duration, error, state],
    );
    return true;
  });
}
export async function replay(tenant: string, id: string) {
  return transaction(async (db) => {
    const old = (
      await db.query(`SELECT * FROM deliveries WHERE id=$1 AND tenant_id=$2 FOR UPDATE`, [
        id,
        tenant,
      ])
    ).rows[0];
    if (!old) throw new HttpError(404, 'Delivery not found');
    if (old.status !== 'dead') throw new HttpError(409, 'Only dead deliveries can be replayed');
    // A concurrent double-click cannot create two active replays of the same original.
    const active = await db.query(
      `SELECT id FROM deliveries WHERE replay_of=$1 AND status IN ('pending','processing','retry')`,
      [id],
    );
    if (active.rowCount) throw new HttpError(409, 'An active replay already exists');
    const next = randomUUID();
    await db.query(
      `INSERT INTO deliveries(id,tenant_id,event_id,endpoint_id,max_attempts,replay_of) VALUES($1,$2,$3,$4,$5,$6)`,
      [next, tenant, old.event_id, old.endpoint_id, config.MAX_ATTEMPTS, id],
    );
    await db.query(
      `INSERT INTO audit_log(tenant_id,action,resource_id) VALUES($1,'delivery.replayed',$2)`,
      [tenant, next],
    );
    return { delivery_id: next, replay_of: id };
  });
}
