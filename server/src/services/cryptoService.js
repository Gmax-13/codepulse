import crypto from 'node:crypto';
import { env } from '../config/env.js';

// AES-256-GCM authenticated encryption for GitHub access tokens at rest.
// Stored format: base64(iv):base64(authTag):base64(ciphertext)
const ALGORITHM = 'aes-256-gcm';
const key = () => Buffer.from(env.TOKEN_ENC_KEY, 'hex');

export function encrypt(plainText) {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv(ALGORITHM, key(), iv);
  const encrypted = Buffer.concat([cipher.update(plainText, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return [iv, tag, encrypted].map((b) => b.toString('base64')).join(':');
}

export function decrypt(payload) {
  const [iv, tag, encrypted] = payload.split(':').map((part) => Buffer.from(part, 'base64'));
  const decipher = crypto.createDecipheriv(ALGORITHM, key(), iv);
  decipher.setAuthTag(tag);
  return Buffer.concat([decipher.update(encrypted), decipher.final()]).toString('utf8');
}

/** Constant-time string comparison (used for the OAuth state check). */
export function safeEqual(a, b) {
  const bufA = Buffer.from(String(a));
  const bufB = Buffer.from(String(b));
  return bufA.length === bufB.length && crypto.timingSafeEqual(bufA, bufB);
}
