import { describe, expect, it } from 'vitest';
import { countByStatus, EMPTY_INQUIRY, filterInquiries, isLate, profileFromInquiry, senderLabel, validateInquiry, waitingLabel, type CrmInquiry } from '@/components/crm/inbox';

const q = (id: string, extra: Partial<CrmInquiry> = {}): CrmInquiry => ({
  id, channel: 'email', status: 'open', subject: null, message: null, contactId: null, contactName: null, fromName: null, fromEmail: null,
  fromPhone: null, itemLabel: null, dealId: null, receivedAt: '2026-12-15T10:00:00Z', resolvedAt: null, ...extra,
});

const list = [
  q('1', { receivedAt: '2026-12-15T09:00:00Z', subject: 'McIntosh question' }),
  q('2', { receivedAt: '2026-12-14T09:00:00Z', channel: 'ebay' }),
  q('3', { status: 'answered', receivedAt: '2026-12-13T09:00:00Z' }),
  q('4', { status: 'closed', receivedAt: '2026-12-16T09:00:00Z', fromName: 'Ann Lee' }),
];

describe('inbox', () => {
  it('shows open oldest first, everything else newest first, and filters by channel and text', () => {
    expect(filterInquiries(list, 'open', 'all', '').map((i) => i.id)).toEqual(['2', '1']);
    expect(filterInquiries(list, 'all', 'all', '').map((i) => i.id)).toEqual(['4', '1', '2', '3']);
    expect(filterInquiries(list, 'open', 'ebay', '').map((i) => i.id)).toEqual(['2']);
    expect(filterInquiries(list, 'all', 'all', 'mcintosh').map((i) => i.id)).toEqual(['1']);
    expect(filterInquiries(list, 'all', 'all', 'ann').map((i) => i.id)).toEqual(['4']);
    expect(countByStatus(list)).toEqual({ all: 4, open: 2, answered: 1, closed: 1 });
  });

  it('names the sender and times the wait', () => {
    expect(senderLabel(q('x'))).toBe('Unknown sender');
    expect(senderLabel(q('x', { fromEmail: 'a@b.co' }))).toBe('a@b.co');
    expect(senderLabel(q('x', { contactName: 'Pat', fromName: 'P' }))).toBe('Pat');
    const now = new Date('2026-12-16T10:00:00Z');
    expect(waitingLabel('2026-12-16T09:45:00Z', now)).toBe('15m');
    expect(waitingLabel('2026-12-16T05:00:00Z', now)).toBe('5h');
    expect(waitingLabel('2026-12-13T10:00:00Z', now)).toBe('3d');
    expect(isLate(q('x', { receivedAt: '2026-12-15T09:00:00Z' }), now)).toBe(true);
    expect(isLate(q('x', { receivedAt: '2026-12-15T11:00:00Z' }), now)).toBe(false);
    expect(isLate(q('x', { status: 'answered', receivedAt: '2026-12-01T00:00:00Z' }), now)).toBe(false);
  });

  it('starts a contact from the sender', () => {
    expect(profileFromInquiry(q('x', { channel: 'ebay', fromName: 'Ann Marie Lee', fromEmail: 'ann@x.co', fromPhone: '2125550100' })))
      .toMatchObject({ firstName: 'Ann Marie', lastName: 'Lee', email: 'ann@x.co', types: ['buyer'] });
    expect(profileFromInquiry(q('x', { channel: 'phone' })).types).toEqual([]);
  });

  it('checks a logged question', () => {
    expect(Object.keys(validateInquiry(EMPTY_INQUIRY)).sort()).toEqual(['from', 'message']);
    expect(validateInquiry({ ...EMPTY_INQUIRY, fromName: 'Pat', message: 'Price?' })).toEqual({});
    expect(validateInquiry({ ...EMPTY_INQUIRY, fromEmail: 'nope', message: 'Hi' })).toEqual({ fromEmail: 'That doesn\'t look like an email address.' });
  });
});
