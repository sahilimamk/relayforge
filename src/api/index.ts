import { config } from '../core/config.js';
import { pool } from '../core/db.js';
import { createApp } from './app.js';
const server = createApp().listen(config.PORT, '0.0.0.0', () =>
  console.log(JSON.stringify({ event: 'api.started', port: config.PORT })),
);
server.requestTimeout = 10000;
let closing = false;
function stop() {
  if (closing) return;
  closing = true;
  const deadline = setTimeout(() => process.exit(1), 15000).unref();
  server.close(() => {
    void pool.end().then(() => {
      clearTimeout(deadline);
      process.exit(0);
    });
  });
}
process.on('SIGTERM', stop);
process.on('SIGINT', stop);
