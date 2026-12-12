import { describe, expect, it } from 'vitest';
import { decryptSecret, encryptSecret } from './crypto.js';

describe('crypto helpers', () => {
  const secret = 'test-encryption-secret-key-32-chars';

  it('encrypts and decrypts OAuth tokens cleanly', () => {
    const token = 'ya29.a0AfH6SM_example_refresh_token';
    const encrypted = encryptSecret(token, secret);

    expect(encrypted).not.toContain(token);
    expect(encrypted.split(':')).toHaveLength(3);
    expect(decryptSecret(encrypted, secret)).toBe(token);
  });

  it('rejects tampering or wrong key', () => {
    const encrypted = encryptSecret('my-secret-token', secret);
    expect(() => decryptSecret(encrypted, 'different-secret-key-32-chars!!')).toThrow();
    expect(() => decryptSecret('invalid-payload', secret)).toThrow();
  });
});
