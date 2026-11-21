import express, { type ErrorRequestHandler } from 'express';
import helmet from 'helmet';
import { randomUUID } from 'node:crypto';
import { resolve } from 'node:path';
import { existsSync } from 'node:fs';
import { ZodError } from 'zod';
import { pool } from '../core/db.js';
import { HttpError } from '../core/policy.js';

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
