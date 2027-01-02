import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildDirectory } from '@/components/crm/contactDirectory';
import { contactInput, draftFromContact, emailLock } from '@/components/crm/contactProfile';
import { ContactProfilePage } from '@/components/crm/ContactProfilePage';
import { ContactsPage } from '@/components/crm/ContactsPage';
import type { CrmInquiry } from '@/components/crm/inbox';
import { InboxPage } from '@/components/crm/InboxPage';
import { crmAppApi } from '@/services/app-api';
import type { BuyerRow, CrmContactDetail, CrmContactRow } from '@/services/app-api/crm';

vi.mock('@/services/app-api/crmOlderRequests', () => ({ getOlderRequests: async () => ({ requests: [], quotes: [] }) }));

const row: CrmContactRow = { id: 'c1', email: 'pat@example.com', name: null, location: null, types: [], itemCount: 0, openFollowUps: 0 };
const detail: CrmContactDetail = {
  contact: { id: 'c1', email: 'pat@example.com', name: null, phone: '2125550142', location: null, mailingListOptIn: false, profile: null },
  items: [], interactions: [], followUps: [],
};
const buyer: BuyerRow = { key: 'jo@example.com', name: 'Jo Park', email: 'jo@example.com', phone: null, shipTo: null, itemCount: 1, totalSpent: 100, lastPurchase: null, items: [] };
const question: CrmInquiry = {
  id: 'q1', channel: 'web', status: 'open', subject: 'Marantz', message: 'Still here?', contactId: null, contactName: null, fromName: 'Pat Lee', fromEmail: 'pat@example.com',
  fromPhone: null, itemLabel: null, dealId: null, receivedAt: '2026-12-15T10:00:00Z', resolvedAt: null,
};
const type = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
const click = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));
const saved = { contactId: 'c9', alreadyContact: false };

