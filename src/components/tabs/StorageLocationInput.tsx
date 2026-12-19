import { useId } from 'react';
import { tabFormControlBaseClass, tabFormHelpClass } from '@/components/tabs/uiClasses';
import { STORAGE_LOCATION_HELP, STORAGE_LOCATION_LABEL } from '@/services/storageLocation';

interface StorageLocationInputProps {
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
}

/** Internal-only Storage Location input for stage pages that do not render from a form schema. */
export function StorageLocationInput({ value, onChange, disabled }: StorageLocationInputProps) {
  const inputId = useId();
  const helpId = useId();
  return (
    <div>
      <label htmlFor={inputId} className="text-xs font-semibold uppercase tracking-[0.08em] text-[var(--muted)]">
        {STORAGE_LOCATION_LABEL}
      </label>
      <input
        id={inputId}
        type="text"
        className={`mt-2 ${tabFormControlBaseClass}`}
        value={value}
        disabled={disabled}
        aria-describedby={helpId}
        onChange={(event) => onChange(event.currentTarget.value)}
      />
      <p id={helpId} className={tabFormHelpClass}>{STORAGE_LOCATION_HELP}</p>
    </div>
  );
}
