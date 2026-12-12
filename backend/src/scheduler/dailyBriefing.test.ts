import { describe, expect, it } from 'vitest';
import { buildDailyCronExpression } from './dailyBriefing.js';

describe('daily briefing scheduler', () => {
  it('converts HH:MM into a daily cron expression', () => {
    expect(buildDailyCronExpression('08:30')).toBe('30 8 * * *');
    expect(buildDailyCronExpression('00:05')).toBe('5 0 * * *');
    expect(buildDailyCronExpression('21:45')).toBe('45 21 * * *');
  });

  it('falls back to 08:00 on invalid input', () => {
    expect(buildDailyCronExpression('25:99')).toBe('0 8 * * *');
    expect(buildDailyCronExpression('invalid')).toBe('0 8 * * *');
  });
});
