import { describe, expect, it } from 'vitest';
import type { DirectoryEntry } from '@/components/crm/contactDirectory';
import { customerTags, orderCount } from '@/components/crm/customerTags';
import { findDuplicates, normalizeEmail, normalizeName, normalizePhone, suggestedKeeper } from '@/components/crm/duplicates';
import { reviewCandidates, reviewDraft } from '@/components/crm/reviewRequests';
import { fillReply, openBlanks, STARTER_REPLIES, validateReply } from '@/components/crm/savedReplies';
import type { BuyerRow } from '@/services/app-api/crm';
import type { BuyerItem } from '@/services/app-api/dashboard';

const now = new Date('2026-12-16T12:00:00Z');
const item = (id: string, soldAt: string | null, extra: Partial<BuyerItem> = {}): BuyerItem => ({ recordId: id, sku: null, title: `Item ${id}`, price: 100, soldAt, soldVia: 'Shopify', order: null, ...extra });
const buyer = (key: string, items: BuyerItem[], extra: Partial<BuyerRow> = {}): BuyerRow => ({
  key, name: `Buyer ${key}`, email: `${key}@example.com`, phone: null, shipTo: null, itemCount: items.length,
  totalSpent: items.reduce((sum, i) => sum + (i.price ?? 0), 0), lastPurchase: items.map((i) => i.soldAt).filter(Boolean).sort().pop() ?? null, items, ...extra,
});
const entry = (key: string, extra: Partial<DirectoryEntry> = {}): DirectoryEntry => ({
  key, contactId: null, name: null, email: null, location: null, types: ['contact'], soldCount: 0, boughtCount: 0, spent: 0, lastPurchase: null, openFollowUps: 0, buyer: null, ...extra,
});
const fromBuyer = (row: BuyerRow, extra: Partial<DirectoryEntry> = {}) => entry(`b:${row.key}`, { name: row.name, email: row.email, types: ['buyer'], boughtCount: row.itemCount, spent: row.totalSpent, lastPurchase: row.lastPurchase, buyer: row, ...extra });

describe('customer tags', () => {
  it('counts separate orders by order number, then by day', () => {
    const row = buyer('a', [item('1', '2026-12-01T10:00:00Z', { order: '#1001' }), item('2', '2026-12-01T11:00:00Z', { order: '#1001' }), item('3', '2026-12-05T10:00:00Z')]);
    expect(orderCount({ buyer: row })).toBe(2);
  });

  it('tags VIP, repeat, new, lapsed and repeat seller', () => {
    const vip = fromBuyer(buyer('v', [item('1', '2026-11-01T00:00:00Z', { price: 6000 })]));
    expect(customerTags(vip, now)).toEqual(['vip']);
    const repeat = fromBuyer(buyer('r', [item('1', '2026-10-01T00:00:00Z'), item('2', '2026-12-01T00:00:00Z')]));
    expect(customerTags(repeat, now)).toEqual(['repeat']);
    const fresh = fromBuyer(buyer('n', [item('1', '2026-12-10T00:00:00Z')]));
    expect(customerTags(fresh, now)).toEqual(['new']);
    const lapsed = fromBuyer(buyer('l', [item('1', '2026-01-10T00:00:00Z')]));
    expect(customerTags(lapsed, now)).toEqual(['lapsed']);
    expect(customerTags(entry('s', { soldCount: 3 }), now)).toEqual(['repeat-seller']);
  });
});

describe('duplicates', () => {
  it('normalizes emails, phones and names', () => {
    expect(normalizeEmail('J.Smith+ebay@GMail.com')).toBe('jsmith@gmail.com');
    expect(normalizeEmail('j.smith+x@work.co')).toBe('j.smith@work.co');
    expect(normalizeEmail('nope')).toBeNull();
    expect(normalizePhone('+1 (212) 555-0100')).toBe('2125550100');
    expect(normalizePhone('555-0100')).toBeNull();
    expect(normalizeName('  Ann-Marie   Lee ')).toBe('ann marie lee');
    expect(normalizeName('Ann')).toBeNull();
  });

  it('groups likely and name-only matches and suggests the saved contact to keep', () => {
    const entries = [
      entry('c:1', { contactId: '1', name: 'Pat Lee', email: 'pat.lee@gmail.com', soldCount: 2 }),
      entry('b:1', { name: 'P Lee', email: 'patlee+shop@gmail.com', boughtCount: 1, buyer: buyer('x', [], { phone: '2125550100' }) }),
      entry('b:2', { name: 'Someone', email: 'other@x.co', buyer: buyer('y', [], { phone: '212-555-0100' }) }),
      entry('c:3', { contactId: '3', name: 'Sam Roe', email: 'sam@a.co' }),
      entry('b:4', { name: 'Sam Roe', email: 'sam@b.co' }),
      entry('c:5', { contactId: '5', name: 'Solo Person', email: 'solo@a.co' }),
    ];
    const groups = findDuplicates(entries);
    expect(groups).toHaveLength(2);
    expect(groups[0]).toMatchObject({ strength: 'likely', reasons: ['email', 'phone'] });
    expect(groups[0].entries.map((e) => e.key).sort()).toEqual(['b:1', 'b:2', 'c:1']);
    expect(suggestedKeeper(groups[0]).key).toBe('c:1');
    expect(groups[1]).toMatchObject({ strength: 'possible', reasons: ['name'] });
  });
});

describe('saved replies', () => {
  it('fills fields with safe fallbacks and lists the blanks RAV must fill', () => {
    expect(fillReply('Hi {first_name}, the {item}.\n\n\n{my_name}', { first_name: 'Ann', item: 'MC275', my_name: 'Ed' })).toBe('Hi Ann, the MC275.\n\nEd');
    expect(fillReply('Hi {first_name}, the {item}.', {})).toBe('Hi there, the item.');
    expect(openBlanks('A [one] and [two]')).toEqual(['one', 'two']);
    expect(STARTER_REPLIES.every((reply) => reply.title && reply.body)).toBe(true);
    expect(Object.keys(validateReply({ title: '', category: 'general', subject: '', body: '' })).sort()).toEqual(['body', 'title']);
  });
});

describe('review requests', () => {
  it('picks non-eBay buyers 3 to 30 days after their latest purchase, newest first', () => {
    const rows = [
      buyer('recent', [item('1', '2026-12-10T12:00:00Z')]),
      buyer('tooNew', [item('2', '2026-12-15T12:00:00Z')]),
      buyer('tooOld', [item('3', '2026-10-01T12:00:00Z')]),
      buyer('ebay', [item('4', '2026-12-05T12:00:00Z', { soldVia: 'eBay' })]),
      buyer('masked', [item('5', '2026-12-05T12:00:00Z')], { email: 'abc@members.ebay.com' }),
      buyer('older', [item('6', '2026-11-20T12:00:00Z')]),
    ];
    expect(reviewCandidates(rows, now).map((c) => [c.key, c.daysAgo])).toEqual([['recent', 6], ['older', 26]]);
    const draft = reviewDraft(reviewCandidates(rows, now)[0], 'Ed');
    expect(draft.subject).toBe('How is the Item 1 working out?');
    expect(draft.body).toContain('Hi Buyer,');
    expect(draft.body).toContain('[Google review link]');
  });
});
