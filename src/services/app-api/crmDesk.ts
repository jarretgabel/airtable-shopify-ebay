import { getJson, patchJson, postJson } from './http';
import { listOr404 } from './optionalList';

/** Signal Path CRM calls for lead statuses, email, status history and settings (#61 to #65). Email routes are not built yet. */

export type LeadStatus = 'new' | 'working' | 'follow-up-1' | 'follow-up-2' | 'unqualified' | 'converted';

/** Where someone has got to with a lead (#61), from GET /api/dashboard/crm/leads. No row means "new". */
export interface CrmLeadState {
  id?: string;
  /** The quote request's Pick Up ID, or its record id: the same key the Leads page groups by. Null for a lead added by hand. */
  submissionKey: string | null;
  status: LeadStatus;
  reason: string | null;
  owner: string | null;
  statusChangedAt: string;
  /** The deal made from it. */
  dealId?: string | null;
  /** The last call, email, text or visit logged on it. */
  lastContactAt?: string | null;
  /** Only for a lead added by hand (#67), which has no quote request to read these from. */
  title?: string | null;
  personName?: string | null;
  email?: string | null;
  phone?: string | null;
  zipCode?: string | null;
  source?: string | null;
  createdAt?: string;
}

export function listCrmLeadStates(): Promise<{ ready: boolean; rows: CrmLeadState[] }> {
  return listOr404<CrmLeadState>('/api/dashboard/crm/leads', 'leads');
}

/** What the team types for a lead added by hand. */
export interface CrmHandLeadInput { title: string; personName: string; email: string | null; phone: string | null; zipCode: string | null; source: string }

export async function addCrmLead(input: CrmHandLeadInput): Promise<CrmLeadState> {
  return (await postJson<{ lead: CrmLeadState }>('/api/dashboard/crm/leads', input)).lead;
}

/** `leadKey` is a lead id or a quote request key. `details` only works on a lead added by hand. */
export async function updateCrmLead(leadKey: string, changes: { status?: LeadStatus; reason?: string; details?: CrmHandLeadInput }): Promise<CrmLeadState> {
  return (await patchJson<{ lead: CrmLeadState }>(`/api/dashboard/crm/leads/${encodeURIComponent(leadKey)}`, changes)).lead;
}

export type MailboxStatus = 'connected' | 'needs-attention' | 'off';

/** One connected mailbox (#62), from GET /api/dashboard/crm/mailboxes (not built yet). */
export interface CrmMailbox {
  id: string;
  address: string;
  label: string | null;
  status: MailboxStatus;
  lastSyncedAt: string | null;
}

/** One email conversation in the list, from GET /api/dashboard/crm/email/threads (not built yet). */
export interface CrmEmailThread {
  id: string;
  mailboxId: string;
  subject: string | null;
  /** The start of the newest message. */
  snippet: string | null;
  personName: string | null;
  personEmail: string | null;
  contactId: string | null;
  leadId?: string | null;
  dealId: string | null;
  dealTitle: string | null;
  unread: boolean;
  lastMessageAt: string;
  /** Who wrote last: "in" is waiting on us. */
  lastDirection: 'in' | 'out';
  archivedAt: string | null;
}

export interface CrmEmailMessage {
  id: string;
  direction: 'in' | 'out';
  fromName: string | null;
  fromAddress: string | null;
  to: string[];
  cc: string[];
  body: string | null;
  sentAt: string;
  attachments: Array<{ id: string; filename: string; sizeBytes: number | null }>;
}

export function listCrmMailboxes(): Promise<{ ready: boolean; rows: CrmMailbox[] }> {
  return listOr404<CrmMailbox>('/api/dashboard/crm/mailboxes', 'mailboxes');
}

export function listCrmEmailThreads(): Promise<{ ready: boolean; rows: CrmEmailThread[] }> {
  return listOr404<CrmEmailThread>('/api/dashboard/crm/email/threads', 'threads');
}

export async function listCrmEmailMessages(threadId: string): Promise<CrmEmailMessage[]> {
  return (await getJson<{ messages: CrmEmailMessage[] }>(`/api/dashboard/crm/email/threads/${encodeURIComponent(threadId)}`)).messages;
}

/** One status change on a lead or deal (#64), from GET /api/dashboard/crm/status-events. */
export interface CrmStatusEvent {
  entity: 'lead' | 'deal';
  entityId: string;
  fromStatus: string | null;
  toStatus: string;
  changedAt: string;
}

export function listCrmStatusEvents(): Promise<{ ready: boolean; rows: CrmStatusEvent[] }> {
  return listOr404<CrmStatusEvent>('/api/dashboard/crm/status-events', 'events');
}

export type CrmOptionKind = 'lead-reason' | 'deal-lost-reason' | 'deal-unqualified-reason' | 'source' | 'deal-stage';

/** One entry in a list the team can change (#65), from GET /api/dashboard/crm/options. */
export interface CrmOption {
  id: string;
  kind: CrmOptionKind;
  value: string;
  position: number;
  /** deal-stage only. */
  followUpDays: number | null;
}

export function listCrmOptions(): Promise<{ ready: boolean; rows: CrmOption[] }> {
  return listOr404<CrmOption>('/api/dashboard/crm/options', 'options');
}

/** Replaces one whole list, in this order, and returns every list. */
export async function saveCrmOptions(kind: CrmOptionKind, entries: Array<{ value: string; followUpDays?: number }>): Promise<CrmOption[]> {
  return (await patchJson<{ options: CrmOption[] }>(`/api/dashboard/crm/options/${kind}`, { entries })).options;
}
