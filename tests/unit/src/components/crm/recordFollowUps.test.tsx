import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { newFollowUpDraft, validateFollowUp } from '@/components/crm/followUpDraft';
import { FollowUpDrawer, FollowUpsCard } from '@/components/crm/RecordFollowUps';
import { crmAppApi } from '@/services/app-api';
import type { CrmRecordFollowUp } from '@/services/app-api/crm';
import { useAuthStore } from '@/stores/auth/authStore';
import type { AppUser } from '@/stores/auth/authTypes';

const refresh = vi.hoisted(() => vi.fn());
vi.mock('@/components/crm/useDueFollowUps', () => ({ refreshDueFollowUps: refresh }));

const user = (id: string, name: string): AppUser => ({ id, name, email: `${id}@example.com`, role: 'admin', allowedPages: [], notificationPreferences: {} as AppUser['notificationPreferences'] });
const row = (id: string, extra: Partial<CrmRecordFollowUp> = {}): CrmRecordFollowUp => ({ id, dueAt: '2026-01-02T12:00:00Z', note: `Call ${id}`, owner: 'ana@example.com', createdBy: 'me@example.com', ...extra });

beforeEach(() => { refresh.mockReset(); useAuthStore.setState({ users: [user('me', 'Me'), user('ana', 'Ana Admin')], currentUserId: 'me' }); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); useAuthStore.setState({ users: [], currentUserId: null }); });

describe('adding a follow-up to a deal or lead', () => {
  it('needs a note and a date that has not passed', () => {
    const now = new Date(2026, 11, 28, 18);
    const draft = newFollowUpDraft('', now);
    expect(draft.day).toBe('2026-12-31');
    expect(validateFollowUp(draft, now)).toEqual({ note: 'Say what to follow up on.' });
    expect(validateFollowUp({ ...draft, note: 'Call', day: '2026-12-28' }, now)).toEqual({});
    expect(validateFollowUp({ ...draft, note: 'Call', day: '2026-12-27' }, now).day).toBeTruthy();
    expect(validateFollowUp({ ...draft, note: 'Call', day: '' }, now).day).toBeTruthy();
  });

  it('is for the person adding it unless the deal has an owner, and saves 9am that day', async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    render(<FollowUpDrawer name="MC275" onSave={onSave} onClose={vi.fn()} />);
    expect(screen.getByLabelText(/^Who/)).toHaveValue('me@example.com');
    fireEvent.click(screen.getByRole('button', { name: 'Save follow-up' }));
    expect(screen.getByText('Say what to follow up on.')).toBeInTheDocument();
    expect(onSave).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText('Follow up on'), { target: { value: ' Call back ' } });
    fireEvent.change(screen.getByLabelText('Due'), { target: { value: '2099-01-05' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save follow-up' }));
    await waitFor(() => expect(onSave).toHaveBeenCalledWith({ dueAt: new Date(2099, 0, 5, 9).toISOString(), note: 'Call back', owner: 'me@example.com' }));
    cleanup();
    render(<FollowUpDrawer name="MC275" owner="ana@example.com" onSave={onSave} onClose={vi.fn()} />);
    expect(screen.getByLabelText(/^Who/)).toHaveValue('ana@example.com');
  });

  it('keeps the form open and says why when it could not save', async () => {
    const onClose = vi.fn();
    render(<FollowUpDrawer name="MC275" onSave={vi.fn().mockRejectedValue(new Error('offline'))} onClose={onClose} />);
    fireEvent.change(screen.getByLabelText('Follow up on'), { target: { value: 'Call' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save follow-up' }));
    expect(await screen.findByRole('alert')).toHaveTextContent('offline');
    expect(onClose).not.toHaveBeenCalled();
  });
});

describe('follow-ups on a deal or lead page', () => {
  it('lists what is open and marks one done in one click', async () => {
    const close = vi.spyOn(crmAppApi, 'closeCrmFollowUp').mockResolvedValue({ saved: true });
    const onDone = vi.fn();
    render(<FollowUpsCard followUps={{ ready: true, rows: [row('a'), row('b', { owner: null })] }} onAdd={vi.fn()} onDone={onDone} />);
    expect(screen.getByRole('heading', { name: 'Follow-ups (2)' })).toBeInTheDocument();
    expect(screen.getAllByText('For Ana Admin')).toHaveLength(1);
    fireEvent.click(screen.getByRole('button', { name: 'Mark done: Call a' }));
    await waitFor(() => expect(onDone).toHaveBeenCalledWith('a'));
    expect(close).toHaveBeenCalledWith('a', 'done');
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it('says so when there are none, or they could not load', () => {
    const { rerender } = render(<FollowUpsCard followUps={{ ready: true, rows: [] }} onAdd={vi.fn()} onDone={vi.fn()} />);
    expect(screen.getByText('None set.')).toBeInTheDocument();
    rerender(<FollowUpsCard followUps={null} onAdd={vi.fn()} onDone={vi.fn()} />);
    expect(screen.getByText(/could not load/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '+ Add follow-up' })).toBeNull();
  });
});
