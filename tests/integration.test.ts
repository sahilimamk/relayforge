import './env.js';
import { test, before, beforeEach, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import http from 'node:http';
import { lookup } from 'node:dns/promises';
import request from 'supertest';
// Tests reset this database. Explicit opt-in and a suffix guard prevent accidental use of app data.
const testUrl = process.env.TEST_DATABASE_URL;
if (!testUrl || !decodeURIComponent(new URL(testUrl).pathname).endsWith('_test')) {
  throw new Error('Set TEST_DATABASE_URL to a disposable database whose name ends in _test');
}
process.env.DATABASE_URL = testUrl;
const { pool } = await import('../src/core/db.js');
const { createApp } = await import('../src/api/app.js');
const { enqueue, claim, finish, replay } = await import('../src/core/queue.js');
const { processOne } = await import('../src/worker/process.js');
const { encrypt, hash, verify } = await import('../src/core/crypto.js');
const app = createApp();
const T1 = '10000000-0000-4000-8000-000000000001',
  T2 = '10000000-0000-4000-8000-000000000002';
const K1 = 'rf_test_' + '1'.repeat(32),
  K2 = 'rf_test_' + '2'.repeat(32);
const signingSecret = 'whsec_fixture_not_a_real_key';
const calls: { path: string; event: string; body: string; signature: string }[] = [];
const perEvent = new Map<string, number>();
const receiver = http.createServer(async (req, res) => {
  const chunks: Buffer[] = [];
  for await (const chunk of req) chunks.push(chunk);
  const body = Buffer.concat(chunks).toString();
  const signature = String(req.headers['x-relayforge-signature']);
  const event = String(req.headers['x-relayforge-event-id']);
  calls.push({ path: req.url!, event, body, signature });
  if (!verify(body, signature, signingSecret)) {
    res.writeHead(401).end();
    return;
  }
  const count = (perEvent.get(event) ?? 0) + 1;
  perEvent.set(event, count);
  if (req.url === '/slow') {
    setTimeout(() => res.writeHead(200).end(), 350);
    return;
  }
  if (req.url === '/redirect') {
    res.writeHead(302, { location: 'http://127.0.0.1:4401/ok' }).end();
    return;
  }
  if (req.url === '/large') {
    res.writeHead(200).end('x'.repeat(70000));
    return;
  }
  const status =
    req.url === '/fail' || (req.url === '/flaky' && count < 3)
      ? 503
      : req.url === '/permanent'
        ? 400
        : 200;
  res.writeHead(status).end('fixture');
});
async function endpoint(tenantId = T1, path = '/ok') {
  const id = randomUUID();
  await pool.query(
    'INSERT INTO endpoints(id,tenant_id,name,url,secret_cipher) VALUES($1,$2,$3,$4,$5)',
    [
      id,
      tenantId,
      path,
      `http://127.0.0.1:4401${path}`,
      encrypt(signingSecret, process.env.MASTER_KEY!),
    ],
  );
  return id;
}
async function event(path = '/ok') {
  return enqueue(T1, randomUUID(), {
    endpoint_id: await endpoint(T1, path),
    type: 'order.created',
    data: { order: 42 },
  });
}
async function due() {
  await pool.query(
    `UPDATE deliveries SET next_attempt_at=now()-interval '1 second' WHERE status='retry'`,
  );
}
before(async () => {
  await pool.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public');
  await pool.query(await readFile('db/001_initial.sql', 'utf8'));
  await new Promise<void>((resolve) => receiver.listen(4401, '127.0.0.1', resolve));
});
beforeEach(async () => {
  await pool.query('TRUNCATE tenants CASCADE');
  await pool.query(`INSERT INTO tenants(id,name) VALUES($1,'Acme'),($2,'Orbit')`, [T1, T2]);
  await pool.query(
    `INSERT INTO api_keys(id,tenant_id,name,token_hash) VALUES($1,$2,'test',$3),($4,$5,'test',$6)`,
    [randomUUID(), T1, hash(K1), randomUUID(), T2, hash(K2)],
  );
  calls.length = 0;
  perEvent.clear();
});
after(async () => {
  receiver.closeAllConnections();
  await new Promise<void>((resolve) => receiver.close(() => resolve()));
  await pool.end();
});
test('concurrent identical ingestion commits exactly one event and one delivery', async () => {
  const input = { endpoint_id: await endpoint(), type: 'order.created', data: { b: 2, a: 1 } };
  const results = await Promise.all(
    Array.from({ length: 25 }, () => enqueue(T1, 'same-key', input)),
  );
  assert.equal(new Set(results.map((r) => r.delivery_id)).size, 1);
  assert.equal(results.filter((r) => !r.duplicate).length, 1);
  assert.equal((await pool.query('SELECT * FROM events')).rowCount, 1);
  assert.equal((await pool.query('SELECT * FROM deliveries')).rowCount, 1);
  const reordered = await enqueue(T1, 'same-key', { ...input, data: { a: 1, b: 2 } });
  assert.equal(reordered.duplicate, true);
  await assert.rejects(
    () => enqueue(T1, 'same-key', { ...input, data: { a: 3 } }),
    /different request/,
  );
});
test('API acceptance distinguishes missing auth, validation, new events and duplicates', async () => {
  const id = await endpoint();
  await request(app).post('/api/v1/events').send({}).expect(401);
  await request(app).post('/api/v1/events').auth(K1, { type: 'bearer' }).send({}).expect(400);
  const send = () =>
    request(app)
      .post('/api/v1/events')
      .auth(K1, { type: 'bearer' })
      .set('idempotency-key', 'api-demo')
      .send({ endpoint_id: id, type: 'test.created', data: { value: 1 } });
  assert.equal((await send()).status, 202);
  assert.equal((await send()).status, 200);
  await request(app).get('/readyz').expect(200);
});
test('tenant boundaries cover detail, list, replay, pause, endpoint creation and SQL references', async () => {
  const job = await event();
  const ownEndpoint = (await pool.query('SELECT id FROM endpoints WHERE tenant_id=$1', [T1]))
    .rows[0].id;
  await request(app)
    .get(`/api/v1/deliveries/${job.delivery_id}`)
    .auth(K2, { type: 'bearer' })
    .expect(404);
  await request(app)
    .post(`/api/v1/deliveries/${job.delivery_id}/replay`)
    .auth(K2, { type: 'bearer' })
    .expect(404);
  await request(app)
    .patch(`/api/v1/endpoints/${ownEndpoint}`)
    .auth(K2, { type: 'bearer' })
    .send({ enabled: false })
    .expect(404);
  const feed = await request(app)
    .get('/api/v1/deliveries')
    .auth(K2, { type: 'bearer' })
    .expect(200);
  assert.deepEqual(feed.body.items, []);
  await assert.rejects(
    () => enqueue(T2, 'foreign-endpoint', { endpoint_id: ownEndpoint, type: 'test', data: {} }),
    /not found/,
  );
  await assert.rejects(
    () =>
      pool.query(
        `INSERT INTO events(id,tenant_id,endpoint_id,idempotency_key,request_hash,event_type,payload,body) VALUES($1,$2,$3,'bad','hash','test','{}','{}')`,
        [randomUUID(), T2, ownEndpoint],
      ),
    /foreign key/,
  );
});
test('concurrent workers claim distinct jobs without holding locks during network I/O', async () => {
  for (let i = 0; i < 12; i++) await event();
  const jobs = await Promise.all(Array.from({ length: 16 }, claim));
  const claimed = jobs.filter((j) => j !== null);
  assert.equal(claimed.length, 12);
  assert.equal(new Set(claimed.map((j) => j.id)).size, 12);
  await Promise.all(claimed.map((j) => finish(j, 200, 2, null)));
  assert.equal(
    (await pool.query(`SELECT * FROM deliveries WHERE status='delivered'`)).rowCount,
    12,
  );
});
test('expired lease is recovered and stale worker cannot overwrite its successor', async () => {
  await event();
  const first = (await claim())!;
  await pool.query(`UPDATE deliveries SET leased_until=now()-interval '1 second' WHERE id=$1`, [
    first.id,
  ]);
  const successor = (await claim())!;
  assert.equal(successor.id, first.id);
  assert.equal(successor.attempt_count, 2);
  assert.notEqual(first.lease_token, successor.lease_token);
  assert.equal(await finish(first, 200, 1, null), false);
  assert.equal(await finish(successor, 200, 1, null), true);
  const history = (await pool.query('SELECT outcome FROM attempts ORDER BY attempt_no')).rows.map(
    (r) => r.outcome,
  );
  assert.deepEqual(history, ['lease_expired', 'delivered']);
});
test('worker crash on final attempt becomes dead instead of retrying forever', async () => {
  await event();
  await pool.query('UPDATE deliveries SET max_attempts=1');
  const job = (await claim())!;
  await pool.query(`UPDATE deliveries SET leased_until=now()-interval '1 second' WHERE id=$1`, [
    job.id,
  ]);
  assert.equal(await claim(), null);
  assert.equal((await pool.query('SELECT status FROM deliveries')).rows[0].status, 'dead');
});
test('signed HTTP retries preserve exact body and event identity and eventually succeed', async () => {
  const job = await event('/flaky');
  for (let i = 0; i < 3; i++) {
    assert.equal(await processOne(), true);
    await due();
  }
  const delivery = (await pool.query('SELECT * FROM deliveries WHERE id=$1', [job.delivery_id]))
    .rows[0];
  assert.equal(delivery.status, 'delivered');
  assert.equal(delivery.attempt_count, 3);
  assert.equal(calls.length, 3);
  assert.equal(new Set(calls.map((c) => c.event)).size, 1);
  assert.equal(new Set(calls.map((c) => c.body)).size, 1);
  for (const call of calls) assert.equal(verify(call.body, call.signature, signingSecret), true);
});
test('permanent HTTP error goes straight to dead letter', async () => {
  await event('/permanent');
  await processOne();
  const job = (await pool.query('SELECT * FROM deliveries')).rows[0];
  assert.equal(job.status, 'dead');
  assert.equal(job.attempt_count, 1);
  assert.equal(job.last_status, 400);
});
test('timeout is bounded and recorded as a retryable unknown network result', async () => {
  await event('/slow');
  await processOne();
  const job = (await pool.query('SELECT * FROM deliveries')).rows[0];
  assert.equal(job.status, 'retry');
  assert.equal(job.last_status, null);
  const attempt = (await pool.query('SELECT * FROM attempts')).rows[0];
  assert.ok(attempt.duration_ms < 1500);
  assert.ok(attempt.error);
});
test('redirect is recorded but never followed', async () => {
  await event('/redirect');
  await processOne();
  assert.equal(calls.length, 1);
  assert.equal(calls[0]!.path, '/redirect');
  assert.equal((await pool.query('SELECT status FROM deliveries')).rows[0].status, 'dead');
});
test('hostname delivery connects through the vetted DNS lookup callback', async () => {
  const addresses = await lookup('localhost', { all: true });
  const dnsReceiver = http.createServer(async (req, res) => {
    const chunks: Buffer[] = [];
    for await (const chunk of req) chunks.push(chunk);
    const valid = verify(
      Buffer.concat(chunks).toString(),
      String(req.headers['x-relayforge-signature']),
      signingSecret,
    );
    res.writeHead(valid ? 200 : 401).end();
  });
  await new Promise<void>((resolve) => dnsReceiver.listen(4402, addresses[0]!.address, resolve));
  try {
    const id = await endpoint();
    await pool.query('UPDATE endpoints SET url=$2 WHERE id=$1', [id, 'http://localhost:4402/ok']);
    const job = await enqueue(T1, randomUUID(), {
      endpoint_id: id,
      type: 'dns.verified',
      data: {},
    });
    await processOne();
    assert.equal(
      (await pool.query('SELECT status FROM deliveries WHERE id=$1', [job.delivery_id])).rows[0]
        .status,
      'delivered',
    );
  } finally {
    dnsReceiver.closeAllConnections();
    await new Promise<void>((resolve) => dnsReceiver.close(() => resolve()));
  }
});
test('oversized receiver response is bounded and treated as failure', async () => {
  await event('/large');
  await processOne();
  assert.equal((await pool.query('SELECT status FROM deliveries')).rows[0].status, 'retry');
});
test('replay retains failed history and event ID and serializes concurrent clicks', async () => {
  const original = await event('/fail');
  for (let i = 0; i < 3; i++) {
    await processOne();
    await due();
  }
  const results = await Promise.allSettled([
    replay(T1, original.delivery_id),
    replay(T1, original.delivery_id),
  ]);
  assert.equal(results.filter((r) => r.status === 'fulfilled').length, 1);
  const rows = (await pool.query('SELECT * FROM deliveries ORDER BY created_at')).rows;
  assert.equal(rows.length, 2);
  assert.equal(rows[0].status, 'dead');
  assert.equal(rows[1].event_id, original.event_id);
  assert.equal(rows[1].replay_of, original.delivery_id);
  assert.equal(
    (await pool.query('SELECT * FROM attempts WHERE delivery_id=$1', [original.delivery_id]))
      .rowCount,
    3,
  );
});
test('pause prevents new claims and ingestion until resumed', async () => {
  const job = await event();
  const id = (await pool.query('SELECT endpoint_id FROM deliveries WHERE id=$1', [job.delivery_id]))
    .rows[0].endpoint_id;
  await request(app)
    .patch(`/api/v1/endpoints/${id}`)
    .auth(K1, { type: 'bearer' })
    .send({ enabled: false })
    .expect(200);
  assert.equal(await claim(), null);
  await assert.rejects(
    () => enqueue(T1, randomUUID(), { endpoint_id: id, type: 'test', data: {} }),
    /not found/,
  );
  await request(app)
    .patch(`/api/v1/endpoints/${id}`)
    .auth(K1, { type: 'bearer' })
    .send({ enabled: true })
    .expect(200);
  assert.ok(await claim());
});
test('a paused endpoint still acknowledges an accepted event without re-enqueuing it', async () => {
  const id = await endpoint();
  const input = { endpoint_id: id, type: 'order.created', data: { order: 42 } };
  const submit = (key: string, data = input.data, token = K1) =>
    request(app)
      .post('/api/v1/events')
      .auth(token, { type: 'bearer' })
      .set('idempotency-key', key)
      .send({ ...input, data });

  const original = await submit('accepted-key').expect(202);
  await request(app)
    .patch(`/api/v1/endpoints/${id}`)
    .auth(K1, { type: 'bearer' })
    .send({ enabled: false })
    .expect(200);
  const repeated = await submit('accepted-key').expect(200);
  assert.deepEqual(repeated.body, { ...original.body, duplicate: true });
  await submit('accepted-key', { order: 43 }).expect(409);
  await submit('unused-key').expect(404);
  await submit('accepted-key', input.data, K2).expect(404);
  assert.equal((await pool.query('SELECT id FROM events')).rowCount, 1);
  assert.equal((await pool.query('SELECT id FROM deliveries')).rowCount, 1);
  assert.equal(await claim(), null);
});
test('API key can be created and revoked without exposing hashes in the list', async () => {
  const created = await request(app)
    .post('/api/v1/keys')
    .auth(K1, { type: 'bearer' })
    .send({ name: 'temporary' })
    .expect(201);
  await request(app).get('/api/v1/me').auth(created.body.token, { type: 'bearer' }).expect(200);
  const list = await request(app).get('/api/v1/keys').auth(K1, { type: 'bearer' }).expect(200);
  assert.equal(JSON.stringify(list.body).includes(created.body.token), false);
  assert.equal(JSON.stringify(list.body).includes('token_hash'), false);
  await request(app)
    .delete(`/api/v1/keys/${created.body.id}`)
    .auth(K1, { type: 'bearer' })
    .expect(204);
  await request(app).get('/api/v1/me').auth(created.body.token, { type: 'bearer' }).expect(401);
});
test('keyset pagination has no overlap and rejects another tenant cursor', async () => {
  for (let i = 0; i < 5; i++) await event();
  const page1 = await request(app)
    .get('/api/v1/deliveries?limit=3')
    .auth(K1, { type: 'bearer' })
    .expect(200);
  const page2 = await request(app)
    .get(`/api/v1/deliveries?limit=3&cursor=${page1.body.next_cursor}`)
    .auth(K1, { type: 'bearer' })
    .expect(200);
  assert.equal(page1.body.items.length, 3);
  assert.equal(page2.body.items.length, 2);
  assert.equal(new Set([...page1.body.items, ...page2.body.items].map((d) => d.id)).size, 5);
  await request(app)
    .get(`/api/v1/deliveries?cursor=${page1.body.next_cursor}`)
    .auth(K2, { type: 'bearer' })
    .expect(400);
});
test('API rejects destinations outside operator policy and returns tenant scoped statistics', async () => {
  await request(app)
    .post('/api/v1/endpoints')
    .auth(K1, { type: 'bearer' })
    .send({ name: 'forbidden', url: 'http://169.254.169.254/metadata' })
    .expect(400);
  await event();
  const a = await request(app).get('/api/v1/overview').auth(K1, { type: 'bearer' }).expect(200);
  const b = await request(app).get('/api/v1/overview').auth(K2, { type: 'bearer' }).expect(200);
  assert.equal(a.body.counts.pending, 1);
  assert.deepEqual(b.body.counts, {});
  assert.equal(a.body.trend.length, 12);
  assert.equal(b.body.audit.length, 0);
});
