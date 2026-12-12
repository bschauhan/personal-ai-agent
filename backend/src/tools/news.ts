export interface NewsItem {
  title: string;
  link: string;
  source?: string;
  publishedAt?: string;
}

function decodeXmlEntities(text: string): string {
  return text
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .trim();
}

function extractTag(block: string, tag: string): string | undefined {
  const match = block.match(new RegExp(`<${tag}(?:\\s[^>]*)?>([\\s\\S]*?)<\\/${tag}>`, 'i'));
  return match ? decodeXmlEntities(match[1]) : undefined;
}

/** Parses standard RSS `<item>` entries from XML text. */
export function parseRssItems(xml: string, limit = 5): NewsItem[] {
  const items: NewsItem[] = [];
  const itemMatches = xml.matchAll(/<item\b[^>]*>([\s\S]*?)<\/item>/gi);

  for (const match of itemMatches) {
    if (items.length >= limit) break;
    const block = match[1];
    const title = extractTag(block, 'title');
    const link = extractTag(block, 'link');
    if (!title || !link) continue;

    items.push({
      title,
      link,
      source: extractTag(block, 'source'),
      publishedAt: extractTag(block, 'pubDate'),
    });
  }

  return items;
}

export type FetchLike = typeof fetch;

/** Fetches latest news headlines for a given topic from Google News RSS. */
export async function fetchTopicNews(
  topic: string,
  limit = 5,
  fetchFn: FetchLike = fetch,
): Promise<{ topic: string; items: NewsItem[] }> {
  const safeLimit = Math.min(Math.max(limit, 1), 10);
  const url = `https://news.google.com/rss/search?q=${encodeURIComponent(topic)}&hl=en&gl=US&ceid=US:en`;

  const response = await fetchFn(url, {
    headers: { 'User-Agent': 'PersonalAIAgent/0.1' },
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) {
    throw new Error(`News feed request failed (${response.status})`);
  }

  const xml = await response.text();
  return {
    topic,
    items: parseRssItems(xml, safeLimit),
  };
}

interface HnHit {
  title?: string;
  url?: string;
  objectID?: string;
  created_at?: string;
}

/** Fetches recent AI updates and returns guidance for a daily learning tip. */
export async function fetchAiUpdatesAndLearning(
  level: 'beginner' | 'intermediate' | 'advanced' = 'beginner',
  limit = 5,
  fetchFn: FetchLike = fetch,
): Promise<{
  level: string;
  latestAiStories: NewsItem[];
  learningInstruction: string;
}> {
  const safeLimit = Math.min(Math.max(limit, 1), 10);
  const hnUrl = `https://hn.algolia.com/api/v1/search_by_date?query=AI&tags=story&hitsPerPage=${safeLimit}`;

  let stories: NewsItem[] = [];
  try {
    const response = await fetchFn(hnUrl, {
      headers: { 'User-Agent': 'PersonalAIAgent/0.1' },
      signal: AbortSignal.timeout(10_000),
    });
    if (response.ok) {
      const data = (await response.json()) as { hits?: HnHit[] };
      stories = (data.hits ?? [])
        .filter((hit) => Boolean(hit.title))
        .slice(0, safeLimit)
        .map((hit) => ({
          title: hit.title!,
          link: hit.url || `https://news.ycombinator.com/item?id=${hit.objectID ?? ''}`,
          source: 'Hacker News',
          publishedAt: hit.created_at,
        }));
    }
  } catch {
    // Fallback to Google News RSS if HN API is unreachable.
  }

  if (stories.length === 0) {
    const fallback = await fetchTopicNews('artificial intelligence', safeLimit, fetchFn);
    stories = fallback.items;
  }

  return {
    level,
    latestAiStories: stories,
    learningInstruction:
      `Include 1 bite-sized AI concept explained clearly for a "${level}" learner, ` +
      'plus a simple real-world example of how it applies to AI agents.',
  };
}
