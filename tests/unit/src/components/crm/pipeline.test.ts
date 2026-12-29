import { describe, expect, it } from 'vitest';
import {
  CLOSE_REASONS, dealChanges, daysInStage, draftFromDeal, draftFromInquiry, draftFromLead, emptyDeal, movesFrom, newDealInput, parseDollars, stageAgeLabel, validateDeal, type CrmDeal,
} from '@/components/crm/pipeline';
import { buildLeads } from '@/components/crm/leads';
import type { CrmInquiry } from '@/services/app-api/crm';

const deal = (id: string, track: CrmDeal['track'], stage: CrmDeal['stage'], extra: Partial<CrmDeal> = {}): CrmDeal => ({
  id, track, stage, title: `Deal ${id}`, contactId: null, contactName: null, contactEmail: null, valueCents: null, owner: null,
  nextStep: null, expectedOn: null, inquiryId: null, source: null, closeReason: null, itemRecordIds: [], notes: null, stageChangedAt: null, createdAt: '2026-12-01T00:00:00Z', ...extra,
});

describe('pipeline', () => {
  it('offers the usual next step, and accepting at any follow-up', () => {
    expect(movesFrom(deal('1', 'buy', 'potential'))).toEqual(['quote-sent']);
    expect(movesFrom(deal('1', 'buy', 'quote-sent'))).toEqual(['follow-up-1', 'accepted']);
    expect(movesFrom(deal('1', 'buy', 'follow-up-5'))).toEqual(['accepted']);
    expect(movesFrom(deal('1', 'buy', 'picked-up'))).toEqual(['won']);
    expect(movesFrom(deal('1', 'sell', 'quoted'))).toEqual(['won']);
    expect(movesFrom(deal('1', 'buy', 'lost'))).toEqual([]);
  });

  it('asks why when a deal is lost or unqualified, not when it is won', () => {
    const ready = { ...emptyDeal('buy'), title: 'MC275', contactLabel: 'Pat' };
    expect(validateDeal({ ...ready, stage: 'lost' })).toEqual({ closeReason: 'Say why it closed.' });
    expect(validateDeal({ ...ready, stage: 'unqualified', closeReason: CLOSE_REASONS.unqualified![0] })).toEqual({});
    expect(validateDeal({ ...ready, stage: 'won' })).toEqual({});
  });

  it('starts a deal from a lead and keeps the link to its gear', () => {
    const [lead] = buildLeads([
      { id: 'r1', createdTime: '2026-12-10T10:00:00Z', fields: { 'Pick Up ID': 's1', Make: 'Marantz', Model: '2270', 'Acquired From': 'Pat Lee', 'Workflow Source': 'JotForm' } },
      { id: 'r2', createdTime: '2026-12-10T10:00:00Z', fields: { 'Pick Up ID': 's1', Make: 'Klipsch', Model: 'Heresy' } },
    ], true);
    const draft = draftFromLead(lead);
    expect(draft).toMatchObject({ track: 'buy', stage: 'potential', contactLabel: 'Pat Lee', source: 'Quote form', itemRecordIds: ['r1', 'r2'] });
    expect(validateDeal(draft)).toEqual({});
    expect(draftFromDeal(deal('1', 'buy', 'lost', { closeReason: 'Offer too low', itemRecordIds: ['r1'] }))).toMatchObject({ closeReason: 'Offer too low', itemRecordIds: ['r1'] });
  });

  it('sends a new deal with its gear, lead and how to reach them', () => {
    const [lead] = buildLeads([{ id: 'r1', createdTime: '2026-12-10T10:00:00Z', fields: { Make: 'Marantz', Model: '2270', 'Acquired From': 'Pat Lee', 'Seller Email': 'pat@example.com' } }], true);
    expect(newDealInput({ ...draftFromLead(lead), value: '$1,250' }, 'r1')).toMatchObject({
      title: 'Marantz 2270', valueCents: 125000, personName: 'Pat Lee', email: 'pat@example.com', phone: null, itemRecordIds: ['r1'], leadKey: 'r1', nextStep: null, closeReason: null,
    });
  });

  it('sends only what an edit changed', () => {
    const before = draftFromDeal(deal('1', 'buy', 'lost', { closeReason: 'Offer too low', valueCents: 5000, contactName: 'Pat' }));
    expect(dealChanges(before, { ...before, value: '$50.00', title: ' Deal 1 ' })).toBeNull();
    expect(dealChanges(before, { ...before, nextStep: 'Call' })).toEqual({ nextStep: 'Call' });
    expect(dealChanges(before, { ...before, stage: 'quote-sent', closeReason: '' })).toEqual({ stage: 'quote-sent', closeReason: null });
  });

  it('ages a deal by its stage date', () => {
    const now = new Date('2026-12-16T12:00:00Z');
    expect(daysInStage(deal('x', 'sell', 'new', { stageChangedAt: '2026-12-16T01:00:00Z' }), now)).toBe(0);
    expect(daysInStage(deal('x', 'sell', 'new', { stageChangedAt: '2026-12-09T12:00:00Z' }), now)).toBe(7);
    expect(stageAgeLabel(0)).toBe('Today');
    expect(stageAgeLabel(1)).toBe('1 day');
    expect(stageAgeLabel(9)).toBe('9 days');
  });

  it('reads dollars and checks the form', () => {
    expect(parseDollars('')).toBeNull();
    expect(parseDollars('$1,250.5')).toBe(125050);
    expect(parseDollars('abc')).toBeNaN();
    expect(Object.keys(validateDeal(emptyDeal('buy'))).sort()).toEqual(['contact', 'title']);
    expect(validateDeal({ ...emptyDeal('buy'), title: 'MC275', contactLabel: 'Pat', value: 'lots' })).toEqual({ value: 'Use a dollar amount, like 1,250.' });
    expect(validateDeal({ ...emptyDeal('buy'), title: 'MC275', contactLabel: 'Pat', stage: 'quoted' })).toEqual({ stage: 'Pick a stage on this track.' });
  });

  it('starts a deal from an inbox question', () => {
    const inquiry: CrmInquiry = {
      id: 'q1', channel: 'ebay', status: 'open', subject: 'Is the 2270 available?', message: 'Ships to NJ?', contactId: null, contactName: null,
      fromName: 'Sam Roe', fromEmail: null, fromPhone: null, itemLabel: 'Marantz 2270', dealId: null, receivedAt: '2026-12-15T00:00:00Z', resolvedAt: null,
    };
    const draft = draftFromInquiry(inquiry);
    expect(draft).toMatchObject({ track: 'sell', stage: 'new', title: 'Is the 2270 available?', contactLabel: 'Sam Roe', inquiryId: 'q1' });
    expect(draft.notes).toBe('From the ebay inquiry: Ships to NJ?');
  });
});
