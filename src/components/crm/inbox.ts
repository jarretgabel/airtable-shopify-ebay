/**
 * Signal Path CRM: the Inbox. Open questions from eBay, Shopify, email, phone and the website in one list;
 * each one can become a contact and a deal. The team logs questions by hand; no channel feeds them yet.
 */
import type { CrmInquiry, CrmInquiryInput, InquiryChannel, InquiryStatus } from '@/services/app-api/crm';
import { EMPTY_PROFILE, formatPhone, splitName, type ContactProfileDraft } from './contactProfile';

export type { CrmInquiry, InquiryChannel, InquiryStatus };

export const CRM_INBOX_PATH = '/crm/inbox';

export const INQUIRY_CHANNELS: InquiryChannel[] = ['ebay', 'shopify', 'email', 'phone', 'web', 'other'];

export const CHANNEL_LABELS: Record<InquiryChannel, string> = {
  ebay: 'eBay', shopify: 'Shopify', email: 'Email', phone: 'Phone', web: 'Website', other: 'Other',
};

export const STATUS_LABELS: Record<InquiryStatus, string> = { open: 'Open', answered: 'Answered', closed: 'Closed' };

export type InboxFilter = InquiryStatus | 'all';

/** Open first-in-first-out (oldest waiting on top); answered and closed newest first. */
export function filterInquiries(inquiries: CrmInquiry[], status: InboxFilter, channel: InquiryChannel | 'all', search: string): CrmInquiry[] {
  const term = search.trim().toLowerCase();
  return inquiries
    .filter((inquiry) => status === 'all' || inquiry.status === status)
    .filter((inquiry) => channel === 'all' || inquiry.channel === channel)
    .filter((inquiry) => !term || [inquiry.subject, inquiry.message, inquiry.contactName, inquiry.fromName, inquiry.fromEmail, inquiry.fromPhone, inquiry.itemLabel]
      .some((value) => value?.toLowerCase().includes(term)))
    .sort((a, b) => (status === 'open' ? a.receivedAt.localeCompare(b.receivedAt) : b.receivedAt.localeCompare(a.receivedAt)));
}

export function countByStatus(inquiries: CrmInquiry[]): Record<InboxFilter, number> {
  const counts: Record<InboxFilter, number> = { all: inquiries.length, open: 0, answered: 0, closed: 0 };
  for (const inquiry of inquiries) counts[inquiry.status] += 1;
  return counts;
}

/** Who sent it: the linked contact, else whatever the sender left. */
export function senderLabel(inquiry: Pick<CrmInquiry, 'contactName' | 'fromName' | 'fromEmail' | 'fromPhone'>): string {
  return inquiry.contactName ?? inquiry.fromName ?? inquiry.fromEmail ?? (inquiry.fromPhone ? formatPhone(inquiry.fromPhone) : null) ?? 'Unknown sender';
}

/** "12m", "3h", "2d" since it came in. */
export function waitingLabel(receivedAt: string, now: Date): string {
  const at = new Date(receivedAt);
  if (Number.isNaN(at.getTime())) return '';
  const minutes = Math.max(0, Math.floor((now.getTime() - at.getTime()) / 60_000));
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h`;
  return `${Math.floor(hours / 24)}d`;
}

/** An open question waiting more than a day is late. */
export function isLate(inquiry: Pick<CrmInquiry, 'status' | 'receivedAt'>, now: Date): boolean {
  return inquiry.status === 'open' && now.getTime() - new Date(inquiry.receivedAt).getTime() > 86_400_000;
}

/** "Make contact": start the profile form from what the sender left. eBay and Shopify askers are buyers. */
export function profileFromInquiry(inquiry: CrmInquiry): ContactProfileDraft {
  const { firstName, lastName } = splitName(inquiry.fromName);
  return {
    ...EMPTY_PROFILE,
    firstName,
    lastName,
    email: inquiry.fromEmail ?? '',
    mobilePhone: inquiry.fromPhone ? formatPhone(inquiry.fromPhone) : '',
    types: inquiry.channel === 'ebay' || inquiry.channel === 'shopify' || inquiry.channel === 'web' ? ['buyer'] : [],
  };
}

/** A question taken by phone or in person, typed in by hand. */
export interface InquiryDraft {
  channel: InquiryChannel;
  fromName: string;
  fromEmail: string;
  fromPhone: string;
  subject: string;
  message: string;
}

export const EMPTY_INQUIRY: InquiryDraft = { channel: 'phone', fromName: '', fromEmail: '', fromPhone: '', subject: '', message: '' };

export function inquiryInput(draft: InquiryDraft): CrmInquiryInput {
  const optional = (value: string) => value.trim() || null;
  return {
    channel: draft.channel, fromName: optional(draft.fromName), fromEmail: optional(draft.fromEmail), fromPhone: optional(draft.fromPhone),
    subject: optional(draft.subject), message: draft.message.trim(),
  };
}

export type InquiryErrors = Partial<Record<'from' | 'fromEmail' | 'fromPhone' | 'message', string>>;

export function validateInquiry(draft: InquiryDraft): InquiryErrors {
  const errors: InquiryErrors = {};
  if (!draft.fromName.trim() && !draft.fromEmail.trim() && !draft.fromPhone.trim()) errors.from = 'Add a name, email or phone so someone can reply.';
  const email = draft.fromEmail.trim();
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) errors.fromEmail = 'That doesn\'t look like an email address.';
  const digits = draft.fromPhone.replace(/\D/g, '');
  if (draft.fromPhone.trim() && (digits.length < 10 || digits.length > 15)) errors.fromPhone = 'Use a full phone number.';
  if (!draft.message.trim()) errors.message = 'Write down what they asked.';
  else if (draft.message.length > 2000) errors.message = 'Keep it under 2,000 characters.';
  return errors;
}
