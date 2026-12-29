import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ReplyCard } from '@/components/crm/leadParts';
import { SavedRepliesPage } from '@/components/crm/SavedRepliesPage';
import { mergeReplies, STARTER_REPLIES } from '@/components/crm/savedReplies';
import { WantListPage } from '@/components/crm/WantListPage';
import type { CrmReply, CrmWant } from '@/services/app-api/crm';

const api = vi.hoisted(() => ({
  listCrmReplies: vi.fn(), saveCrmReply: vi.fn(), listCrmWants: vi.fn(), addCrmWant: vi.fn(), updateCrmWant: vi.fn(), listCrmContacts: vi.fn(),
}));
vi.mock('@/services/app-api', () => ({ crmAppApi: api, shopifyAppApi: { getProducts: () => Promise.resolve([]) } }));

const reply = (extra: Partial<CrmReply>): CrmReply => ({ id: 'r1', starterKey: null, title: 'Hours', category: 'general', subject: '', body: 'Open daily', removed: false, ...extra });
const want: CrmWant = {
  id: 'w1', contactId: null, contactName: 'Pat', contactEmail: null, contactPhone: '212-555-0100', brand: 'Krell', model: 'KSA-250', category: null, maxPriceCents: 450000, notes: null,
  status: 'open', createdAt: '2026-12-20T12:00:00Z', updatedAt: null,
};
const type = (label: string | RegExp, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const click = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));

beforeEach(() => {
  Object.values(api).forEach((mock) => mock.mockReset());
  api.listCrmReplies.mockResolvedValue({ ready: true, rows: [] });
  api.listCrmContacts.mockResolvedValue([]);
  api.listCrmWants.mockResolvedValue({ ready: true, rows: [want] });
});
afterEach(cleanup);

describe('saved replies', () => {
  it('puts the team\'s version in the starter\'s place, and hides removed ones', () => {
    const merged = mergeReplies([reply({ id: 'x', starterKey: 'sold', title: 'Gone' }), reply({ id: 'y', starterKey: 'offer', removed: true }), reply({}), reply({ id: 'z', removed: true })]);
    expect(merged).toHaveLength(STARTER_REPLIES.length);
    expect(merged[1]).toMatchObject({ id: 'sold', rowId: 'x', title: 'Gone' });
    expect(merged.some((item) => item.id === 'offer' || item.id === 'z')).toBe(false);
    expect(merged[merged.length - 1].title).toBe('Hours');
  });

  it('saves an edited starter under its key', async () => {
    api.saveCrmReply.mockResolvedValue([reply({ starterKey: 'shipping', title: 'Shipping?', category: 'shipping' })]);
    render(<SavedRepliesPage currentUserRole="admin" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Open Do you ship?' }));
    click('Edit reply');
    type('Name', '');
    click('Save reply');
    expect(api.saveCrmReply).not.toHaveBeenCalled();
    type('Name', 'Shipping?');
    click('Save reply');
    expect(await screen.findByRole('button', { name: 'Open Shipping?' })).toBeInTheDocument();
    expect(api.saveCrmReply).toHaveBeenCalledWith(expect.objectContaining({ title: 'Shipping?', category: 'shipping' }), { rowId: undefined, starterKey: 'shipping' });
  });

  it('removes a reply and can undo it', async () => {
    api.listCrmReplies.mockResolvedValue({ ready: true, rows: [reply({})] });
    api.saveCrmReply.mockResolvedValueOnce([reply({ removed: true })]).mockResolvedValueOnce([reply({})]);
    render(<SavedRepliesPage currentUserRole="admin" />);
    fireEvent.click(await screen.findByRole('button', { name: 'Open Hours' }));
    click('Remove');
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Open Hours' })).toBeNull());
    click('Undo');
    expect(await screen.findByRole('button', { name: 'Open Hours' })).toBeInTheDocument();
    expect(api.saveCrmReply.mock.calls.map(([input]) => input.removed)).toEqual([true, false]);
  });

  it('keeps Save off when there is no table, and never edits over replies that did not load', async () => {
    api.listCrmReplies.mockResolvedValueOnce({ ready: false, rows: [] });
    render(<SavedRepliesPage currentUserRole="admin" />);
    await screen.findByText(/Saving is off/);
    click('+ New reply');
    expect(screen.getByRole('button', { name: 'Save reply' })).toBeDisabled();
    cleanup();
    api.listCrmReplies.mockRejectedValueOnce(new Error('busy'));
    render(<SavedRepliesPage currentUserRole="admin" />);
    expect(await screen.findByRole('button', { name: 'Try again' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '+ New reply' })).toBeNull();
  });

  it('offers the team\'s replies on a lead', async () => {
    api.listCrmReplies.mockResolvedValue({ ready: true, rows: [reply({ title: 'Our hours' })] });
    render(<ReplyCard to="a@x.com" name="Ann Lee" item="MC275" startWith="offer" />);
    expect(await screen.findByRole('option', { name: 'Our hours' })).toBeInTheDocument();
    expect(screen.getByLabelText('Saved reply')).toHaveValue('offer');
  });
});

describe('want list', () => {
  it('asks how to reach someone who is not a contact, then saves', async () => {
    api.addCrmWant.mockResolvedValue({ ...want, id: 'w2', brand: 'Rotel', model: null, createdAt: '2026-12-21T12:00:00Z' });
    render(<WantListPage currentUserRole="admin" />);
    await screen.findByText('Krell KSA-250');
    click('+ Add want');
    type('Customer', 'Sam');
    type(/^Brand/, 'Rotel');
    click('Save want');
    expect(screen.getByText('Add a phone number or an email.')).toBeInTheDocument();
    expect(api.addCrmWant).not.toHaveBeenCalled();
    type('Phone', '555');
    type(/^Up to/, '1,200');
    click('Save want');
    expect(await screen.findByRole('dialog', { name: 'Rotel' })).toBeInTheDocument();
    expect(api.addCrmWant).toHaveBeenCalledWith({ contactId: null, personName: 'Sam', phone: '555', email: null, brand: 'Rotel', model: null, category: null, maxPriceCents: 120000, notes: null });
  });

  it('changes the status with one click and says when it could not', async () => {
    api.updateCrmWant.mockRejectedValueOnce(new Error('busy')).mockResolvedValue({ ...want, status: 'told' });
    render(<WantListPage currentUserRole="admin" />);
    fireEvent.click((await screen.findByText('Krell KSA-250')).closest('button')!);
    const told = within(screen.getByRole('dialog')).getByRole('radio', { name: 'Told them' });
    fireEvent.click(told);
    expect(await screen.findByRole('alert')).toHaveTextContent('busy');
    fireEvent.click(told);
    await waitFor(() => expect(told).toBeChecked());
    expect(api.updateCrmWant).toHaveBeenLastCalledWith('w1', { status: 'told' });
  });

  it('opens the edit form with what was saved', async () => {
    render(<WantListPage currentUserRole="admin" />);
    fireEvent.click((await screen.findByText('Krell KSA-250')).closest('button')!);
    click('Edit want');
    expect(screen.getByLabelText('Customer')).toHaveValue('Pat');
    expect(screen.getByLabelText('Phone')).toHaveValue('212-555-0100');
    expect(screen.getByLabelText(/^Up to/)).toHaveValue('4500');
  });
});
