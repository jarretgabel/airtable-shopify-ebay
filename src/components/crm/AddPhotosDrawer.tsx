import { useEffect, useId, useMemo, useState } from 'react';
import { CrmDrawer } from './CrmDrawer';
import { SaveFooter, SaveOffFooter } from './formParts';
import { addPhotos, MAX_PHOTOS, PHOTO_ACCEPT } from './recordPhotosDraft';
import { useSave } from './useSave';

/** Pick photos for a lead or deal (#69) and see them before they are saved. Without `onSave` (deals, until they have a table) it is a preview. */
export function AddPhotosDrawer({ name, onSave, onClose }: { name: string; onSave?: (file: File) => Promise<void>; onClose: () => void }) {
  const id = useId();
  const [files, setFiles] = useState<File[]>([]);
  const [problem, setProblem] = useState<string | null>(null);
  const [over, setOver] = useState(false);
  const previews = useMemo(() => files.map((file) => URL.createObjectURL(file)), [files]);
  useEffect(() => () => previews.forEach((url) => URL.revokeObjectURL(url)), [previews]);
  const { saving, error, run } = useSave();
  const close = () => { if (!saving) onClose(); };
  /** One at a time. Each saved photo leaves the list, so trying again after a failure only sends the rest. */
  const submit = async () => {
    if (!onSave || !files.length) return;
    const saved = await run(async () => {
      for (const file of files) {
        await onSave(file);
        setFiles((current) => current.filter((item) => item !== file));
      }
    });
    if (saved) onClose();
  };
  const add = (picked: FileList | null) => {
    if (!picked?.length || saving) return;
    const next = addPhotos(files, Array.from(picked));
    setFiles(next.files);
    setProblem(next.problem);
  };

  const saveLabel = files.length > 1 ? `Save ${files.length} photos` : 'Save photo';

  return (
    <CrmDrawer title="Add photos" subtitle={name} onClose={close}>
      <form className="flex min-h-0 flex-1 flex-col" onSubmit={(event) => { event.preventDefault(); void submit(); }} noValidate aria-label="Add photos">
        <div
          className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto px-5 py-5 sm:px-6"
          onDragOver={(event) => { event.preventDefault(); setOver(true); }}
          onDragLeave={() => setOver(false)}
          onDrop={(event) => { event.preventDefault(); setOver(false); add(event.dataTransfer.files); }}
        >
          <label className={`flex cursor-pointer flex-col items-center gap-1 rounded-xl border border-dashed px-4 py-8 text-center transition focus-within:border-[var(--accent)] hover:border-[var(--accent)] ${over ? 'border-[var(--accent)] bg-[var(--accent-soft-bg)]' : 'border-[var(--line)]'}`}>
            <span className="text-sm font-semibold text-[var(--ink)]">Choose photos</span>
            <span className="text-xs text-[var(--muted)]">Or drop them here. Up to {MAX_PHOTOS} at a time.</span>
            <input type="file" accept={PHOTO_ACCEPT} multiple disabled={saving} className="sr-only" onChange={(event) => { add(event.target.files); event.target.value = ''; }} />
          </label>
          {problem ? <p role="alert" className="m-0 text-sm text-[var(--chip-danger-ink)]">{problem}</p> : null}
          {files.length ? (
            <ul className="m-0 grid list-none grid-cols-3 gap-2 p-0" aria-label="Photos to add">
              {files.map((file, index) => (
                <li key={`${file.name}-${file.lastModified}-${file.size}`} className="min-w-0">
                  <img src={previews[index]} alt={file.name} className="aspect-square w-full rounded-lg border border-[var(--line)] object-cover" />
                  <button type="button" disabled={saving} aria-label={`Remove ${file.name}`} onClick={() => { setFiles((current) => current.filter((item) => item !== file)); setProblem(null); }} className="mt-1 text-xs font-semibold text-[var(--muted)] hover:text-[var(--ink)] disabled:opacity-45">Remove</button>
                </li>
              ))}
            </ul>
          ) : null}
        </div>
        {onSave
          ? <SaveFooter id={id} problems={files.length ? 0 : 1} note={saving ? `${files.length} left.` : undefined} saving={saving} error={error} saveLabel={saveLabel} onCancel={close} />
          : <SaveOffFooter id={id} problems={files.length ? 0 : 1} note="Saving is off in this preview. The database needs a deals table first." saveLabel={saveLabel} onCancel={onClose} />}
      </form>
    </CrmDrawer>
  );
}
