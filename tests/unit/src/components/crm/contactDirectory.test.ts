import { describe, expect, it } from 'vitest';
import { buildDirectory, buildTimeline, filterDirectory, initials, itemLabel } from '@/components/crm/contactDirectory';
import type { BuyerRow, CrmContactDetail, CrmContactRow } from '@/services/app-api/crm';

const contacts: CrmContactRow[] = [
  { id: 'c1', email: 'pat@example.com', name: 'Pat Lee', location: 'Brooklyn', itemCount: 3, openFollowUps: 1 },
  { id: 'c2', email: 'sam@example.com', name: null, location: null, itemCount: 0, openFollowUps: 0 },
];
const buyers: BuyerRow[] = [
  { key: 'pat@example.com', name: 'Pat Lee', email: 'PAT@example.com ', phone: null, shipTo: null, itemCount: 1, totalSpent: 1200, lastPurchase: '2026-11-02T00:00:00Z', items: [{ recordId: 'r1', sku: '100', title: 'Krell KSA-50', price: 1200, soldAt: '2026-11-02T00:00:00Z', soldVia: 'Shopify', order: '#1001' }] },
  { key: 'jo@example.com', name: 'Jo Park', email: 'jo@example.com', phone: '555', shipTo: 'Austin, TX', itemCount: 2, totalSpent: 800, lastPurchase: '2026-10-01T00:00:00Z', items: [] },
];

describe('contact directory', () => {
  it('merges buyers into contacts by email and keeps buyer-only people', () => {
    const directory = buildDirectory(contacts, buyers);
    expect(directory).toHaveLength(3);
    expect(directory[0]).toMatchObject({ contactId: 'c1', types: ['seller', 'buyer'], soldCount: 3, spent: 1200 });
    expect(directory[1]).toMatchObject({ contactId: 'c2', types: ['contact'] });
    expect(directory[2]).toMatchObject({ contactId: null, name: 'Jo Park', types: ['buyer'], location: 'Austin, TX' });
    expect(filterDirectory(directory, 'buyer').map((e) => e.key)).toEqual(['c:c1', 'b:jo@example.com']);
    expect(filterDirectory(directory, 'follow-ups').map((e) => e.key)).toEqual(['c:c1']);
  });

  it('builds a newest-first timeline from notes, follow-ups and purchases', () => {
    const detail: CrmContactDetail = {
      contact: { id: 'c1', email: 'pat@example.com', name: 'Pat Lee', phone: null, location: null, mailingListOptIn: false },
      items: [],
      interactions: [{ id: 'i1', kind: 'call', occurredAt: '2026-12-01T00:00:00Z', summary: 'Wants a quote', createdBy: 'Ed' }],
      followUps: [{ id: 'f1', dueAt: '2026-12-20T00:00:00Z', status: 'open', note: 'Send offer' }],
    };
    const timeline = buildTimeline(detail, buyers[0]);
    expect(timeline.map((e) => e.title)).toEqual(['Follow-up due', 'Call', 'Bought Krell KSA-50']);
    expect(timeline[1].detail).toBe('Wants a quote · by Ed');
  });

  it('makes initials from a name or an email', () => {
    expect(initials({ name: 'Pat Lee', email: null })).toBe('PL');
    expect(initials({ name: null, email: 'sam.jones@example.com' })).toBe('SJ');
  });

  it('does not repeat the make in item names', () => {
    expect(itemLabel('Harmon', 'Harmon Kardon Avr 8000')).toBe('Harmon Kardon Avr 8000');
    expect(itemLabel('Harmon Kardon', 'Harmon Kardon Avr 8000')).toBe('Harmon Kardon Avr 8000');
    expect(itemLabel('Carver', 'Carver Ct-28v')).toBe('Carver Ct-28v');
    expect(itemLabel('Krell', 'KSA-50')).toBe('Krell KSA-50');
  });
});
