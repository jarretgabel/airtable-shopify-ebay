import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FollowUpsPage } from '@/components/crm/FollowUpsPage';
import { AppApiHttpError } from '@/services/app-api/errors';

const { close } = vi.hoisted(() => ({ close: vi.fn() }));
const refresh = vi.hoisted(() => vi.fn());
vi.mock('@/components/crm/useDueFollowUps', () => ({ refreshDueFollowUps: refresh }));
vi.mock('@/services/app-api', () => ({ crmAppApi: { closeCrmFollowUp: close, getBuyers: () => Promise.resolve({ buyers: [] }) } }));
vi.mock('@/components/crm/followUpData', () => ({
  UPCOMING_CONTACT_LIMIT: 20,
  loadOpenFollowUps: () => Promise.resolve({
    rows: ['ann', 'bob'].map((name) => ({ id: name, contactId: name, email: `${name}@example.com`, dueAt: '2026-01-02T12:00:00Z', note: `Call ${name}` })), contacts: [], partial: false,
  }),
}));

const open = async () => {
  render(<MemoryRouter><FollowUpsPage currentUserRole="admin" /></MemoryRouter>);
  return screen.findByRole('button', { name: 'Mark done: ann@example.com' });
};
beforeEach(() => { close.mockReset(); refresh.mockReset(); });
afterEach(cleanup);

describe('marking a follow-up done', () => {
  it('drops it from the list with one click and refreshes the counts', async () => {
    close.mockResolvedValue({ saved: true });
    fireEvent.click(await open());
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Mark done: ann@example.com' })).toBeNull());
    expect(close).toHaveBeenCalledWith('ann', 'done');
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('status')).toHaveTextContent('Done: ann@example.com, Call ann');
    expect(screen.getByRole('button', { name: 'Mark done: bob@example.com' })).toBeEnabled();
  });

  it('keeps it and says why when it could not save', async () => {
    close.mockRejectedValue(new Error('busy'));
    fireEvent.click(await open());
    expect(await screen.findByRole('alert')).toHaveTextContent('busy');
    expect(screen.getByRole('button', { name: 'Mark done: ann@example.com' })).toBeEnabled();
    expect(refresh).not.toHaveBeenCalled();
  });

  it('drops one a teammate already closed', async () => {
    close.mockRejectedValue(new AppApiHttpError('Open follow-up not found', { statusCode: 404 }));
    fireEvent.click(await open());
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Mark done: ann@example.com' })).toBeNull());
  });
});
