import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createHmac,
  randomBytes,
  timingSafeEqual,
} from 'node:crypto';
export const hash = (value: string) => createHash('sha256').update(value).digest('hex');
export function encrypt(secret: string, keyHex: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', Buffer.from(keyHex, 'hex'), iv);
  const body = Buffer.concat([cipher.update(secret, 'utf8'), cipher.final()]);
  return [iv, cipher.getAuthTag(), body].map((b) => b.toString('base64url')).join('.');
}
export function decrypt(value: string, keyHex: string): string {
  const [iv, tag, body] = value.split('.').map((s) => Buffer.from(s, 'base64url'));
  const cipher = createDecipheriv('aes-256-gcm', Buffer.from(keyHex, 'hex'), iv!);
  cipher.setAuthTag(tag!);
  return Buffer.concat([cipher.update(body!), cipher.final()]).toString('utf8');
}
export function sign(body: string, timestamp: string, secret: string): string {
  return createHmac('sha256', secret).update(`${timestamp}.${body}`).digest('hex');
}
export function verify(
  body: string,
  header: string,
  secret: string,
  nowSeconds = Date.now() / 1000,
): boolean {
  const match = /^t=(\d+),v1=([a-f0-9]{64})$/.exec(header);
  if (!match || Math.abs(nowSeconds - Number(match[1])) > 300) return false;
  return timingSafeEqual(
    Buffer.from(sign(body, match[1]!, secret), 'hex'),
    Buffer.from(match[2]!, 'hex'),
  );
}
// JSON object key order is irrelevant to ingestion idempotency. Array order is meaningful.
export function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  if (value !== null && typeof value === 'object') {
    return `{${Object.keys(value)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${canonical((value as Record<string, unknown>)[k])}`)
      .join(',')}}`;
  }
  return JSON.stringify(value);
}
