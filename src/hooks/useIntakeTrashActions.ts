import { useState } from 'react';
import type { ConfirmationRequest } from '@/hooks/useConfirmationDialog';
import { markPendingReviewUnqualified, permanentlyDeleteTrashRecord, restoreTrashRecord } from '@/services/usedGearQueue';

type IntakeTrashAction = 'trash' | 'restore' | 'delete';

interface UseIntakeTrashActionsOptions {
  recordId: string | null | undefined;
  requestConfirmation: (request: ConfirmationRequest) => Promise<boolean>;
  /** Called after Send to Trash or Restore so the form can show the new status. */
  onStatusChanged: (inTrash: boolean) => void;
  onDeleted: () => void;
}

/** Send to Trash, Restore and Delete Permanently for the intake form (#30), each on one item at a time. */
export function useIntakeTrashActions({ recordId, requestConfirmation, onStatusChanged, onDeleted }: UseIntakeTrashActionsOptions) {
  const [reason, setReason] = useState('');
  const [pending, setPending] = useState<IntakeTrashAction | null>(null);
  const [error, setError] = useState<string | null>(null);

  const run = async (action: IntakeTrashAction, work: (id: string) => Promise<unknown>, fallbackError: string): Promise<boolean> => {
    if (!recordId) return false;
    setPending(action);
    setError(null);
    try {
      await work(recordId);
      return true;
    } catch (actionError) {
      setError(actionError instanceof Error ? actionError.message : fallbackError);
      return false;
    } finally {
      setPending(null);
    }
  };

  const sendToTrash = async () => {
    if (await run('trash', (id) => markPendingReviewUnqualified(id, reason), 'Unable to send this item to Trash.')) {
      onStatusChanged(true);
    }
  };

  const restore = async () => {
    if (await run('restore', restoreTrashRecord, 'Unable to restore this item.')) {
      setReason('');
      onStatusChanged(false);
    }
  };

  const deletePermanently = async () => {
    const confirmed = await requestConfirmation({
      title: 'Delete this item?',
      message: 'This permanently removes the item from the workflow.',
      confirmLabel: 'Delete Permanently',
      cancelLabel: 'Keep Item',
      tone: 'danger',
      bullets: ['This cannot be undone from the app.'],
    });
    if (!confirmed) return;
    if (await run('delete', permanentlyDeleteTrashRecord, 'Unable to delete this item.')) onDeleted();
  };

  return { reason, setReason, pending, error, sendToTrash, restore, deletePermanently };
}

export type IntakeTrashActions = ReturnType<typeof useIntakeTrashActions>;
