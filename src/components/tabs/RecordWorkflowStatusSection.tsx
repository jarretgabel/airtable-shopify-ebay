import { useState } from 'react';
import { WorkflowStatusControl } from '@/components/tabs/WorkflowStatusControl';
import { tabFormHelpClass, tabSectionSurfaceClass, warningInlineBannerClass } from '@/components/tabs/uiClasses';
import { moveUsedGearWorkflowRecord } from '@/services/usedGearQueue';
import { getUsedGearWorkflowStatus, type UsedGearWorkflowStatus } from '@/services/usedGearWorkflow';
import type { ListingRecord } from '@/types/records';

interface RecordWorkflowStatusSectionProps {
  record: ListingRecord;
  hasUnsavedChanges?: boolean;
  disabled?: boolean;
  /** Keeps the user on this page and hands back the moved record. Without it, the item's new page opens. */
  onMoved?: (record: ListingRecord) => void;
}

/** Workflow Status card for record pages with no form of their own to save. Off while page edits are unsaved so none are lost. */
export function RecordWorkflowStatusSection({ record, hasUnsavedChanges = false, disabled = false, onMoved }: RecordWorkflowStatusSectionProps) {
  const [error, setError] = useState<string | null>(null);
  const [movedTo, setMovedTo] = useState<UsedGearWorkflowStatus | null>(null);

  const saveWithStatus = async (status: UsedGearWorkflowStatus) => {
    setError(null);
    setMovedTo(null);
    try {
      const movedRecord = await moveUsedGearWorkflowRecord(record.id, record.fields, status);
      if (onMoved) {
        onMoved(movedRecord);
        setMovedTo(status);
      }
      return true;
    } catch (moveError) {
      setError(moveError instanceof Error ? moveError.message : 'Unable to move this item.');
      return false;
    }
  };

  return (
    <section className={tabSectionSurfaceClass}>
      <WorkflowStatusControl
        recordId={record.id}
        currentStatus={getUsedGearWorkflowStatus(record.fields)}
        disabled={disabled || hasUnsavedChanges}
        getForwardWarnings={() => []}
        saveWithStatus={saveWithStatus}
        savesPageEdits={false}
        staysOnPage={Boolean(onMoved)}
        // The listing editor caches the record; reload so every section shows the new status.
        onStayedOnPage={onMoved ? undefined : () => window.location.reload()}
      />
      {error ? <div role="alert" className={`${warningInlineBannerClass} mt-3`}>{error}</div> : null}
      {movedTo ? <p role="status" className="m-0 mt-3 text-sm text-[var(--ok)]">Moved to {movedTo}.</p> : null}
      {hasUnsavedChanges ? <p className={`${tabFormHelpClass} mb-0`}>Save Updates first. The status can change once listing edits are saved.</p> : null}
    </section>
  );
}
