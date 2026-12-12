import {
  getSentDealUrls,
  listTrustedStores,
  listWatchlists,
  recordDealAlert,
  type ConditionType,
  type TrustedStore,
} from '../db/repositories.js';
import { withRetry } from '../utils/retry.js';
import { parseRssItems, type FetchLike } from './news.js';

export interface ShoppingDealItem {
  title: string;
  url: string;
  storeDomain: string;
  price: number | null;
  currency: string;
  snippet?: string;
}

const FALLBACK_STORES: TrustedStore[] = [
  { id: 0, name: 'Amazon India', domain: 'amazon.in', country: 'IN', isActive: true },
  { id: 0, name: 'Flipkart', domain: 'flipkart.com', country: 'IN', isActive: true },
  { id: 0, name: 'Cashify', domain: 'cashify.in', country: 'IN', isActive: true },
  { id: 0, name: 'Amazon US', domain: 'amazon.com', country: 'US', isActive: true },
  { id: 0, name: 'Back Market', domain: 'backmarket.com', country: 'US', isActive: true },
];

/** Verifies that a candidate product URL belongs strictly to an allowlisted domain. */
export function matchTrustedDomain(
  rawUrl: string,
  trustedDomains: string[],
): string | null {
  try {
    const hostname = new URL(rawUrl).hostname.toLowerCase().replace(/^www\./, '');
    for (const domain of trustedDomains) {
      const normalized = domain.toLowerCase().replace(/^www\./, '');
      if (hostname === normalized || hostname.endsWith(`.${normalized}`)) {
        return normalized;
      }
    }
    return null;
  } catch {
    return null;
  }
}

/** Extracts an approximate numeric price from a listing title or description. */
export function extractPriceFromText(
  text: string,
  preferredCurrency = 'INR',
): { price: number; currency: string } | null {
  const patterns: Array<{ regex: RegExp; currency: string }> = [
    { regex: /(?:₹|Rs\.?|INR)\s*([0-9][0-9,]*(?:\.[0-9]{1,2})?)/i, currency: 'INR' },
    { regex: /(?:\$|USD)\s*([0-9][0-9,]*(?:\.[0-9]{1,2})?)/i, currency: 'USD' },
    { regex: /(?:€|EUR)\s*([0-9][0-9,]*(?:\.[0-9]{1,2})?)/i, currency: 'EUR' },
  ];

  for (const { regex, currency } of patterns) {
    const match = text.match(regex);
    if (match?.[1]) {
      const numeric = Number(match[1].replace(/,/g, ''));
      if (Number.isFinite(numeric) && numeric > 0) {
        return { price: numeric, currency };
      }
    }
  }

  // Fallback for preferred currency when explicitly tagged after number (e.g. "25000 INR").
  const suffixRegex = new RegExp(
    `([0-9][0-9,]*(?:\\.[0-9]{1,2})?)\\s*${preferredCurrency}`,
    'i',
  );
  const suffixMatch = text.match(suffixRegex);
  if (suffixMatch?.[1]) {
    const numeric = Number(suffixMatch[1].replace(/,/g, ''));
    if (Number.isFinite(numeric) && numeric > 0) {
      return { price: numeric, currency: preferredCurrency.toUpperCase() };
    }
  }

  return null;
}

export async function getEffectiveTrustedStores(): Promise<TrustedStore[]> {
  try {
    const stores = await listTrustedStores(true);
    return stores.length > 0 ? stores : FALLBACK_STORES;
  } catch {
    return FALLBACK_STORES;
  }
}

