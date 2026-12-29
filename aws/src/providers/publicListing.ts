import { decodeEntities } from '../seo/htmlSignals.js';

export const LISTING_SOURCES = ['ebay', 'shopify'] as const;
export type ListingSource = (typeof LISTING_SOURCES)[number];

/** An active listing, for picking the one a question is about. */
export interface ActiveListing { source: ListingSource; id: string; title: string; brand: string | null }

/** What a buyer can already read on the listing page. Cost, notes, sellers and bidders are never loaded into it. */
export interface PublicListing extends ActiveListing {
  active: boolean;
  available: boolean;
  price: string | null;
  /** Short facts outside the description, e.g. "Condition: Used". */
  details: string[];
  description: string;
}

export const dollars = (amount: number): string => `$${amount.toLocaleString('en-US', { minimumFractionDigits: Number.isInteger(amount) ? 0 : 2, maximumFractionDigits: 2 })}`;

/** The words of a listing page, one line per paragraph, list item or table row. */
export function listingText(html: string): string {
  const text = html
    .replace(/<(style|script)\b[\s\S]*?<\/\1\s*>/gi, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<\/(td|th)\s*>/gi, ' ')
    .replace(/<(br|\/p|\/li|\/tr|\/h[1-6]|\/div)\b[^>]*>/gi, '\n')
    .replace(/<[^>]*>/g, ' ');
  return decodeEntities(text).split('\n').map((line) => line.replace(/\s+/g, ' ').trim()).filter(Boolean).join('\n');
}
