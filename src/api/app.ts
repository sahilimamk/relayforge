import express, { type ErrorRequestHandler, type Response } from 'express';
import helmet from 'helmet';
import { randomUUID } from 'node:crypto';
import { resolve } from 'node:path';
import { existsSync } from 'node:fs';
import { ZodError } from 'zod';
import { pool } from '../core/db.js';
import { hash } from '../core/crypto.js';
import { HttpError } from '../core/policy.js';

const tenant = (res: Response): string => res.locals.tenant.id;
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
