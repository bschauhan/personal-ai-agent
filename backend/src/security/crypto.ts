import { createCipheriv, createDecipheriv, createHash, randomBytes } from 'node:crypto';
import { config } from '../config/env.js';

const ALGORITHM = 'aes-256-gcm';
const IV_LENGTH = 12;

function deriveKey(secret?: string): Buffer {
  const rawSecret = secret ?? config.TOKEN_ENCRYPTION_KEY;
  if (!rawSecret) {
    throw new Error(
      'TOKEN_ENCRYPTION_KEY is missing. Set a secret (16+ chars) in backend/.env to store OAuth tokens safely.',
    );
  }
  return createHash('sha256').update(rawSecret, 'utf8').digest();
}

/** Encrypts sensitive strings (such as OAuth tokens) using AES-256-GCM. */
export function encryptSecret(plaintext: string, secret?: string): string {
  const key = deriveKey(secret);
  const iv = randomBytes(IV_LENGTH);
  const cipher = createCipheriv(ALGORITHM, key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return `${iv.toString('hex')}:${authTag.toString('hex')}:${encrypted.toString('hex')}`;
}

/** Decrypts strings created by `encryptSecret`. */
export function decryptSecret(payload: string, secret?: string): string {
  const [ivHex, tagHex, dataHex] = payload.split(':');
  if (!ivHex || !tagHex || !dataHex) {
    throw new Error('Invalid encrypted secret format');
  }
  const key = deriveKey(secret);
  const decipher = createDecipheriv(ALGORITHM, key, Buffer.from(ivHex, 'hex'));
  decipher.setAuthTag(Buffer.from(tagHex, 'hex'));
  const decrypted = Buffer.concat([
    decipher.update(Buffer.from(dataHex, 'hex')),
    decipher.final(),
  ]);
  return decrypted.toString('utf8');
}
