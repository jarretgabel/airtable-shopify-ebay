import { useState, type FormEvent } from 'react';
import { tabFormControlBaseClass } from '@/components/tabs/uiClasses';
import { PAGE_DEFINITIONS } from '@/auth/pages';
import { issuesAppApi } from '@/services/app-api';
import { IssueScreenshotPicker } from '@/components/issues/IssueScreenshotPicker';
import { issueButtonClass as buttonClass, issueLabelClass as labelClass } from '@/components/issues/issueClasses';
import { cap, KIND_LABELS, SITE_LABELS } from '@/components/issues/issueLabels';
import { useImageDropPaste } from '@/hooks/useImageDropPaste';
import { addScreenshots, fileToBase64 } from '@/services/issueScreenshots';
import { ISSUE_KINDS, ISSUE_PRIORITIES, ISSUE_SITES, type IssueKind, type IssuePriority, type IssueSite } from '@/services/app-api/issues';

const AREA_OPTIONS = Object.values(PAGE_DEFINITIONS).map((page) => page.label);

export function NewIssueForm({ onCreated }: { onCreated: () => void }) {
  const [kind, setKind] = useState<IssueKind>('bug');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [priority, setPriority] = useState<IssuePriority>('normal');
  const [site, setSite] = useState<IssueSite | ''>('');
  const [area, setArea] = useState('');
  const [images, setImages] = useState<File[]>([]);
  const [imageError, setImageError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const addImages = (incoming: File[]) => {
    const { accepted, problem } = addScreenshots(images.length, incoming);
    setImageError(problem);
    if (accepted.length > 0) setImages([...images, ...accepted]);
  };
  const drop = useImageDropPaste({ disabled: saving, onFiles: addImages });

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (!site) { setError('Choose which site this issue is for.'); return; }
    setSaving(true);
    setError(null);
    try {
      const { issue } = await issuesAppApi.createIssue({ kind, title, description, priority, site, area });
      try {
        for (const file of images) await issuesAppApi.addIssueImage(issue.id, { filename: file.name, data: await fileToBase64(file) });
      } catch (reason) {
        window.alert(`Issue #${issue.id} was created, but a screenshot failed to upload: ${reason instanceof Error ? reason.message : 'unknown error'}. You can retry from the issue.`);
      }
      setImages([]);
      setImageError(null);
      setTitle('');
      setDescription('');
      setArea('');
      setSite('');
      setPriority('normal');
      onCreated();
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not submit the issue.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <form className="grid gap-3" onSubmit={(event) => { void submit(event); }} {...drop.handlers}>
      <div className="grid gap-3 sm:grid-cols-4">
        <label className={labelClass}>Site
          <select className={tabFormControlBaseClass} required value={site} onChange={(event) => setSite(event.target.value as IssueSite | '')}>
            <option value="" disabled>Choose a site</option>
            {ISSUE_SITES.map((value) => <option key={value} value={value}>{SITE_LABELS[value]}</option>)}
          </select>
        </label>
        <label className={labelClass}>Type
          <select className={tabFormControlBaseClass} value={kind} onChange={(event) => setKind(event.target.value as IssueKind)}>
            {ISSUE_KINDS.map((value) => <option key={value} value={value}>{KIND_LABELS[value]}</option>)}
          </select>
        </label>
        <label className={labelClass}>Priority
          <select className={tabFormControlBaseClass} value={priority} onChange={(event) => setPriority(event.target.value as IssuePriority)}>
            {ISSUE_PRIORITIES.map((value) => <option key={value} value={value}>{cap(value)}</option>)}
          </select>
        </label>
        <label className={labelClass}>Page or area (optional)
          <input className={tabFormControlBaseClass} list="issue-areas" value={area} maxLength={100} onChange={(event) => setArea(event.target.value)} />
          <datalist id="issue-areas">{AREA_OPTIONS.map((value) => <option key={value} value={value} />)}</datalist>
        </label>
      </div>
      <label className={labelClass}>Title
        <input className={tabFormControlBaseClass} required maxLength={200} value={title} onChange={(event) => setTitle(event.target.value)} placeholder="Short summary" />
      </label>
      <label className={labelClass}>Details
        <textarea className={`${tabFormControlBaseClass} min-h-24`} maxLength={5000} value={description} onChange={(event) => setDescription(event.target.value)} placeholder={kind === 'bug' ? 'What happened, what you expected, and the steps to reproduce it' : 'What is needed and why'} />
      </label>
      <IssueScreenshotPicker files={images} error={imageError} dragActive={drop.dragActive} disabled={saving} onAdd={addImages} onRemove={(index) => { setImageError(null); setImages(images.filter((_, i) => i !== index)); }} />
      {error ? <p role="alert" className="m-0 text-sm text-[var(--chip-danger-ink)]">{error}</p> : null}
      <div><button type="submit" className={buttonClass} disabled={saving || !title.trim() || !site}>{saving ? 'Submitting…' : 'Submit'}</button></div>
    </form>
  );
}
