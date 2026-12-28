import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import type { CrmLeadState } from '@/services/app-api/crm';
import type { CrmLead } from '@/components/crm/leads';
import { LeadStatusDrawer } from '@/components/crm/LeadStatusForm';
import { leadStatus, statusOptions, validateLeadStatus, withStatus } from '@/components/crm/leadStatus';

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

  it('asks why only when a lead is unqualified, and Save stays off', () => {
    expect(validateLeadStatus({ status: 'working', reason: '' })).toEqual({});
    expect(validateLeadStatus({ status: 'unqualified', reason: '' }).reason).toBeTruthy();
    render(<LeadStatusDrawer name="Pat Lee" status="new" reason={null} onClose={vi.fn()} />);
    expect(screen.queryByLabelText('Why?')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('radio', { name: 'Unqualified' }));
    expect(screen.getByLabelText('Why?')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Save status' })).toBeDisabled();
  });

  it('keeps a reason that is not on the list', () => {
    render(<LeadStatusDrawer name="Pat Lee" status="unqualified" reason="Typed on intake" onClose={vi.fn()} />);
    expect(screen.getByLabelText('Why?')).toHaveValue('Typed on intake');
  });
});
