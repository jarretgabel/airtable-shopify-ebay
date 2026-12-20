import { useEffect, useMemo } from 'react';
import { tabFormControlBaseClass } from '@/components/tabs/uiClasses';
import { MAX_ISSUE_SCREENSHOTS, SCREENSHOT_ACCEPT } from '@/services/issueScreenshots';
import { PASTE_HINT, issueDropZoneClass, issueLabelClass } from './issueClasses';

interface IssueScreenshotPickerProps {
  files: File[];
  error: string | null;
  dragActive: boolean;
  disabled?: boolean;
  onAdd: (files: File[]) => void;
  onRemove: (index: number) => void;
}

/** Screenshots waiting to upload with a new issue; the form around it takes pastes and drops too. */
export function IssueScreenshotPicker({ files, error, dragActive, disabled, onAdd, onRemove }: IssueScreenshotPickerProps) {
  const previews = useMemo(() => files.map((file) => URL.createObjectURL(file)), [files]);
  useEffect(() => () => previews.forEach((url) => URL.revokeObjectURL(url)), [previews]);

  return (
    <div className="grid gap-2">
      <div className={issueDropZoneClass(dragActive)}>
        <label className={issueLabelClass}>Screenshots (optional, up to {MAX_ISSUE_SCREENSHOTS})
          <input type="file" accept={SCREENSHOT_ACCEPT} multiple disabled={disabled} className={tabFormControlBaseClass} onChange={(event) => {
            const picked = Array.from(event.target.files ?? []);
            event.target.value = '';
            if (picked.length > 0) onAdd(picked);
          }} />
        </label>
        <p className="m-0 text-[0.75rem] text-[var(--muted)]">{dragActive ? 'Drop the images to add them.' : PASTE_HINT}</p>
      </div>
      {error ? <p role="alert" className="m-0 text-sm text-[var(--chip-danger-ink)]">{error}</p> : null}
      {files.length > 0 ? (
        <ul className="m-0 flex flex-wrap gap-2 p-0 list-none">
          {files.map((file, index) => (
            <li key={`${file.name}-${index}`} className="grid gap-1 text-[0.78rem]">
              <img src={previews[index]} alt={file.name} className="h-16 w-16 rounded object-cover" />
              <button type="button" className="underline" disabled={disabled} aria-label={`Remove ${file.name}`} onClick={() => onRemove(index)}>Remove</button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
