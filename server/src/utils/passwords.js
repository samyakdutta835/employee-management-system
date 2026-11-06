import { randomBytes, scrypt as scryptCallback, timingSafeEqual } from 'node:crypto';
import { promisify } from 'node:util';

const scrypt = promisify(scryptCallback);
const PARAMETERS = { N: 16_384, r: 8, p: 5, keyLength: 64, maxmem: 64 * 1024 * 1024 };

export function validatePassword(password) {
  if (typeof password !== 'string') return 'Password is required.';
  const length = [...password].length;
  if (length > 128 || Buffer.byteLength(password, 'utf8') > 1024) return 'Password must be 128 characters or fewer.';
  if (length < 8) return 'Use a password with at least 8 characters.';
  if (!/[A-Z]/.test(password)) return 'Include at least one uppercase letter.';
  if (!/[^A-Za-z0-9\s]/.test(password)) return 'Include at least one special character.';
  return null;
}

export async function hashPassword(password) {
  const salt = randomBytes(16);
  const derived = await scrypt(password, salt, PARAMETERS.keyLength, {
    N: PARAMETERS.N,
    r: PARAMETERS.r,
    p: PARAMETERS.p,
    maxmem: PARAMETERS.maxmem,
  });
  return `scrypt$${PARAMETERS.N}$${PARAMETERS.r}$${PARAMETERS.p}$${salt.toString('base64url')}$${derived.toString('base64url')}`;
}

export async function verifyPassword(password, encoded) {
  const [algorithm, nText, rText, pText, saltText, hashText] = String(encoded).split('$');
  if (algorithm !== 'scrypt' || !nText || !rText || !pText || !saltText || !hashText) return false;
  const N = Number(nText);
  const r = Number(rText);
  const p = Number(pText);
  const salt = Buffer.from(saltText, 'base64url');
  const expected = Buffer.from(hashText, 'base64url');
  if (N !== PARAMETERS.N || r !== PARAMETERS.r || p !== PARAMETERS.p || salt.length < 16 || expected.length !== PARAMETERS.keyLength) return false;
  const actual = await scrypt(password, salt, expected.length, { N, r, p, maxmem: 64 * 1024 * 1024 });
  return timingSafeEqual(expected, actual);
}
