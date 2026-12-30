import type { CrmContactDetail, CrmContactInput } from '@/services/app-api/crm';
import { formatDay, type DirectoryEntry } from './contactDirectory';

/**
 * Signal Path CRM: the full contact profile Keith asked for (2026-12-15):
 * first name, last name, company, email, mobile phone, office phone, and type (seller, buyer, vendor).
 * Until staff save a profile, the form starts from the intake form and sales history.
 */
export const PROFILE_TYPES = ['seller', 'buyer', 'vendor'] as const;
export type ProfileType = (typeof PROFILE_TYPES)[number];

export const PROFILE_TYPE_LABELS: Record<ProfileType, string> = { seller: 'Seller', buyer: 'Buyer', vendor: 'Vendor' };

export interface ContactProfileDraft {
  firstName: string;
  lastName: string;
  company: string;
  email: string;
  mobilePhone: string;
  officePhone: string;
  types: ProfileType[];
}

export type ProfileErrors = Partial<Record<keyof ContactProfileDraft | 'form', string>>;

export const EMPTY_PROFILE: ContactProfileDraft = { firstName: '', lastName: '', company: '', email: '', mobilePhone: '', officePhone: '', types: [] };

/** "Ann Marie Smith" -> first "Ann Marie", last "Smith". One word stays a first name. */
export function splitName(name: string | null | undefined): { firstName: string; lastName: string } {
  const parts = (name ?? '').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return { firstName: '', lastName: '' };
  if (parts.length === 1) return { firstName: parts[0], lastName: '' };
  return { firstName: parts.slice(0, -1).join(' '), lastName: parts[parts.length - 1] };
}

/** Starts the form from the saved profile, or from what the app knows: one name, one phone, types worked out from history. */
export function draftFromContact(entry: DirectoryEntry, detail: CrmContactDetail | null): ContactProfileDraft {
  const types = PROFILE_TYPES.filter((type) => (entry.types as string[]).includes(type));
  const saved = detail?.contact.profile;
  if (saved) {
    return {
      firstName: saved.firstName ?? '', lastName: saved.lastName ?? '', company: saved.company ?? '', email: detail.contact.email ?? '',
      mobilePhone: formatPhone(saved.mobilePhone ?? ''), officePhone: formatPhone(saved.officePhone ?? ''), types,
    };
  }
  const { firstName, lastName } = splitName(detail?.contact.name ?? entry.name ?? entry.buyer?.name);
  return {
    firstName,
    lastName,
    company: '',
    email: detail?.contact.email ?? entry.email ?? '',
    mobilePhone: formatPhone(detail?.contact.phone ?? entry.buyer?.phone ?? ''),
    officePhone: '',
    types,
  };
}

const orNull = (value: string): string | null => value.trim() || null;

export function contactInput(draft: ContactProfileDraft): CrmContactInput {
  return {
    firstName: orNull(draft.firstName), lastName: orNull(draft.lastName), company: orNull(draft.company), email: orNull(draft.email),
    mobilePhone: orNull(formatPhone(draft.mobilePhone)), officePhone: orNull(formatPhone(draft.officePhone)), types: draft.types,
  };
}

/** Why this person's email can't be changed: sold items and purchases are matched to them by it. */
export function emailLock(entry: Pick<DirectoryEntry, 'email' | 'soldCount' | 'boughtCount'>): string | undefined {
  if (!entry.email) return undefined;
  if (entry.soldCount > 0) return 'Can’t be changed here: the items they sold us are matched by this email.';
  if (entry.boughtCount > 0) return 'Can’t be changed here: their purchases are matched by this email.';
  return undefined;
}

export const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function digits(value: string): string {
  return value.replace(/\D/g, '');
}

export function phoneError(value: string): string | undefined {
  if (!value.trim()) return undefined;
  const count = digits(value).length;
  return count >= 10 && count <= 15 ? undefined : 'Enter a full phone number, area code first.';
}

/** Rules: a name or a company; an email or a phone; at least one type. */
export function validateProfile(draft: ContactProfileDraft): ProfileErrors {
  const errors: ProfileErrors = {};
  const hasName = Boolean(draft.firstName.trim() || draft.lastName.trim());
  if (!hasName && !draft.company.trim()) errors.firstName = 'Add a name, or a company for a vendor.';
  if (draft.email.trim() && !EMAIL_PATTERN.test(draft.email.trim())) errors.email = 'That email doesn’t look right.';
  const mobile = phoneError(draft.mobilePhone);
  if (mobile) errors.mobilePhone = mobile;
  const office = phoneError(draft.officePhone);
  if (office) errors.officePhone = office;
  if (!draft.email.trim() && !draft.mobilePhone.trim() && !draft.officePhone.trim()) errors.form = 'Add an email or a phone number so the team can reach them.';
  if (draft.types.length === 0) errors.types = 'Pick at least one type.';
  return errors;
}

/** US numbers read as (212) 555-0142; anything else is left as typed. */
export function formatPhone(value: string): string {
  const d = digits(value);
  const local = d.length === 11 && d.startsWith('1') ? d.slice(1) : d;
  if (local.length !== 10) return value.trim();
  return `(${local.slice(0, 3)}) ${local.slice(3, 6)}-${local.slice(6)}`;
}

export function mailingListLabel(contact: Pick<CrmContactDetail['contact'], 'mailingListOptIn' | 'mailingListLeftAt'>): string {
  if (contact.mailingListOptIn) return 'On';
  return contact.mailingListLeftAt ? `Off since ${formatDay(contact.mailingListLeftAt)}` : 'No';
}

export const CRM_CONTACTS_PATH = '/crm/contacts';
const BUYER_PREFIX = 'buyer-';

export type ProfileRef = { kind: 'contact'; id: string } | { kind: 'buyer'; key: string };

/** A contact's page is /crm/contacts/<id>; someone who has only bought from us is /crm/contacts/buyer-<key>. */
export function profilePath(entry: { contactId: string | null; buyer: DirectoryEntry['buyer'] | { key: string } }): string | null {
  if (entry.contactId) return `${CRM_CONTACTS_PATH}/${encodeURIComponent(entry.contactId)}`;
  if (entry.buyer) return `${CRM_CONTACTS_PATH}/${BUYER_PREFIX}${encodeURIComponent(entry.buyer.key)}`;
  return null;
}

export function parseProfileRef(pathname: string): ProfileRef | null {
  const match = pathname.replace(/\/+$/, '').match(/^\/crm\/contacts\/([^/]+)$/);
  if (!match) return null;
  let segment: string;
  try { segment = decodeURIComponent(match[1]); } catch { return null; }
  if (segment.startsWith(BUYER_PREFIX)) {
    const key = segment.slice(BUYER_PREFIX.length);
    return key ? { kind: 'buyer', key } : null;
  }
  return segment ? { kind: 'contact', id: segment } : null;
}