beforeEach(() => {
  vi.spyOn(crmAppApi, 'listCrmContacts').mockResolvedValue([row]);
  vi.spyOn(crmAppApi, 'getBuyers').mockResolvedValue({ totals: { buyers: 0, items: 0, revenue: 0 }, buyers: [] });
  vi.spyOn(crmAppApi, 'listCrmDuplicates').mockResolvedValue(null);
  vi.spyOn(crmAppApi, 'getSellersSummary').mockRejectedValue(new Error('not needed'));
  vi.spyOn(crmAppApi, 'getCrmContact').mockResolvedValue(detail);
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe('profile rules', () => {
  it('starts from the saved profile, blanks included', () => {
    const profile = { firstName: 'Pat', lastName: null, company: 'Lee Audio', mobilePhone: null, officePhone: '2125550199', types: ['vendor' as const] };
    const [entry] = buildDirectory([{ ...row, name: 'Pat', types: ['vendor'] }], []);
    const draft = draftFromContact(entry, { ...detail, contact: { ...detail.contact, name: 'Pat', profile } });
    expect(draft).toEqual({ firstName: 'Pat', lastName: '', company: 'Lee Audio', email: 'pat@example.com', mobilePhone: '', officePhone: '(212) 555-0199', types: ['vendor'] });
    expect(contactInput(draft)).toMatchObject({ lastName: null, mobilePhone: null, company: 'Lee Audio' });
  });

  it('keeps an email that items or purchases are matched by', () => {
    expect(emailLock({ email: 'a@x.com', soldCount: 1, boughtCount: 0 })).toMatch(/sold us/);
    expect(emailLock({ email: 'a@x.com', soldCount: 0, boughtCount: 1 })).toMatch(/purchases/);
    expect(emailLock({ email: 'a@x.com', soldCount: 0, boughtCount: 0 })).toBeUndefined();
    expect(emailLock({ email: null, soldCount: 0, boughtCount: 1 })).toBeUndefined();
  });
});

describe('contacts', () => {
  it('adds one, after saying what is missing, and opens their page', async () => {
    const add = vi.spyOn(crmAppApi, 'addCrmContact').mockResolvedValue(saved);
    render(<MemoryRouter initialEntries={['/crm/contacts']}><Routes><Route path="/crm/contacts" element={<ContactsPage currentUserRole="admin" />} /><Route path="/crm/contacts/c9" element={<p>Their page</p>} /></Routes></MemoryRouter>);
    click(/New contact/);
    click('Save profile');
    expect(screen.getByText('Pick at least one type.')).toBeInTheDocument();
    expect(add).not.toHaveBeenCalled();
    type('First name', 'Pat');
    type('Mobile phone', '2125550142');
    click('Buyer');
    click('Save profile');
    expect(await screen.findByText('Their page')).toBeInTheDocument();
    expect(add).toHaveBeenCalledWith({ firstName: 'Pat', lastName: null, company: null, email: null, mobilePhone: '(212) 555-0142', officePhone: null, types: ['buyer'] });
  });

  it('edits one from the side panel, keeping the form open when saving fails', async () => {
    const update = vi.spyOn(crmAppApi, 'updateCrmContact').mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce({ contactId: 'c1', alreadyContact: false });
    render(<MemoryRouter><ContactsPage currentUserRole="admin" /></MemoryRouter>);
    fireEvent.click(await screen.findByRole('button', { name: 'Open pat@example.com' }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Edit profile' })).toBeEnabled());
    click('Edit profile');
    type('First name', 'Pat');
    click('Seller');
    click('Save profile');
    expect(await screen.findByRole('alert')).toHaveTextContent('offline');
    vi.mocked(crmAppApi.listCrmContacts).mockResolvedValue([{ ...row, name: 'Pat', types: ['seller'] }]);
    click('Save profile');
    expect(await screen.findByRole('dialog', { name: 'Pat' })).toBeInTheDocument();
    expect(await screen.findByRole('button', { name: 'Edit profile' })).toBeInTheDocument();
    expect(update).toHaveBeenLastCalledWith('c1', expect.objectContaining({ firstName: 'Pat', email: 'pat@example.com', mobilePhone: '(212) 555-0142', types: ['seller'] }));
  });

  it('saves someone who only bought from us as a contact, with their email fixed', async () => {
    vi.mocked(crmAppApi.getBuyers).mockResolvedValue({ totals: { buyers: 1, items: 1, revenue: 100 }, buyers: [buyer] });
    const add = vi.spyOn(crmAppApi, 'addCrmContact').mockResolvedValue(saved);
    const ref = { kind: 'buyer' as const, key: buyer.key };
    render(<MemoryRouter initialEntries={['/buyer']}><Routes><Route path="/buyer" element={<ContactProfilePage currentUserRole="admin" profileRef={ref} />} /><Route path="/crm/contacts/c9" element={<p>Their page</p>} /></Routes></MemoryRouter>);
    fireEvent.click(await screen.findByRole('button', { name: 'Edit profile' }));
    expect(screen.getByLabelText('Email')).toHaveAttribute('readonly');
    click('Save profile');
    expect(await screen.findByText('Their page')).toBeInTheDocument();
    expect(add).toHaveBeenCalledWith(expect.objectContaining({ firstName: 'Jo', lastName: 'Park', email: 'jo@example.com', types: ['buyer'] }));
  });
});

describe('inbox', () => {
  it.each([[false, 'Pat Lee is saved as a contact.'], [true, /already a contact/]])('makes a contact from a question (already one: %s)', async (alreadyContact, message) => {
    const list = vi.spyOn(crmAppApi, 'listCrmInquiries').mockResolvedValueOnce({ ready: true, inquiries: [question] }).mockResolvedValue({ ready: true, inquiries: [{ ...question, contactId: 'c9' }] });
    const add = vi.spyOn(crmAppApi, 'addCrmContact').mockResolvedValue({ contactId: 'c9', alreadyContact });
    render(<MemoryRouter><InboxPage currentUserRole="admin" /></MemoryRouter>);
    fireEvent.click(await screen.findByRole('button', { name: 'Open question from Pat Lee' }));
    click('Make contact');
    click('Save profile');
    expect(await screen.findByRole('status')).toHaveTextContent(message);
    expect(add).toHaveBeenCalledWith(expect.objectContaining({ firstName: 'Pat', email: 'pat@example.com', types: ['buyer'] }), 'q1');
    fireEvent.click(await screen.findByRole('button', { name: 'Open question from Pat Lee' }));
    expect(screen.getByRole('link', { name: 'Open contact' })).toHaveAttribute('href', '/crm/contacts/c9');
    expect(list).toHaveBeenCalledTimes(2);
  });
});
