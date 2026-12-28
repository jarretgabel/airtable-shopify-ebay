import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ListDrawer, TimingDrawer } from '@/components/crm/CrmSettingsForms';
import { listProblem, moveEntry, settingsLists, stageTimings } from '@/components/crm/crmSettings';
import type { CrmOption } from '@/services/app-api/crm';

const option = (extra: Partial<CrmOption>): CrmOption => ({ id: '1', kind: 'source', value: 'Phone', position: 0, followUpDays: null, ...extra });

afterEach(cleanup);

describe('CRM settings', () => {
  it('uses saved lists in order, and the built-in ones where nothing is saved', () => {
    const lists = settingsLists([option({ value: 'Second', position: 2 }), option({ value: 'First', position: 1 })]);
    expect(lists.find((list) => list.kind === 'source')?.values).toEqual(['First', 'Second']);
    expect(lists.find((list) => list.kind === 'lead-reason')?.values).toContain('Not hi-fi');
  });

  it('reads saved follow-up days per stage', () => {
    const timings = stageTimings([option({ kind: 'deal-stage', value: 'quote-sent', followUpDays: 3 })]);
    expect(timings.find((timing) => timing.stage === 'quote-sent')?.days).toBe(3);
    expect(timings.find((timing) => timing.stage === 'follow-up-3')?.days).toBe(30);
    expect(timings.some((timing) => timing.stage === 'won')).toBe(false);
  });

  it('spots empty and repeated entries', () => {
    expect(listProblem([])).toBeTruthy();
    expect(listProblem(['Phone', ' '])).toBeTruthy();
    expect(listProblem(['Phone', 'phone '])).toBeTruthy();
    expect(listProblem(['Phone', 'Email'])).toBeNull();
    expect(moveEntry(['a', 'b'], 1, -1)).toEqual(['b', 'a']);
    expect(moveEntry(['a', 'b'], 0, -1)).toEqual(['a', 'b']);
  });

  it('adds and removes entries, and saves the whole list once it is filled in', async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    render(<ListDrawer list={{ kind: 'source', title: 'Sources', hint: '', values: ['Phone', 'Email'] }} onSave={onSave} onClose={vi.fn()} />);
    fireEvent.click(screen.getByRole('button', { name: 'Remove Phone' }));
    fireEvent.click(screen.getByRole('button', { name: '+ Add another' }));
    expect(screen.getByLabelText('Entry 1')).toHaveValue('Email');
    expect(screen.getByRole('status')).toHaveTextContent('empty');
    fireEvent.click(screen.getByRole('button', { name: 'Save list' }));
    expect(onSave).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText('Entry 2'), { target: { value: ' Walk-in ' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save list' }));
    await waitFor(() => expect(onSave).toHaveBeenCalledWith('source', [{ value: 'Email' }, { value: 'Walk-in' }]));
  });

  it('saves follow-up days as numbers, up to a year', async () => {
    const onSave = vi.fn().mockResolvedValue(undefined);
    render(<TimingDrawer timings={[{ stage: 'quote-sent', days: 7 }]} onSave={onSave} onClose={vi.fn()} />);
    fireEvent.change(screen.getByLabelText(/Quote sent/), { target: { value: '400' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save timing' }));
    expect(onSave).not.toHaveBeenCalled();
    fireEvent.change(screen.getByLabelText(/Quote sent/), { target: { value: '10' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save timing' }));
    await waitFor(() => expect(onSave).toHaveBeenCalledWith('deal-stage', [{ value: 'quote-sent', followUpDays: 10 }]));
  });
});
