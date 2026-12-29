import { insertRow, updateRow, type RowValues } from './crmRows.js';
import type { Queryable } from './sellersSummary.js';

export const VENDOR_KINDS = ['distributor', 'brand', 'service'] as const;
export type VendorKind = (typeof VENDOR_KINDS)[number];

export interface VendorInput {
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
}
export interface CrmVendor extends VendorInput { id: string; updatedAt: string }

const text = (value: unknown): string | null => (value == null ? null : String(value));

export async function listVendors(db: Queryable, id: string | null = null): Promise<CrmVendor[]> {
  const result = await db.query(`SELECT * FROM crm_vendors WHERE $1::uuid IS NULL OR id = $1 ORDER BY lower(name)`, [id]);
  return result.rows.map((row) => ({
    id: String(row.id), name: String(row.name), kind: row.kind as VendorKind, website: text(row.website), accountNumber: text(row.account_number), terms: text(row.terms),
    contactName: text(row.contact_name), contactEmail: text(row.contact_email), contactPhone: text(row.contact_phone), brands: row.brands as string[], notes: text(row.notes),
    updatedAt: new Date(row.updated_at as string).toISOString(),
  }));
}

const toRow = (input: VendorInput): RowValues => ({
  name: input.name, kind: input.kind, website: input.website, account_number: input.accountNumber, terms: input.terms,
  contact_name: input.contactName, contact_email: input.contactEmail, contact_phone: input.contactPhone, brands: input.brands, notes: input.notes,
});

/** Another vendor already has this name, ignoring case. */
export async function vendorNameTaken(db: Queryable, name: string, exceptId: string | null): Promise<boolean> {
  await db.query(`SELECT pg_advisory_xact_lock(hashtext('crm-vendor-names'))`);
  return (await db.query(`SELECT 1 FROM crm_vendors WHERE lower(name) = lower($1) AND ($2::uuid IS NULL OR id <> $2)`, [name, exceptId])).rows.length > 0;
}

export function addVendor(db: Queryable, input: VendorInput, by: string): Promise<string> {
  return insertRow(db, 'vendor', toRow(input), by);
}

export function updateVendor(db: Queryable, id: string, input: VendorInput, by: string): Promise<boolean> {
  return updateRow(db, 'vendor', id, toRow(input), by);
}
