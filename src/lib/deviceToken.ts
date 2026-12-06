const TOKEN_PREFIX_LABEL = 'rfid_dev_';

export function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

export function generateRawDeviceToken(): string {
  const randomBytes = new Uint8Array(24);
  globalThis.crypto.getRandomValues(randomBytes);
  return `${TOKEN_PREFIX_LABEL}${bytesToHex(randomBytes)}`;
}

export function extractTokenPrefix(rawToken: string): string {
  return rawToken.slice(0, 14);
}

export async function sha256Hex(input: string): Promise<string> {
  const encoded = new TextEncoder().encode(input);
  const digest = await globalThis.crypto.subtle.digest('SHA-256', encoded);
  return bytesToHex(new Uint8Array(digest));
}

export async function createHashedDeviceToken(): Promise<{
  rawToken: string;
  tokenHash: string;
  tokenPrefix: string;
}> {
  const rawToken = generateRawDeviceToken();
  const tokenHash = await sha256Hex(rawToken);
  const tokenPrefix = extractTokenPrefix(rawToken);
  return { rawToken, tokenHash, tokenPrefix };
}
