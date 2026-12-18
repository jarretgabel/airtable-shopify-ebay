import { useState } from 'react';
import type { AssistantStatusChange } from '@contracts/usedGearWorkflowStatuses';
import { buildWorkflowStatusMoveConfirmation } from '@/hooks/useWorkflowStatusMove';
import { applyAssistantStatusChange } from '@/services/assistantStatusChange';
import { getCurrentUser } from '@/stores/auth/authContextHelpers';
import { useAuthStore } from '@/stores/auth/authStore';

interface StatusChangeCardProps {
  change: AssistantStatusChange;
  onDone: (message: string) => void;
  onCancel: () => void;
}

/** The confirm step for a status change asked for in chat: nothing moves until Move is pressed. */
export function StatusChangeCard({ change, onDone, onCancel }: StatusChangeCardProps) {
  const userName = useAuthStore((state) => getCurrentUser(state.users, state.currentUserId)?.name ?? '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const confirmation = buildWorkflowStatusMoveConfirmation(change.from, change.to, [], false);
  const itemLabel = `${change.itemTitle}${change.sku ? ` (SKU ${change.sku})` : ''}`;

  async function move() {
    if (saving) return;
    setSaving(true);
    setError(null);
    try {
      const { path } = await applyAssistantStatusChange(change, userName);
      onDone(`Moved ${itemLabel} to ${change.to}. [Open it](${path})`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to change the status.');
      setSaving(false);
    }
  }

  return (
    <div className="space-y-2 rounded-xl border border-sky-700 bg-slate-950 p-3 text-xs">
      <p className="m-0 text-sm font-semibold text-sky-200">{confirmation.title}</p>
      <p className="m-0 text-slate-300">{itemLabel}</p>
      <p className="m-0 text-slate-400">{confirmation.message}</p>
      {confirmation.bullets?.map((bullet) => <p key={bullet} className="m-0 text-amber-300">{bullet}</p>)}
      {error && <p role="alert" className="m-0 text-red-300">{error}</p>}
      <div className="flex flex-wrap gap-2 pt-1">
        <button type="button" onClick={() => void move()} disabled={saving} className="rounded-lg bg-sky-600 px-3 py-1.5 font-semibold text-white disabled:opacity-50">
          {saving ? 'Moving…' : confirmation.confirmLabel}
        </button>
        <button type="button" onClick={onCancel} disabled={saving} className="rounded-lg border border-slate-600 px-3 py-1.5 text-slate-200">Cancel</button>
      </div>
    </div>
  );
}
