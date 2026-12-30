import { findAudiogonRating, type AudiogonRating } from '@contracts/audiogonRating';
import { extractInventoryScalarValue } from '@/services/inventoryDirectory';
import { groupUsedGearWorkflowRecords } from '@/services/usedGearQueue';
import type { CrmDueFollowUp, CrmLeadState, CrmLeadTriage } from '@/services/app-api/crm';
import type { ListingRecord } from '@/types/records';
import { formatDay, itemLabel } from './contactDirectory';
import type { LeadStates } from './leadStatus';
import { isCold, lastLeadContact, waitingSince, type ThreadLookup } from './waiting';
import { QUOTE_FORM_SOURCES } from '@contracts/workflowSource';

/**
 * Signal Path CRM: leads (#59). A lead is one seller's quote request, with every piece of gear they sent in it.
 * It reads the same Pending Review and Trash items as Quote Requests; accepting or rejecting still happens there.
 * The views use only what is stored. Zendesk's own lead statuses (Working, Follow Up 1 and 2) are in leadStatus.ts.
 */
export const CRM_LEADS_PATH = '/crm/leads';

/** Columns a lead shows that the intake lists leave out. */
export const LEAD_FIELDS = [
  'Seller Email', 'Seller Phone', 'Seller Zip Code', 'Seller Location', 'How Did You Hear', 'Customer Cosmetic Notes',
  'Customer Functional Notes', 'Customer Inclusion Notes', 'Original Box', 'Original Owner', 'Smoke Exposure',
] as const;

export type LeadView = 'open' | 'new' | 'reply' | 'due' | 'cold' | 'junk' | 'deal' | 'unqualified';
export type LeadCounts = Record<LeadView, number>;

export const LEAD_VIEWS: Array<{ value: LeadView; label: string }> = [
  { value: 'open', label: 'All open' },
  { value: 'new', label: 'New this week' },
  { value: 'reply', label: 'Needs a reply' },
  { value: 'due', label: 'Follow-up due' },
  { value: 'cold', label: 'Going cold' },
  { value: 'junk', label: 'Likely junk' },
  { value: 'deal', label: 'Made a deal' },
  { value: 'unqualified', label: 'Unqualified' },
];

export interface LeadGear {
  recordId: string;
  title: string;
  /** The seller's own condition pick, on Audiogon's 1 to 10 scale. */
  rating: AudiogonRating | null;
  condition: string | null;
  issues: string | null;
  originalBox: string | null;
  originalOwner: string | null;
  smoke: string | null;
  reason: string | null;
}

export interface CrmLead {
  id: string;
  open: boolean;
  /** Why it is unqualified, when that was saved in the CRM. */
  reason?: string | null;
  /** Rejected on the intake form, so its status only changes there. */
  rejected?: boolean;
  sellerName: string | null;
  email: string | null;
  phone: string | null;
  location: string | null;
  zip: string | null;
  source: string | null;
  heard: string | null;
  note: string | null;
  submittedAt: string;
  gear: LeadGear[];
  /** Typed in by the team (#67): there is no quote request behind it, so `title` says what they have. */
  byHand?: boolean;
  /** The deal made from it. The deal is what waits from then on. */
  dealId?: string | null;
  title?: string | null;
}

const text = (record: ListingRecord, field: string): string | null => extractInventoryScalarValue(record.fields[field]).trim() || null;

export function toGear(record: ListingRecord): LeadGear {
  const condition = text(record, 'Customer Cosmetic Notes');
  return {
    recordId: record.id,
    title: itemLabel(text(record, 'Make'), text(record, 'Model')) || 'Unnamed item',
    rating: (condition && findAudiogonRating(condition)) || null,
    condition,
    issues: text(record, 'Customer Functional Notes'),
    originalBox: text(record, 'Original Box'),
    originalOwner: text(record, 'Original Owner'),
    smoke: text(record, 'Smoke Exposure'),
    reason: text(record, 'Unqualified Reason'),
  };
}

