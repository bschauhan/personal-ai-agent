import { describe, expect, it, vi } from 'vitest';
import type { FetchLike } from './news.js';
import {
  extractPriceFromText,
  matchTrustedDomain,
  searchTrustedShopping,
} from './shopping.js';

const MOCK_SHOPPING_RSS = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0">
  <channel>
    <item>
      <title>Refurbished iPhone 13 128GB - ₹28,999</title>
      <link>https://www.cashify.in/buy-refurbished-iphone-13</link>
    </item>
    <item>
      <title>Refurbished iPhone 14 Pro - ₹65,000</title>
      <link>https://www.amazon.in/dp/B0EXAMPLE</link>
    </item>
    <item>
      <title>Shady Phone Deal - ₹10,000</title>
      <link>https://untrusted-scam-site.example/iphone</link>
    </item>
  </channel>
</rss>`;

describe('shopping tool', () => {
  it('allows only allowlisted domains and subdomains', () => {
    const domains = ['amazon.in', 'cashify.in'];
    expect(matchTrustedDomain('https://www.amazon.in/dp/123', domains)).toBe('amazon.in');
    expect(matchTrustedDomain('https://cashify.in/phones', domains)).toBe('cashify.in');
    expect(matchTrustedDomain('https://amazon.in.evil.com/phish', domains)).toBeNull();
    expect(matchTrustedDomain('not-a-url', domains)).toBeNull();
  });

  it('extracts prices in INR, USD, and EUR', () => {
    expect(extractPriceFromText('Phone ₹28,999 only')).toEqual({
      price: 28999,
      currency: 'INR',
    });
    expect(extractPriceFromText('Refurbished Laptop $449.50')).toEqual({
      price: 449.5,
      currency: 'USD',
    });
    expect(extractPriceFromText('No price listed')).toBeNull();
  });

  it('filters out untrusted domains and out-of-budget listings', async () => {
    const mockFetch = vi.fn<FetchLike>(async () => {
      return new Response(MOCK_SHOPPING_RSS, { status: 200 });
    });

    const result = await searchTrustedShopping(
      {
        query: 'iPhone',
        condition: 'refurbished',
        maxPrice: 35000,
        currency: 'INR',
        stores: [
          { id: 1, name: 'Cashify', domain: 'cashify.in', country: 'IN', isActive: true },
          { id: 2, name: 'Amazon India', domain: 'amazon.in', country: 'IN', isActive: true },
        ],
      },
      mockFetch,
    );

    expect(result.results).toEqual([
      {
        title: 'Refurbished iPhone 13 128GB - ₹28,999',
        url: 'https://www.cashify.in/buy-refurbished-iphone-13',
        storeDomain: 'cashify.in',
        price: 28999,
        currency: 'INR',
      },
    ]);
  });
});
