import { describe, expect, it } from 'vitest';
import { dealsInView } from '@/components/crm/deals';
import { buildHandLeads, countLeads, gearSummary, leadsInView, leadWaitDate, sameSeller, searchLeads, type CrmLead } from '@/components/crm/leads';
import type { CrmDeal } from '@/components/crm/pipeline';
import { buildThreadLookup, isCold, waitingNote, waitingSince } from '@/components/crm/waiting';
import type { CrmEmailThread, CrmLeadState } from '@/services/app-api/crm';

const NOW = new Date('2026-12-26T12:00:00Z');
const daysAgo = (days: number) => new Date(NOW.getTime() - days * 86_400_000).toISOString();
const thread = (id: string, days: number, extra: Partial<CrmEmailThread> = {}): CrmEmailThread => ({
  id, mailboxId: 'm1', subject: id, snippet: null, personName: null, personEmail: null, contactId: null, dealId: null, dealTitle: null,
  unread: false, lastMessageAt: daysAgo(days), lastDirection: 'in', archivedAt: null, ...extra,
});
const lead = (id: string, days: number, extra: Partial<CrmLead> = {}): CrmLead => ({
  id, open: true, sellerName: id, email: `${id}@example.com`, phone: null, location: null, zip: null, source: null, heard: null, note: null, submittedAt: daysAgo(days), gear: [], ...extra,
});
const deal = (id: string, days: number, extra: Partial<CrmDeal> = {}): CrmDeal => ({
  id, track: 'buy', stage: 'quote-sent', title: id, contactId: null, contactName: null, contactEmail: `${id}@example.com`, valueCents: null, owner: null, nextStep: null,
  expectedOn: null, inquiryId: null, source: null, closeReason: null, itemRecordIds: [], notes: null, stageChangedAt: daysAgo(days), createdAt: daysAgo(90), ...extra,
});
const row = (id: string, extra: Partial<CrmLeadState> = {}): CrmLeadState => ({ id, submissionKey: null, status: 'new', reason: null, owner: null, statusChangedAt: daysAgo(3), ...extra });
const ids = (items: Array<{ id: string }>) => items.map((item) => item.id);

describe('whose emails they are', () => {
  const lookup = buildThreadLookup([
    thread('by-email', 5, { personEmail: 'Pat@Example.com' }), thread('by-lead', 1, { leadId: 'l1' }), thread('by-contact', 3, { contactId: 'c1', personEmail: 'pat@example.com' }),
    thread('by-deal', 2, { dealId: 'd1' }), thread('no-address', 1), thread('other', 1, { personEmail: 'sam@example.com' }),
  ]);

  it('matches by link or by address, once each, newest first', () => {
    expect(ids(lookup({ leadId: 'l1', contactId: 'c1', email: ' pat@example.com ' }))).toEqual(['by-lead', 'by-contact', 'by-email']);
    expect(ids(lookup({ dealId: 'd1' }))).toEqual(['by-deal']);
  });

  it('never matches two blanks', () => {
    expect(lookup({ contactId: null, email: '' })).toEqual([]);
    expect(lookup({ leadId: 'none', email: null })).toEqual([]);
  });
});

describe('needs a reply', () => {
  it('goes by the newest conversation, and archived means dealt with', () => {
    expect(waitingSince([])).toBeNull();
    expect(waitingSince([thread('a', 1), thread('b', 5)])).toBe(daysAgo(1));
    expect(waitingSince([thread('a', 1, { lastDirection: 'out' }), thread('b', 5)])).toBeNull();
    expect(waitingSince([thread('a', 1, { archivedAt: daysAgo(0) })])).toBeNull();
  });

  it('lists leads and deals waiting on us, the longest wait first', () => {
    const threadsFor = buildThreadLookup([thread('t1', 1, { personEmail: 'a@example.com' }), thread('t2', 4, { personEmail: 'b@example.com' }), thread('t3', 2, { personEmail: 'c@example.com', lastDirection: 'out' })]);
    const signals = { states: null, threadsFor };
    expect(ids(leadsInView([lead('a', 9), lead('b', 9), lead('c', 9), lead('d', 9)], 'reply', [], NOW, signals))).toEqual(['b', 'a']);
    expect(leadWaitDate(lead('b', 9), 'reply', signals)).toBe(daysAgo(4));
    expect(ids(dealsInView([deal('a', 1), deal('b', 1), deal('c', 1), deal('b2', 1, { contactEmail: 'b@example.com', stage: 'won' })], 'buy', 'reply', NOW, {}, threadsFor))).toEqual(['b', 'a']);
  });
});

