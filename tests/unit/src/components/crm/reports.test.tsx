import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { CrmLead } from '@/components/crm/leads';
import { BarReport } from '@/components/crm/reportParts';
import { averageStageDays, closedDeals, leadAges, stageCounts, summarizeClosed, tally } from '@/components/crm/reports';
import type { CrmDeal, CrmStatusEvent } from '@/services/app-api/crm';

const NOW = new Date(2026, 11, 25, 12);
const daysAgo = (days: number) => new Date(NOW.getTime() - days * 86_400_000).toISOString();
const deal = (id: string, stage: CrmDeal['stage'], days: number, extra: Partial<CrmDeal> = {}): CrmDeal => ({
  id, track: 'buy', stage, title: id, contactId: null, contactName: null, contactEmail: null, valueCents: 10000, owner: null, nextStep: null, expectedOn: null,
  inquiryId: null, source: null, closeReason: null, itemRecordIds: [], notes: null, stageChangedAt: daysAgo(days), createdAt: daysAgo(200), ...extra,
});
const lead = (days: number, open = true): CrmLead => ({
  id: String(days), open, sellerName: null, email: null, phone: null, location: null, zip: null, source: null, heard: null, note: null, submittedAt: daysAgo(days), gear: [],
});

describe('reports', () => {
  it('tallies labels, folds the tail and keeps blanks apart', () => {
    expect(tally(['Google', 'google ', 'Friend', null, ''], 8)).toEqual([{ label: 'Google', value: 2 }, { label: 'Friend', value: 1 }, { label: 'Not given', value: 2 }]);
    expect(tally(['a', 'a', 'b', 'c', 'd'], 2)).toEqual([{ label: 'a', value: 2 }, { label: 'b', value: 1 }, { label: 'Everything else', value: 2 }]);
  });

  it('puts every open lead in one age group', () => {
    const rows = leadAges([lead(0), lead(6.9), lead(7), lead(45), lead(400), lead(1, false)], NOW);
    expect(rows.map((row) => row.value)).toEqual([2, 1, 1, 0, 0, 1]);
  });

  it('works out wins for a track and period', () => {
    const deals = [deal('a', 'won', 5), deal('b', 'lost', 10), deal('c', 'won', 100), deal('d', 'unqualified', 3), deal('e', 'won', 5, { track: 'sell' }), deal('f', 'quote-sent', 5)];
    const month = closedDeals(deals, 'buy', 30, NOW);
    expect(month.map((item) => item.id)).toEqual(['a', 'b', 'd']);
    expect(summarizeClosed(month)).toEqual({ won: 1, wonCents: 10000, lost: 1, unqualified: 1, winRate: 50 });
    expect(closedDeals(deals, 'buy', 'all', NOW)).toHaveLength(4);
    expect(summarizeClosed([]).winRate).toBeNull();
    expect(stageCounts(deals, 'buy').find((row) => row.label === 'Quote sent')?.value).toBe(1);
  });

  it('averages the days between one stage and the next', () => {
    const event = (entityId: string, toStatus: string, days: number): CrmStatusEvent => ({ entity: 'deal', entityId, fromStatus: null, toStatus, changedAt: daysAgo(days) });
    const events = [event('a', 'quote-sent', 10), event('a', 'potential', 14), event('a', 'won', 7), event('b', 'potential', 8), event('b', 'quote-sent', 6), event('x', 'potential', 90), event('x', 'won', 1)];
    expect(averageStageDays(events, [deal('a', 'won', 7), deal('b', 'quote-sent', 6)], 'buy')).toEqual([{ label: 'Potential', value: 3 }, { label: 'Quote sent', value: 3 }]);
  });

  it('is a table with every number in it', () => {
    render(<BarReport title="Leads" unit="leads" empty="None" rows={[{ label: 'Google', value: 1200 }, { label: 'Friend', value: 0 }]} />);
    expect(screen.getByRole('row', { name: 'Google 1,200' })).toBeInTheDocument();
    expect(screen.getByRole('row', { name: 'Friend 0' })).toBeInTheDocument();
  });
});
