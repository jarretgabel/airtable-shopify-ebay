import { CONTACT_TYPES, type ContactProfileInput, type ContactType } from '../../db/crmContacts.js';
import { badRequest, requireText, UUID } from './shared.js';

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const invalid = (message: string) => badRequest(message, 'CRM_INVALID_BODY');
const optionalText = (value: unknown, label: string, maxLength: number): string | null =>
  (value == null || value === '' ? null : requireText(value, label, maxLength));

function optionalPhone(value: unknown, label: string): string | null {
  const phone = optionalText(value, label, 40);
  const digits = phone?.replace(/\D/g, '').length ?? 10;
  if (digits < 10 || digits > 15) throw invalid(`${label} is not a full phone number`);
  return phone;
}

/** The same rules as the form: a name or company, an email or phone, and at least one type. */
export function parseContactProfile(body: Record<string, unknown>): ContactProfileInput {
  const email = optionalText(body.email, 'email', 254)?.toLowerCase() ?? null;
  if (email && !EMAIL.test(email)) throw invalid('email is not valid');
  const types = body.types;
  if (!Array.isArray(types) || types.length === 0 || !types.every((type) => CONTACT_TYPES.includes(type as ContactType))) throw invalid('Pick at least one type');
  const profile: ContactProfileInput = {
    firstName: optionalText(body.firstName, 'firstName', 100),
    lastName: optionalText(body.lastName, 'lastName', 100),
    company: optionalText(body.company, 'company', 200),
    email,
    mobilePhone: optionalPhone(body.mobilePhone, 'mobilePhone'),
    officePhone: optionalPhone(body.officePhone, 'officePhone'),
    types: CONTACT_TYPES.filter((type) => types.includes(type)),
  };
  if (!profile.firstName && !profile.lastName && !profile.company) throw invalid('Add a name or a company');
  if (!profile.email && !profile.mobilePhone && !profile.officePhone) throw invalid('Add an email or a phone number');
  return profile;
}

export function parseOnMailingList(body: Record<string, unknown>): boolean {
  if (typeof body.onList !== 'boolean') throw invalid('onList must be true or false');
  return body.onList;
}

export function parseInquiryId(body: Record<string, unknown>): string | null {
  if (body.inquiryId == null) return null;
  if (typeof body.inquiryId !== 'string' || !UUID.test(body.inquiryId)) throw invalid('inquiryId is not valid');
  return body.inquiryId;
}
