import { useState } from 'react';
import { WorkflowStatusSelect } from '@/components/tabs/WorkflowStatusSelect';
import { tabFormHelpClass, tabFormSecondaryActionClass, tabSectionSurfaceClass, warningInlineBannerClass } from '@/components/tabs/uiClasses';
import { useConfirmationDialog } from '@/hooks/useConfirmationDialog';
import { useWorkflowStatusMove } from '@/hooks/useWorkflowStatusMove';
import { moveUsedGearWorkflowRecord } from '@/services/usedGearQueue';
import { getUsedGearWorkflowStatus, type UsedGearWorkflowStatus } from '@/services/usedGearWorkflow';
import type { ListingRecord } from '@/types/records';

interface ListingWorkflowStatusSectionProps {
  record: ListingRecord;
  hasUnsavedChanges: boolean;
  disabled: boolean;
}

/** Workflow Status dropdown and Save button for a listing record. Status-only move; off while listing edits are unsaved so none are lost. */
export function ListingWorkflowStatusSection({ record, hasUnsavedChanges, disabled }: ListingWorkflowStatusSectionProps) {
  const { requestConfirmation, confirmationModal } = useConfirmationDialog();
  const [draftStatus, setDraftStatus] = useState<UsedGearWorkflowStatus | null>(null);
  const [moving, setMoving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const currentStatus = getUsedGearWorkflowStatus(record.fields);
  const statusMove = useWorkflowStatusMove({
    recordId: record.id,
    currentStatus,
    requestConfirmation,
    getForwardWarnings: () => [],
    saveWithStatus: async (status: UsedGearWorkflowStatus) => {
      setMoving(true);
      setError(null);
      try {
        await moveUsedGearWorkflowRecord(record.id, record.fields, status);
        return true;
      } catch (moveError) {
        setError(moveError instanceof Error ? moveError.message : 'Unable to move this item.');
        return false;
      } finally {
        setMoving(false);
      }
    },
    // The listing editor caches the record; reload so every section shows the new status.
    onStayedOnPage: () => window.location.reload(),
    savesPageEdits: false,
  });

  const selectedStatus = draftStatus ?? currentStatus;
  const locked = disabled || moving || hasUnsavedChanges;

  return (
    <section className={tabSectionSurfaceClass}>
      <form
        className="flex flex-col gap-3 sm:flex-row sm:items-end"
        onSubmit={(event) => {
          event.preventDefault();
          if (selectedStatus) void statusMove.move(selectedStatus);
        }}
      >
        <WorkflowStatusSelect
          value={selectedStatus}
          options={statusMove.options}
          disabled={locked}
          helpText="Pick a stage, then save to move this item there."
          onChange={setDraftStatus}
        />
        <button
          type="submit"
          className={tabFormSecondaryActionClass}
          disabled={locked || !selectedStatus || selectedStatus === currentStatus}
        >
          {moving ? 'Saving...' : 'Save Status'}
        </button>
      </form>
      {error ? <div role="alert" className={`${warningInlineBannerClass} mt-3`}>{error}</div> : null}
      {hasUnsavedChanges ? <p className={`${tabFormHelpClass} mb-0`}>Save Updates first. The status can change once listing edits are saved.</p> : null}
      {confirmationModal}
    </section>
  );
}
