import { randomUUID } from 'node:crypto';
import { performance } from 'node:perf_hooks';
const base = process.env.API_URL ?? 'http://127.0.0.1:4300';
const count = Number(process.env.LOAD_COUNT ?? 200);
const concurrency = Number(process.env.LOAD_CONCURRENCY ?? 10);
if (
  !Number.isInteger(count) ||
  count < 1 ||
  count > 50000 ||
  !Number.isInteger(concurrency) ||
  concurrency < 1 ||
  concurrency > 100
)
  throw new Error('Invalid load settings');
const headers = {
  authorization: `Bearer ${process.env.DEMO_API_KEY}`,
  'content-type': 'application/json',
};
const r = await fetch(`${base}/api/v1/endpoints`, { headers });
if (!r.ok) throw new Error(`Authentication failed: ${r.status}`);
const endpoint = (await r.json()).items.find((e) => e.enabled && new URL(e.url).pathname === '/ok');
if (!endpoint) throw new Error('Seed an enabled /ok endpoint first');
let next = 0;
const latencies = [];
const statuses = {};
const run = randomUUID();
const start = performance.now();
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
        });
        await response.arrayBuffer();
        statuses[response.status] = (statuses[response.status] ?? 0) + 1;
        latencies.push(performance.now() - t);
      } catch {
        statuses.network_error = (statuses.network_error ?? 0) + 1;
      }
    }
  }),
);
latencies.sort((a, b) => a - b);
const elapsed = performance.now() - start;
console.log(
  JSON.stringify(
    {
      run,
      count,
      concurrency,
      elapsed_ms: Math.round(elapsed),
      completed_requests_per_second: +((count / elapsed) * 1000).toFixed(2),
      p95_ingestion_ms: latencies[Math.ceil(latencies.length * 0.95) - 1] ?? null,
      statuses,
      note: 'Measures API acceptance, not delivery throughput. A 429 is a rate-limit failure, not accepted work.',
    },
    null,
    2,
  ),
);