/** Searches only allowlisted trusted stores for new or refurbished products. */
export async function searchTrustedShopping(
  params: {
    query: string;
    condition?: ConditionType;
    minPrice?: number | null;
    maxPrice?: number | null;
    currency?: string;
    limit?: number;
    stores?: TrustedStore[];
  },
  fetchFn: FetchLike = fetch,
): Promise<{
  query: string;
  condition: ConditionType;
  trustedDomainsSearched: string[];
  results: ShoppingDealItem[];
}> {
  const condition = params.condition ?? 'any';
  const currency = (params.currency ?? 'INR').toUpperCase();
  const limit = Math.min(Math.max(params.limit ?? 6, 1), 15);
  const stores = params.stores ?? (await getEffectiveTrustedStores());
  const trustedDomains = stores.map((s) => s.domain);

  if (trustedDomains.length === 0) {
    return {
      query: params.query,
      condition,
      trustedDomainsSearched: [],
      results: [],
    };
  }

  const conditionTerm =
    condition === 'refurbished' ? 'refurbished' : condition === 'new' ? 'new' : '';
  const priceTerm = params.maxPrice ? `under ${params.maxPrice} ${currency}` : '';
  const siteFilter = trustedDomains
    .slice(0, 5)
    .map((d) => `site:${d}`)
    .join(' OR ');

  const searchQuery = [params.query.trim(), conditionTerm, priceTerm, `(${siteFilter})`]
    .filter(Boolean)
    .join(' ');

  const searchUrl = `https://www.bing.com/search?q=${encodeURIComponent(searchQuery)}&format=rss`;

  const rssXml = await withRetry(
    async () => {
      const response = await fetchFn(searchUrl, {
        headers: { 'User-Agent': 'PersonalAIAgent/0.2' },
        signal: AbortSignal.timeout(10_000),
      });
      if (!response.ok) {
        throw new Error(`Shopping search failed (${response.status})`);
      }
      return response.text();
    },
    { attempts: 2, baseDelayMs: 300 },
  );

  const rawItems = parseRssItems(rssXml, 20);
  const filtered: ShoppingDealItem[] = [];

  for (const item of rawItems) {
    const storeDomain = matchTrustedDomain(item.link, trustedDomains);
    if (!storeDomain) continue;

    const extracted = extractPriceFromText(item.title, currency);
    if (extracted) {
      if (params.minPrice != null && extracted.price < params.minPrice) continue;
      if (params.maxPrice != null && extracted.price > params.maxPrice) continue;
    }

    filtered.push({
      title: item.title,
      url: item.link,
      storeDomain,
      price: extracted?.price ?? null,
      currency: extracted?.currency ?? currency,
    });

    if (filtered.length >= limit) break;
  }

  return {
    query: params.query,
    condition,
    trustedDomainsSearched: trustedDomains,
    results: filtered,
  };
}

/** Checks active MySQL shopping watchlists and records newly discovered deals. */
export async function checkWatchlistsForNewDeals(
  fetchFn: FetchLike = fetch,
): Promise<Array<{ watchlistId: number; itemQuery: string; newDeals: ShoppingDealItem[] }>> {
  let watchlists;
  try {
    watchlists = await listWatchlists(true);
  } catch {
    return [];
  }

  const stores = await getEffectiveTrustedStores();
  const summaries: Array<{
    watchlistId: number;
    itemQuery: string;
    newDeals: ShoppingDealItem[];
  }> = [];

  for (const watchlist of watchlists) {
    const seenUrls = await getSentDealUrls(watchlist.id);
    const searchResult = await searchTrustedShopping(
      {
        query: watchlist.itemQuery,
        condition: watchlist.conditionType,
        minPrice: watchlist.minPrice,
        maxPrice: watchlist.maxPrice,
        currency: watchlist.currency,
        limit: 5,
        stores,
      },
      fetchFn,
    );

    const newDeals = searchResult.results.filter((deal) => !seenUrls.has(deal.url));
    for (const deal of newDeals) {
      await recordDealAlert({
        watchlistId: watchlist.id,
        storeDomain: deal.storeDomain,
        title: deal.title,
        price: deal.price ?? watchlist.maxPrice,
        currency: deal.currency,
        url: deal.url,
      });
    }

    if (newDeals.length > 0) {
      summaries.push({
        watchlistId: watchlist.id,
        itemQuery: watchlist.itemQuery,
        newDeals,
      });
    }
  }

  return summaries;
}
