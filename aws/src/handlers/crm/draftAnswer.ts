import { getInquiry } from '../../db/crmDesk.js';
import type { Queryable } from '../../db/sellersSummary.js';
import { answerFromListing, type ListingAnswer } from '../../providers/ai/listingAnswer.js';
import { getEbayListing, listEbayListings } from '../../providers/ebay/listings.js';
import type { ActiveListing, ListingSource, PublicListing } from '../../providers/publicListing.js';
import { getShopifyListing, listShopifyListings } from '../../providers/shopify/listings.js';
import { logError } from '../../shared/logging.js';
import { badRequest, notFound } from './shared.js';

export interface InquiryDraft extends ListingAnswer { listingTitle: string; available: boolean }
export interface ListingRef { source: ListingSource; id: string }

/** Active listings from both places. One being down doesn't hide the other; `failed` says which didn't load. */
export async function listListings(
  load: Record<ListingSource, () => Promise<ActiveListing[]>> = { ebay: listEbayListings, shopify: listShopifyListings },
): Promise<{ listings: ActiveListing[]; failed: ListingSource[] }> {
  const failed: ListingSource[] = [];
  const read = (source: ListingSource) => load[source]().catch((error: unknown) => {
    logError(`Could not read ${source} listings`, error);
    failed.push(source);
    return [];
  });
  const [ebay, shopify] = await Promise.all([read('ebay'), read('shopify')]);
  return { listings: [...ebay, ...shopify], failed };
}

const readPublicListing = ({ source, id }: ListingRef): Promise<PublicListing | null> => (source === 'ebay' ? getEbayListing(id) : getShopifyListing(id));

/** Drafts an answer to one Inbox question from a live listing (#103). Nothing is saved or sent. */
export async function draftInquiryAnswer(
  db: Queryable, inquiryId: string, ref: ListingRef,
  { readListing = readPublicListing, ask = answerFromListing }: { readListing?: typeof readPublicListing; ask?: typeof answerFromListing } = {},
): Promise<InquiryDraft> {
  const inquiry = await getInquiry(db, inquiryId);
  if (!inquiry) throw notFound('Question');
  if (!inquiry.message?.trim()) throw badRequest('This question has no message to answer', 'CRM_NO_MESSAGE');
  const listing = await readListing(ref);
  // A draft, archived or ended listing isn't public, so nothing in it is quoted to a customer.
  if (!listing?.active) throw notFound('Active listing');
  const answer = await ask(listing, {
    subject: inquiry.subject, message: inquiry.message, onEbay: inquiry.channel === 'ebay',
    senderDetails: [inquiry.contactName, inquiry.fromName, inquiry.fromEmail, inquiry.fromPhone],
  });
  return { ...answer, listingTitle: listing.title, available: listing.available };
}
