import { useId } from 'react';
import { tabFormControlClass, tabFormHelpClass, tabFormLabelClass } from '@/components/tabs/uiClasses';
import type { UsedGearWorkflowStatus } from '@/services/usedGearWorkflow';

interface WorkflowStatusSelectProps {
  value: UsedGearWorkflowStatus | null;
  options: UsedGearWorkflowStatus[];
  disabled?: boolean;
  helpText?: string;
  onChange: (status: UsedGearWorkflowStatus) => void;
}

/** Moves an item to any workflow stage. Stays on the current value until the parent saves the move. */
export function WorkflowStatusSelect({ value, options, disabled, helpText = 'Pick a stage to save and move this item there.', onChange }: WorkflowStatusSelectProps) {
  const id = useId();
  const helpId = `${id}-help`;
  return (
    <div className="min-w-0 sm:w-72">
      <label htmlFor={id} className={tabFormLabelClass}>Workflow Status</label>
      <p id={helpId} className={tabFormHelpClass}>{helpText}</p>
      <select
        id={id}
        aria-describedby={helpId}
        className={tabFormControlClass}
        value={value ?? ''}
        disabled={disabled}
        onChange={(event) => onChange(event.currentTarget.value as UsedGearWorkflowStatus)}
      >
        {value ? null : <option value="" disabled>No status</option>}
        {options.map((status) => <option key={status} value={status}>{status}</option>)}
      </select>
    </div>
  );
}
