import { useState } from 'react';
import { ISSUE_DONE_STATUSES, ISSUE_RESOLUTION_NOTE_MAX, ISSUE_STATUS_LABELS, issueStatusNeedsNote, type AssistantIssueUpdate } from '@contracts/issueUpdate';
import { applyAssistantIssueUpdate } from '@/services/assistantIssueUpdate';

interface IssueUpdateCardProps {
  update: AssistantIssueUpdate;
  onDone: (message: string) => void;
  onCancel: () => void;
}

/** The confirm step for an issue change asked for in chat: nothing saves until Save is pressed. */
export function IssueUpdateCard({ update, onDone, onCancel }: IssueUpdateCardProps) {
  const [note, setNote] = useState(update.resolutionNote ?? '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const takesNote = update.status !== undefined && ISSUE_DONE_STATUSES.includes(update.status.to);
  const needsNote = issueStatusNeedsNote(update.status?.to);
  const changes = [
    update.status && `status to ${ISSUE_STATUS_LABELS[update.status.to]}`,
    update.priority && `priority to ${update.priority.to}`,
  ].filter(Boolean).join(' and ');

  async function save() {
    if (saving) return;
    setSaving(true);
    setError(null);
    try {
      await applyAssistantIssueUpdate(update, note);
      onDone(`Changed issue #${update.issueId} ${changes}. [Open Issues](/issues)`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update the issue.');
      setSaving(false);
    }
  }

  return (
    <div className="space-y-2 rounded-xl border border-[var(--info-border)] bg-[var(--bg)] p-3 text-xs">
      <p className="m-0 text-sm font-semibold text-[var(--info-ink)]">Update issue #{update.issueId}?</p>
      <p className="m-0 text-[var(--muted)]">{update.issueTitle}</p>
      {update.status && <p className="m-0 text-[var(--ink)]">Status: {ISSUE_STATUS_LABELS[update.status.from]} → {ISSUE_STATUS_LABELS[update.status.to]}</p>}
      {update.priority && <p className="m-0 text-[var(--ink)]">Priority: {update.priority.from} → {update.priority.to}</p>}
      {takesNote && (
        <label className="grid gap-1 text-[var(--muted)]">
          Resolution note{needsNote ? ' (required)' : ''}
          <textarea
            value={note}
            onChange={(event) => setNote(event.target.value)}
            maxLength={ISSUE_RESOLUTION_NOTE_MAX}
            disabled={saving}
            className="min-h-16 rounded-lg border border-[var(--line)] bg-[var(--panel)] px-2 py-1.5 text-base text-[var(--ink)] focus:border-[var(--accent)] focus:outline-none sm:text-xs"
          />
        </label>
      )}
      {error && <p role="alert" className="m-0 text-[var(--error-text)]">{error}</p>}
      <div className="flex flex-wrap gap-2 pt-1">
        <button type="button" onClick={() => void save()} disabled={saving || (needsNote && !note.trim())} className="rounded-lg bg-[var(--accent)] px-3 py-1.5 font-semibold text-[var(--accent-ink)] disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]">
          {saving ? 'Saving…' : 'Save'}
        </button>
        <button type="button" onClick={onCancel} disabled={saving} className="rounded-lg border border-[var(--line)] px-3 py-1.5 text-[var(--ink)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]">Cancel</button>
      </div>
    </div>
  );
}
