import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('@/services/usedGearQueue', () => ({
  markPendingReviewUnqualified: vi.fn(),
  permanentlyDeleteTrashRecord: vi.fn(),
  restoreTrashRecord: vi.fn(),
}));

import { markPendingReviewUnqualified, permanentlyDeleteTrashRecord, restoreTrashRecord } from '@/services/usedGearQueue';
import { useIntakeTrashActions } from '@/hooks/useIntakeTrashActions';

function setup(confirmed = true) {
  const onStatusChanged = vi.fn();
  const onDeleted = vi.fn();
  const requestConfirmation = vi.fn().mockResolvedValue(confirmed);
  const hook = renderHook(() => useIntakeTrashActions({ recordId: 'rec1', requestConfirmation, onStatusChanged, onDeleted }));
  return { hook, onStatusChanged, onDeleted, requestConfirmation };
}

describe('useIntakeTrashActions', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('sends the item to Trash with the typed reason', async () => {
    vi.mocked(markPendingReviewUnqualified).mockResolvedValue({ id: 'rec1', createdTime: '', fields: {} });
    const { hook, onStatusChanged } = setup();

    act(() => hook.result.current.setReason('Not worth listing'));
    await act(() => hook.result.current.sendToTrash());

    expect(markPendingReviewUnqualified).toHaveBeenCalledWith('rec1', 'Not worth listing');
    expect(onStatusChanged).toHaveBeenCalledWith(true);
  });

  it('shows the error and keeps the status when Send to Trash fails', async () => {
    vi.mocked(markPendingReviewUnqualified).mockRejectedValue(new Error('Unqualified reason is required.'));
    const { hook, onStatusChanged } = setup();

    await act(() => hook.result.current.sendToTrash());

    expect(hook.result.current.error).toBe('Unqualified reason is required.');
    expect(onStatusChanged).not.toHaveBeenCalled();
  });

  it('restores the item to Pending Review', async () => {
    vi.mocked(restoreTrashRecord).mockResolvedValue({ id: 'rec1', createdTime: '', fields: {} });
    const { hook, onStatusChanged } = setup();

    await act(() => hook.result.current.restore());

    expect(restoreTrashRecord).toHaveBeenCalledWith('rec1');
    expect(onStatusChanged).toHaveBeenCalledWith(false);
  });

  it('deletes only after the confirmation is accepted', async () => {
    const declined = setup(false);
    await act(() => declined.hook.result.current.deletePermanently());
    expect(permanentlyDeleteTrashRecord).not.toHaveBeenCalled();

    vi.mocked(permanentlyDeleteTrashRecord).mockResolvedValue(undefined);
    const accepted = setup(true);
    await act(() => accepted.hook.result.current.deletePermanently());
    expect(permanentlyDeleteTrashRecord).toHaveBeenCalledWith('rec1');
    expect(accepted.onDeleted).toHaveBeenCalled();
  });
});
