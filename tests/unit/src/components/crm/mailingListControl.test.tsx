import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ContactProfilePage } from '@/components/crm/ContactProfilePage';
import { crmAppApi } from '@/services/app-api';
import type { CrmContactDetail } from '@/services/app-api/crm';

vi.mock('@/services/app-api/crmOlderRequests', () => ({ getOlderRequests: async () => ({ requests: [], quotes: [] }) }));

const ref = { kind: 'contact' as const, id: 'c1' };
const click = (name: string) => fireEvent.click(screen.getByRole('button', { name }));
const open = async (contact: Partial<CrmContactDetail['contact']>) => {
  vi.spyOn(crmAppApi, 'getCrmContact').mockResolvedValue({
    contact: { id: 'c1', email: 'pat@example.com', name: 'Pat Lee', phone: null, location: null, mailingListOptIn: false, profile: null, ...contact },
    items: [], interactions: [], followUps: [],
  });
  render(<MemoryRouter><ContactProfilePage currentUserRole="developer" profileRef={ref} /></MemoryRouter>);
  await screen.findByText('Mailing list');
};

beforeEach(() => { vi.spyOn(crmAppApi, 'getBuyers').mockResolvedValue({ totals: { buyers: 0, items: 0, revenue: 0 }, buyers: [] }); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe('the mailing list on a contact page', () => {
  it('takes someone off in one click, and says so if it did not save', async () => {
    const set = vi.spyOn(crmAppApi, 'setCrmMailingList').mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce({ onList: false });
    await open({ mailingListOptIn: true });
    click('Take off list');
    expect(await screen.findByRole('alert')).toHaveTextContent('offline');
    expect(screen.getByRole('status')).toHaveTextContent('On');
    click('Take off list');
    expect(await screen.findByRole('button', { name: 'Put back on' })).toBeEnabled();
    expect(screen.getByRole('status')).toHaveTextContent(/^Off since /);
    expect(set).toHaveBeenLastCalledWith('c1', false);
  });

  it('asks before putting someone back on', async () => {
    const set = vi.spyOn(crmAppApi, 'setCrmMailingList').mockResolvedValue({ onList: true });
    await open({ mailingListLeftAt: '2026-12-30T18:00:00.000Z' });
    expect(screen.getByRole('status')).toHaveTextContent('Off since Dec 30, 2026');
    click('Put back on');
    expect(screen.getByRole('dialog')).toHaveTextContent('Only do this if they agreed to get emails from us.');
    click('Cancel');
    expect(set).not.toHaveBeenCalled();
    click('Put back on');
    fireEvent.click(screen.getAllByRole('button', { name: 'Put back on' })[1]);
    expect(await screen.findByRole('button', { name: 'Take off list' })).toBeEnabled();
    expect(set).toHaveBeenCalledWith('c1', true);
  });

  it('adds someone who never joined, but only with an email', async () => {
    await open({});
    expect(screen.getByRole('button', { name: 'Add to list' })).toBeEnabled();
    cleanup();
    await open({ email: null, phone: '2125550142' });
    expect(screen.getByText('Needs an email first')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Add to list' })).toBeNull();
  });
});
