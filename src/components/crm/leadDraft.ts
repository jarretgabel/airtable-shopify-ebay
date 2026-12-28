/** Signal Path CRM: a lead typed in by hand (#67), for people who phone, email or walk in. */
import type { CrmHandLeadInput } from '@/services/app-api/crm';
import { EMAIL_PATTERN, phoneError } from './contactProfile';
import type { CrmLead } from './leads';

export interface LeadDraft { name: string; phone: string; email: string; zip: string; title: string; source: string }

export const LEAD_TITLE_LIMIT = 140;

export const emptyLead = (): LeadDraft => ({ name: '', phone: '', email: '', zip: '', title: '', source: '' });

export const draftFromHandLead = (lead: CrmLead): LeadDraft => ({
  name: lead.sellerName ?? '', phone: lead.phone ?? '', email: lead.email ?? '', zip: lead.zip ?? '', title: lead.title ?? '', source: lead.source ?? '',
});

export const handLeadInput = (draft: LeadDraft): CrmHandLeadInput => ({
  title: draft.title.trim(), personName: draft.name.trim(), email: draft.email.trim() || null, phone: draft.phone.trim() || null, zipCode: draft.zip.trim() || null, source: draft.source,
});

/** The sources to pick from: everything but the quote form, which makes its own leads, and whatever this lead already has. */
export function handLeadSources(sources: string[], current: string): string[] {
  const list = sources.filter((source) => source !== 'Quote form');
  return current && !list.includes(current) ? [current, ...list] : list;
}

export type LeadErrors = Partial<Record<keyof LeadDraft, string>>;

export function validateLead(draft: LeadDraft): LeadErrors {
  const errors: LeadErrors = {};
  if (!draft.name.trim()) errors.name = 'Add their name.';
  const phone = phoneError(draft.phone);
  if (phone) errors.phone = phone;
  if (draft.email.trim() && !EMAIL_PATTERN.test(draft.email.trim())) errors.email = 'That email doesn’t look right.';
  if (!draft.phone.trim() && !draft.email.trim()) errors.phone = 'Add a phone number or an email, so we can reach them.';
  if (draft.zip.trim() && !/^\d{5}(-\d{4})?$/.test(draft.zip.trim())) errors.zip = 'Use a 5-digit ZIP code.';
  if (!draft.title.trim()) errors.title = 'Say what they have, e.g. "McIntosh MC275 and speakers".';
  else if (draft.title.trim().length > LEAD_TITLE_LIMIT) errors.title = `Keep it under ${LEAD_TITLE_LIMIT} characters.`;
  if (!draft.source) errors.source = 'Pick how they reached us.';
  return errors;
}
