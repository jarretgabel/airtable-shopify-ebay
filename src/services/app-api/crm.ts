import { getConfiguredRecords } from './records';
import { AppApiHttpError } from './errors';
import { getJson } from './http';
import { listOr404 } from './optionalList';
import type { CrmContactRow } from './dashboard';

export * from './crmContactSaves';
export * from './crmDeals';
export * from './crmDesk';
export * from './crmDrafts';
export * from './crmPages';
export * from './crmDeskSaves';
export * from './crmMerges';
export * from './crmRecords';
export * from './crmTriage';
export * from './crmValues';

/** Signal Path CRM calls. Step 1 is read-only: it only uses the GET routes Jarret built under /api/dashboard/crm. */
export async function listCrmContacts(search = '', limit = 200): Promise<CrmContactRow[]> {
  return (await getJson<{ contacts: CrmContactRow[] }>('/api/dashboard/crm/contacts', { search: search || undefined, limit })).contacts;
}

export { closeCrmFollowUp, getBuyers, getCrmContact, getCrmDueFollowUps, getSellersSummary } from './dashboard';
export type { BuyerRow, CrmContactDetail, CrmContactProfile, CrmContactRow, CrmContactType, CrmDueFollowUp } from './dashboard';

export type VendorKind = 'distributor' | 'brand' | 'service';

/** One vendor row as the page expects it from GET /api/dashboard/crm/vendors. */
export interface CrmVendor {
  id: string;
  name: string;
  kind: VendorKind;
  website: string | null;
  accountNumber: string | null;
  terms: string | null;
  contactName: string | null;
  contactEmail: string | null;
  contactPhone: string | null;
  brands: string[];
  notes: string | null;
  updatedAt: string | null;
}

/** Vendors. `ready` is false until the route is deployed; until then it answers 404. */
export async function listCrmVendors(): Promise<{ ready: boolean; vendors: CrmVendor[] }> {
  try {
    return { ready: true, vendors: (await getJson<{ vendors: CrmVendor[] }>('/api/dashboard/crm/vendors')).vendors };
  } catch (error) {
    if (error instanceof AppApiHttpError && error.statusCode === 404) return { ready: false, vendors: [] };
    throw error;
  }
}

/** The 646-name brand list from the Shopify vendors table, for the brand picker. */
export async function listBrandNames(): Promise<string[]> {
  const records = await getConfiguredRecords('shopify-vendors', { fields: ['Name'], maxRecords: 1000 });
  const names = records.map((record) => String(record.fields?.Name ?? '').trim()).filter(Boolean);
  return [...new Set(names)].sort((a, b) => a.localeCompare(b, 'en', { sensitivity: 'base' }));
}

/** Pipeline tracks: buying gear in (StereoBuyers) and selling to customers (retail). */
export type DealTrack = 'buy' | 'sell';
/** Buying uses Ed's Zendesk Sell stages (#60); selling is still a starting point. Both end in won or lost. */
export type DealStage =
  | 'potential' | 'quote-sent' | 'follow-up-1' | 'follow-up-2' | 'follow-up-3' | 'follow-up-4' | 'follow-up-5'
  | 'accepted' | 'scheduled' | 'picked-up' | 'unqualified'
  | 'new' | 'contacted' | 'quoted' | 'won' | 'lost';

/** One deal, from GET /api/dashboard/crm/deals. */
export interface CrmDeal {
  id: string;
  track: DealTrack;
  stage: DealStage;
  title: string;
  contactId: string | null;
  contactName: string | null;
  contactEmail: string | null;
  contactPhone?: string | null;
  valueCents: number | null;
  owner: string | null;
  nextStep: string | null;
  expectedOn: string | null;
  /** The lead it was made from. */
  leadId?: string | null;
  inquiryId: string | null;
  /** Where the deal came from, e.g. "Quote form". */
  source: string | null;
  /** Why it was lost or unqualified; Zendesk asks every time a deal closes that way. */
  closeReason: string | null;
  /** The quote request items the deal is about, so its page can show their gear details and photos. */
  itemRecordIds: string[];
  notes: string | null;
  stageChangedAt: string | null;
  /** The last call, email, text or visit logged on it. */
  lastContactAt?: string | null;
  createdAt: string;
}

