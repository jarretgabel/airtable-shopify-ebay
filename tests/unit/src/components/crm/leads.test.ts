import { describe, expect, it } from 'vitest';
import { isCrmPath } from '@/app/sectionPaths';
import {
  buildLeads, countLeads, gearSummary, leadAge, leadPath, leadsInView, leadViewFrom, leadViewPath, parseLeadId, sameSeller, searchLeads,
} from '@/components/crm/leads';
import type { ListingRecord } from '@/types/records';

const NOW = new Date('2026-12-25T12:00:00Z');
const record = (id: string, createdTime: string, fields: Record<string, unknown>): ListingRecord => ({ id, createdTime, fields });

const pending = [
  record('r1', '2026-12-10T10:00:00Z', { 'Pick Up ID': 'sub-1', Make: 'Marantz', Model: '2270', 'Acquired From': 'Pat Lee', 'Seller Email': 'Pat@Example.com', 'Seller Phone': '(555) 010-2000', 'Workflow Source': 'JotForm', 'Customer Cosmetic Notes': '8/10: Very Good', 'Original Box': ['Yes'] }),
  record('r2', '2026-12-10T10:00:01Z', { 'Pick Up ID': 'sub-1', Make: 'Klipsch', Model: 'Heresy', 'Acquired From': 'Pat Lee' }),
  record('r3', '2026-12-24T10:00:00Z', { Make: 'McIntosh', Model: 'MC275', 'Seller Phone': '1-555-010-2000' }),
];
const trash = [record('r4', '2026-11-01T10:00:00Z', { 'Pick Up ID': 'sub-4', Make: 'Sony', 'Unqualified Reason': 'Not HiFi' })];
const leads = [...buildLeads(pending, true), ...buildLeads(trash, false)];

describe('leads', () => {
  it('makes one lead per submission, newest first', () => {
    expect(leads.map((lead) => lead.id)).toEqual(['r3', 'sub-1', 'sub-4']);
    const pat = leads[1];
    expect(pat).toMatchObject({ sellerName: 'Pat Lee', source: 'Quote form', submittedAt: '2026-12-10T10:00:00Z', open: true });
    expect(pat.gear[0]).toMatchObject({ title: 'Marantz 2270', originalBox: 'Yes', rating: { score: 8 } });
    expect(gearSummary(pat)).toBe('Marantz 2270 + 1 more');
  });

  it('counts SB form requests as quote form leads', () => {
    expect(buildLeads([record('r5', '2026-12-30T10:00:00Z', { 'Workflow Source': 'SB form' })], true)[0].source).toBe('Quote form');
  });

  it('sorts leads into views and counts them', () => {
    const due = [{ id: 'f1', contactId: 'c1', contactEmail: 'pat@example.com', dueAt: '2026-12-25T09:00:00Z', note: null }];
    expect(countLeads(leads, due, NOW)).toEqual({ open: 2, new: 1, reply: 0, due: 1, cold: 1, junk: 0, deal: 0, unqualified: 1 });
    expect(leadsInView(leads, 'due', due, NOW).map((lead) => lead.id)).toEqual(['sub-1']);
    expect(leadsInView(leads, 'unqualified', due, NOW)[0].gear[0].reason).toBe('Not HiFi');
  });

  it('searches every piece of gear and the seller', () => {
    expect(searchLeads(leads, 'pat heresy').map((lead) => lead.id)).toEqual(['sub-1']);
    expect(searchLeads(leads, '  ')).toHaveLength(3);
    expect(searchLeads(leads, 'nakamichi')).toEqual([]);
  });

  it('finds the same seller by phone, and never matches two blanks', () => {
    expect(sameSeller(leads[0], leads).map((lead) => lead.id)).toEqual(['sub-1']);
    const blanks = buildLeads([record('a', '2026-12-01T00:00:00Z', { Make: 'A' }), record('b', '2026-12-02T00:00:00Z', { Make: 'B' })], true);
    expect(sameSeller(blanks[0], blanks)).toEqual([]);
  });

  it('keeps paths and views in the address', () => {
    expect(parseLeadId(leadPath('sub 1/2'))).toBe('sub 1/2');
    expect(parseLeadId('/crm/leads')).toBeNull();
    expect(isCrmPath('/crm/leads')).toBe(true);
    expect(isCrmPath(leadPath('sub-1'))).toBe(true);
    expect(leadViewFrom('?view=due')).toBe('due');
    expect(leadViewFrom('?view=nope')).toBe('open');
    expect(leadViewPath('open')).toBe('/crm/leads');
  });

  it('says how long a lead has waited', () => {
    expect(leadAge('2026-12-25T08:00:00Z', NOW)).toBe('Today');
    expect(leadAge('2026-12-24T08:00:00Z', NOW)).toBe('1 day');
    expect(leadAge('2026-12-10T10:00:00Z', NOW)).toBe('15 days');
  });
});
