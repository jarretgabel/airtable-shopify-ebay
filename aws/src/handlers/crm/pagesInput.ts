import { REPLY_CATEGORIES, type ReplyCategory, type ReplyInput } from '../../db/crmReplies.js';
import type { ReviewRequestInput } from '../../db/crmReviewRequests.js';
import { VENDOR_KINDS, type VendorInput, type VendorKind } from '../../db/crmVendors.js';
import { WANT_STATUSES, type WantInput, type WantStatus } from '../../db/crmWants.js';
import { optionalEmail, optionalText } from './leadInput.js';
import { badRequest, requireText } from './shared.js';

type Body = Record<string, unknown>;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const WEBSITE = /^(https?:\/\/)?[^\s.]+\.[^\s]{2,}$/i;
const MAX_CENTS = 100_000_000;

const invalid = (message: string) => badRequest(message, 'CRM_INVALID_BODY');

/** A whole reply. `starterKey` is only read when adding one. */
export function parseReply(body: Body): { input: ReplyInput; starterKey: string | null } {
  if (!REPLY_CATEGORIES.includes(body.category as ReplyCategory)) throw invalid('category is not supported');
  if (body.removed !== undefined && typeof body.removed !== 'boolean') throw invalid('removed must be true or false');
  const starterKey = optionalText(body.starterKey, 'starterKey', 60);
  if (starterKey && !/^[a-z0-9-]+$/.test(starterKey)) throw invalid('starterKey is not valid');
  return {
    input: {
      title: requireText(body.title, 'title', 140), category: body.category as ReplyCategory, subject: optionalText(body.subject, 'subject', 300) ?? '',
      body: requireText(body.body, 'body', 4000), removed: body.removed === true,
    },
    starterKey,
  };
}

export function parseWant(body: Body): WantInput {
  const contactId = optionalText(body.contactId, 'contactId', 36);
  if (contactId && !UUID.test(contactId)) throw invalid('contactId is not valid');
  const cents = body.maxPriceCents ?? null;
  if (cents !== null && (!Number.isInteger(cents) || Number(cents) < 0 || Number(cents) > MAX_CENTS)) throw invalid('maxPriceCents must be a whole number of cents');
  const want: WantInput = {
    contactId,
    personName: contactId ? null : requireText(body.personName, 'personName', 200),
    email: contactId ? null : optionalEmail(body.email, 'email'),
    phone: contactId ? null : optionalText(body.phone, 'phone', 40),
    brand: requireText(body.brand, 'brand', 100),
    model: optionalText(body.model, 'model', 100),
    category: optionalText(body.category, 'category', 100),
    maxPriceCents: cents as number | null,
    notes: optionalText(body.notes, 'notes', 2000),
  };
  if (!contactId && !want.email && !want.phone) throw invalid('Add a phone number or an email');
  return want;
}

/** A new status, or the whole want from its form under `details`. */
export function parseWantChanges(body: Body): { status?: WantStatus; details?: WantInput } {
  const changes: { status?: WantStatus; details?: WantInput } = {};
  if (body.status !== undefined) {
    if (!WANT_STATUSES.includes(body.status as WantStatus)) throw invalid('status is not supported');
    changes.status = body.status as WantStatus;
  }
  if (body.details !== undefined) {
    if (!body.details || typeof body.details !== 'object' || Array.isArray(body.details)) throw invalid('details must be an object');
    changes.details = parseWant(body.details as Body);
  }
  if (Object.keys(changes).length === 0) throw invalid('Nothing to save');
  return changes;
}

export function parseReviewRequest(body: Body): ReviewRequestInput {
  const email = optionalEmail(body.email, 'email');
  if (!email) throw invalid('email is required');
  if (typeof body.asked !== 'boolean') throw invalid('asked must be true or false');
  return { email, personName: optionalText(body.personName, 'personName', 200), item: optionalText(body.item, 'item', 300), asked: body.asked };
}

export function parseVendor(body: Body): VendorInput {
  if (!VENDOR_KINDS.includes(body.kind as VendorKind)) throw invalid('kind is not supported');
  const website = optionalText(body.website, 'website', 300);
  if (website && !WEBSITE.test(website)) throw invalid('website is not a valid web address');
  const brands = body.brands ?? [];
  if (!Array.isArray(brands) || brands.length > 300) throw invalid('brands must be a list of up to 300 names');
  const names = new Map(brands.map((brand) => requireText(brand, 'brand', 100)).map((brand) => [brand.toLowerCase(), brand]));
  return {
    name: requireText(body.name, 'name', 200), kind: body.kind as VendorKind, website, accountNumber: optionalText(body.accountNumber, 'accountNumber', 100),
    terms: optionalText(body.terms, 'terms', 100), contactName: optionalText(body.contactName, 'contactName', 200), contactEmail: optionalEmail(body.contactEmail, 'contactEmail'),
    contactPhone: optionalText(body.contactPhone, 'contactPhone', 40), brands: [...names.values()], notes: optionalText(body.notes, 'notes', 2000),
  };
}
