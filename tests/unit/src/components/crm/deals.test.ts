import { describe, expect, it } from 'vitest';
import { isCrmPath } from '@/app/sectionPaths';
import { stageDays } from '@/components/crm/crmSettings';
import { BOARD_COLUMNS, buildBoard, dealPath, dealsInView, dealViewFrom, dealViewPath, FOLLOW_UP_AFTER_DAYS, isDealDue, parseDealId, searchDeals, summarizeDeals } from '@/components/crm/deals';
import { CLOSED_STAGES, DEAL_TRACKS, TRACK_STAGES, type CrmDeal } from '@/components/crm/pipeline';

const NOW = new Date(2026, 11, 25, 12);
const daysAgo = (days: number) => new Date(NOW.getTime() - days * 86_400_000).toISOString();
const deal = (id: string, stage: CrmDeal['stage'], days: number, extra: Partial<CrmDeal> = {}): CrmDeal => ({
  id, track: 'buy', stage, title: `Deal ${id}`, contactId: null, contactName: null, contactEmail: null, valueCents: 10000, owner: null, nextStep: null,
  expectedOn: null, inquiryId: null, source: null, closeReason: null, itemRecordIds: [], notes: null, stageChangedAt: daysAgo(days), createdAt: daysAgo(90), ...extra,
});

describe('deals', () => {
  it('gives every open stage exactly one column', () => {
    for (const track of DEAL_TRACKS) {
      expect(BOARD_COLUMNS[track].flatMap((column) => column.stages)).toEqual(TRACK_STAGES[track].filter((stage) => !CLOSED_STAGES.has(stage)));
    }
  });

  it('puts the follow-ups in one column, the due ones first', () => {
    const deals = [deal('a', 'follow-up-3', 20), deal('b', 'follow-up-1', 8), deal('c', 'follow-up-1', 2, { valueCents: null }), deal('d', 'won', 1), deal('e', 'quoted', 1, { track: 'sell' })];
    const column = buildBoard(deals, 'buy', NOW, FOLLOW_UP_AFTER_DAYS).find((item) => item.id === 'following-up')!;
    expect(column.deals.map((item) => item.id)).toEqual(['b', 'a', 'c']);
    expect(column.valueCents).toBe(20000);
  });

  it('knows when a follow-up is due', () => {
    expect(isDealDue(deal('a', 'quote-sent', 6), NOW, FOLLOW_UP_AFTER_DAYS)).toBe(false);
    expect(isDealDue(deal('a', 'quote-sent', 7), NOW, FOLLOW_UP_AFTER_DAYS)).toBe(true);
    expect(isDealDue(deal('a', 'follow-up-3', 29), NOW, FOLLOW_UP_AFTER_DAYS)).toBe(false);
    expect(isDealDue(deal('a', 'lost', 60), NOW, FOLLOW_UP_AFTER_DAYS)).toBe(false);
    expect(isDealDue(deal('a', 'scheduled', 20, { expectedOn: '2026-12-25' }), NOW, FOLLOW_UP_AFTER_DAYS)).toBe(false);
    expect(isDealDue(deal('a', 'scheduled', 2, { expectedOn: '2026-12-24' }), NOW, FOLLOW_UP_AFTER_DAYS)).toBe(true);
  });

  it('uses the timing saved in CRM settings', () => {
    const days = stageDays([{ id: '1', kind: 'deal-stage', value: 'quote-sent', position: 0, followUpDays: 3 }]);
    expect(isDealDue(deal('a', 'quote-sent', 3), NOW, days)).toBe(true);
    expect(isDealDue(deal('a', 'follow-up-1', 6), NOW, days)).toBe(false);
    expect(buildBoard([deal('a', 'quote-sent', 5), deal('b', 'quote-sent', 2)], 'buy', NOW, days)[1].deals.map((item) => item.id)).toEqual(['a', 'b']);
  });

  it('splits views by track, and searches', () => {
    const deals = [deal('a', 'potential', 1, { contactName: 'Pat Lee' }), deal('b', 'accepted', 9), deal('c', 'lost', 5), deal('d', 'won', 2)];
    expect(dealsInView(deals, 'buy', 'board', NOW, FOLLOW_UP_AFTER_DAYS).map((item) => item.id)).toEqual(['b', 'a']);
    expect(dealsInView(deals, 'buy', 'due', NOW, FOLLOW_UP_AFTER_DAYS).map((item) => item.id)).toEqual(['b']);
    expect(dealsInView(deals, 'buy', 'closed', NOW, FOLLOW_UP_AFTER_DAYS).map((item) => item.id)).toEqual(['d', 'c']);
    expect(dealsInView(deals, 'sell', 'board', NOW, FOLLOW_UP_AFTER_DAYS)).toEqual([]);
    expect(searchDeals(deals, 'pat deal').map((item) => item.id)).toEqual(['a']);
    expect(summarizeDeals(deals)).toEqual({ count: 4, valueCents: 40000 });
  });

  it('keeps paths and views in the address', () => {
    expect(parseDealId(dealPath('d 1/2'))).toBe('d 1/2');
    expect(parseDealId('/crm/deals')).toBeNull();
    expect(isCrmPath(dealPath('d1'))).toBe(true);
    expect(dealViewFrom('?view=due')).toBe('due');
    expect(dealViewFrom('?view=x')).toBe('board');
    expect(dealViewPath('closed')).toBe('/crm/deals?view=closed');
  });
});
