import type { CrmAnswerDraft, CrmListing, ListingSource } from '@/services/app-api/crm';
import type { CrmInquiry } from './inbox';
import type { SavedReply } from './savedReplies';

export const SOURCE_LABELS: Record<ListingSource, string> = { ebay: 'eBay', shopify: 'Shopify' };

const COMMON = new Set('a an and are as at be but by can do does for from have how i if in is it its me my new of on one or our pair pre owned so still that the there these they this to was we what when will with would you your'.split(' '));

const words = (text: string) => text.toLowerCase().split(/[^a-z0-9]+/).filter((word) => word.length > 1 && !COMMON.has(word));

export function searchListings(listings: CrmListing[], search: string): CrmListing[] {
  const terms = search.toLowerCase().split(/\s+/).filter(Boolean);
  return listings.filter((listing) => {
    const text = `${listing.title} ${listing.brand ?? ''}`.toLowerCase();
    return terms.every((term) => text.includes(term));
  });
}

/** Listings the question seems to be about, best first. A model number counts for more than a plain word, and the place it was asked breaks ties. */
export function suggestListings(listings: CrmListing[], inquiry: Pick<CrmInquiry, 'channel' | 'subject' | 'message' | 'itemLabel'>, max = 3): CrmListing[] {
  const asked = new Set(words(`${inquiry.itemLabel ?? ''} ${inquiry.subject ?? ''} ${inquiry.message ?? ''}`));
  return listings
    .map((listing) => ({
      listing,
      score: [...new Set(words(`${listing.title} ${listing.brand ?? ''}`))].reduce((sum, word) => sum + (asked.has(word) ? (/\d/.test(word) ? 3 : 1) : 0), 0),
    }))
    .filter(({ score }) => score >= 2)
    .sort((a, b) => b.score - a.score || Number(b.listing.source === inquiry.channel) - Number(a.listing.source === inquiry.channel))
    .slice(0, max)
    .map(({ listing }) => listing);
}

/** The whole reply: greeting and sign-off are ours, so the sender's name never goes to the AI. */
export function replyFromDraft(draft: CrmAnswerDraft, channel: CrmInquiry['channel']): SavedReply {
  return {
    id: 'draft', title: 'Draft reply', category: 'buying', subject: `Re: ${draft.listingTitle}`,
    body: `Hi {first_name},\n\nThanks for your question. ${draft.answer}\n\nIf there's anything else, or you'd like to talk it through with a person, just reply and one of us will get back to you.\n\n{my_name}\n${channel === 'ebay' ? 'High End Audio Auctions' : 'Resolution AV'}`,
  };
}

export const COVERAGE_NOTES: Record<CrmAnswerDraft['coverage'], string> = {
  full: 'The listing covers this question.',
  part: 'The listing covers part of this question. Fill in the notes in [brackets].',
  none: 'The listing doesn\'t answer this question. Fill in the notes in [brackets].',
};
