import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MyDayPage } from '@/components/crm/MyDayPage';
import { forWhom, isMine } from '@/components/crm/owners';
import { crmAppApi } from '@/services/app-api';
import * as usedGearQueue from '@/services/usedGearQueue';
import type { CrmDueFollowUp, CrmInquiry, CrmLeadState, CrmTradeIn } from '@/services/app-api/crm';
import { useAuthStore } from '@/stores/auth/authStore';
import type { AppUser } from '@/stores/auth/authTypes';

const ana = { id: 'ana', name: 'Ana Ruiz', email: 'ana@example.com', role: 'developer' } as AppUser;
const now = new Date().toISOString();
const followUp = (id: string, owner: string | null): CrmDueFollowUp => ({ id, contactId: 'c1', contactEmail: null, contactName: `Seller ${id}`, dueAt: now, note: null, owner });
const question = (id: string, owner?: string | null): CrmInquiry => ({
  id, channel: 'phone', status: 'open', subject: `Question ${id}`, message: null, contactId: null, contactName: null, fromName: 'Pat', fromEmail: null, fromPhone: null,
  itemLabel: null, dealId: null, owner, receivedAt: now, resolvedAt: null,
});
const tradeIn = (id: string, owner: string | null): CrmTradeIn => ({
  id, contactId: null, contactName: 'Pat', contactEmail: null, tradingIn: `Amp ${id}`, toward: null, offerCents: null, stage: 'requested', owner, notes: null,
  createdAt: '2020-01-01T00:00:00Z', stageChangedAt: null,
});
const quietLead = (id: string, owner: string | null): CrmLeadState => {
  const at = new Date(Date.now() - 15 * 86_400_000).toISOString();
  return { id, submissionKey: null, status: 'working', reason: null, owner, statusChangedAt: at, createdAt: at, personName: `Quiet ${id}`, title: 'Amp' };
};
const card = (name: string) => within(screen.getByRole('heading', { name: new RegExp(`^${name}`) }).closest('section')!);

beforeEach(() => {
  useAuthStore.setState({ users: [ana], currentUserId: 'ana' });
  vi.spyOn(crmAppApi, 'getCrmDueFollowUps').mockResolvedValue([followUp('1', 'ANA@example.com'), followUp('2', 'ed@example.com'), followUp('3', null)]);
  vi.spyOn(crmAppApi, 'listCrmInquiries').mockResolvedValue({ ready: true, inquiries: [question('1', ana.email), question('2')] });
  vi.spyOn(crmAppApi, 'listCrmTradeIns').mockResolvedValue({ ready: true, rows: [tradeIn('1', 'Ana Ruiz'), tradeIn('2', 'ed@example.com')] });
  vi.spyOn(crmAppApi, 'listCrmDeals').mockResolvedValue({ ready: true, deals: [] });
  vi.spyOn(crmAppApi, 'listCrmOptions').mockResolvedValue({ ready: true, rows: [] });
  vi.spyOn(crmAppApi, 'listCrmPickups').mockResolvedValue({ ready: true, rows: [] });
  vi.spyOn(usedGearQueue, 'loadPendingReviewQueue').mockResolvedValue([]);
  vi.spyOn(crmAppApi, 'listCrmLeadStates').mockResolvedValue({ ready: true, rows: [] });
  vi.spyOn(crmAppApi, 'listCrmMailboxes').mockResolvedValue({ ready: true, rows: [] });
  vi.spyOn(crmAppApi, 'listCrmEmailThreads').mockResolvedValue({ ready: true, rows: [] });
  vi.spyOn(crmAppApi, 'getBuyers').mockResolvedValue({ buyers: [] } as never);
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); useAuthStore.setState({ users: [], currentUserId: null }); });

const open = () => render(<MemoryRouter><MyDayPage currentUserRole="developer" currentUserName="Ana Ruiz" /></MemoryRouter>);

describe('whose work', () => {
  it('matches an owner by email or typed name, ignoring case, and never a blank one', () => {
    expect(isMine({ owner: ' ANA@Example.com ' }, ana)).toBe(true);
    expect(isMine({ owner: 'ana ruiz' }, ana)).toBe(true);
    expect(isMine({ owner: 'ed@example.com' }, ana)).toBe(false);
    expect(isMine({ owner: ' ' }, { name: '', email: '' })).toBe(false);
  });

  it('shows everything when it does not know who is signed in', () => {
    expect(forWhom([{ owner: null }, { owner: 'x' }], 'mine', null)).toEqual({ rows: [{ owner: null }, { owner: 'x' }], unowned: 0 });
  });
});

describe('My day', () => {
  it('opens on your own work and counts what nobody owns', async () => {
    open();
    expect(await screen.findByText('Seller 1')).toBeInTheDocument();
    expect(await screen.findByText('Amp 1')).toBeInTheDocument();
    expect(screen.queryByText('Seller 2')).not.toBeInTheDocument();
    expect(screen.queryByText('Seller 3')).not.toBeInTheDocument();
    expect(screen.queryByText('Amp 2')).not.toBeInTheDocument();
    expect(card('Follow-ups due').getByRole('button', { name: /1 with no owner/ })).toBeInTheDocument();
    expect(card('Questions waiting').getByRole('button', { name: /1 with no owner/ })).toBeInTheDocument();
    expect(card('Trade-ins').queryByRole('button', { name: /no owner/ })).not.toBeInTheDocument();
    expect(await screen.findByText(/3 things to do/)).toBeInTheDocument();
  });

  it('shows everyone from the switch or the no-owner line', async () => {
    open();
    fireEvent.click(await screen.findByRole('radio', { name: 'Everyone' }));
    expect(await screen.findByText('Seller 2')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /no owner/ })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('radio', { name: 'Mine' }));
    expect(screen.queryByText('Seller 2')).not.toBeInTheDocument();
    fireEvent.click(card('Follow-ups due').getByRole('button', { name: /no owner/ }));
    expect(screen.getByText('Seller 3')).toBeInTheDocument();
    expect(screen.getByRole('radio', { name: 'Everyone' })).toBeChecked();
  });

  it('points out your leads with no contact for two weeks', async () => {
    vi.mocked(crmAppApi.listCrmLeadStates).mockResolvedValue({ ready: true, rows: [quietLead('1', ana.email), quietLead('2', null)] });
    open();
    expect(await screen.findByText('Quiet 1')).toBeInTheDocument();
    expect(screen.queryByText('Quiet 2')).not.toBeInTheDocument();
    expect(card('No contact in 2 weeks').getByText('15 days')).toBeInTheDocument();
    expect(screen.getByText(/until a mailbox is connected/)).toBeInTheDocument();
    fireEvent.click(card('No contact in 2 weeks').getByRole('button', { name: /1 with no owner/ }));
    expect(screen.getByText('Quiet 2')).toBeInTheDocument();
  });

  it('says so instead of guessing when lead statuses cannot load', async () => {
    vi.mocked(crmAppApi.listCrmLeadStates).mockResolvedValue({ ready: false, rows: [] });
    open();
    await screen.findByText('Seller 1');
    expect(await card('No contact in 2 weeks').findByText(/Couldn't load/)).toBeInTheDocument();
  });
});
