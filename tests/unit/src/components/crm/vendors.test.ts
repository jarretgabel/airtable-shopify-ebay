import { describe, expect, it } from 'vitest';
import { brandSummary, countByKind, draftFromVendor, EMPTY_VENDOR, filterVendors, suggestBrands, validateVendor, websiteHref, type CrmVendor } from '@/components/crm/vendors';

const vendor = (id: string, name: string, kind: CrmVendor['kind'], brands: string[] = [], extra: Partial<CrmVendor> = {}): CrmVendor => ({
  id, name, kind, brands, website: null, accountNumber: null, terms: null, contactName: null, contactEmail: null, contactPhone: null, notes: null, updatedAt: null, ...extra,
});

const list = [
  vendor('1', 'zeta Supply', 'distributor', ['Rotel', 'McIntosh']),
  vendor('2', 'Alpha Repair', 'service', [], { contactName: 'Pat' }),
  vendor('3', 'Mid Brand Co', 'brand', ['Zu Audio'], { accountNumber: 'RAV-9' }),
];

describe('vendors', () => {
  it('filters by kind and searches name, rep, account and brands, A to Z', () => {
    expect(filterVendors(list, 'all', '').map((v) => v.id)).toEqual(['2', '3', '1']);
    expect(filterVendors(list, 'service', '').map((v) => v.id)).toEqual(['2']);
    expect(filterVendors(list, 'all', 'rotel').map((v) => v.id)).toEqual(['1']);
    expect(filterVendors(list, 'all', 'pat').map((v) => v.id)).toEqual(['2']);
    expect(filterVendors(list, 'all', 'rav-9').map((v) => v.id)).toEqual(['3']);
    expect(countByKind(list)).toEqual({ all: 3, distributor: 1, brand: 1, service: 1 });
  });

  it('summarises brands and suggests matches, starts-with first, skipping ones already added', () => {
    expect(brandSummary(['A', 'B', 'C', 'D'], 2)).toBe('A, B +2');
    expect(brandSummary([], 2)).toBe('');
    const all = ['JR TransRotor', 'Proton', 'Rotel', 'Rogers'];
    expect(suggestBrands(all, 'ro', [])).toEqual(['Rotel', 'Rogers', 'JR TransRotor', 'Proton']);
    expect(suggestBrands(all, 'ro', ['rotel'])).toEqual(['Rogers', 'JR TransRotor', 'Proton']);
    expect(suggestBrands(all, '  ', [])).toEqual([]);
  });

  it('needs a name and a kind; checks website, email and phone only when filled in', () => {
    expect(Object.keys(validateVendor(EMPTY_VENDOR)).sort()).toEqual(['kind', 'name']);
    const ok = { ...EMPTY_VENDOR, name: 'Sample', kind: 'brand' as const };
    expect(validateVendor(ok)).toEqual({});
    expect(Object.keys(validateVendor({ ...ok, website: 'not a site', contactEmail: 'nope', contactPhone: '555' })).sort()).toEqual(['contactEmail', 'contactPhone', 'website']);
    expect(validateVendor({ ...ok, website: 'https://example.com/dealers', contactEmail: 'a@b.co', contactPhone: '(212) 555-0101' })).toEqual({});
  });

  it('fills the edit form from a vendor and builds website links', () => {
    const draft = draftFromVendor(vendor('4', 'Sample', 'distributor', ['Rotel'], { contactPhone: '2125550101', terms: 'Net 30' }));
    expect(draft).toMatchObject({ name: 'Sample', kind: 'distributor', brands: ['Rotel'], contactPhone: '(212) 555-0101', terms: 'Net 30', website: '' });
    expect(websiteHref('example.com')).toBe('https://example.com');
    expect(websiteHref('http://example.com')).toBe('http://example.com');
  });
});
