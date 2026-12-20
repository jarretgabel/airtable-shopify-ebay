import type { IssueImage } from '@/services/app-api/issues';
import { MAX_ISSUE_SCREENSHOTS, SCREENSHOT_ACCEPT } from '@/services/issueScreenshots';
import { PASTE_HINT, issueDropZoneClass } from './issueClasses';

interface IssueScreenshotGalleryProps {
  images: IssueImage[];
  busy: boolean;
  dragActive: boolean;
  onAdd: (files: File[]) => void;
  onRemove: (image: IssueImage) => void;
}

/** An issue's screenshots. Pastes and drops are taken by the detail panel around it. */
export function IssueScreenshotGallery({ images, busy, dragActive, onAdd, onRemove }: IssueScreenshotGalleryProps) {
  return (
    <div className="grid gap-2">
      <h4 className="m-0 text-[0.72rem] uppercase tracking-[0.08em] text-[var(--muted)]">Screenshots ({images.length})</h4>
      {images.length > 0 ? (
        <ul className="m-0 flex flex-wrap gap-3 p-0 list-none">
          {images.map((image) => (
            <li key={image.id} className="grid gap-1 text-[0.78rem]">
              <a href={image.url} target="_blank" rel="noreferrer"><img src={`${image.url}?w=400`} alt={image.filename} className="h-24 w-24 rounded object-cover" /></a>
              {image.canRemove ? (
                <button type="button" className="justify-self-start text-[var(--muted)] underline hover:text-[var(--ink)] disabled:opacity-50" disabled={busy} aria-label={`Remove ${image.filename}`} onClick={() => onRemove(image)}>Remove</button>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
      {images.length < MAX_ISSUE_SCREENSHOTS ? (
        // Focusable so a click here followed by Ctrl+V or ⌘V pastes into this issue.
        <div tabIndex={0} aria-label="Add screenshots: choose files, paste or drop images" className={issueDropZoneClass(dragActive)}>
          <input type="file" accept={SCREENSHOT_ACCEPT} multiple aria-label="Add screenshots" disabled={busy} className="text-[0.78rem]" onChange={(event) => {
            const picked = Array.from(event.target.files ?? []);
            event.target.value = '';
            if (picked.length > 0) onAdd(picked);
          }} />
          <p className="m-0 text-[0.75rem] text-[var(--muted)]">{dragActive ? 'Drop the images to add them.' : PASTE_HINT}</p>
        </div>
      ) : (
        <p className="m-0 text-[0.75rem] text-[var(--muted)]">{MAX_ISSUE_SCREENSHOTS} screenshots is the limit. Remove one to add another.</p>
      )}
    </div>
  );
}
