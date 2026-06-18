import { beforeAll, describe, expect, it } from 'vitest';
import { decryptCredentials, encryptCredentials } from './vault.js';

beforeAll(() => {
  process.env.VAULT_MASTER_KEY = Buffer.alloc(32, 'a').toString('base64');
});

describe('vault', () => {
  it('шифрует и расшифровывает credentials (round-trip)', () => {
    const creds = { login: 'user@example.ru', password: 'secret-pass-123' };
    const { ciphertext, nonce } = encryptCredentials(creds);
    expect(ciphertext.length).toBeGreaterThan(0);
    expect(nonce.length).toBe(12);

    const decrypted = decryptCredentials(ciphertext, nonce);
    expect(decrypted).toEqual(creds);
  });

  it('падает при подмене тега (integrity)', () => {
    const { ciphertext, nonce } = encryptCredentials({ login: 'x', password: 'y' });
    ciphertext[ciphertext.length - 1] ^= 0xff;
    expect(() => decryptCredentials(ciphertext, nonce)).toThrow();
  });

  it('выбрасывает при отсутствии VAULT_MASTER_KEY', () => {
    const prev = process.env.VAULT_MASTER_KEY;
    delete process.env.VAULT_MASTER_KEY;
    expect(() => encryptCredentials({ login: 'a', password: 'b' })).toThrow(/VAULT_MASTER_KEY/);
    process.env.VAULT_MASTER_KEY = prev;
  });
});
