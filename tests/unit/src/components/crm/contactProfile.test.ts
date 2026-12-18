import { describe, expect, it } from 'vitest';
import { EMPTY_PROFILE, draftFromContact, formatPhone, splitName, validateProfile } from '@/components/crm/contactProfile';
import type { DirectoryEntry } from '@/components/crm/contactDirectory';

const entry: DirectoryEntry = {
  key: 'c:1', contactId: '1', name: 'Ann Marie Smith', email: 'ann@example.com', location: null,
  types: ['seller', 'buyer'], soldCount: 2, boughtCount: 1, spent: 100, lastPurchase: null, openFollowUps: 0, buyer: null,
};

describe('contactProfile', () => {
  it('splits one stored name into first and last', () => {
    expect(splitName('Ann Marie Smith')).toEqual({ firstName: 'Ann Marie', lastName: 'Smith' });
    expect(splitName('Cher')).toEqual({ firstName: 'Cher', lastName: '' });
    expect(splitName('  ')).toEqual({ firstName: '', lastName: '' });
  });

  it('starts the form from what the app knows', () => {
    const draft = draftFromContact(entry, null);
    expect(draft).toMatchObject({ firstName: 'Ann Marie', lastName: 'Smith', email: 'ann@example.com', types: ['seller', 'buyer'] });
    expect(draftFromContact({ ...entry, types: ['contact'] }, null).types).toEqual([]);
  });

  it('checks the profile rules', () => {
    expect(Object.keys(validateProfile(EMPTY_PROFILE)).sort()).toEqual(['firstName', 'form', 'types']);
    const vendor = { ...EMPTY_PROFILE, company: 'Audio Advice', officePhone: '(212) 555-0142', types: ['vendor' as const] };
    expect(validateProfile(vendor)).toEqual({});
    expect(validateProfile({ ...vendor, email: 'not-an-email' }).email).toBeTruthy();
    expect(validateProfile({ ...vendor, mobilePhone: '555' }).mobilePhone).toBeTruthy();
  });

  it('formats US phone numbers and leaves others alone', () => {
    expect(formatPhone('2125550142')).toBe('(212) 555-0142');
    expect(formatPhone('+1 212.555.0142')).toBe('(212) 555-0142');
    expect(formatPhone('+44 20 7946 0958')).toBe('+44 20 7946 0958');
  });
});

describe('profile addresses', () => {
  it('round-trips contact and buyer-only addresses', async () => {
    const { parseProfileRef, profilePath } = await import('@/components/crm/contactProfile');
    expect(profilePath({ contactId: 'abc-123', buyer: null })).toBe('/crm/contacts/abc-123');
    const buyerPath = profilePath({ contactId: null, buyer: { key: 'jo smith/ny', name: null, email: null, phone: null, shipTo: null, itemCount: 1, totalSpent: 1, lastPurchase: null, items: [] } });
    expect(buyerPath).toBe('/crm/contacts/buyer-jo%20smith%2Fny');
    expect(parseProfileRef(buyerPath ?? '')).toEqual({ kind: 'buyer', key: 'jo smith/ny' });
    expect(parseProfileRef('/crm/contacts/abc-123/')).toEqual({ kind: 'contact', id: 'abc-123' });
    expect(parseProfileRef('/crm/contacts')).toBeNull();
    expect(parseProfileRef('/crm/follow-ups')).toBeNull();
  });
});
