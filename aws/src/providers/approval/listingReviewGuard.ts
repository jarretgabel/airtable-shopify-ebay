import { buildListingReviewMessage, getListingReviewIssues, type ListingReviewInput } from '../../shared/contracts/listingReview.js';
import { HttpError } from '../../shared/errors.js';

/** Last stop before a marketplace write: refuses a listing a person still has to check. */
export function assertListingReviewed(input: ListingReviewInput): void {
  const issues = getListingReviewIssues(input);
  if (issues.length === 0) return;

  throw new HttpError(422, buildListingReviewMessage(input.target === 'shopify' ? 'Shopify' : 'eBay', issues), {
    service: input.target,
    code: 'LISTING_NEEDS_REVIEW',
    retryable: false,
  });
}
