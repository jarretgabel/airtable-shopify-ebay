/**
 * Signal Path CRM: vendors (the companies Resolution AV buys from or works with).
 */
import type { CrmVendor, CrmVendorInput, VendorKind } from '@/services/app-api/crm';
import { formatPhone } from './contactProfile';

export type { CrmVendor, VendorKind };

export const CRM_VENDORS_PATH = '/crm/vendors';

export const VENDOR_KINDS: VendorKind[] = ['distributor', 'brand', 'service'];

export const VENDOR_KIND_LABELS: Record<VendorKind, string> = {
  distributor: 'Distributor',
  brand: 'Brand (direct)',
  service: 'Service',
};

export const VENDOR_KIND_HINTS: Record<VendorKind, string> = {
  distributor: 'Sells several brands to us',
  brand: 'The maker sells to us direct',
  service: 'Repair, shipping, installs',
};


export type VendorFilter = 'all' | VendorKind;

export function filterVendors(vendors: CrmVendor[], filter: VendorFilter, search: string): CrmVendor[] {
  const term = search.trim().toLowerCase();
  return vendors
    .filter((vendor) => filter === 'all' || vendor.kind === filter)
    .filter((vendor) => !term || [vendor.name, vendor.contactName, vendor.contactEmail, vendor.accountNumber, ...vendor.brands]
      .some((value) => value?.toLowerCase().includes(term)))
    .sort((a, b) => a.name.localeCompare(b.name, 'en', { sensitivity: 'base' }));
}

export function countByKind(vendors: CrmVendor[]): Record<VendorFilter, number> {
  const counts: Record<VendorFilter, number> = { all: vendors.length, distributor: 0, brand: 0, service: 0 };
  for (const vendor of vendors) counts[vendor.kind] += 1;
  return counts;
}

/** "McIntosh, Rotel +3" for the list. */
export function brandSummary(brands: string[], shown = 2): string {
  if (brands.length === 0) return '';
  const head = brands.slice(0, shown).join(', ');
  return brands.length > shown ? `${head} +${brands.length - shown}` : head;
}

export interface VendorDraft {
  name: string;
  kind: VendorKind | null;
  website: string;
  accountNumber: string;
  terms: string;
  contactName: string;
  contactEmail: string;
  contactPhone: string;
  brands: string[];
  notes: string;
}

export const EMPTY_VENDOR: VendorDraft = {
  name: '', kind: null, website: '', accountNumber: '', terms: '', contactName: '', contactEmail: '', contactPhone: '', brands: [], notes: '',
};

export function draftFromVendor(vendor: CrmVendor): VendorDraft {
  return {
    name: vendor.name,
    kind: vendor.kind,
    website: vendor.website ?? '',
    accountNumber: vendor.accountNumber ?? '',
    terms: vendor.terms ?? '',
    contactName: vendor.contactName ?? '',
    contactEmail: vendor.contactEmail ?? '',
    contactPhone: vendor.contactPhone ? formatPhone(vendor.contactPhone) : '',
    brands: [...vendor.brands],
    notes: vendor.notes ?? '',
  };
}

/** What the form saves. Call it only when `validateVendor` finds nothing, so there is a kind. */
export function vendorInput(draft: VendorDraft & { kind: VendorKind }): CrmVendorInput {
  const text = (value: string) => value.trim() || null;
  return {
    name: draft.name.trim(), kind: draft.kind, website: text(draft.website), accountNumber: text(draft.accountNumber), terms: text(draft.terms),
    contactName: text(draft.contactName), contactEmail: text(draft.contactEmail), contactPhone: text(draft.contactPhone), brands: draft.brands, notes: text(draft.notes),
  };
}

export type VendorErrors = Partial<Record<'name' | 'kind' | 'website' | 'contactEmail' | 'contactPhone', string>>;

export function validateVendor(draft: VendorDraft): VendorErrors {
  const errors: VendorErrors = {};
  if (!draft.name.trim()) errors.name = 'Add the company name.';
  if (!draft.kind) errors.kind = 'Pick what kind of vendor this is.';
  const website = draft.website.trim();
  if (website && !/^(https?:\/\/)?[^\s.]+\.[^\s]{2,}$/i.test(website)) errors.website = 'That doesn\'t look like a web address.';
  const email = draft.contactEmail.trim();
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) errors.contactEmail = 'That doesn\'t look like an email address.';
  const digits = draft.contactPhone.replace(/\D/g, '');
  if (draft.contactPhone.trim() && (digits.length < 10 || digits.length > 15)) errors.contactPhone = 'Use a full phone number.';
  return errors;
}

/** Brand suggestions for the picker: names that start with the text first, then names that contain it. */
export function suggestBrands(all: string[], text: string, chosen: string[], limit = 6): string[] {
  const term = text.trim().toLowerCase();
  if (!term) return [];
  const taken = new Set(chosen.map((brand) => brand.toLowerCase()));
  const open = all.filter((brand) => !taken.has(brand.toLowerCase()));
  const starts = open.filter((brand) => brand.toLowerCase().startsWith(term));
  const contains = open.filter((brand) => !brand.toLowerCase().startsWith(term) && brand.toLowerCase().includes(term));
  return [...starts, ...contains].slice(0, limit);
}

export function websiteHref(website: string): string {
  return /^https?:\/\//i.test(website) ? website : `https://${website}`;
}
