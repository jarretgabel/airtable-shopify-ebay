import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ContactProfilePage } from '@/components/crm/ContactProfilePage';
import { crmAppApi } from '@/services/app-api';
import { AppApiHttpError } from '@/services/app-api/errors';

vi.mock('@/services/app-api/crmOlderRequests', () => ({ getOlderRequests: async () => ({ requests: [], quotes: [] }) }));

const ref = { kind: 'contact' as const, id: 'c1' };
const open = async (mailingListOptIn = false) => {
  vi.spyOn(crmAppApi, 'getCrmContact').mockResolvedValue({
    contact: { id: 'c1', email: 'pat@example.com', name: 'Pat Lee', phone: null, location: null, mailingListOptIn, profile: null },
    items: [], interactions: [], followUps: [],
  });
  render(
    <MemoryRouter initialEntries={['/crm/contacts/c1']}>
      <Routes>
        <Route path="/crm/contacts/c1" element={<ContactProfilePage currentUserRole="developer" profileRef={ref} />} />
        <Route path="/crm/contacts" element={<p>All contacts</p>} />
      </Routes>
    </MemoryRouter>,
  );
  fireEvent.click(await screen.findByRole('button', { name: 'Delete contact' }));
  return within(screen.getByRole('dialog', { name: 'Delete Pat Lee?' }));
};

beforeEach(() => { vi.spyOn(crmAppApi, 'getBuyers').mockResolvedValue({ totals: { buyers: 0, items: 0, revenue: 0 }, buyers: [] }); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

it('asks first, then deletes and goes back to the list', async () => {
  const remove = vi.spyOn(crmAppApi, 'deleteCrmContact').mockResolvedValue({ contactId: 'c1' });
  const dialog = await open();
  expect(screen.getByRole('dialog')).not.toHaveTextContent('mailing list');
  fireEvent.click(dialog.getByRole('button', { name: 'Cancel' }));
  expect(remove).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Delete contact' }));
  fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
  expect(await screen.findByText('All contacts')).toBeInTheDocument();
  expect(remove).toHaveBeenCalledWith('c1');
});

it('says why a contact has to stay, and warns about the mailing list', async () => {
  vi.spyOn(crmAppApi, 'deleteCrmContact')
    .mockRejectedValueOnce(new AppApiHttpError("This contact can't be deleted because it has items and deals", { statusCode: 409 }))
    .mockRejectedValueOnce(new Error('offline'));
  const dialog = await open(true);
  expect(screen.getByRole('dialog')).toHaveTextContent('a new quote request can put them back');
  fireEvent.click(dialog.getByRole('button', { name: 'Delete' }));
  expect(await screen.findByRole('alert')).toHaveTextContent(/^This contact can't be deleted because it has items and deals\.$/);
  fireEvent.click(screen.getByRole('button', { name: 'Delete contact' }));
  fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
  expect(await screen.findByText('Could not delete (offline).')).toBeInTheDocument();
});
