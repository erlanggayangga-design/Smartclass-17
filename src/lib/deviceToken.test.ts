import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import test from 'node:test';
import {
  createHashedDeviceToken,
  extractTokenPrefix,
  generateRawDeviceToken,
  sha256Hex,
} from './deviceToken';

test('generateRawDeviceToken produces high-entropy unique prefixed tokens', () => {
  const tokenA = generateRawDeviceToken();
  const tokenB = generateRawDeviceToken();

  assert.notEqual(tokenA, tokenB);
  assert.match(tokenA, /^rfid_dev_[0-9a-f]{48}$/);
  assert.equal(tokenA.length, 57);
});

test('extractTokenPrefix fits Firestore rules bounds (4..16 chars)', () => {
  const token = generateRawDeviceToken();
  const prefix = extractTokenPrefix(token);
  assert.equal(prefix.length, 14);
  assert.ok(prefix.startsWith('rfid_dev_'));
});

test('sha256Hex matches Node crypto SHA-256 used in Cloud Functions', async () => {
  const sample = 'rfid_dev_0123456789abcdef0123456789abcdef0123456789abcdef';
  const expected = crypto.createHash('sha256').update(sample, 'utf8').digest('hex');
  const actual = await sha256Hex(sample);

  assert.equal(actual, expected);
  assert.match(actual, /^[0-9a-f]{64}$/);
});

test('createHashedDeviceToken returns consistent tuple', async () => {
  const { rawToken, tokenHash, tokenPrefix } = await createHashedDeviceToken();
  assert.equal(tokenPrefix, rawToken.slice(0, 14));
  assert.equal(
    tokenHash,
    crypto.createHash('sha256').update(rawToken, 'utf8').digest('hex'),
  );
});
