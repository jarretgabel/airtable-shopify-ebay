import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { EmailPage } from '@/components/crm/EmailPage';
import { parseThreadId } from '@/components/crm/email';
import { crmAppApi } from '@/services/app-api';
import type { CrmEmailThread } from '@/services/app-api/crm';

const thread: CrmEmailThread = {
  id: 't1', mailboxId: 'm1', subject: 'Marantz 2270', snippet: 'Is it worth much?', personName: 'Pat Lee', personEmail: 'pat@example.com', contactId: null, dealId: null,
  dealTitle: null, unread: false, lastMessageAt: '2026-12-20T12:00:00Z', lastDirection: 'in', archivedAt: null,
};
const mailbox = { id: 'm1', address: 'shop@example.com', label: null, status: 'connected' as const, lastSyncedAt: null };

function Page() {
  const { pathname } = useLocation();
  return <><p data-testid="path">{pathname}</p>{pathname.startsWith('/crm/email') ? <EmailPage currentUserRole="admin" threadId={parseThreadId(pathname)} /> : null}</>;
}
const open = (path: string, rows: CrmEmailThread[]) => {
  vi.spyOn(crmAppApi, 'listCrmEmailThreads').mockResolvedValue({ ready: true, rows });
  render(<MemoryRouter initialEntries={[path]}><Routes><Route path="*" element={<Page />} /></Routes></MemoryRouter>);
};
const click = (name: string | RegExp) => fireEvent.click(screen.getByRole('button', { name }));

beforeEach(() => {
  vi.spyOn(crmAppApi, 'listCrmMailboxes').mockResolvedValue({ ready: true, rows: [mailbox] });
  vi.spyOn(crmAppApi, 'listCrmEmailMessages').mockResolvedValue([]);
  vi.spyOn(crmAppApi, 'listCrmReplies').mockResolvedValue({ ready: true, rows: [] });
  vi.spyOn(crmAppApi, 'listCrmContacts').mockResolvedValue([]);
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

describe('email conversations', () => {
  it('marks one read when opened, and "Mark unread" goes back to the list and holds', async () => {
    const update = vi.spyOn(crmAppApi, 'updateCrmEmailThread').mockImplementation(async (_id, changes) => ({ ...thread, unread: changes.unread ?? false }));
    open('/crm/email/t1', [{ ...thread, unread: true }]);
    await waitFor(() => expect(update).toHaveBeenCalledWith('t1', { unread: false }));
    await screen.findByRole('button', { name: 'Marantz 2270, from Pat Lee' });
    click('Mark unread');
    await waitFor(() => expect(screen.getByTestId('path')).toHaveTextContent(/^\/crm\/email$/));
    expect(screen.getByRole('button', { name: 'Unread: Marantz 2270, from Pat Lee' })).toBeInTheDocument();
    expect(update).toHaveBeenCalledTimes(2);
  });

  it('archives, and says so when saving fails', async () => {
    vi.spyOn(crmAppApi, 'updateCrmEmailThread').mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce({ ...thread, archivedAt: '2026-12-21T12:00:00Z' });
    open('/crm/email/t1', [thread]);
    await screen.findByRole('button', { name: 'Archive' });
    click('Archive');
    expect(await screen.findByRole('alert')).toHaveTextContent('offline');
    click('Archive');
    expect(await screen.findByRole('button', { name: 'Move to inbox' })).toBeInTheDocument();
    expect(screen.getByText('Nothing here.')).toBeInTheDocument();
  });

  it('links a new deal to the conversation, and still opens the deal when the link fails', async () => {
    vi.spyOn(crmAppApi, 'addCrmDeal').mockResolvedValue({ id: 'd1' } as Awaited<ReturnType<typeof crmAppApi.addCrmDeal>>);
    const update = vi.spyOn(crmAppApi, 'updateCrmEmailThread').mockRejectedValue(new Error('offline'));
    open('/crm/email/t1', [thread]);
    await screen.findByRole('button', { name: 'Make a deal' });
    click('Make a deal');
    click(/^(Save|Add|Create).*deal/i);
    await waitFor(() => expect(update).toHaveBeenCalledWith('t1', { dealId: 'd1' }));
    await waitFor(() => expect(screen.getByTestId('path')).toHaveTextContent('/crm/deals/d1'));
  });

  it('says when no mailbox is connected', async () => {
    vi.spyOn(crmAppApi, 'listCrmMailboxes').mockResolvedValue({ ready: true, rows: [] });
    open('/crm/email', []);
    expect(await screen.findByText('No mailbox is connected yet')).toBeInTheDocument();
  });
});