/** Every deal. Before the backend has the route it answers 404, which the page shows as "not set up yet". */
export async function listCrmDeals(): Promise<{ ready: boolean; deals: CrmDeal[] }> {
  try {
    return { ready: true, deals: (await getJson<{ deals: CrmDeal[] }>('/api/dashboard/crm/deals')).deals };
  } catch (error) {
    if (error instanceof AppApiHttpError && error.statusCode === 404) return { ready: false, deals: [] };
    throw error;
  }
}

export type InquiryChannel = 'ebay' | 'shopify' | 'email' | 'phone' | 'web' | 'other';
export type InquiryStatus = 'open' | 'answered' | 'closed';

/**
 * One question in the Inbox, from GET /api/dashboard/crm/inquiries. The team logs them by hand; no channel feeds them yet.
 * `dealId` is the newest deal made from the question, if any.
 */
export interface CrmInquiry {
  id: string;
  channel: InquiryChannel;
  status: InquiryStatus;
  subject: string | null;
  message: string | null;
  contactId: string | null;
  contactName: string | null;
  fromName: string | null;
  fromEmail: string | null;
  fromPhone: string | null;
  itemLabel: string | null;
  dealId: string | null;
  /** The teammate answering it, by email. */
  owner?: string | null;
  receivedAt: string;
  resolvedAt: string | null;
}

/** Questions. A 404 means the backend is older than this page, which the Inbox shows as "not set up yet". */
export async function listCrmInquiries(): Promise<{ ready: boolean; inquiries: CrmInquiry[] }> {
  try {
    return { ready: true, inquiries: (await getJson<{ inquiries: CrmInquiry[] }>('/api/dashboard/crm/inquiries')).inquiries };
  } catch (error) {
    if (error instanceof AppApiHttpError && error.statusCode === 404) return { ready: false, inquiries: [] };
    throw error;
  }
}

export type WantStatus = 'open' | 'told' | 'closed';

/** One customer want ("tell me when a McIntosh MC275 comes in"), from GET /api/dashboard/crm/wants. */
export interface CrmWant {
  id: string;
  contactId: string | null;
  contactName: string | null;
  contactEmail: string | null;
  contactPhone: string | null;
  brand: string;
  model: string | null;
  category: string | null;
  maxPriceCents: number | null;
  notes: string | null;
  status: WantStatus;
  createdAt: string;
  updatedAt: string | null;
}

export function listCrmWants(): Promise<{ ready: boolean; rows: CrmWant[] }> {
  return listOr404<CrmWant>('/api/dashboard/crm/wants', 'wants');
}

export type PickupStatus = 'requested' | 'scheduled' | 'done' | 'cancelled';

/** One gear pickup at a seller's place, from GET /api/dashboard/crm/pickups. */
export interface CrmPickup {
  id: string;
  contactId: string | null;
  contactName: string | null;
  /** The number saved on the pickup, else the contact's. */
  contactPhone: string | null;
  /** Only the number saved on the pickup itself. */
  phone?: string | null;
  address: string;
  /** YYYY-MM-DD, null until a day is agreed. */
  day: string | null;
  window: string | null;
  items: string;
  crew: string | null;
  status: PickupStatus;
  notes: string | null;
  createdAt: string;
}

export function listCrmPickups(): Promise<{ ready: boolean; rows: CrmPickup[] }> {
  return listOr404<CrmPickup>('/api/dashboard/crm/pickups', 'pickups');
}

export type TradeInStage = 'requested' | 'evaluating' | 'offered' | 'accepted' | 'declined';

/** One trade-in: gear a customer brings in toward something RAV sells, from GET /api/dashboard/crm/trade-ins. */
export interface CrmTradeIn {
  id: string;
  contactId: string | null;
  contactName: string | null;
  contactEmail: string | null;
  tradingIn: string;
  toward: string | null;
  offerCents: number | null;
  stage: TradeInStage;
  owner: string | null;
  notes: string | null;
  createdAt: string;
  stageChangedAt: string | null;
}

export function listCrmTradeIns(): Promise<{ ready: boolean; rows: CrmTradeIn[] }> {
  return listOr404<CrmTradeIn>('/api/dashboard/crm/trade-ins', 'tradeIns');
}