describe('going cold', () => {
  it('starts on day 14', () => {
    expect(isCold(daysAgo(13.9), NOW)).toBe(false);
    expect(isCold(daysAgo(14), NOW)).toBe(true);
    expect(isCold('', NOW)).toBe(false);
  });

  it('counts from the last email, status change or logged contact, the most recent first', () => {
    const states = new Map<string, CrmLeadState>([
      ['moved', row('x', { submissionKey: 'moved', status: 'working', statusChangedAt: daysAgo(2) })],
      ['called', row('y', { submissionKey: 'called', status: 'working', statusChangedAt: daysAgo(40), lastContactAt: daysAgo(3) })],
      ['deal', row('z', { submissionKey: 'deal', status: 'converted', statusChangedAt: daysAgo(40) })],
    ]);
    const signals = { states, threadsFor: buildThreadLookup([thread('t1', 1, { personEmail: 'emailed@example.com', lastDirection: 'out' }), thread('t2', 20, { personEmail: 'quiet@example.com' })]) };
    const leads = [lead('new', 3), lead('old', 90), lead('quiet', 60), lead('moved', 60), lead('called', 60), lead('emailed', 60), lead('deal', 60, { dealId: 'd1' }), lead('rejected', 60, { open: false })];
    expect(ids(leadsInView(leads, 'cold', [], NOW, signals))).toEqual(['quiet', 'old']);
    expect(countLeads(leads, [], NOW, signals)).toMatchObject({ open: 6, reply: 1, cold: 2, deal: 1 });
  });

  it('leaves out closed deals and pickups whose day has not come', () => {
    const deals = [
      deal('a', 20), deal('b', 15), deal('c', 3), deal('d', 30, { stage: 'lost' }), deal('e', 30, { stage: 'scheduled', expectedOn: '2027-01-15' }),
      deal('f', 40, { stage: 'scheduled', expectedOn: '2026-12-01' }), deal('g', 30, { lastContactAt: daysAgo(1) }),
    ];
    expect(ids(dealsInView(deals, 'buy', 'cold', NOW, {}))).toEqual(['b', 'a', 'f']);
  });

  it('says what a list leaves out', () => {
    expect(waitingNote('open', 'off')).toBeNull();
    expect(waitingNote('reply', 'ready')).toBeNull();
    expect(waitingNote('reply', 'off')).toMatch(/No mailbox/);
    expect(waitingNote('reply', 'failed')).toMatch(/could not load/);
    expect(waitingNote('cold', 'off')).toMatch(/14 days.*mailbox/);
    expect(waitingNote('cold', 'ready')).not.toMatch(/mailbox/);
  });
});

describe('leads added by hand', () => {
  const [hand] = buildHandLeads([row('h1', { title: 'Two McIntosh amps', personName: 'Pat Lee', phone: '(555) 010-2000', createdAt: daysAgo(1), source: 'Phone' }), row('q1', { submissionKey: 'sub-1' })]);

  it('makes a lead only from rows with no quote request', () => {
    expect(buildHandLeads([row('q1', { submissionKey: 'sub-1' })])).toEqual([]);
    expect(hand).toMatchObject({ id: 'h1', byHand: true, open: true, sellerName: 'Pat Lee', submittedAt: daysAgo(1), gear: [] });
    expect(buildHandLeads([row('h2', { status: 'unqualified' })])[0].open).toBe(false);
  });

  it('shows and searches what they have, and finds the same person', () => {
    expect(gearSummary(hand)).toBe('Two McIntosh amps');
    expect(gearSummary({ ...hand, title: null })).toBe('No gear listed');
    expect(ids(searchLeads([hand], 'mcintosh pat'))).toEqual(['h1']);
    expect(ids(sameSeller({ id: '', email: '', phone: '1-555-010-2000' }, [hand]))).toEqual(['h1']);
    expect(sameSeller({ id: '', email: '', phone: '' }, [hand])).toEqual([]);
  });
});
