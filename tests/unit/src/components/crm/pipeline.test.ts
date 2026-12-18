import { describe, expect, it } from 'vitest';
import {
  daysInStage, draftFromInquiry, emptyDeal, groupByStage, parseDollars, stageAgeLabel, summarizeTrack, trackOf, TRACK_STAGES, validateDeal, type CrmDeal,
} from '@/components/crm/pipeline';
import type { CrmInquiry } from '@/services/app-api/crm';

const deal = (id: string, track: CrmDeal['track'], stage: CrmDeal['stage'], extra: Partial<CrmDeal> = {}): CrmDeal => ({
  id, track, stage, title: `Deal ${id}`, contactId: null, contactName: null, contactEmail: null, valueCents: null, owner: null,
  nextStep: null, expectedOn: null, inquiryId: null, notes: null, stageChangedAt: null, createdAt: '2026-12-01T00:00:00Z', ...extra,
});

const deals = [
  deal('1', 'sell', 'new', { valueCents: 50000, stageChangedAt: '2026-12-10T00:00:00Z' }),
  deal('2', 'sell', 'new', { valueCents: 25000, stageChangedAt: '2026-12-12T00:00:00Z', contactName: 'Pat Lee' }),
  deal('3', 'sell', 'won', { valueCents: 100000 }),
  deal('4', 'buy', 'lead', { valueCents: 80000, nextStep: 'Send offer' }),
  deal('5', 'buy', 'paid', { valueCents: 30000 }),
];

describe('pipeline', () => {
  it('builds one column per stage for the track, newest stage change first, with totals', () => {
    const columns = groupByStage(deals, 'sell');
    expect(columns.map((c) => c.stage)).toEqual(TRACK_STAGES.sell);
    expect(columns[0].deals.map((d) => d.id)).toEqual(['2', '1']);
    expect(columns[0].valueCents).toBe(75000);
    expect(groupByStage(deals, 'sell', 'pat')[0].deals.map((d) => d.id)).toEqual(['2']);
    expect(groupByStage(deals, 'buy', 'offer')[0].deals.map((d) => d.id)).toEqual(['4']);
  });

  it('counts only open deals in the summary', () => {
    expect(summarizeTrack(deals, 'sell')).toEqual({ open: 2, openValueCents: 75000 });
    expect(summarizeTrack(deals, 'buy')).toEqual({ open: 1, openValueCents: 80000 });
    expect(trackOf('quote-sent')).toBe('buy');
    expect(trackOf('quoted')).toBe('sell');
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
    expect(validateDeal({ ...emptyDeal('buy'), title: 'MC275', contactLabel: 'Pat', stage: 'won' })).toEqual({ stage: 'Pick a stage on this track.' });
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
