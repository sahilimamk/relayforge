import { randomUUID } from 'node:crypto';
import { performance } from 'node:perf_hooks';
import { setTimeout as sleep } from 'node:timers/promises';
import pg from 'pg';

const base = process.env.API_URL ?? 'http://127.0.0.1:4300';
const count = Number(process.env.LOAD_COUNT ?? 200);
const concurrency = Number(process.env.LOAD_CONCURRENCY ?? 10);
const waitForDrain = process.env.LOAD_WAIT_FOR_DRAIN === 'true';
const drainTimeout = Number(process.env.LOAD_DRAIN_TIMEOUT_MS ?? 60000);
const pollMs = 100;
if (
  !Number.isInteger(count) ||
  count < 1 ||
  count > 50000 ||
  !Number.isInteger(concurrency) ||
  concurrency < 1 ||
  concurrency > 100 ||
  !Number.isInteger(drainTimeout) ||
  drainTimeout < pollMs ||
  drainTimeout > 600000
)
  throw new Error('Invalid load settings');
if (waitForDrain && !process.env.DATABASE_URL)
  throw new Error('Set DATABASE_URL to the local benchmark database used by the API and worker');

const headers = {
  authorization: `Bearer ${process.env.DEMO_API_KEY}`,
  'content-type': 'application/json',
};
const r = await fetch(`${base}/api/v1/endpoints`, {
  headers,
  signal: AbortSignal.timeout(15000),
});
if (!r.ok) throw new Error(`Authentication failed: ${r.status}`);
const endpoint = (await r.json()).items.find((e) => e.enabled && new URL(e.url).pathname === '/ok');
if (!endpoint) throw new Error('Seed an enabled /ok endpoint first');
let next = 0;
const latencies = [];
const statuses = {};
const acceptedIds = new Set();
const run = randomUUID();
const round = (value) => Number(value.toFixed(2));
const database = waitForDrain
  ? new pg.Client({
      connectionString: process.env.DATABASE_URL,
      connectionTimeoutMillis: 5000,
      statement_timeout: 5000,
    })
  : null;

async function observeDrain(db, lastAcceptedAt, startedAt) {
  const ids = [...acceptedIds];
  if (!ids.length) return null;
  const deadline = performance.now() + drainTimeout;
  let delivered = 0;
  let dead = 0;
  while (true) {
    const { rows } = await db.query(
      `SELECT count(*) FILTER (WHERE status='delivered')::int AS delivered,
        count(*) FILTER (WHERE status='dead')::int AS dead
        FROM deliveries WHERE id=ANY($1::uuid[])`,
      [ids],
    );
    ({ delivered, dead } = rows[0]);
    const observedAt = performance.now();
    if (delivered + dead === ids.length) {
      return {
        delivered,
        dead,
        remaining: 0,
        timed_out: false,
        queue_drain_ms: round(observedAt - lastAcceptedAt),
        end_to_end_ms: round(observedAt - startedAt),
        delivered_per_second: round((delivered * 1000) / (observedAt - startedAt)),
        poll_interval_ms: pollMs,
      };
    }
    if (observedAt >= deadline) {
      return {
        delivered,
        dead,
        remaining: ids.length - delivered - dead,
        timed_out: true,
        queue_drain_ms: null,
        end_to_end_ms: null,
        delivered_per_second: null,
        poll_interval_ms: pollMs,
      };
    }
    await sleep(Math.min(pollMs, deadline - observedAt));
  }
}

if (database) await database.connect();
try {
  const start = performance.now();
  let lastAcceptedAt = start;
  await Promise.all(
    Array.from({ length: concurrency }, async () => {
      while (next < count) {
        const index = next++;
        const t = performance.now();
        try {
          const response = await fetch(`${base}/api/v1/events`, {
            method: 'POST',
            headers: { ...headers, 'idempotency-key': `${run}-${index}` },
            body: JSON.stringify({
              endpoint_id: endpoint.id,
              type: 'benchmark.accepted',
              data: { run, index },
            }),
            signal: AbortSignal.timeout(15000),
          });
          if (response.status === 202 && waitForDrain) {
            const { delivery_id: id } = await response.json();
            if (
              typeof id !== 'string' ||
              !/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id) ||
              acceptedIds.has(id)
            ) {
              statuses.invalid_acceptance = (statuses.invalid_acceptance ?? 0) + 1;
              continue;
            }
            acceptedIds.add(id);
          } else {
            await response.arrayBuffer();
          }
          statuses[response.status] = (statuses[response.status] ?? 0) + 1;
          if (response.status === 202) {
            lastAcceptedAt = performance.now();
            latencies.push(lastAcceptedAt - t);
          }
        } catch {
          statuses.network_or_response_error = (statuses.network_or_response_error ?? 0) + 1;
        }
      }
    }),
  );
  const elapsed = performance.now() - start;
  latencies.sort((a, b) => a - b);
  const accepted = latencies.length;
  const p95 = latencies[Math.ceil(accepted * 0.95) - 1];
  const drain = database ? await observeDrain(database, lastAcceptedAt, start) : null;
  console.log(
    JSON.stringify(
      {
        run,
        count,
        concurrency,
        elapsed_ms: round(elapsed),
        accepted,
        accepted_requests_per_second: round((accepted * 1000) / elapsed),
        p95_ingestion_ms: p95 === undefined ? null : round(p95),
        statuses,
        drain,
      },
      null,
      2,
    ),
  );
  if (accepted !== count || (waitForDrain && drain?.delivered !== accepted)) process.exitCode = 1;
} finally {
  if (database) await database.end();
}
