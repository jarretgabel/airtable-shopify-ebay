import {
  INQUIRY_CHANNELS, INQUIRY_STATUSES, TRADE_IN_STAGES, type InquiryChannel, type InquiryChanges, type InquiryInput, type InquiryStatus, type PickupChanges, type PickupInput,
  type TradeInInput, type TradeInStage,
} from '../../db/crmDesk.js';
import { LISTING_SOURCES, type ListingSource } from '../../providers/publicListing.js';
import { optionalEmail } from './leadInput.js';
import { badRequest, requireText } from './shared.js';

type Body = Record<string, unknown>;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_CENTS = 2_000_000_000;

const invalid = (message: string) => badRequest(message, 'CRM_INVALID_BODY');
const optionalText = (value: unknown, label: string, maxLength: number): string | null =>
  (value == null || value === '' ? null : requireText(value, label, maxLength));

function parsePerson(body: Body): { contactId: string | null; personName: string | null } {
  if (body.contactId == null) return { contactId: null, personName: requireText(body.personName, 'personName', 200) };
  if (typeof body.contactId !== 'string' || !UUID.test(body.contactId)) throw invalid('contactId is not valid');
  return { contactId: body.contactId, personName: null };
}

function optionalDay(value: unknown): string | null {
  const day = optionalText(value, 'day', 10);
  if (!day) return null;
  const at = /^\d{4}-\d{2}-\d{2}$/.test(day) ? new Date(`${day}T00:00:00Z`) : null;
  // A day like Feb 30 rolls over to March, so it has to come back the same.
  if (!at || Number.isNaN(at.getTime()) || at.toISOString().slice(0, 10) !== day) throw invalid('day is not a valid date');
  return day;
}

export function parsePickup(body: Body): PickupInput {
  return {
    ...parsePerson(body),
    phone: optionalText(body.phone, 'phone', 40),
    address: requireText(body.address, 'address', 500),
    day: optionalDay(body.day),
    window: optionalText(body.window, 'window', 100),
    items: requireText(body.items, 'items', 500),
    crew: optionalText(body.crew, 'crew', 200),
    notes: optionalText(body.notes, 'notes', 2000),
  };
}

export function parsePickupChanges(body: Body): PickupChanges {
  const changes: PickupChanges = {};
  if (body.details !== undefined) {
    if (!body.details || typeof body.details !== 'object' || Array.isArray(body.details)) throw invalid('details must be an object');
    changes.details = parsePickup(body.details as Body);
  }
  if (body.status !== undefined) {
    if (body.status !== 'open' && body.status !== 'done' && body.status !== 'cancelled') throw invalid('status is not supported');
    changes.status = body.status;
  }
  if (Object.keys(changes).length === 0) throw invalid('Nothing to save');
  return changes;
}

export function parseTradeIn(body: Body): TradeInInput {
  const stage = body.stage as TradeInStage;
  if (!TRADE_IN_STAGES.includes(stage)) throw invalid('stage is not supported');
  const offer = body.offerCents ?? null;
  if (offer !== null && (typeof offer !== 'number' || !Number.isInteger(offer) || offer < 0 || offer > MAX_CENTS)) throw invalid('offerCents is not a valid amount');
  if (offer === null && (stage === 'offered' || stage === 'accepted')) throw invalid('This stage needs an offer');
  return {
    ...parsePerson(body),
    tradingIn: requireText(body.tradingIn, 'tradingIn', 300),
    toward: optionalText(body.toward, 'toward', 300),
    offerCents: offer,
    stage,
    owner: optionalText(body.owner, 'owner', 200),
    notes: optionalText(body.notes, 'notes', 2000),
  };
}

export function parseInquiry(body: Body): InquiryInput {
  if (!INQUIRY_CHANNELS.includes(body.channel as InquiryChannel)) throw invalid('channel is not supported');
  const fromEmail = optionalText(body.fromEmail, 'fromEmail', 254)?.toLowerCase() ?? null;
  if (fromEmail && !EMAIL.test(fromEmail)) throw invalid('fromEmail is not a valid email');
  const inquiry = {
    channel: body.channel as InquiryChannel,
    fromName: optionalText(body.fromName, 'fromName', 200),
    fromEmail,
    fromPhone: optionalText(body.fromPhone, 'fromPhone', 40),
    subject: optionalText(body.subject, 'subject', 300),
    message: requireText(body.message, 'message'),
  };
  if (!inquiry.fromName && !inquiry.fromEmail && !inquiry.fromPhone) throw invalid('Add a name, email or phone');
  return inquiry;
}

export function parseInquiryChanges(body: Body): InquiryChanges {
  const changes: InquiryChanges = {};
  if (body.status !== undefined) {
    if (!INQUIRY_STATUSES.includes(body.status as InquiryStatus)) throw invalid('status is not supported');
    changes.status = body.status as InquiryStatus;
  }
  if (body.owner !== undefined) changes.owner = optionalEmail(body.owner, 'owner');
  if (Object.keys(changes).length === 0) throw invalid('Nothing to save');
  return changes;
}

/** Which listing to answer from. Ids are digits in both places, so one can go into a request as it is. */
export function parseListingRef(body: Body): { source: ListingSource; id: string } {
  if (!LISTING_SOURCES.includes(body.source as ListingSource)) throw invalid('source is not supported');
  if (typeof body.listingId !== 'string' || !/^\d{1,15}$/.test(body.listingId)) throw invalid('listingId is not valid');
  return { source: body.source as ListingSource, id: body.listingId };
}
