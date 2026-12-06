import crypto from 'node:crypto';

const DEVICE_ID_REGEX = /^[a-zA-Z0-9_-]{3,64}$/;
const RFID_UID_REGEX = /^[0-9A-F]{4,32}$/;
const SHA256_HEX_REGEX = /^[0-9a-f]{64}$/;

export function hashDeviceToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken, 'utf8').digest('hex');
}

export function verifyDeviceTokenHash(
  rawToken: string,
  storedHashHex: string,
): boolean {
  if (!rawToken || !SHA256_HEX_REGEX.test(storedHashHex)) {
    return false;
  }
  const computedHex = hashDeviceToken(rawToken);
  const computedBuf = Buffer.from(computedHex, 'hex');
  const storedBuf = Buffer.from(storedHashHex, 'hex');

  if (computedBuf.length !== storedBuf.length) {
    return false;
  }
  return crypto.timingSafeEqual(computedBuf, storedBuf);
}

export function extractBearerToken(
  authorizationHeader: string | undefined,
): string | null {
  if (!authorizationHeader || typeof authorizationHeader !== 'string') {
    return null;
  }
  const match = /^Bearer\s+([^\s]+)$/i.exec(authorizationHeader.trim());
  if (!match) return null;
  const token = match[1];
  return token.length >= 16 && token.length <= 256 ? token : null;
}

export function validateDeviceId(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  return DEVICE_ID_REGEX.test(trimmed) ? trimmed : null;
}

export function normalizeAndValidateRfidUid(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const normalized = raw.replace(/[\s:-]/g, '').toUpperCase();
  return RFID_UID_REGEX.test(normalized) ? normalized : null;
}
