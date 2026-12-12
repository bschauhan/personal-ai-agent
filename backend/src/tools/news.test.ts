import { describe, expect, it, vi } from 'vitest';
import {
  fetchAiUpdatesAndLearning,
  fetchTopicNews,
  parseRssItems,
  type FetchLike,
} from './news.js';

const SAMPLE_RSS = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0">
  <channel>
    <item>
      <title><![CDATA[AI Agents &amp; Automation Rise]]></title>
      <link>https://example.com/ai-agents</link>
      <source>TechDaily</source>
      <pubDate>Thu, 11 Dec 2026 08:00:00 GMT</pubDate>
    </item>
    <item>
      <title>Refurbished Laptops Hit Record Demand</title>
      <link>https://example.com/laptops</link>
      <source>MarketWatch</source>
    </item>
  </channel>
</rss>`;

describe('news tool', () => {
  it('parses RSS items, decodes entities, and respects limit', () => {
    const items = parseRssItems(SAMPLE_RSS, 1);
    expect(items).toEqual([
      {
        title: 'AI Agents & Automation Rise',
        link: 'https://example.com/ai-agents',
        source: 'TechDaily',
        publishedAt: 'Thu, 11 Dec 2026 08:00:00 GMT',
      },
    ]);
  });

  it('fetches topic news via Google News RSS', async () => {
    const mockFetch = vi.fn<FetchLike>(async () => {
      return new Response(SAMPLE_RSS, { status: 200 });
    });

    const result = await fetchTopicNews('AI agents', 5, mockFetch);
    expect(result.topic).toBe('AI agents');
    expect(result.items).toHaveLength(2);
    expect(mockFetch).toHaveBeenCalledOnce();
    expect(String(mockFetch.mock.calls[0]?.[0])).toContain('q=AI%20agents');
  });

  it('falls back to Google News RSS when Hacker News API fails', async () => {
    const mockFetch = vi.fn<FetchLike>(async (input) => {
      const url = String(input);
      if (url.includes('hn.algolia.com')) {
        return new Response('Service Unavailable', { status: 503 });
      }
      return new Response(SAMPLE_RSS, { status: 200 });
    });

    const result = await fetchAiUpdatesAndLearning('beginner', 2, mockFetch);
    expect(result.level).toBe('beginner');
    expect(result.latestAiStories).toHaveLength(2);
    expect(result.learningInstruction).toContain('beginner');
  });
});
