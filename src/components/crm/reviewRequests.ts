/**
 * Signal Path CRM: who to ask for a Google review. Recent buyers, a few days after their purchase.
 * Nothing sends on its own: a person opens the draft in their own email and presses Send.
 * eBay buyers are left out (eBay doesn't allow pulling buyers off eBay), and so are masked eBay addresses.
 * The app can't see whether a draft was sent, so a person marks who was asked. Each buyer is asked once, ever.
 */
import type { BuyerRow, CrmReviewRequest } from '@/services/app-api/crm';
import { firstNameOf } from './savedReplies';

export const CRM_REVIEWS_PATH = '/crm/reviews';

export const REVIEW_WINDOW = { minDays: 3, maxDays: 30 } as const;

const DAY_MS = 86_400_000;

export interface ReviewCandidate {
  key: string;
  name: string | null;
  email: string;
  item: string | null;
  boughtAt: string;
  daysAgo: number;
  soldVia: string | null;
}

function isEbay(value: string | null | undefined): boolean {
  return (value ?? '').toLowerCase().includes('ebay');
}

/** Buyers whose latest non-eBay purchase was 3 to 30 days ago, newest first. */
export function reviewCandidates(buyers: BuyerRow[], now: Date): ReviewCandidate[] {
  const result: ReviewCandidate[] = [];
  for (const buyer of buyers) {
    const email = buyer.email?.trim();
    if (!email || isEbay(email)) continue;
    const latest = buyer.items
      .filter((item) => item.soldAt && !isEbay(item.soldVia))
      .sort((a, b) => (b.soldAt ?? '').localeCompare(a.soldAt ?? ''))[0];
    if (!latest?.soldAt) continue;
    const daysAgo = Math.floor((now.getTime() - new Date(latest.soldAt).getTime()) / DAY_MS);
    if (Number.isNaN(daysAgo) || daysAgo < REVIEW_WINDOW.minDays || daysAgo > REVIEW_WINDOW.maxDays) continue;
    result.push({ key: buyer.key, name: buyer.name, email, item: latest.title, boughtAt: latest.soldAt, daysAgo, soldVia: latest.soldVia });
  }
  return result.sort((a, b) => a.daysAgo - b.daysAgo);
}

/** Who is still to ask, and who on this list was asked already. */
export function splitAsked(candidates: ReviewCandidate[], requests: CrmReviewRequest[]): { toAsk: ReviewCandidate[]; asked: Array<ReviewCandidate & { askedAt: string }> } {
  const askedAt = new Map(requests.map((request) => [request.email, request.askedAt]));
  const at = (candidate: ReviewCandidate) => askedAt.get(candidate.email.toLowerCase());
  return {
    toAsk: candidates.filter((candidate) => !at(candidate)),
    asked: candidates.flatMap((candidate) => { const when = at(candidate); return when ? [{ ...candidate, askedAt: when }] : []; }),
  };
}

export const REVIEW_SUBJECT = 'How is the {item} working out?';

export const REVIEW_BODY = 'Hi {first_name},\n\nThanks again for buying the {item} from Resolution AV. We hope it sounds great.\n\nIf you have a minute, a short Google review would mean a lot to a small shop like ours:\n[Google review link]\n\nAnd if anything isn\'t right, just reply here and we\'ll help.\n\n{my_name}\nResolution AV';

export function reviewDraft(candidate: ReviewCandidate, myName: string): { subject: string; body: string } {
  const item = candidate.item?.trim() || 'gear';
  const first = firstNameOf(candidate.name) || 'there';
  const fill = (text: string) => text.replace(/\{first_name\}/g, first).replace(/\{item\}/g, item).replace(/\{my_name\}/g, myName.trim());
  return { subject: fill(REVIEW_SUBJECT), body: fill(REVIEW_BODY).replace(/\n{3,}/g, '\n\n') };
}