/** One lead per submission, newest first. */
export function buildLeads(records: ListingRecord[], open: boolean): CrmLead[] {
  return groupUsedGearWorkflowRecords(records).map((group): CrmLead => {
    const first = (field: string) => group.records.map((record) => text(record, field)).find(Boolean) ?? null;
    const source = first('Workflow Source');
    return {
      id: group.id,
      open,
      rejected: !open,
      sellerName: first('Acquired From'),
      email: first('Seller Email'),
      phone: first('Seller Phone'),
      location: first('Seller Location'),
      zip: first('Seller Zip Code'),
      source: source && QUOTE_FORM_SOURCES.includes(source) ? 'Quote form' : source,
      heard: first('How Did You Hear'),
      note: first('Customer Inclusion Notes'),
      submittedAt: group.records.map((record) => record.createdTime).sort()[0],
      gear: group.records.map(toGear),
    };
  }).sort((a, b) => b.submittedAt.localeCompare(a.submittedAt));
}

/** Leads the team typed in: the saved rows with no quote request behind them. */
export function buildHandLeads(rows: CrmLeadState[]): CrmLead[] {
  return rows.flatMap((row): CrmLead[] => (row.submissionKey || !row.id ? [] : [{
    id: row.id, open: row.status !== 'unqualified', byHand: true, title: row.title ?? null, sellerName: row.personName ?? null, email: row.email ?? null,
    phone: row.phone ?? null, location: null, zip: row.zipCode ?? null, source: row.source ?? null, heard: null, note: null,
    submittedAt: row.createdAt ?? row.statusChangedAt, gear: [], reason: row.reason, dealId: row.dealId,
  }]));
}

/** Every lead with its saved status applied. One marked unqualified leaves the open list, and comes back if that changes. */
export function combineLeads(requests: CrmLead[], rows: CrmLeadState[]): CrmLead[] {
  const unqualified = new Map(rows.map((row) => [row.submissionKey, row.status === 'unqualified' ? row : null]));
  const deals = new Map(rows.map((row) => [row.submissionKey, row.dealId ?? null]));
  const all = [...requests.map((request) => {
    const lead = deals.get(request.id) ? { ...request, dealId: deals.get(request.id) } : request;
    return lead.open && unqualified.get(lead.id) ? { ...lead, open: false, reason: unqualified.get(lead.id)?.reason } : lead;
  }), ...buildHandLeads(rows)];
  return all.sort((a, b) => Number(b.open) - Number(a.open) || b.submittedAt.localeCompare(a.submittedAt));
}

export const leadPath = (id: string): string => `${CRM_LEADS_PATH}/${encodeURIComponent(id)}`;

export function parseLeadId(path: string): string | null {
  const match = path.match(/^\/crm\/leads\/([^/]+)$/);
  if (!match) return null;
  try { return decodeURIComponent(match[1]); } catch { return null; }
}

export const leadViewPath = (view: LeadView): string => (view === 'open' ? CRM_LEADS_PATH : `${CRM_LEADS_PATH}?view=${view}`);

export function leadViewFrom(search: string): LeadView {
  const value = new URLSearchParams(search).get('view');
  return LEAD_VIEWS.find((view) => view.value === value)?.value ?? 'open';
}

const key = (value: string | null | undefined): string => (value ?? '').trim().toLowerCase();
const digits = (value: string | null | undefined): string => (value ?? '').replace(/\D/g, '').slice(-10);
const WEEK_MS = 7 * 86_400_000;

/** What the waiting lists go by, besides the leads themselves. */
export interface LeadSignals {
  states: LeadStates | null;
  threadsFor: ThreadLookup;
  /** The AI check (#101) by lead id. */
  triage?: ReadonlyMap<string, CrmLeadTriage> | null;
}
const NO_SIGNALS: LeadSignals = { states: null, threadsFor: () => [] };

