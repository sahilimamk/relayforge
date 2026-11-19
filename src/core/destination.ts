import { lookup } from 'node:dns/promises';
import http from 'node:http';
import https from 'node:https';
import ipaddr from 'ipaddr.js';
import { allowedOrigins, config } from './config.js';
import { HttpError } from './policy.js';

export function isPublicAddress(address: string): boolean {
  try {
    return ipaddr.process(address).range() === 'unicast';
  } catch {
    return false;
  }
}
export function validateDestination(raw: string): URL {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new HttpError(400, 'Invalid destination URL');
  }
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.hash) {
    throw new HttpError(400, 'Destination must be HTTP(S) without credentials or a fragment');
  }
  if (!allowedOrigins.has(url.origin))
    throw new HttpError(400, 'Destination origin is not on the operator allowlist');
  if (!config.ALLOW_PRIVATE_DESTINATIONS && url.protocol !== 'https:') {
    throw new HttpError(400, 'HTTPS is required outside explicit local mode');
  }
  return url;
}
export async function resolveDestination(raw: string) {
  const url = validateDestination(raw);
  const host = url.hostname.replace(/^\[|\]$/g, '');
  const addresses = await lookup(host, { all: true });
  if (
    !addresses.length ||
    (!config.ALLOW_PRIVATE_DESTINATIONS && addresses.some((a) => !isPublicAddress(a.address)))
  ) {
    throw new Error('Destination resolves to a forbidden network');
  }
  return { url, address: addresses[0]! };
}
export async function sendWebhook(
  raw: string,
  body: string,
  headers: Record<string, string>,
): Promise<number> {
  // One deadline includes DNS, TLS, headers and body. Pin the checked IP at connection time.
  const controller = new AbortController();
  const deadline = setTimeout(
    () => controller.abort(new Error('Delivery deadline exceeded')),
    config.REQUEST_TIMEOUT_MS,
  );
  try {
    const resolved = resolveDestination(raw);
    const destination = await Promise.race([
      resolved,
      new Promise<never>((_, reject) =>
        controller.signal.addEventListener('abort', () => reject(controller.signal.reason), {
          once: true,
        }),
      ),
    ]);
    return await new Promise<number>((resolve, reject) => {
      const { url, address } = destination;
      const transport = url.protocol === 'https:' ? https : http;
      const req = transport.request(
        url,
        {
          method: 'POST',
          agent: false,
          signal: controller.signal,
          // Keep original hostname for Host header and TLS certificate verification.
          lookup: (_hostname, options, callback) =>
            options.all
              ? callback(null, [address])
              : callback(null, address.address, address.family),
          headers: {
            ...headers,
            'content-type': 'application/json',
            'content-length': Buffer.byteLength(body),
          },
        },
        (response) => {
          let bytes = 0;
          response.on('data', (chunk: Buffer) => {
            bytes += chunk.length;
            if (bytes > 65536) req.destroy(new Error('Receiver response exceeded 64 KiB'));
          });
          response.on('end', () => resolve(response.statusCode ?? 500));
          response.on('error', reject);
        },
      );
      // Node's http.request does not follow redirects.
      req.on('error', reject);
      req.end(body);
    });
  } finally {
    clearTimeout(deadline);
  }
}
