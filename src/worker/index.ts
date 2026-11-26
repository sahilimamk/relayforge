import { setTimeout as sleep } from 'node:timers/promises';
import { config } from '../core/config.js';
import { pool } from '../core/db.js';
import { processOne } from './process.js';
let stopping = false;
const stop = () => {
  stopping = true;
};
process.on('SIGTERM', stop);
process.on('SIGINT', stop);
async function slot() {
  while (!stopping) {
    try {
      if (!(await processOne())) await sleep(config.POLL_MS);
    } catch (error) {
      console.error(
        JSON.stringify({
          event: 'worker.error',
          message: error instanceof Error ? error.message : 'Unknown',
        }),
      );
      await sleep(1000);
    }
  }
}
console.log(JSON.stringify({ event: 'worker.started', concurrency: config.WORKER_CONCURRENCY }));
await Promise.all(Array.from({ length: config.WORKER_CONCURRENCY }, slot));
await pool.end();
