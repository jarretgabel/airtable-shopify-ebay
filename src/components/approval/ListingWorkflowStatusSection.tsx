import { useState } from 'react';
import { WorkflowStatusSelect } from '@/components/tabs/WorkflowStatusSelect';
import { tabFormHelpClass, tabSectionSurfaceClass, warningInlineBannerClass } from '@/components/tabs/uiClasses';
import { useConfirmationDialog } from '@/hooks/useConfirmationDialog';
import { useWorkflowStatusMove } from '@/hooks/useWorkflowStatusMove';
import { moveUsedGearWorkflowRecord } from '@/services/usedGearQueue';
import { getUsedGearWorkflowStatus, type UsedGearWorkflowStatus } from '@/services/usedGearWorkflow';
import type { AirtableRecord } from '@/types/airtable';

interface ListingWorkflowStatusSectionProps {
  record: AirtableRecord;
  hasUnsavedChanges: boolean;
  disabled: boolean;
}

/** Workflow Status dropdown for a listing record. Status-only move; off while listing edits are unsaved so none are lost. */
export function ListingWorkflowStatusSection({ record, hasUnsavedChanges, disabled }: ListingWorkflowStatusSectionProps) {
  const { requestConfirmation, confirmationModal } = useConfirmationDialog();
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

  return (
    <section className={tabSectionSurfaceClass}>
      <WorkflowStatusSelect
        value={currentStatus}
        options={statusMove.options}
        disabled={disabled || moving || hasUnsavedChanges}
        onChange={(status) => void statusMove.move(status)}
      />
      {error ? <div role="alert" className={`${warningInlineBannerClass} mt-3`}>{error}</div> : null}
      {hasUnsavedChanges ? <p className={`${tabFormHelpClass} mb-0`}>Save Updates first. The status can change once listing edits are saved.</p> : null}
      {confirmationModal}
    </section>
  );
}
