import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { InboxPage } from '@/components/crm/InboxPage';
import type { CrmInquiry } from '@/components/crm/inbox';
import { PickupsPage } from '@/components/crm/PickupsPage';
import { draftFromPickup, pickupInput, validatePickup } from '@/components/crm/pickups';
import { TradeInsPage } from '@/components/crm/TradeInsPage';
import { crmAppApi } from '@/services/app-api';
import type { CrmPickup, CrmTradeIn } from '@/services/app-api/crm';
import { useAuthStore } from '@/stores/auth/authStore';
import type { AppUser } from '@/stores/auth/authTypes';

const pickup: CrmPickup = {
  id: 'p1', contactId: null, contactName: 'Pat Lee', contactPhone: null, address: '1 Main St', day: '2020-01-02', window: null, items: '2 speakers', crew: null,
  status: 'scheduled', notes: null, createdAt: '2020-01-01T00:00:00Z',
};
const trade: CrmTradeIn = {
  id: 't1', contactId: 'c1', contactName: 'Pat Lee', contactEmail: 'pat@example.com', tradingIn: 'Krell amp', toward: null, offerCents: null, stage: 'requested',
  owner: null, notes: null, createdAt: '2026-12-01T00:00:00Z', stageChangedAt: null,
};
const question: CrmInquiry = {
  id: 'q1', channel: 'phone', status: 'open', subject: 'Marantz', message: 'Still here?', contactId: null, contactName: null, fromName: 'Pat Lee', fromEmail: null,
  fromPhone: null, itemLabel: null, dealId: null, receivedAt: '2026-12-15T10:00:00Z', resolvedAt: null,
};
const ana = { id: 'ana', name: 'Ana Ruiz', email: 'ana@example.com', role: 'admin' } as AppUser;
const type = (label: string | RegExp, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const click = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));

beforeEach(() => { vi.spyOn(crmAppApi, 'listCrmContacts').mockResolvedValue([]); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); useAuthStore.setState({ users: [], currentUserId: null }); });

describe('pickups', () => {
  it('lets an overdue pickup be corrected without moving it', () => {
    const now = new Date(2026, 11, 28);
    const draft = draftFromPickup(pickup);
    expect(validatePickup(draft, now, pickup.day)).toEqual({});
    expect(validatePickup({ ...draft, day: '2026-12-01' }, now, pickup.day)).toEqual({ day: 'That day has passed.' });
    expect(pickupInput(draft)).toEqual({ contactId: null, personName: 'Pat Lee', phone: null, address: '1 Main St', day: '2020-01-02', window: null, items: '2 speakers', crew: null, notes: null });
  });

  it('saves a new one, and says what is missing first', async () => {
    vi.spyOn(crmAppApi, 'listCrmPickups').mockResolvedValue({ ready: true, rows: [] });
    const add = vi.spyOn(crmAppApi, 'addCrmPickup').mockResolvedValue({ ...pickup, day: null, status: 'requested' });
    render(<PickupsPage currentUserRole="admin" />);
    await screen.findByText('No pickups booked.');
    click('+ New pickup');
    click('Save pickup');
    expect(screen.getByText('Add the address.')).toBeInTheDocument();
    expect(add).not.toHaveBeenCalled();
    type('Seller', 'Pat Lee');
    type('Address', '1 Main St');
    type('Picking up', '2 speakers');
    click('Save pickup');
    await waitFor(() => expect(add).toHaveBeenCalledWith(expect.objectContaining({ contactId: null, personName: 'Pat Lee', day: null })));
    expect(await screen.findByRole('region', { name: 'Needs a day' })).toBeInTheDocument();
  });

  it('moves a finished one off the schedule, and keeps the panel open when saving fails', async () => {
    vi.spyOn(crmAppApi, 'listCrmPickups').mockResolvedValue({ ready: true, rows: [pickup] });
    const update = vi.spyOn(crmAppApi, 'updateCrmPickup').mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce({ ...pickup, status: 'done' });
    render(<PickupsPage currentUserRole="admin" />);
    fireEvent.click(await screen.findByRole('button', { name: /Pat Lee/ }));
    click('Mark picked up');
    expect(await screen.findByRole('alert')).toHaveTextContent('offline');
    click('Mark picked up');
    await screen.findByText('No pickups booked.');
    expect(update).toHaveBeenLastCalledWith('p1', { status: 'done' });
    fireEvent.click(screen.getByRole('radio', { name: /Finished/ }));
    expect(screen.getByText('Picked up')).toBeInTheDocument();
  });
});

