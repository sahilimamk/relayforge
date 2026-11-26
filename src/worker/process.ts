import { performance } from 'node:perf_hooks';
import { config } from '../core/config.js';
import { decrypt, sign } from '../core/crypto.js';
import { sendWebhook } from '../core/destination.js';
import { claim, finish } from '../core/queue.js';
export async function processOne(): Promise<boolean> {
  const job = await claim();
  if (!job) return false;
  const started = performance.now();
  let status: number | null = null;
  let error: string | null = null;
  try {
    const timestamp = String(Math.floor(Date.now() / 1000));
    const signature = sign(job.body, timestamp, decrypt(job.secret_cipher, config.MASTER_KEY));
    status = await sendWebhook(job.url, job.body, {
      'x-relayforge-signature': `t=${timestamp},v1=${signature}`,
      'x-relayforge-event-id': job.event_id,
      'x-relayforge-delivery-id': job.id,
      'x-relayforge-attempt': String(job.attempt_count),
      'user-agent': 'RelayForge/0.1',
    });
    if (status < 200 || status >= 300) error = `Receiver returned HTTP ${status}`;
  } catch (cause) {
    error = cause instanceof Error ? cause.message.slice(0, 300) : 'Delivery failed';
  }
  const duration = Math.max(0, Math.round(performance.now() - started));
  const accepted = await finish(job, status, duration, error);
  console.log(
    JSON.stringify({
      event: 'delivery.attempt',
      delivery_id: job.id,
      attempt: job.attempt_count,
      status,
      duration_ms: duration,
      accepted,
    }),
  );
  return true;
}
