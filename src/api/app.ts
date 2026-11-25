import express, { type ErrorRequestHandler, type Response } from 'express';
import helmet from 'helmet';
import { rateLimit } from 'express-rate-limit';
import { randomBytes, randomUUID } from 'node:crypto';
import { resolve } from 'node:path';
import { existsSync } from 'node:fs';
import { z, ZodError } from 'zod';
import { pool, transaction } from '../core/db.js';
import { config } from '../core/config.js';
import { encrypt, hash } from '../core/crypto.js';
import { validateDestination } from '../core/destination.js';
import { enqueue, replay } from '../core/queue.js';
import { HttpError } from '../core/policy.js';

const uuid = z.string().uuid();
const tenant = (res: Response): string => res.locals.tenant.id;
const endpointInput = z.object({
  name: z.string().trim().min(1).max(80),
  url: z.string().max(2048),
});
const eventInput = z.object({
  endpoint_id: uuid,
  type: z.string().regex(/^[a-zA-Z0-9_.-]{1,100}$/),
  data: z.record(z.string(), z.unknown()).superRefine((data, ctx) => {
    const stack: Array<[unknown, number]> = [[data, 0]];
    while (stack.length) {
      const [item, depth] = stack.pop()!;
      if (depth > 20) {
        ctx.addIssue({ code: 'custom', message: 'Payload nesting exceeds 20 levels' });
        break;
      }
      if (item && typeof item === 'object')
        for (const value of Object.values(item)) stack.push([value, depth + 1]);
    }
  }),
});
export function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.use(helmet());
  app.use((req, res, next) => {
    const requestId = randomUUID();
    res.setHeader('x-request-id', requestId);
    const start = Date.now();
    res.on('finish', () =>
      console.log(
        JSON.stringify({
          event: 'http.request',
          request_id: requestId,
          method: req.method,
          path: req.path,
          status: res.statusCode,
          duration_ms: Date.now() - start,
        }),
      ),
    );
    next();
  });
  app.get('/healthz', (_req, res) => res.json({ status: 'alive' }));
  app.get('/readyz', async (_req, res) => {
    await pool.query('SELECT 1');
    res.json({ status: 'ready' });
  });
  app.use(
    '/api',
    rateLimit({ windowMs: 60000, limit: 1200, standardHeaders: 'draft-8', legacyHeaders: false }),
  );
  app.use('/api', express.json({ limit: '64kb' }));
  app.use('/api', async (req, res, next) => {
    res.setHeader('cache-control', 'no-store');
    const match = /^Bearer (\S{20,200})$/.exec(req.headers.authorization ?? '');
    if (!match) throw new HttpError(401, 'Provide a Bearer API key');
    const key = (
      await pool.query(
        `SELECT k.id AS key_id,t.id,t.name FROM api_keys k JOIN tenants t ON t.id=k.tenant_id
      WHERE k.token_hash=$1 AND k.revoked_at IS NULL`,
        [hash(match[1]!)],
      )
    ).rows[0];
    if (!key) throw new HttpError(401, 'Invalid or revoked API key');
    res.locals.tenant = key;
    next();
  });
  app.get('/api/v1/me', (_req, res) =>
    res.json({ id: tenant(res), name: res.locals.tenant.name, key_id: res.locals.tenant.key_id }),
  );
  app.get('/api/v1/endpoints', async (_req, res) => {
    res.json({
      items: (
        await pool.query(
          `SELECT id,name,url,enabled,created_at FROM endpoints WHERE tenant_id=$1 ORDER BY created_at DESC`,
          [tenant(res)],
        )
      ).rows,
    });
  });
  app.post('/api/v1/endpoints', async (req, res) => {
    const input = endpointInput.parse(req.body);
    const url = validateDestination(input.url).href;
    const secret = `whsec_${randomBytes(32).toString('hex')}`;
    const id = randomUUID();
    await transaction(async (db) => {
      await db.query(
        `INSERT INTO endpoints(id,tenant_id,name,url,secret_cipher) VALUES($1,$2,$3,$4,$5)`,
        [id, tenant(res), input.name, url, encrypt(secret, config.MASTER_KEY)],
      );
      await db.query(
        `INSERT INTO audit_log(tenant_id,action,resource_id) VALUES($1,'endpoint.created',$2)`,
        [tenant(res), id],
      );
    });
    res.status(201).json({ id, name: input.name, url, signing_secret: secret });
  });
  app.patch('/api/v1/endpoints/:id', async (req, res) => {
    const id = uuid.parse(req.params.id);
    const { enabled } = z.object({ enabled: z.boolean() }).parse(req.body);
    const row = await transaction(async (db) => {
      const result = await db.query(
        `UPDATE endpoints SET enabled=$3 WHERE id=$1 AND tenant_id=$2 RETURNING id,name,url,enabled`,
        [id, tenant(res), enabled],
      );
      if (!result.rowCount) throw new HttpError(404, 'Endpoint not found');
      await db.query(`INSERT INTO audit_log(tenant_id,action,resource_id) VALUES($1,$2,$3)`, [
        tenant(res),
        enabled ? 'endpoint.resumed' : 'endpoint.paused',
        id,
      ]);
      return result.rows[0];
    });
    res.json(row);
  });
  app.post('/api/v1/events', async (req, res) => {
    const key = z
      .string()
      .min(1)
      .max(200)
      .regex(/^[\x21-\x7e]+$/)
      .parse(req.header('idempotency-key'));
    const result = await enqueue(tenant(res), key, eventInput.parse(req.body));
    res.status(result.duplicate ? 200 : 202).json(result);
  });
  app.get('/api/v1/deliveries', async (req, res) => {
    const query = z
      .object({
        status: z.enum(['pending', 'processing', 'retry', 'delivered', 'dead']).optional(),
        limit: z.coerce.number().int().min(1).max(100).default(30),
        cursor: uuid.optional(),
      })
      .parse(req.query);
    if (query.cursor) {
      const cursor = await pool.query('SELECT id FROM deliveries WHERE id=$1 AND tenant_id=$2', [
        query.cursor,
        tenant(res),
      ]);
      if (!cursor.rowCount) throw new HttpError(400, 'Invalid cursor');
    }
    const rows = (
      await pool.query(
        `SELECT d.id,d.event_id,d.status,d.attempt_count,d.max_attempts,d.last_status,d.last_error,
      d.created_at,d.next_attempt_at,d.replay_of,e.name AS endpoint_name,v.event_type
      FROM deliveries d JOIN endpoints e ON e.id=d.endpoint_id JOIN events v ON v.id=d.event_id
      WHERE d.tenant_id=$1 AND ($2::text IS NULL OR d.status=$2)
      AND ($3::uuid IS NULL OR (d.created_at,d.id)<(SELECT created_at,id FROM deliveries WHERE id=$3 AND tenant_id=$1))
      ORDER BY d.created_at DESC,d.id DESC LIMIT $4`,
        [tenant(res), query.status ?? null, query.cursor ?? null, query.limit + 1],
      )
    ).rows;
    const more = rows.length > query.limit;
    const items = rows.slice(0, query.limit);
    res.json({ items, next_cursor: more ? items.at(-1)?.id : null });
  });
  app.get('/api/v1/deliveries/:id', async (req, res) => {
    const id = uuid.parse(req.params.id);
    const item = (
      await pool.query(
        `SELECT d.*,v.event_type,v.payload FROM deliveries d JOIN events v ON v.id=d.event_id
      WHERE d.id=$1 AND d.tenant_id=$2`,
        [id, tenant(res)],
      )
    ).rows[0];
    if (!item) throw new HttpError(404, 'Delivery not found');
    const attempts = (
      await pool.query(
        `SELECT attempt_no,started_at,finished_at,status_code,duration_ms,error,outcome
      FROM attempts WHERE delivery_id=$1 ORDER BY attempt_no`,
        [id],
      )
    ).rows;
    res.json({ ...item, lease_token: undefined, attempts });
  });
  app.post('/api/v1/deliveries/:id/replay', async (req, res) => {
    res.status(202).json(await replay(tenant(res), uuid.parse(req.params.id)));
  });
  app.get('/api/v1/overview', async (_req, res) => {
    const [counts, latency, trend, audit] = await Promise.all([
      pool.query(
        `SELECT status,count(*)::int AS count FROM deliveries WHERE tenant_id=$1 GROUP BY status`,
        [tenant(res)],
      ),
      pool.query(
        `SELECT round(percentile_cont(0.95) WITHIN GROUP(ORDER BY a.duration_ms)) AS p95_ms,
        count(*)::int AS attempts_last_hour FROM attempts a JOIN deliveries d ON d.id=a.delivery_id
        WHERE d.tenant_id=$1 AND a.finished_at>now()-interval '1 hour' AND a.duration_ms IS NOT NULL`,
        [tenant(res)],
      ),
      pool.query(
        `SELECT g.hour,count(d.id)::int AS accepted FROM generate_series(date_trunc('hour',now())-interval '11 hours',
        date_trunc('hour',now()),interval '1 hour') AS g(hour) LEFT JOIN deliveries d ON d.tenant_id=$1
        AND d.created_at>=g.hour AND d.created_at<g.hour+interval '1 hour' GROUP BY g.hour ORDER BY g.hour`,
        [tenant(res)],
      ),
      pool.query(
        `SELECT action,resource_id,created_at FROM audit_log WHERE tenant_id=$1 ORDER BY id DESC LIMIT 8`,
        [tenant(res)],
      ),
    ]);
    res.json({
      counts: Object.fromEntries(counts.rows.map((r) => [r.status, r.count])),
      ...latency.rows[0],
      trend: trend.rows,
      audit: audit.rows,
    });
  });
  app.get('/api/v1/keys', async (_req, res) =>
    res.json({
      items: (
        await pool.query(
          `SELECT id,name,revoked_at,created_at FROM api_keys WHERE tenant_id=$1 ORDER BY created_at DESC`,
          [tenant(res)],
        )
      ).rows,
    }),
  );
  app.post('/api/v1/keys', async (req, res) => {
    const { name } = z.object({ name: z.string().trim().min(1).max(80) }).parse(req.body);
    const token = `rf_${randomBytes(32).toString('hex')}`;
    const id = randomUUID();
    await transaction(async (db) => {
      await db.query(`INSERT INTO api_keys(id,tenant_id,name,token_hash) VALUES($1,$2,$3,$4)`, [
        id,
        tenant(res),
        name,
        hash(token),
      ]);
      await db.query(
        `INSERT INTO audit_log(tenant_id,action,resource_id) VALUES($1,'key.created',$2)`,
        [tenant(res), id],
      );
    });
    res.status(201).json({ id, name, token });
  });
  app.delete('/api/v1/keys/:id', async (req, res) => {
    const id = uuid.parse(req.params.id);
    await transaction(async (db) => {
      const result = await db.query(
        `UPDATE api_keys SET revoked_at=COALESCE(revoked_at,now()) WHERE id=$1 AND tenant_id=$2 RETURNING id`,
        [id, tenant(res)],
      );
      if (!result.rowCount) throw new HttpError(404, 'API key not found');
      await db.query(
        `INSERT INTO audit_log(tenant_id,action,resource_id) VALUES($1,'key.revoked',$2)`,
        [tenant(res), id],
      );
    });
    res.status(204).end();
  });
  app.use('/api', () => {
    throw new HttpError(404, 'API route not found');
  });
  const webRoot = resolve('web-dist');
  if (existsSync(webRoot)) {
    app.use(express.static(webRoot));
    app.get('/{*path}', (_req, res) => res.sendFile(resolve(webRoot, 'index.html')));
  }
  const handler: ErrorRequestHandler = (error, _req, res, _next) => {
    if (res.headersSent) return;
    const status =
      error instanceof HttpError
        ? error.status
        : error instanceof ZodError || error instanceof SyntaxError
          ? 400
          : error?.type === 'entity.too.large'
            ? 413
            : 500;
    if (status === 500)
      console.error(
        JSON.stringify({
          event: 'api.error',
          message: error instanceof Error ? error.message : 'Unknown error',
        }),
      );
    res.status(status).json({
      error:
        status === 500
          ? 'Internal server error'
          : error instanceof ZodError
            ? error.issues.map((i) => i.message).join('; ')
            : error.message,
    });
  };
  app.use(handler);
  return app;
}
