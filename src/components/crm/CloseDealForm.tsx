import { useId, useState } from 'react';
import { CrmDrawer } from './CrmDrawer';
import { Field, fieldClass, SaveFooter } from './formParts';
import { CLOSE_REASONS, CLOSED_STAGES, STAGE_LABELS, TRACK_STAGES, type DealStage, type DealTrack } from './pipeline';
import { useCrmLists } from './useCrmLists';
import { useSave } from './useSave';

/** Close a deal: how it ended and, without a sale, why. */
export function CloseDealDrawer({ name, track, onSave, onClose }: { name: string; track: DealTrack; onSave: (changes: { stage: DealStage; closeReason: string | null }) => Promise<void>; onClose: () => void }) {
  const id = useId();
  const [stage, setStage] = useState<DealStage>('lost');
  const [reason, setReason] = useState('');
  const [touched, setTouched] = useState(false);
  const { saving, error, run } = useSave();
  const lists = useCrmLists();
  const reasons = CLOSE_REASONS[stage] ? lists[stage === 'lost' ? 'deal-lost-reason' : 'deal-unqualified-reason'] : null;
  const problem = reasons && !reason ? 'Say why it closed.' : undefined;
  const shown = touched ? problem : undefined;
  const close = () => { if (!saving) onClose(); };
  const submit = () => {
    setTouched(true);
    if (!problem) void run(() => onSave({ stage, closeReason: reasons ? reason : null }));
  };

  return (
    <CrmDrawer title="Close deal" subtitle={name} onClose={close}>
      <form className="flex min-h-0 flex-1 flex-col" onSubmit={(event) => { event.preventDefault(); submit(); }} noValidate aria-label="Close deal">
        <div className="min-h-0 flex-1 space-y-5 overflow-y-auto px-5 py-5 sm:px-6">
          <div role="group" aria-label="How did it end?" className="flex flex-wrap gap-2">
            {TRACK_STAGES[track].filter((option) => CLOSED_STAGES.has(option)).map((option) => (
              <button
                key={option}
                type="button"
                aria-pressed={option === stage}
                disabled={saving}
                onClick={() => { setStage(option); setReason(''); setTouched(false); }}
                className={`rounded-full border px-3 py-1.5 text-sm font-semibold transition ${option === stage ? 'border-[var(--accent)] bg-[var(--accent-soft-bg)] text-[var(--accent)]' : 'border-[var(--line)] text-[var(--ink)] hover:border-[var(--accent)]'}`}
              >
                {STAGE_LABELS[option]}
              </button>
            ))}
          </div>
          {reasons ? (
            <Field id={`${id}-reason`} label="Why did it close?" error={shown}>
              <select id={`${id}-reason`} value={reason} onChange={(event) => setReason(event.target.value)} onBlur={() => setTouched(true)} className={`${fieldClass} ${shown ? 'border-[var(--chip-danger-border)]' : 'border-[var(--line)]'}`}>
                <option value="">Pick a reason</option>
                {reasons.map((option) => <option key={option} value={option}>{option}</option>)}
              </select>
            </Field>
          ) : null}
          <p className="m-0 text-xs text-[var(--muted)]">It moves to Closed deals. To open it again, choose Edit and pick another stage.</p>
        </div>
        <SaveFooter id={id} problems={problem ? 1 : 0} saving={saving} error={error} saveLabel="Close deal" onCancel={close} />
      </form>
    </CrmDrawer>
  );
}
