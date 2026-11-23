import express, { type ErrorRequestHandler, type Response } from 'express';
import helmet from 'helmet';
import { randomBytes, randomUUID } from 'node:crypto';
import { resolve } from 'node:path';
import { existsSync } from 'node:fs';
import { z, ZodError } from 'zod';
import { pool, transaction } from '../core/db.js';
import { config } from '../core/config.js';
import { encrypt, hash } from '../core/crypto.js';
import { validateDestination } from '../core/destination.js';
import { enqueue } from '../core/queue.js';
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
