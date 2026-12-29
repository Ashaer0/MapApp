import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'crypto';

// Encrypts a short secret (the SMTP password) before it goes in the database, with AES-256-GCM.
// The key comes from the server's JWT_SECRET: someone who reads the database alone cannot read the password.
// If JWT_SECRET changes, old secrets cannot be read anymore (open() returns null): type them again.
function key(): Buffer {
  const secret = process.env.JWT_SECRET;
  if (!secret) throw new Error('JWT_SECRET is not set');
  return createHash('sha256').update(`w3map-settings:${secret}`).digest();
}

export function seal(text: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key(), iv);
  const data = Buffer.concat([cipher.update(text, 'utf8'), cipher.final()]);
  return [iv, cipher.getAuthTag(), data].map((b) => b.toString('base64url')).join('.');
}

export function open(sealed: string): string | null {
  try {
    const [iv, tag, data] = sealed.split('.').map((p) => Buffer.from(p, 'base64url'));
    const decipher = createDecipheriv('aes-256-gcm', key(), iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8');
  } catch {
    return null;
  }
}
