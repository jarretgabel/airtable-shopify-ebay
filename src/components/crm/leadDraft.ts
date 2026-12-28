/** Signal Path CRM: a lead typed in by hand (#67), for people who phone, email or walk in. There is no table yet, so nothing saves. */
import { EMAIL_PATTERN, phoneError } from './contactProfile';
import { DEAL_SOURCES } from './pipeline';

export interface LeadDraft { name: string; phone: string; email: string; zip: string; title: string; source: string }

/** Everything but the quote form, which makes its own leads. */
export const HAND_LEAD_SOURCES = DEAL_SOURCES.filter((source) => source !== 'Quote form');
export const LEAD_TITLE_LIMIT = 140;

export const emptyLead = (): LeadDraft => ({ name: '', phone: '', email: '', zip: '', title: '', source: '' });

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
