import { useEffect, useId, useState } from 'react';
import { tabFormControlClass, tabFormHelpClass, tabFormLabelClass, tabFormSecondaryActionClass } from '@/components/tabs/uiClasses';
import { useConfirmationDialog } from '@/hooks/useConfirmationDialog';
import { useWorkflowStatusMove, type WorkflowStatusMoveOptions } from '@/hooks/useWorkflowStatusMove';
import type { UsedGearWorkflowStatus } from '@/services/usedGearWorkflow';

interface WorkflowStatusControlProps extends Omit<WorkflowStatusMoveOptions, 'requestConfirmation'> {
  disabled?: boolean;
}

/**
 * The Workflow Status dropdown, its save button and the confirmation, shared by every page that moves an item.
 * Nothing changes until the button is pressed and confirmed. Safe inside a page's own form: the button never submits it.
 */
export function WorkflowStatusControl({ disabled = false, ...moveOptions }: WorkflowStatusControlProps) {
  const { recordId, currentStatus, saveWithStatus, savesPageEdits = true } = moveOptions;
  const id = useId();
  const helpId = `${id}-help`;
  const { requestConfirmation, confirmationModal } = useConfirmationDialog();
  const [draftStatus, setDraftStatus] = useState<UsedGearWorkflowStatus | null>(null);
  const [saving, setSaving] = useState(false);
  const { options, move } = useWorkflowStatusMove({
    ...moveOptions,
    requestConfirmation,
    saveWithStatus: async (status) => {
      setSaving(true);
      try {
        return await saveWithStatus(status);
      } finally {
        setSaving(false);
      }
    },
  });

  // A pick belongs to one item at one status; drop it when either changes.
  useEffect(() => setDraftStatus(null), [recordId, currentStatus]);

  const selectedStatus = draftStatus ?? currentStatus;
  const hasPick = selectedStatus !== null && selectedStatus !== currentStatus;
  const buttonLabel = savesPageEdits ? 'Save & Move' : 'Save Status';
  const locked = disabled || saving;

  const handleSave = async () => {
    if (!selectedStatus) return;
    await move(selectedStatus);
    // Cancelled or failed: show the item's real status again.
    setDraftStatus(null);
  };

  return (
    <div className="flex min-w-0 flex-col gap-3 sm:flex-row sm:items-end">
      <div className="min-w-0 sm:w-72">
        <label htmlFor={id} className={tabFormLabelClass}>Workflow Status</label>
        <p id={helpId} className={tabFormHelpClass}>
          {hasPick ? `Not moved yet. Press ${buttonLabel}.` : `Pick a stage, then press ${buttonLabel}.`}
        </p>
        <select
          id={id}
          aria-describedby={helpId}
          className={tabFormControlClass}
          value={selectedStatus ?? ''}
          disabled={locked}
          onChange={(event) => setDraftStatus(event.currentTarget.value as UsedGearWorkflowStatus)}
        >
          {selectedStatus ? null : <option value="" disabled>No status</option>}
          {options.map((status) => <option key={status} value={status}>{status}</option>)}
        </select>
      </div>
      <button
        type="button"
        className={`${tabFormSecondaryActionClass} whitespace-nowrap`}
        disabled={locked || !hasPick}
        onClick={() => void handleSave()}
      >
        {saving ? 'Saving...' : buttonLabel}
      </button>
      {confirmationModal}
    </div>
  );
}