/** The date a row counts from: when the message they are waiting on came in, our last contact, or when the lead arrived. */
export function leadWaitDate(lead: CrmLead, view: LeadView, { states, threadsFor }: LeadSignals): string {
  const threads = () => threadsFor({ leadId: lead.id, email: lead.email });
  if (view === 'reply') return waitingSince(threads()) ?? '';
  return view === 'cold' ? lastLeadContact(lead, states, threads()) : lead.submittedAt;
}

export function leadsInView(leads: CrmLead[], view: LeadView, due: CrmDueFollowUp[], now: Date, signals: LeadSignals = NO_SIGNALS): CrmLead[] {
  if (view === 'unqualified') return leads.filter((lead) => !lead.open);
  if (view === 'deal') return leads.filter((lead) => lead.open && lead.dealId);
  const open = leads.filter((lead) => lead.open && !lead.dealId);
  if (view === 'new') return open.filter((lead) => now.getTime() - Date.parse(lead.submittedAt) < WEEK_MS);
  if (view === 'due') {
    const emails = new Set(due.map((row) => key(row.contactEmail)));
    return open.filter((lead) => lead.email && emails.has(key(lead.email)));
  }
  // Only a suggestion, so these leads stay in every other view. Once someone picks a lead up, it no longer belongs here.
  if (view === 'junk') return open.filter((lead) => signals.triage?.get(lead.id)?.likelyJunk && (signals.states?.get(lead.id)?.status ?? 'new') === 'new');
  if (view === 'reply' || view === 'cold') {
    return open.map((lead) => ({ lead, at: leadWaitDate(lead, view, signals) }))
      .filter(({ at }) => (view === 'reply' ? at : isCold(at, now)))
      .sort((a, b) => (view === 'reply' ? Date.parse(a.at) - Date.parse(b.at) : Date.parse(b.at) - Date.parse(a.at)))
      .map(({ lead }) => lead);
  }
  return open;
}

export function countLeads(leads: CrmLead[], due: CrmDueFollowUp[], now: Date, signals?: LeadSignals): LeadCounts {
  const count = (view: LeadView) => leadsInView(leads, view, due, now, signals).length;
  return { open: count('open'), new: count('new'), reply: count('reply'), due: count('due'), cold: count('cold'), junk: count('junk'), deal: count('deal'), unqualified: count('unqualified') };
}

export function searchLeads(leads: CrmLead[], search: string): CrmLead[] {
  const words = search.trim().toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return leads;
  return leads.filter((lead) => {
    const haystack = [lead.sellerName, lead.email, lead.phone, lead.location, lead.zip, lead.title, ...lead.gear.map((item) => item.title)].join(' ').toLowerCase();
    return words.every((word) => haystack.includes(word));
  });
}

/** Other open requests from the same person, by email or by the last 10 digits of the phone. */
export function sameSeller(lead: Pick<CrmLead, 'id' | 'email' | 'phone'>, leads: CrmLead[]): CrmLead[] {
  const email = key(lead.email);
  const phone = digits(lead.phone);
  return leads.filter((other) => other.open && other.id !== lead.id
    && ((email && key(other.email) === email) || (phone.length === 10 && digits(other.phone) === phone)));
}

export const unqualifiedReason = (lead: CrmLead): string | null => lead.reason ?? lead.gear.map((item) => item.reason).find(Boolean) ?? null;

export const leadName = (lead: CrmLead): string => lead.sellerName ?? lead.email ?? 'No name given';

export function gearSummary(lead: CrmLead): string {
  const [first, ...rest] = lead.gear;
  if (!first) return lead.title?.trim() || 'No gear listed';
  return rest.length ? `${first.title} + ${rest.length} more` : first.title;
}

/** "Today", "3 days", or the date once it is over a month old. */
export function leadAge(submittedAt: string, now: Date): string {
  const at = Date.parse(submittedAt);
  if (Number.isNaN(at)) return '';
  const days = Math.floor((now.getTime() - at) / 86_400_000);
  if (days < 1) return 'Today';
  if (days > 30) return formatDay(submittedAt);
  return days === 1 ? '1 day' : `${days} days`;
}
