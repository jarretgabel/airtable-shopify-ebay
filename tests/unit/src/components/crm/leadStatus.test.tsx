import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { CrmLeadState } from '@/services/app-api/crm';
import { combineLeads, unqualifiedReason, type CrmLead } from '@/components/crm/leads';
import { LeadStatusPicker, UnqualifiedDrawer } from '@/components/crm/LeadStatusForm';
import { leadStatus, statusOptions, withSavedRow, withStatus } from '@/components/crm/leadStatus';

vi.mock('@/services/app-api', () => ({
  crmAppApi: { listCrmOptions: () => Promise.resolve({ ready: true, rows: [{ id: '1', kind: 'lead-reason', value: 'Too heavy', position: 0, followUpDays: null }] }) },
}));
afterEach(cleanup);

const lead = (id: string, open = true): CrmLead => ({
  id, open, sellerName: `Seller ${id}`, email: null, phone: null, location: null, zip: null, source: null, heard: null, note: null, submittedAt: '2026-12-20T12:00:00Z', gear: [],
});
const state = (submissionKey: string, status: CrmLeadState['status']): [string, CrmLeadState] => [submissionKey, { submissionKey, status, reason: null, owner: null, statusChangedAt: '2026-12-21T12:00:00Z' }];

describe('lead statuses', () => {
  const states = new Map([state('a', 'working'), state('c', 'working')]);

  it('starts every lead as new, and a rejected request is always unqualified', () => {
    expect(leadStatus(lead('a'), null)).toBe('new');
    expect(leadStatus(lead('b'), states)).toBe('new');
    expect(leadStatus(lead('a'), states)).toBe('working');
    expect(leadStatus(lead('c', false), states)).toBe('unqualified');
  });

  it('counts and filters by status, leaving out the unused ones', () => {
    const leads = [lead('a'), lead('b'), lead('d')];
    expect(statusOptions(leads, states).map(({ value, count }) => [value, count])).toEqual([['all', 3], ['new', 2], ['working', 1]]);
    expect(withStatus(leads, 'working', states).map((item) => item.id)).toEqual(['a']);
    expect(withStatus(leads, 'all', states)).toHaveLength(3);
  });

  it('saves with one click, and does nothing when that status is already on', () => {
    const onPick = vi.fn();
    render(<LeadStatusPicker status="new" saving={false} error={null} onPick={onPick} />);
    fireEvent.click(screen.getByRole('button', { name: 'New' }));
    expect(onPick).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Working' }));
    expect(onPick).toHaveBeenCalledWith('working');
  });

  it('asks why a lead is unqualified, from the saved list, and says when it could not save', async () => {
    const onSave = vi.fn().mockRejectedValueOnce(new Error('busy')).mockResolvedValue(undefined);
    render(<UnqualifiedDrawer name="Pat Lee" reason={null} isRequest onSave={onSave} onClose={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(onSave).not.toHaveBeenCalled();
    expect(screen.getByText('Say why it is unqualified.')).toBeInTheDocument();
    await screen.findByRole('option', { name: 'Too heavy' });
    fireEvent.change(screen.getByLabelText('Why?'), { target: { value: 'Too heavy' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('busy');
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(onSave).toHaveBeenCalledTimes(2));
    expect(onSave).toHaveBeenLastCalledWith('Too heavy');
  });

  it('keeps a reason that is not on the list', () => {
    render(<UnqualifiedDrawer name="Pat Lee" reason="Typed on intake" isRequest onSave={vi.fn()} onClose={vi.fn()} />);
    expect(screen.getByLabelText('Why?')).toHaveValue('Typed on intake');
  });
});

describe('leads with their saved statuses', () => {
  const [, unqualified] = state('a', 'unqualified');
  const rows = [{ ...unqualified, id: '1', reason: 'Spam' }];

  it('moves an unqualified request out of the open leads, and back when that changes', () => {
    const requests = [lead('a'), lead('b')];
    const closed = combineLeads(requests, rows);
    expect(closed.map((item) => [item.id, item.open])).toEqual([['b', true], ['a', false]]);
    expect(unqualifiedReason(closed[1])).toBe('Spam');
    const [, working] = state('a', 'working');
    const saved = withSavedRow(rows, { ...working, id: '1' });
    expect(saved).toHaveLength(1);
    expect(combineLeads(requests, saved).every((item) => item.open)).toBe(true);
  });

  it('leaves a rejected request closed whatever is saved', () => {
    const [, working] = state('c', 'working');
    expect(combineLeads([{ ...lead('c', false), rejected: true }], [{ ...working, id: '2' }])[0].open).toBe(false);
  });
});
