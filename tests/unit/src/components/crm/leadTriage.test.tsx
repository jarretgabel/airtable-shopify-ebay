import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { CrmLeadState, CrmLeadTriage } from '@/services/app-api/crm';
import { TriageAnswer } from '@/components/crm/TriageAnswer';
import { countLeads, leadsInView, type CrmLead, type LeadSignals } from '@/components/crm/leads';

afterEach(cleanup);
const NOW = new Date('2026-12-28T12:00:00Z');
const lead = (id: string, open = true): CrmLead => ({
  id, open, sellerName: `Seller ${id}`, email: null, phone: null, location: null, zip: null, source: null, heard: null, note: null, submittedAt: '2026-12-27T12:00:00Z', gear: [],
});
const triage = (submissionKey: string, likelyJunk = true): CrmLeadTriage => ({ submissionKey, likelyJunk, explanation: 'A common receiver.', checkedAt: '2026-12-28T10:00:00Z', feedback: null });
const working: CrmLeadState = { submissionKey: 'd', status: 'working', reason: null, owner: null, statusChangedAt: '2026-12-28T10:00:00Z' };

describe('likely junk leads', () => {
  const leads = [lead('a'), lead('b'), lead('c', false), lead('d'), lead('e')];
  const signals: LeadSignals = { states: new Map([['d', working]]), threadsFor: () => [], triage: new Map([triage('a'), triage('b', false), triage('c'), triage('d')].map((row) => [row.submissionKey, row])) };

  it('lists only untouched open leads the check flagged, and hides none of them', () => {
    expect(leadsInView(leads, 'junk', [], NOW, signals).map(({ id }) => id)).toEqual(['a']);
    expect(leadsInView(leads, 'open', [], NOW, signals).map(({ id }) => id)).toEqual(['a', 'b', 'd', 'e']);
    expect(countLeads(leads, [], NOW, signals)).toMatchObject({ open: 4, new: 4, junk: 1 });
    expect(countLeads(leads, [], NOW).junk).toBe(0);
  });

  it('saves an answer, takes it back on a second click, and says when it could not save', async () => {
    const onAnswer = vi.fn().mockResolvedValue(undefined);
    const { rerender } = render(<TriageAnswer lead={lead('a')} triage={triage('a')} onAnswer={onAnswer} onDecline={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Not junk' }));
    await waitFor(() => expect(onAnswer).toHaveBeenCalledWith('not-junk'));
    rerender(<TriageAnswer lead={lead('a')} triage={{ ...triage('a'), feedback: 'not-junk' }} onAnswer={onAnswer} onDecline={vi.fn()} />);
    await waitFor(() => expect(screen.getByRole('button', { name: 'Not junk' })).toBeEnabled());
    onAnswer.mockRejectedValue(new Error('offline'));
    fireEvent.click(screen.getByRole('button', { name: 'Not junk', pressed: true }));
    expect(await screen.findByRole('alert')).toHaveTextContent('offline');
    expect(onAnswer).toHaveBeenLastCalledWith(null);
  });
});
