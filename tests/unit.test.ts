import './env.js';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { canonical, decrypt, encrypt, hash, sign, verify } from '../src/core/crypto.js';
import { retryable, retryDelay } from '../src/core/policy.js';
import { isPublicAddress, validateDestination } from '../src/core/destination.js';
test('canonicalization ignores object key order while retaining array order', () => {
  assert.equal(
    canonical({ b: [2, 1], a: { z: 1, q: 2 } }),
    canonical({ a: { q: 2, z: 1 }, b: [2, 1] }),
  );
  assert.notEqual(hash(canonical([1, 2])), hash(canonical([2, 1])));
});
test('encrypted secrets use unique nonces and reject tampering or a wrong master key', () => {
  const key = 'a'.repeat(64);
  const a = encrypt('secret', key),
    b = encrypt('secret', key);
  assert.notEqual(a, b);
  assert.equal(decrypt(a, key), 'secret');
  assert.throws(() => decrypt(a, 'b'.repeat(64)));
  const [iv, tag, body] = a.split('.');
  const edited = Buffer.from(body!, 'base64url');
  edited[0]! ^= 1;
  assert.throws(() => decrypt(`${iv}.${tag}.${edited.toString('base64url')}`, key));
});
test('signatures bind exact bytes and timestamp and reject stale or malformed values', () => {
  const body = '{"hello":"world"}',
    timestamp = '1000';
  const header = `t=${timestamp},v1=${sign(body, timestamp, 'secret')}`;
  assert.equal(verify(body, header, 'secret', 1100), true);
  assert.equal(verify(`${body} `, header, 'secret', 1100), false);
  assert.equal(verify(body, header, 'secret', 1400), false);
  assert.equal(verify(body, 't=1000,v1=ff', 'secret', 1000), false);
});
test('retry policy handles network failures and transient HTTP errors', () => {
  for (const status of [null, 408, 425, 429, 500, 503]) assert.equal(retryable(status), true);
  for (const status of [200, 301, 400, 401, 404, 422]) assert.equal(retryable(status), false);
  assert.equal(
    retryDelay(3, 1000, () => 0),
    2000,
  );
  assert.equal(
    retryDelay(3, 1000, () => 1),
    4000,
  );
  assert.equal(
    retryDelay(20, 1000, () => 1),
    3600000,
  );
});
test('network checks reject private, loopback, mapped, multicast and special ranges', () => {
  for (const ip of [
    '127.0.0.1',
    '10.0.0.1',
    '169.254.169.254',
    '192.168.1.2',
    '100.64.0.1',
    '0.0.0.0',
    '::1',
    'fc00::1',
    'fe80::1',
    'ff02::1',
    '::ffff:127.0.0.1',
    'not-an-ip',
  ])
    assert.equal(isPublicAddress(ip), false, ip);
  for (const ip of ['8.8.8.8', '1.1.1.1', '2606:4700:4700::1111'])
    assert.equal(isPublicAddress(ip), true, ip);
});
test('allowlist matches full origins and rejects URL credentials and redirects through alternate origins', () => {
  assert.equal(validateDestination('http://127.0.0.1:4401/ok').pathname, '/ok');
  for (const url of [
    'http://127.0.0.1:4402/ok',
    'http://evil.example/ok',
    'http://user:pass@127.0.0.1:4401/ok',
    'file:///etc/passwd',
    'http://127.0.0.1:4401/#fragment',
  ])
    assert.throws(() => validateDestination(url));
});
