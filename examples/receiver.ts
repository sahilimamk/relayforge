import http from 'node:http';
import { verify } from '../src/core/crypto.js';
const port = Number(process.env.RECEIVER_PORT ?? 4400);
const secret = process.env.DEMO_SIGNING_SECRET;
if (!secret) throw new Error('Set DEMO_SIGNING_SECRET before starting the receiver');
const seen = new Map<string, number>();
const attempts = new Map<string, { count: number; touched: number }>();
// Local fixture only. A real receiver needs a durable inbox and business transaction.
const server = http.createServer(async (req, res) => {
  const chunks: Buffer[] = [];
  let bytes = 0;
  for await (const chunk of req) {
    bytes += chunk.length;
    if (bytes > 65536) {
      res.writeHead(413).end();
      return;
    }
    chunks.push(chunk);
  }
  const body = Buffer.concat(chunks).toString('utf8');
  if (!verify(body, String(req.headers['x-relayforge-signature'] ?? ''), secret!)) {
    res.writeHead(401).end('Invalid signature');
    return;
  }
  const eventId = String(req.headers['x-relayforge-event-id']);
  // Bound fixture memory; a persistent receiver must define a retention policy instead.
  const now = Date.now();
  for (const [id, recorded] of seen) if (now - recorded > 3600000) seen.delete(id);
  for (const [id, recorded] of attempts) if (now - recorded.touched > 3600000) attempts.delete(id);
  if (seen.has(eventId)) {
    res.writeHead(200).end('Duplicate acknowledged without another side effect');
    return;
  }
  if (attempts.size >= 10000 && !attempts.has(eventId)) {
    res.writeHead(503).end('Fixture capacity reached');
    return;
  }
  const count = (attempts.get(eventId)?.count ?? 0) + 1;
  attempts.set(eventId, { count, touched: now });
  const path = new URL(req.url ?? '/', 'http://localhost').pathname;
  if (path === '/fail' || (path === '/flaky' && count < 3)) {
    res.writeHead(503).end('Simulated receiver outage');
    return;
  }
  if (path === '/permanent') {
    res.writeHead(400).end('Simulated invalid request');
    return;
  }
  if (path === '/slow') {
    setTimeout(() => res.writeHead(200).end('Too late'), 10000);
    return;
  }
  seen.set(eventId, now);
  console.log(JSON.stringify({ event: 'receiver.applied', event_id: eventId, attempts: count }));
  res.writeHead(200).end('Applied');
});
server.listen(port, '127.0.0.1', () =>
  console.log(`Signed local receiver listening on 127.0.0.1:${port}`),
);
process.on('SIGTERM', () => server.close());
process.on('SIGINT', () => server.close());
