import { describe, expect, it } from 'vitest';
import { checkTelegramAccess } from './telegram.bot.js';
import { splitMessageForTelegram } from './telegram.sender.js';

describe('telegram security & formatting', () => {
  it('enforces fail-closed owner authorization', () => {
    expect(checkTelegramAccess(12345, undefined)).toEqual({
      allowed: false,
      reason: 'not_configured',
    });
    expect(checkTelegramAccess(99999, 12345)).toEqual({
      allowed: false,
      reason: 'unauthorized',
    });
    expect(checkTelegramAccess(12345, 12345)).toEqual({ allowed: true });
  });

  it('splits long messages under Telegram character limits', () => {
    const longText = Array.from({ length: 120 }, (_, i) => `Line ${i}: AI update item.`).join('\n');
    const chunks = splitMessageForTelegram(longText, 300);

    expect(chunks.length).toBeGreaterThan(1);
    for (const chunk of chunks) {
      expect(chunk.length).toBeLessThanOrEqual(300);
    }
  });
});
