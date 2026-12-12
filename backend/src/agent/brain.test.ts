import { describe, expect, it, vi } from 'vitest';
import { PersonalAgentBrain, type GenerateContentFn } from './brain.js';

vi.mock('../db/pool.js', () => ({
  recordAgentLog: vi.fn(async () => undefined),
}));

describe('PersonalAgentBrain', () => {
  it('executes requested tool calls and returns the final answer', async () => {
    let callCount = 0;
    const mockGenerateContent = vi.fn<GenerateContentFn>(async ({ contents }) => {
      callCount += 1;
      if (callCount === 1) {
        return {
          candidates: [
            {
              content: {
                role: 'model',
                parts: [{ functionCall: { id: 'call-1', name: 'get_topic_news', args: { topic: 'AI' } } }],
              },
            },
          ],
          functionCalls: [{ id: 'call-1', name: 'get_topic_news', args: { topic: 'AI' } }],
          text: undefined,
        };
      }

      // Second call must contain the functionResponse from the executed tool.
      const lastTurn = contents[contents.length - 1];
      expect(lastTurn?.parts?.[0]?.functionResponse?.name).toBe('get_topic_news');

      return {
        candidates: [
          {
            content: {
              role: 'model',
              parts: [{ text: 'Here are the top AI news headlines.' }],
            },
          },
        ],
        functionCalls: undefined,
        text: 'Here are the top AI news headlines.',
      };
    });

    const mockHandler = vi.fn(async () => ({
      topic: 'AI',
      items: [{ title: 'New AI Release', link: 'https://example.com' }],
    }));

    const brain = new PersonalAgentBrain({
      generateContent: mockGenerateContent,
      handlers: { get_topic_news: mockHandler },
    });

    const result = await brain.handleMessage({
      sessionId: 'tg:123',
      triggerType: 'telegram',
      message: 'Give me AI news',
    });

    expect(mockHandler).toHaveBeenCalledWith({ topic: 'AI' });
    expect(result).toEqual({
      reply: 'Here are the top AI news headlines.',
      toolsUsed: ['get_topic_news'],
    });
  });

  it('handles blank input without calling Gemini', async () => {
    const mockGenerateContent = vi.fn<GenerateContentFn>();
    const brain = new PersonalAgentBrain({
      generateContent: mockGenerateContent,
      handlers: {},
    });

    const result = await brain.handleMessage({
      sessionId: 'web:1',
      triggerType: 'web',
      message: '   ',
    });

    expect(mockGenerateContent).not.toHaveBeenCalled();
    expect(result.reply).toContain('non-empty');
  });
});
