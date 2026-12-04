import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { getOrbitDbPath } from '../core/config';

const cachedKeyByDir = new Map<string, Buffer>();

function resolveMasterKey(dbDirHint?: string): Buffer {
  const envSecret = process.env.ORBIT_SECRET_KEY?.trim();
  if (envSecret && envSecret.length > 0) {
    return createHash('sha256').update(`orbit-seerr-v1::${envSecret}`).digest();
  }

  const dbPath = dbDirHint ?? getOrbitDbPath();
  const dir = dbPath === ':memory:' ? path.resolve(process.cwd(), '.orbit-data') : path.dirname(path.resolve(dbPath));
  const hit = cachedKeyByDir.get(dir);
  if (hit) return hit;

  const keyFile = path.join(dir, '.orbit-secret.key');
  try {
    if (fs.existsSync(keyFile)) {
      const hex = fs.readFileSync(keyFile, 'utf8').trim();
      if (/^[a-f0-9]{64}$/i.test(hex)) {
        const buf = Buffer.from(hex, 'hex');
        cachedKeyByDir.set(dir, buf);
        return buf;
      }
    }
  } catch {
    // Fall through to generate a fresh key file.
  }

  fs.mkdirSync(dir, { recursive: true });
  const generated = randomBytes(32);
  fs.writeFileSync(keyFile, generated.toString('hex'), { encoding: 'utf8', mode: 0o600 });
  try {
    fs.chmodSync(keyFile, 0o600);
  } catch {
    // Non-POSIX filesystems ignore chmod cleanly.
  }
  cachedKeyByDir.set(dir, generated);
  return generated;
}

export function encryptSecret(plaintext: string, dbDirHint?: string): string {
  const key = resolveMasterKey(dbDirHint);
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `v1:${iv.toString('hex')}:${tag.toString('hex')}:${encrypted.toString('hex')}`;
}

export function decryptSecret(ciphertext: string | null | undefined, dbDirHint?: string): string | null {
  if (!ciphertext) return null;
  const parts = ciphertext.split(':');
  if (parts.length !== 4 || parts[0] !== 'v1') return null;

  try {
    const key = resolveMasterKey(dbDirHint);
    const iv = Buffer.from(parts[1]!, 'hex');
    const tag = Buffer.from(parts[2]!, 'hex');
    const data = Buffer.from(parts[3]!, 'hex');
    const decipher = createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8');
  } catch {
    return null;
  }
}
