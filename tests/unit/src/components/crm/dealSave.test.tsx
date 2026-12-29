import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CloseDealDrawer } from '@/components/crm/CloseDealForm';
import { DealFormDrawer } from '@/components/crm/DealForm';
import { DealPage } from '@/components/crm/DealPage';
import { emptyDeal } from '@/components/crm/pipeline';
import { crmAppApi } from '@/services/app-api';
import type { CrmDeal } from '@/services/app-api/crm';
import { useAuthStore } from '@/stores/auth/authStore';
import type { AppUser } from '@/stores/auth/authTypes';

const ana: AppUser = { id: 'ana', name: 'Ana Admin', email: 'ana@example.com', role: 'admin', allowedPages: [], notificationPreferences: {} as AppUser['notificationPreferences'] };
const deal: CrmDeal = {
  id: 'd1', track: 'buy', stage: 'potential', title: 'MC275', contactId: null, contactName: 'Pat Lee', contactEmail: null, valueCents: null, owner: 'ana@example.com', nextStep: null,
  expectedOn: null, inquiryId: null, source: null, closeReason: null, itemRecordIds: [], notes: null, stageChangedAt: '2026-12-01T00:00:00Z', createdAt: '2026-12-01T00:00:00Z',
};

beforeEach(() => {
  useAuthStore.setState({ users: [ana], currentUserId: 'ana' });
  vi.spyOn(crmAppApi, 'listCrmOptions').mockResolvedValue({ ready: true, rows: [] });
});
afterEach(() => { cleanup(); vi.restoreAllMocks(); useAuthStore.setState({ users: [], currentUserId: null }); });

describe('saving a deal', () => {
  it('waits until the form is filled in, and keeps it open when the save fails', async () => {
    const onSave = vi.fn().mockRejectedValue(new Error('offline'));
    render(<DealFormDrawer title="New deal" initial={emptyDeal('buy')} onSave={onSave} onClose={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Save deal' }));
    expect(screen.getByText('Pick who the deal is with.')).toBeInTheDocument();
    expect(onSave).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText("What's the deal"), { target: { value: 'MC275' } });
    fireEvent.change(screen.getByLabelText('With'), { target: { value: 'Pat Lee' } });
    fireEvent.change(screen.getByLabelText(/^Owner/), { target: { value: 'ana@example.com' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save deal' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('offline');
    expect(onSave).toHaveBeenCalledWith(expect.objectContaining({ title: 'MC275', contactLabel: 'Pat Lee', owner: 'ana@example.com' }));
  });

  it('asks why a deal was lost, but not when it was won', async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    render(<CloseDealDrawer name="MC275" track="sell" onSave={onSave} onClose={vi.fn()} />);
    expect(screen.queryByRole('button', { name: 'Unqualified' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Close deal' }));
    expect(screen.getByText('Say why it closed.')).toBeInTheDocument();
    expect(onSave).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Won' }));
    fireEvent.click(screen.getByRole('button', { name: 'Close deal' }));
    await waitFor(() => expect(onSave).toHaveBeenCalledWith({ stage: 'won', closeReason: null }));
  });

  it('moves a stage in one click and shows the new one', async () => {
    vi.spyOn(crmAppApi, 'listCrmDeals').mockResolvedValue({ ready: true, deals: [deal] });
    vi.spyOn(crmAppApi, 'listCrmRecordInteractions').mockResolvedValue({ ready: true, rows: [] });
    vi.spyOn(crmAppApi, 'listCrmRecordImages').mockResolvedValue({ ready: true, rows: [] });
    vi.spyOn(crmAppApi, 'listCrmRecordFollowUps').mockResolvedValue({ ready: true, rows: [] });
    vi.spyOn(crmAppApi, 'listCrmMailboxes').mockResolvedValue({ ready: false, rows: [] });
    vi.spyOn(crmAppApi, 'listCrmEmailThreads').mockResolvedValue({ ready: false, rows: [] });
    const update = vi.spyOn(crmAppApi, 'updateCrmDeal').mockResolvedValue({ ...deal, stage: 'quote-sent', stageChangedAt: new Date().toISOString() });
    render(<MemoryRouter><DealPage currentUserRole="admin" dealId="d1" /></MemoryRouter>);
    fireEvent.click(await screen.findByRole('button', { name: 'Move to Quote sent' }));
    expect(await screen.findByRole('button', { name: 'Move to Follow-up 1' })).toBeEnabled();
    expect(update).toHaveBeenCalledWith('d1', { stage: 'quote-sent' });
    expect(screen.getByText('Ana Admin')).toBeInTheDocument();
  });
});
