import { beforeEach, describe, expect, it, vi } from 'vitest';

const api = vi.hoisted(() => ({ addCrmInteraction: vi.fn(), addCrmFollowUp: vi.fn() }));
vi.mock('@/services/app-api/dashboard', () => api);

import { activityRequests, newActivityDraft, saveActivity, validateActivity } from '@/components/crm/activityForm';
import { countDue } from '@/components/crm/useDueFollowUps';

const now = new Date(2026, 11, 15, 11, 30);

describe('activityForm', () => {
  it('starts as a call with a follow-up date three days out, switched off', () => {
    const draft = newActivityDraft('call', now);
    expect(draft).toMatchObject({ kind: 'call', summary: '', followUp: false, followUpDate: '2026-12-18' });
  });

  it('needs a summary, and a follow-up note and a date from today on when a follow-up is set', () => {
    const draft = newActivityDraft('visit', now);
    expect(Object.keys(validateActivity(draft, now))).toEqual(['summary']);
    expect(validateActivity({ ...draft, summary: 'Came by the shop' }, now)).toEqual({});
    const withFollowUp = { ...draft, summary: 'Came by the shop', followUp: true, followUpDate: '2026-12-14' };
    expect(Object.keys(validateActivity(withFollowUp, now)).sort()).toEqual(['followUpDate', 'followUpNote']);
    expect(validateActivity({ ...withFollowUp, followUpDate: '2026-12-15', followUpNote: 'Send price' }, now)).toEqual({});
    expect(validateActivity({ ...draft, summary: 'x'.repeat(2001) }, now).summary).toMatch(/2,000/);
  });

  it('builds the bodies the existing routes take, follow-up at 9am on the chosen day', () => {
    const draft = { ...newActivityDraft('note', now), summary: '  Prefers calls after 5pm ', followUp: true, followUpDate: '2026-12-18', followUpNote: ' Call ' };
    const requests = activityRequests(draft);
    expect(requests.interaction).toEqual({ kind: 'note', summary: 'Prefers calls after 5pm' });
    expect(requests.followUp).toEqual({ dueAt: new Date(2026, 11, 18, 9).toISOString(), note: 'Call' });
    expect(activityRequests({ ...draft, followUp: false }).followUp).toBeNull();
  });

  it('counts due follow-ups as late or due today', () => {
    const row = (id: string, day: number, hour = 9) => ({ id, contactId: 'a', contactEmail: 'a@x.com', dueAt: new Date(2026, 11, day, hour).toISOString(), note: null });
    expect(countDue([row('1', 12), row('2', 14, 23), row('3', 15, 8)], now)).toEqual({ total: 3, late: 2, today: 1 });
    expect(countDue([], now)).toEqual({ total: 0, late: 0, today: 0 });
  });

  describe('saveActivity', () => {
    beforeEach(() => { api.addCrmInteraction.mockReset().mockResolvedValue({ saved: true }); api.addCrmFollowUp.mockReset().mockResolvedValue({ saved: true }); });
    const draft = { ...newActivityDraft('call', now), summary: 'Called about the pair', followUp: true, followUpDate: '2026-12-18', followUpNote: 'Send offer' };

    it('saves the activity, then the follow-up, for the contact', async () => {
      await expect(saveActivity('c-1', draft)).resolves.toEqual({ interactionSaved: true });
      expect(api.addCrmInteraction).toHaveBeenCalledWith('c-1', 'call', 'Called about the pair');
      expect(api.addCrmFollowUp).toHaveBeenCalledWith('c-1', new Date(2026, 11, 18, 9).toISOString(), 'Send offer');
    });

    it('reports a failed follow-up after the activity saved, and a retry skips the activity', async () => {
      api.addCrmFollowUp.mockRejectedValueOnce(new Error('timeout'));
      await expect(saveActivity('c-1', draft)).rejects.toMatchObject({ message: 'timeout', interactionSaved: true });
      await saveActivity('c-1', draft, true);
      expect(api.addCrmInteraction).toHaveBeenCalledTimes(1);
      expect(api.addCrmFollowUp).toHaveBeenCalledTimes(2);
    });

    it('does not save a follow-up when none is set', async () => {
      await saveActivity('c-1', { ...draft, followUp: false });
      expect(api.addCrmFollowUp).not.toHaveBeenCalled();
    });
  });
});
