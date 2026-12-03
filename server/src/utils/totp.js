import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const STEP_SECONDS = 30;

export function encodeBase32(buffer) {
  let bits = 0;
  let value = 0;
  let output = '';
  for (const byte of buffer) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      output += ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits) output += ALPHABET[(value << (5 - bits)) & 31];
  return output;
}

export function decodeBase32(text) {
  let bits = 0;
  let value = 0;
  const output = [];
  for (const char of String(text).toUpperCase().replace(/=+$/g, '').replace(/\s/g, '')) {
    const index = ALPHABET.indexOf(char);
    if (index < 0) throw new Error('Invalid base32 value');
    value = (value << 5) | index;
    bits += 5;
    if (bits >= 8) {
      output.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(output);
}

export function newTotpSecret() {
  return encodeBase32(randomBytes(20));
}

export function totp(secret, timestamp = Date.now()) {
  const counter = BigInt(Math.floor(timestamp / 1000 / STEP_SECONDS));
  const message = Buffer.alloc(8);
  message.writeBigUInt64BE(counter);
  const digest = createHmac('sha1', decodeBase32(secret)).update(message).digest();
  const offset = digest[digest.length - 1] & 0x0f;
  const binary = digest.readUInt32BE(offset) & 0x7fffffff;
  return String(binary % 1_000_000).padStart(6, '0');
}

export function verifyTotp(secret, submitted, timestamp = Date.now()) {
  const code = String(submitted ?? '').replace(/\s/g, '');
  if (!/^\d{6}$/.test(code)) return false;
  const actual = Buffer.from(code);
  for (const shift of [-STEP_SECONDS * 1000, 0, STEP_SECONDS * 1000]) {
    const expected = Buffer.from(totp(secret, timestamp + shift));
    if (actual.length === expected.length && timingSafeEqual(actual, expected)) return true;
  }
  return false;
}

function encryptionKey() {
  const value = process.env.MFA_ENCRYPTION_KEY || '';
  let key;
  if (/^[0-9a-f]{64}$/i.test(value)) key = Buffer.from(value, 'hex');
  else if (/^[A-Za-z0-9_-]{43,44}$/.test(value)) key = Buffer.from(value, 'base64url');
  if (!key || key.length !== 32) throw new Error('MFA_ENCRYPTION_KEY must be a 32-byte hex or base64url key');
  return key;
}

export function encryptTotpSecret(secret) {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', encryptionKey(), iv);
  const encrypted = Buffer.concat([cipher.update(secret, 'utf8'), cipher.final()]);
  return [iv, cipher.getAuthTag(), encrypted].map((part) => part.toString('base64url')).join('.');
}

export function decryptTotpSecret(payload) {
  const [iv, tag, encrypted] = String(payload).split('.').map((part) => Buffer.from(part, 'base64url'));
  const decipher = createDecipheriv('aes-256-gcm', encryptionKey(), iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(encrypted), decipher.final()]).toString('utf8');
}

export function makeRecoveryCodes(count = 10) {
  return Array.from({ length: count }, () => randomBytes(6).toString('hex').toUpperCase());
}

export function hashRecoveryCode(value) {
  return createHash('sha256').update(String(value).replace(/[^A-Za-z0-9]/g, '').toUpperCase()).digest('hex');
}
