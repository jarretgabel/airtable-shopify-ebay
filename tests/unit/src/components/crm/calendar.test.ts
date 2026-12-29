import { describe, expect, it } from 'vitest';
import { addMonths, buildEvents, byDay, inMonth, monthDays, monthLabel } from '@/components/crm/calendar';
import { formatDay } from '@/components/crm/contactDirectory';
import type { CrmDeal, CrmPickup } from '@/services/app-api/crm';

const pickup = (id: string, extra: Partial<CrmPickup>): CrmPickup => ({
  id, contactId: null, contactName: 'Pat Lee', contactPhone: null, address: '1 Main St', day: '2026-12-29', window: '10 to 12', items: 'Turntable', crew: null, status: 'scheduled', notes: null, createdAt: '2026-12-20T12:00:00Z', ...extra,
});
const deal = (id: string, extra: Partial<CrmDeal>): CrmDeal => ({
  id, track: 'buy', stage: 'accepted', title: `Deal ${id}`, contactId: null, contactName: null, contactEmail: null, valueCents: null, owner: null, nextStep: null, expectedOn: '2026-12-28',
  inquiryId: null, source: null, closeReason: null, itemRecordIds: [], notes: null, stageChangedAt: null, createdAt: '2026-12-20T12:00:00Z', ...extra,
});

describe('calendar', () => {
  it('puts each thing on its own day, once', () => {
    const row = { id: 'f1', contactId: 'c1', name: 'Pat Lee', email: 'pat@example.com', dueAt: new Date(2026, 11, 28, 23, 30).toISOString(), note: 'Call back' };
    const events = buildEvents({
      followUps: [row, row],
      pickups: [pickup('p1', {}), pickup('p2', { status: 'done' }), pickup('p3', { day: null, status: 'requested' })],
      deals: [deal('d1', {}), deal('d2', { stage: 'won' }), deal('d3', { expectedOn: null })],
    });
    expect(events.map((event) => [event.id, event.day])).toEqual([['deal-d1', '2026-12-28'], ['follow-up-f1', '2026-12-28'], ['pickup-p1', '2026-12-29']]);
    expect(events[1]).toMatchObject({ title: 'Pat Lee', time: '11:30 PM', to: '/crm/contacts/c1' });
    expect(byDay(events).get('2026-12-28')).toHaveLength(2);
  });

  it('opens the deal or lead a follow-up is about, even with no contact', () => {
    const row = { id: 'f1', contactId: null, email: null, title: 'MC275', leadKey: 'PU 1', dueAt: new Date(2026, 11, 28, 9).toISOString(), note: null };
    const events = buildEvents({ followUps: [row, { ...row, id: 'f2', name: 'Pat Lee', dealId: 'd1' }], pickups: [], deals: [] });
    expect(events.map((event) => [event.title, event.to])).toEqual([['MC275', '/crm/leads/PU%201'], ['Pat Lee', '/crm/deals/d1']]);
  });

  it('lays a month out in whole weeks', () => {
    const december = monthDays({ year: 2026, month: 11 });
    expect(december).toHaveLength(35);
    expect([december[0], december[34]]).toEqual(['2026-11-29', '2027-01-02']);
    expect(monthDays({ year: 2026, month: 1 })).toHaveLength(28);
    expect(monthDays({ year: 2027, month: 4 })).toHaveLength(42);
    expect(december.filter((day) => inMonth(day, { year: 2026, month: 11 }))).toHaveLength(31);
  });

  it('steps across a year', () => {
    expect(addMonths({ year: 2026, month: 11 }, 1)).toEqual({ year: 2027, month: 0 });
    expect(monthLabel({ year: 2027, month: 0 })).toBe('January 2027');
  });

  it('shows a plain date as that day', () => {
    expect(formatDay('2026-12-24')).toBe('Dec 24, 2026');
  });
});
