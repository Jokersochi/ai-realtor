import { randomBytes, createCipheriv, createDecipheriv, scryptSync } from 'node:crypto';
import type { PlatformCredentials } from './types.js';

/**
 * Шифрование credentials платформ.
 * AES-256-GCM, мастер-ключ из VAULT_MASTER_KEY (base64, 32 байта).
 *
 * Хранится в БД как (encrypted_payload: Bytes, nonce: Bytes).
 * Расшифровка выполняется ТОЛЬКО в apps/worker на сервере, никогда в браузере.
 */

function getMasterKey(): Buffer {
  const raw = process.env.VAULT_MASTER_KEY;
  if (!raw) throw new Error('VAULT_MASTER_KEY не задан');
  const buf = Buffer.from(raw, 'base64');
  if (buf.length === 32) return buf;
  // Fallback: derive 32 bytes via scrypt, если передали строку.
  return scryptSync(raw, 'ai-realtor-vault', 32);
}

export function encryptCredentials(creds: PlatformCredentials): { ciphertext: Buffer; nonce: Buffer } {
  const key = getMasterKey();
  const nonce = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, nonce);
  const plaintext = Buffer.from(JSON.stringify(creds), 'utf-8');
  const enc = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  const tag = cipher.getAuthTag();
  return { ciphertext: Buffer.concat([enc, tag]), nonce };
}

export function decryptCredentials(ciphertext: Buffer, nonce: Buffer): PlatformCredentials {
  const key = getMasterKey();
  const tag = ciphertext.subarray(ciphertext.length - 16);
  const enc = ciphertext.subarray(0, ciphertext.length - 16);
  const decipher = createDecipheriv('aes-256-gcm', key, nonce);
  decipher.setAuthTag(tag);
  const plain = Buffer.concat([decipher.update(enc), decipher.final()]);
  return JSON.parse(plain.toString('utf-8')) as PlatformCredentials;
}
