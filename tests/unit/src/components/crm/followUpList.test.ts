import { describe, expect, it } from 'vitest';
import { bucketFollowUps, daysLate, dueLabel, fromDue, upcomingFromDetails } from '@/components/crm/followUpList';
import type { CrmContactDetail } from '@/services/app-api/crm';

const now = new Date(2026, 11, 15, 11, 30);
const at = (day: number, hour = 9) => new Date(2026, 11, day, hour).toISOString();

describe('followUpList', () => {
  it('counts calendar days late in local time', () => {
    expect(daysLate(at(15, 8), now)).toBe(0);
    expect(daysLate(at(14, 23), now)).toBe(1);
    expect(daysLate(at(10), now)).toBe(5);
    expect(daysLate(at(16), now)).toBe(-1);
  });

  it('buckets into late, today and upcoming, oldest first, without repeats', () => {
    const due = fromDue([
      { id: '2', contactId: 'a', contactEmail: 'a@x.com', dueAt: at(15, 8), note: 'Call back' },
      { id: '1', contactId: 'b', contactEmail: 'b@x.com', dueAt: at(12), note: null },
    ]);
    const upcoming = [{ id: '3', contactId: 'c', email: 'c@x.com', dueAt: at(18), note: 'Quote' }];
    const buckets = bucketFollowUps([...due, ...upcoming, due[0]], now);
    expect(buckets.overdue.map((row) => row.id)).toEqual(['1']);
    expect(buckets.today.map((row) => row.id)).toEqual(['2']);
    expect(buckets.upcoming.map((row) => row.id)).toEqual(['3']);
  });

  it('takes only open, not-yet-due follow-ups inside the window from contact details', () => {
    const detail = {
      contact: { id: 'c1', email: 'c1@x.com', name: null, phone: null, location: null, mailingListOptIn: false },
      items: [],
      interactions: [],
      followUps: [
        { id: 'past', dueAt: at(14), status: 'open', note: null },
        { id: 'soon', dueAt: at(20), status: 'open', note: 'Check in' },
        { id: 'done', dueAt: at(21), status: 'done', note: null },
        { id: 'far', dueAt: new Date(2027, 0, 30).toISOString(), status: 'open', note: null },
      ],
    } satisfies CrmContactDetail;
    expect(upcomingFromDetails([detail], now, 14).map((row) => row.id)).toEqual(['soon']);
  });

  it('labels due dates in plain words', () => {
    expect(dueLabel(at(15), now)).toBe('Today');
    expect(dueLabel(at(14), now)).toBe('1 day late');
    expect(dueLabel(at(11), now)).toBe('4 days late');
    expect(dueLabel(at(16), now)).toBe('Tomorrow');
    expect(dueLabel(at(18), now)).toBe('Fri, Dec 18');
  });
});
