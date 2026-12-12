import { describe, expect, it, vi } from 'vitest';
import { withRetry } from './retry.js';

describe('withRetry', () => {
  it('retries transient failures and resolves when a later attempt succeeds', async () => {
    let attempt = 0;
    const fn = vi.fn(async () => {
      attempt += 1;
      if (attempt < 3) {
        throw new Error('temporary network error');
      }
      return 'ok';
    });

    const result = await withRetry(fn, { attempts: 3, baseDelayMs: 0 });
    expect(result).toBe('ok');
    expect(fn).toHaveBeenCalledTimes(3);
  });

  it('throws the final error after exhausting attempts', async () => {
    const fn = vi.fn(async () => {
      throw new Error('persistent failure');
    });

    await expect(withRetry(fn, { attempts: 2, baseDelayMs: 0 })).rejects.toThrow(
      'persistent failure',
    );
    expect(fn).toHaveBeenCalledTimes(2);
  });
});