describe('trade-ins', () => {
  it('saves an edit in cents', async () => {
    vi.spyOn(crmAppApi, 'listCrmTradeIns').mockResolvedValue({ ready: true, rows: [trade] });
    const update = vi.spyOn(crmAppApi, 'updateCrmTradeIn').mockResolvedValue({ ...trade, stage: 'offered', offerCents: 180050 });
    render(<TradeInsPage currentUserRole="admin" />);
    fireEvent.click(await screen.findByRole('button', { name: /Krell amp/ }));
    click('Edit trade-in');
    type('Stage', 'offered');
    type(/^Offer/, '1,800.50');
    click('Save trade-in');
    await waitFor(() => expect(update).toHaveBeenCalledWith('t1', expect.objectContaining({ contactId: 'c1', personName: null, stage: 'offered', offerCents: 180050 })));
    expect(await screen.findByText('Offer made')).toBeInTheDocument();
  });

  it('picks the owner from the team, and keeps a name typed before', async () => {
    useAuthStore.setState({ users: [ana], currentUserId: 'ana' });
    vi.spyOn(crmAppApi, 'listCrmTradeIns').mockResolvedValue({ ready: true, rows: [{ ...trade, owner: 'Old Name' }] });
    const update = vi.spyOn(crmAppApi, 'updateCrmTradeIn').mockResolvedValue({ ...trade, owner: ana.email });
    render(<TradeInsPage currentUserRole="admin" />);
    fireEvent.click(await screen.findByRole('button', { name: /Krell amp/ }));
    click('Edit trade-in');
    expect(screen.getByLabelText(/^Owner/)).toHaveValue('Old Name');
    type(/^Owner/, ana.email);
    click('Save trade-in');
    await waitFor(() => expect(update).toHaveBeenCalledWith('t1', expect.objectContaining({ owner: ana.email })));
    expect(await screen.findByText(/Ana Ruiz/)).toBeInTheDocument();
  });
});

describe('inbox', () => {
  it('logs a question', async () => {
    vi.spyOn(crmAppApi, 'listCrmInquiries').mockResolvedValue({ ready: true, inquiries: [] });
    const add = vi.spyOn(crmAppApi, 'addCrmInquiry').mockResolvedValue(question);
    render(<MemoryRouter><InboxPage currentUserRole="admin" /></MemoryRouter>);
    await screen.findByText('Inbox zero');
    fireEvent.click(screen.getAllByRole('button', { name: '+ Log a question' })[0]);
    type('Their name', 'Pat Lee');
    type('What they asked', 'Still here?');
    click('Save question');
    await waitFor(() => expect(add).toHaveBeenCalledWith({ channel: 'phone', fromName: 'Pat Lee', fromEmail: null, fromPhone: null, subject: null, message: 'Still here?' }));
    expect(await screen.findByRole('button', { name: 'Open question from Pat Lee' })).toBeInTheDocument();
  });

  it('marks one answered', async () => {
    vi.spyOn(crmAppApi, 'listCrmInquiries').mockResolvedValue({ ready: true, inquiries: [question] });
    const set = vi.spyOn(crmAppApi, 'updateCrmInquiry').mockResolvedValue({ ...question, status: 'answered' });
    render(<MemoryRouter><InboxPage currentUserRole="admin" /></MemoryRouter>);
    fireEvent.click(await screen.findByRole('button', { name: 'Open question from Pat Lee' }));
    click('Mark answered');
    await screen.findByText('No questions match.');
    expect(set).toHaveBeenCalledWith('q1', { status: 'answered' });
  });

  it('gives a question an owner and keeps the panel open', async () => {
    useAuthStore.setState({ users: [ana], currentUserId: 'ana' });
    vi.spyOn(crmAppApi, 'listCrmInquiries').mockResolvedValue({ ready: true, inquiries: [question] });
    const update = vi.spyOn(crmAppApi, 'updateCrmInquiry').mockResolvedValue({ ...question, owner: ana.email });
    render(<MemoryRouter><InboxPage currentUserRole="admin" /></MemoryRouter>);
    fireEvent.click(await screen.findByRole('button', { name: 'Open question from Pat Lee' }));
    type('Owner', ana.email);
    await waitFor(() => expect(screen.getByLabelText('Owner')).toHaveValue(ana.email));
    expect(update).toHaveBeenCalledWith('q1', { owner: ana.email });
  });

  it('opens the deal already made from a question', async () => {
    vi.spyOn(crmAppApi, 'listCrmInquiries').mockResolvedValue({ ready: true, inquiries: [{ ...question, dealId: 'd1' }] });
    render(<MemoryRouter><InboxPage currentUserRole="admin" /></MemoryRouter>);
    fireEvent.click(await screen.findByRole('button', { name: 'Open question from Pat Lee' }));
    expect(screen.getByRole('link', { name: 'Open deal' })).toHaveAttribute('href', '/crm/deals/d1');
    expect(screen.queryByRole('button', { name: 'Make deal' })).not.toBeInTheDocument();
  });
});
