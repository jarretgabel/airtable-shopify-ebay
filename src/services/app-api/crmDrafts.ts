import { getJson, postJson } from './http';

/** Draft answers to Inbox questions from a live listing (#103). Nothing is saved or sent. */

export type ListingSource = 'ebay' | 'shopify';

export interface CrmListing { source: ListingSource; id: string; title: string; brand: string | null }

export interface CrmAnswerDraft {
  /** The middle of the reply, with [bracketed notes] where the listing doesn't say. */
  answer: string;
  /** How much of the question the listing answers. */
  coverage: 'full' | 'part' | 'none';
  /** Lines from the listing the answer rests on, word for word. */
  evidence: string[];
  listingTitle: string;
  available: boolean;
}

/** Active listings on eBay and Shopify. `failed` names a place that didn't load. */
export function listCrmListings(): Promise<{ listings: CrmListing[]; failed: ListingSource[] }> {
  return getJson('/api/dashboard/crm/listings');
}

export async function draftCrmAnswer(inquiryId: string, listing: Pick<CrmListing, 'source' | 'id'>): Promise<CrmAnswerDraft> {
  return (await postJson<{ draft: CrmAnswerDraft }>(`/api/dashboard/crm/inquiries/${encodeURIComponent(inquiryId)}/draft`, { source: listing.source, listingId: listing.id })).draft;
}
