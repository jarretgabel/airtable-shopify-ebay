import type { CrmEmailThread, CrmInquiry, CrmPickup, CrmTradeIn, InquiryChannel, InquiryStatus, TradeInStage } from './crm';
import { patchJson, postJson } from './http';

/** Saves for pickups (#88), trade-ins (#89), questions logged in the Inbox (#82) and email conversations (#62). Each answers the saved row. */

/** A contact, or a name when they aren't one yet. */
interface Person { contactId: string | null; personName: string | null }

export interface CrmPickupInput extends Person {
  phone: string | null; address: string; day: string | null; window: string | null; items: string; crew: string | null; notes: string | null;
}

export async function addCrmPickup(input: CrmPickupInput): Promise<CrmPickup> {
  return (await postJson<{ pickup: CrmPickup }>('/api/dashboard/crm/pickups', input)).pickup;
}

/** Status "open" puts a finished pickup back on the schedule. */
export async function updateCrmPickup(id: string, changes: { details?: CrmPickupInput; status?: 'open' | 'done' | 'cancelled' }): Promise<CrmPickup> {
  return (await patchJson<{ pickup: CrmPickup }>(`/api/dashboard/crm/pickups/${encodeURIComponent(id)}`, changes)).pickup;
}

export interface CrmTradeInInput extends Person {
  tradingIn: string; toward: string | null; offerCents: number | null; stage: TradeInStage; owner: string | null; notes: string | null;
}

export async function addCrmTradeIn(input: CrmTradeInInput): Promise<CrmTradeIn> {
  return (await postJson<{ tradeIn: CrmTradeIn }>('/api/dashboard/crm/trade-ins', input)).tradeIn;
}

export async function updateCrmTradeIn(id: string, input: CrmTradeInInput): Promise<CrmTradeIn> {
  return (await patchJson<{ tradeIn: CrmTradeIn }>(`/api/dashboard/crm/trade-ins/${encodeURIComponent(id)}`, input)).tradeIn;
}

export interface CrmInquiryInput {
  channel: InquiryChannel; fromName: string | null; fromEmail: string | null; fromPhone: string | null; subject: string | null; message: string;
}

export async function addCrmInquiry(input: CrmInquiryInput): Promise<CrmInquiry> {
  return (await postJson<{ inquiry: CrmInquiry }>('/api/dashboard/crm/inquiries', input)).inquiry;
}

export async function updateCrmInquiry(id: string, changes: { status?: InquiryStatus; owner?: string | null }): Promise<CrmInquiry> {
  return (await patchJson<{ inquiry: CrmInquiry }>(`/api/dashboard/crm/inquiries/${encodeURIComponent(id)}`, changes)).inquiry;
}

/** The team's own marks on a conversation. They never change the mailbox itself. A null dealId takes the link off. */
export async function updateCrmEmailThread(id: string, changes: { archived?: boolean; unread?: boolean; dealId?: string | null }): Promise<CrmEmailThread> {
  return (await patchJson<{ thread: CrmEmailThread }>(`/api/dashboard/crm/email/threads/${encodeURIComponent(id)}`, changes)).thread;
}
