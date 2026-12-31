import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { CrmLeadTriage, CrmLeadValue, CrmReply } from '@/services/app-api/crm';
import { DeclineDrawer } from '@/components/crm/DeclineDrawer';
import { declineReason, suggestedDecline } from '@/components/crm/declineLead';
import type { CrmLead, LeadGear } from '@/components/crm/leads';
import { LEAD_REASONS } from '@/components/crm/leadStatus';
import { mergeReplies } from '@/components/crm/savedReplies';

const api = vi.hoisted(() => ({ listCrmReplies: vi.fn(), listCrmOptions: vi.fn() }));
vi.mock('@/services/app-api', () => ({ crmAppApi: api }));

const reply = (id: string, starterKey: string | null, title: string): CrmReply => ({ id, starterKey, title, category: 'selling-to-us', subject: 'Thank you', body: `Hi {first_name}, ${title}.\n{my_name}`, removed: false });
const ROWS = [reply('1', 'decline-low-value', 'Low value'), reply('2', 'decline-too-far-mcintosh', 'Too far'), reply('3', null, 'Photos?')];
const gear = (recordId: string, title: string) => ({ recordId, title }) as LeadGear;
const lead: CrmLead = {
  id: 'k1', open: true, sellerName: 'Ann Lee', email: 'ann@example.com', phone: null, location: null, zip: null, source: null, heard: null, note: null,
  submittedAt: '2026-12-30T12:00:00Z', gear: [gear('a', 'Sony receiver'), gear('b', 'McIntosh MC275')],
};
const triage = (reason: CrmLeadTriage['reason'], likelyJunk = true): CrmLeadTriage => ({ submissionKey: 'k1', likelyJunk, reason, explanation: 'A common receiver.', checkedAt: '2026-12-30T12:00:00Z', feedback: null });
const value = (likely: number, unpriced = 0): CrmLeadValue => ({ submissionKey: 'k1', low: likely, likely, high: likely, level: 'low', unpriced, items: [], feedback: null });

beforeEach(() => {
  api.listCrmReplies.mockResolvedValue({ ready: true, rows: ROWS });
  api.listCrmOptions.mockResolvedValue({ ready: true, rows: [] });
});
afterEach(() => { cleanup(); vi.clearAllMocks(); });

describe('picking a decline', () => {
  it('suggests one only for a flagged lead with a clear cause', () => {
    expect(suggestedDecline(triage('mass-market'))).toBe('decline-low-value');
    expect(suggestedDecline(triage('not-hi-fi'))).toBe('decline-not-what-we-buy');
    expect(suggestedDecline(triage('low-value', false))).toBeUndefined();
    expect(suggestedDecline(triage('not-a-lead'))).toBeUndefined();
    expect(suggestedDecline(triage(undefined))).toBeUndefined();
    expect(suggestedDecline(undefined)).toBeUndefined();
  });

  it('fills in a reason only when it is sure', () => {
    const low = (amount: CrmLeadValue | undefined, reasons = LEAD_REASONS) => declineReason('decline-low-value', triage('low-value'), amount, reasons);
    expect([low(value(249)), low(value(250)), low(value(500)), low(value(1000))]).toEqual(['Low value: under $250', 'Low value: $250 to $500', 'Low value: $500 to $1,000', '']);
    expect(low(value(100, 1))).toBe('');
    expect(low(undefined)).toBe('');
    expect(low(value(100), ['Other'])).toBe('');
    expect(declineReason('decline-too-far-mcintosh', triage('low-value'), value(100), LEAD_REASONS)).toBe('Too far away');
    expect(declineReason(undefined, triage('not-a-lead'), undefined, LEAD_REASONS)).toBe('General email, not a lead');
  });

  it('keeps a saved reply whose key has no built-in starter', () => {
    expect(mergeReplies(ROWS).filter((item) => item.id.startsWith('decline-')).map((item) => item.rowId)).toEqual(['1', '2']);
  });
});

describe('Prepare a decline', () => {
  it('opens the matching reply filled in, shows every item, and saves only when marked declined', async () => {
    const onDeclined = vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValue(undefined);
    render(<DeclineDrawer lead={lead} triage={triage('mass-market')} value={value(120)} currentUserName="Ed" onDeclined={onDeclined} onClose={vi.fn()} />);
    expect(await screen.findByLabelText(/^Message/)).toHaveValue('Hi Ann, Low value.\nEd');
    expect(screen.getByText('McIntosh MC275')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Open in email' }).getAttribute('href')).toMatch(/^mailto:ann@example\.com\?/);
    expect(onDeclined).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Mark declined' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('offline');
    fireEvent.change(screen.getByLabelText('Reply'), { target: { value: 'decline-too-far-mcintosh' } });
    expect(screen.getByLabelText(/^Message/)).toHaveValue('Hi Ann, Too far.\nEd');
    fireEvent.click(screen.getByRole('button', { name: 'Mark declined' }));
    await waitFor(() => expect(onDeclined).toHaveBeenLastCalledWith('Too far away'));
  });

  it('asks for a reply and a reason when nothing fits', async () => {
    render(<DeclineDrawer lead={{ ...lead, email: null }} onDeclined={vi.fn()} onClose={vi.fn()} />);
    expect(await screen.findByRole('option', { name: 'Pick a reply' })).toBeInTheDocument();
    expect(within(screen.getByRole('group', { name: 'Declines' })).getAllByRole('option')).toHaveLength(2);
    expect(screen.getByText('They gave no email address.')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Open in email' })).toBeNull();
    expect(screen.getByRole('button', { name: 'Mark declined' })).toBeDisabled();
  });
});
