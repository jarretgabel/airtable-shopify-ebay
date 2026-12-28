import { useId, useState } from 'react';
import { CrmDrawer } from './CrmDrawer';
import type { CrmOptionKind } from '@/services/app-api/crm';
import { listProblem, moveEntry, type SettingsList, type StageTiming } from './crmSettings';
import { fieldClass, SaveFooter } from './formParts';
import { STAGE_LABELS } from './pipeline';
import { useSave } from './useSave';

export type SaveList = (kind: CrmOptionKind, entries: Array<{ value: string; followUpDays?: number }>) => Promise<void>;
const iconButton = 'inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-[var(--line)] text-sm text-[var(--ink)] hover:border-[var(--accent)] disabled:cursor-not-allowed disabled:opacity-35';

/** Add, rename, reorder or remove the entries in one list. */
export function ListDrawer({ list, onSave, onClose }: { list: SettingsList; onSave: SaveList; onClose: () => void }) {
  const id = useId();
  const [entries, setEntries] = useState(() => list.values.map((value, key) => ({ key, value })));
  const { saving, error, run } = useSave();
  const close = () => { if (!saving) onClose(); };
  const problem = listProblem(entries.map((entry) => entry.value));
  const submit = () => { if (!problem) void run(() => onSave(list.kind, entries.map((entry) => ({ value: entry.value.trim() })))); };
  return (
    <CrmDrawer title={list.title} subtitle={list.hint} onClose={close}>
      <form className="flex min-h-0 flex-1 flex-col" onSubmit={(event) => { event.preventDefault(); submit(); }} noValidate aria-label={list.title}>
        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-5 sm:px-6">
          <ol className="m-0 list-none space-y-2 p-0">
            {entries.map((entry, index) => (
              <li key={entry.key} className="flex items-center gap-1.5">
                <input maxLength={200} aria-label={`Entry ${index + 1}`} value={entry.value} onChange={(event) => setEntries((current) => current.map((item) => (item.key === entry.key ? { ...item, value: event.target.value } : item)))} className={`${fieldClass} min-w-0 flex-1 border-[var(--line)]`} />
                <button type="button" aria-label={`Move ${entry.value || 'entry'} up`} disabled={index === 0} onClick={() => setEntries((current) => moveEntry(current, index, -1))} className={iconButton}>↑</button>
                <button type="button" aria-label={`Move ${entry.value || 'entry'} down`} disabled={index === entries.length - 1} onClick={() => setEntries((current) => moveEntry(current, index, 1))} className={iconButton}>↓</button>
                <button type="button" aria-label={`Remove ${entry.value || 'entry'}`} onClick={() => setEntries((current) => current.filter((item) => item.key !== entry.key))} className={iconButton}>×</button>
              </li>
            ))}
          </ol>
          <button type="button" onClick={() => setEntries((current) => [...current, { key: Math.max(-1, ...current.map((item) => item.key)) + 1, value: '' }])} className="mt-3 text-sm font-semibold text-[var(--accent)] hover:underline">+ Add another</button>
          {problem ? <p role="status" className="m-0 mt-4 text-xs text-[var(--chip-danger-ink)]">{problem}</p> : null}
        </div>
        <SaveFooter id={id} problems={problem ? 1 : 0} saving={saving} error={error} saveLabel="Save list" onCancel={close} />
      </form>
    </CrmDrawer>
  );
}

const badDays = (value: string): boolean => !/^\d{1,3}$/.test(value.trim()) || Number(value) < 1 || Number(value) > 365;

/** How long a deal can sit in each stage before it is flagged. */
export function TimingDrawer({ timings, onSave, onClose }: { timings: StageTiming[]; onSave: SaveList; onClose: () => void }) {
  const id = useId();
  const [days, setDays] = useState<Record<string, string>>(() => Object.fromEntries(timings.map((timing) => [timing.stage, String(timing.days)])));
  const { saving, error, run } = useSave();
  const close = () => { if (!saving) onClose(); };
  const problems = Object.values(days).filter(badDays).length;
  const submit = () => { if (!problems) void run(() => onSave('deal-stage', timings.map(({ stage }) => ({ value: stage, followUpDays: Number(days[stage]) })))); };
  return (
    <CrmDrawer title="Follow-up timing" subtitle="Days in a stage before a deal is flagged" onClose={close}>
      <form className="flex min-h-0 flex-1 flex-col" onSubmit={(event) => { event.preventDefault(); submit(); }} noValidate aria-label="Follow-up timing">
        <div className="min-h-0 flex-1 space-y-2 overflow-y-auto px-5 py-5 sm:px-6">
          {timings.map(({ stage }) => (
            <label key={stage} htmlFor={`${id}-${stage}`} className="flex items-center justify-between gap-4 text-sm text-[var(--ink)]">
              {STAGE_LABELS[stage]}
              <span className="flex items-center gap-2">
                <input id={`${id}-${stage}`} inputMode="numeric" value={days[stage]} aria-invalid={badDays(days[stage])} onChange={(event) => setDays((current) => ({ ...current, [stage]: event.target.value }))} className={`${fieldClass} !w-20 text-right ${badDays(days[stage]) ? 'border-[var(--chip-danger-border)]' : 'border-[var(--line)]'}`} />
                <span className="text-[var(--muted)]">days</span>
              </span>
            </label>
          ))}
          {problems ? <p role="status" className="m-0 pt-2 text-xs text-[var(--chip-danger-ink)]">Use a whole number of days, from 1 to 365.</p> : null}
        </div>
        <SaveFooter id={id} problems={problems} saving={saving} error={error} saveLabel="Save timing" onCancel={close} />
      </form>
    </CrmDrawer>
  );
}
