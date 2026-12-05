import { randomUUID } from 'node:crypto';
const base = process.env.API_URL ?? 'http://127.0.0.1:4300';
const key = process.env.DEMO_API_KEY;
if (!key) throw new Error('Run setup and seed first');
const headers = { authorization: `Bearer ${key}`, 'content-type': 'application/json' };
const response = await fetch(`${base}/api/v1/endpoints`, { headers });
if (!response.ok) throw new Error(`Endpoint lookup failed: ${response.status}`);
const { items } = await response.json();
for (const endpoint of items.filter((e) => e.enabled)) {
  for (let i = 0; i < 3; i++) {
    const idempotency = randomUUID();
    const input = {
      endpoint_id: endpoint.id,
      type: ['order.created', 'invoice.paid', 'shipment.ready'][i],
      data: { order_id: `ORD-${randomUUID().slice(0, 6)}`, amount: 2499, currency: 'INR' },
    };
    const send = () =>
      fetch(`${base}/api/v1/events`, {
        method: 'POST',
        headers: { ...headers, 'idempotency-key': idempotency },
        body: JSON.stringify(input),
      });
    const accepted = await send();
    if (!accepted.ok)
      throw new Error(`Ingestion failed: ${accepted.status} ${await accepted.text()}`);
    console.log(`${endpoint.name}: ${accepted.status} ${JSON.stringify(await accepted.json())}`);
    const duplicate = await send();
    if (duplicate.status !== 200)
      throw new Error(`Duplicate was not deduplicated: ${duplicate.status}`);
  }
}
console.log(
  'Open the console. /ok succeeds; /flaky fails twice; /fail exhausts retries. Duplicate submissions created no extra jobs.',
);
