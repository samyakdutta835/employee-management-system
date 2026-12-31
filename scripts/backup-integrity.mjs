import { createHmac, timingSafeEqual } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { readFile, writeFile } from 'node:fs/promises';

const [mode, file] = process.argv.slice(2);
const passphrase = process.env.BACKUP_PASSPHRASE;
if (!['sign', 'verify'].includes(mode) || !file || !passphrase || passphrase.length < 32) {
  throw new Error('Use sign or verify with an archive path and a private backup passphrase of at least 32 characters.');
}
const key = createHmac('sha256', passphrase).update('sctc-backup-integrity-v1').digest();
const mac = createHmac('sha256', key);
for await (const chunk of createReadStream(file)) mac.update(chunk);
const digest = mac.digest();
if (mode === 'sign') await writeFile(`${file}.hmac`, digest.toString('hex'), { mode: 0o600 });
else {
  const stored = Buffer.from((await readFile(`${file}.hmac`, 'utf8')).trim(), 'hex');
  if (stored.length !== digest.length || !timingSafeEqual(stored, digest)) throw new Error('Backup integrity check failed.');
  console.log('Backup integrity verified.');
}
