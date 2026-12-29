import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import type { ContactMerge, DuplicatesResult } from '@contracts/crmDuplicates';
import { hasFullAccessRole } from '@/auth/roleAccess';
import { AppPageLayout } from '@/components/app/AppPageLayout';
import { WorkflowPageHeader } from '@/components/app/WorkflowPageHeader';
import { crmAppApi } from '@/services/app-api';
import type { UserRole } from '@/stores/auth/authTypes';
import { formatDay } from './contactDirectory';
import { CRM_CONTACTS_PATH } from './contactProfile';
import { DuplicateGroupCard } from './DuplicateGroupCard';
import { mergeLabel } from './duplicates';
import { useSave } from './useSave';

const NOTE = 'rounded-2xl border border-[var(--line)] bg-[var(--panel)] px-5 py-10 text-center text-sm text-[var(--muted)]';
const BUTTON = 'rounded-lg border border-[var(--line)] px-3.5 py-1.5 text-sm font-semibold text-[var(--ink)] hover:border-[var(--accent)] disabled:cursor-not-allowed disabled:opacity-45';

/** Signal Path CRM: people who look like the same person. Nothing merges until someone here says so. */
export function DuplicatesPage({ currentUserRole }: { currentUserRole: UserRole }) {
  const fullAccess = hasFullAccessRole(currentUserRole);
  const navigate = useNavigate();
  const [data, setData] = useState<DuplicatesResult | 'not-set-up' | null>(null);
  const [failed, setFailed] = useState(false);
  const [strength, setStrength] = useState<'all' | 'likely' | 'possible'>('all');

  const load = useCallback(async () => {
    try {
      setData((await crmAppApi.listCrmDuplicates()) ?? 'not-set-up');
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, []);
  useEffect(() => { if (fullAccess) void load(); }, [fullAccess, load]);

  if (!fullAccess) {
    return (
      <AppPageLayout>
        <WorkflowPageHeader eyebrow="CRM" title="Possible duplicates" />
        <p className={NOTE}>Customer data is limited to admin, owner and developer accounts.</p>
      </AppPageLayout>
    );
  }

  const result = data === 'not-set-up' ? null : data;
  const groups = result?.groups ?? [];
  const { likely, possible } = result?.found ?? { likely: 0, possible: 0 };
  const counts = { all: likely + possible, likely, possible };
  const shown = groups.filter((group) => strength === 'all' || group.strength === strength);
  // The save went through even if the list can't reload, so a failed reload is shown on its own.
  const merge = async (keepId: string, mergeIds: string[]) => { await crmAppApi.mergeCrmContacts(keepId, mergeIds); await load(); };
  const markDifferent = async (keys: string[]) => { await crmAppApi.markCrmPeopleDifferent(keys); await load(); };
  const undo = async (mergeId: string) => { await crmAppApi.undoCrmMerge(mergeId); await load(); };

  return (
    <AppPageLayout>
      <WorkflowPageHeader
        eyebrow="CRM"
        title="Possible duplicates"
        detail={result ? `${counts.all} group${counts.all === 1 ? '' : 's'} · ${likely} likely` : undefined}
        actions={<button type="button" onClick={() => navigate(CRM_CONTACTS_PATH)} className={BUTTON}>← Contacts</button>}
      />

      {failed ? (
        <div className={NOTE} role="alert">
          <p className="m-0">Duplicates could not load. The database may be busy; try again in a moment.</p>
          <button type="button" onClick={() => { setFailed(false); void load(); }} className={`mt-4 ${BUTTON}`}>Try again</button>
        </div>
      ) : data === null ? (
        <p className={NOTE}>Checking contacts…</p>
      ) : data === 'not-set-up' ? (
        <p className={NOTE}>The duplicate check isn’t set up on this server yet.</p>
      ) : groups.length === 0 ? (
        <p className={NOTE}>No duplicates found.</p>
      ) : (
        <>
          <div role="group" aria-label="Match strength" className="flex flex-wrap gap-1.5">
            {([['all', 'All'], ['likely', 'Likely'], ['possible', 'Name only']] as const).map(([key, label]) => (
              <button
                key={key}
                type="button"
                aria-pressed={strength === key}
                onClick={() => setStrength(key)}
                className={`rounded-full border px-3 py-1 text-sm font-semibold transition ${strength === key ? 'border-[var(--accent)] bg-[var(--accent-soft-bg)] text-[var(--accent)]' : 'border-[var(--line)] text-[var(--muted)] hover:text-[var(--ink)]'}`}
              >
                {label} <span className="font-normal opacity-70">{counts[key]}</span>
              </button>
            ))}
          </div>
          <ul className="m-0 flex list-none flex-col gap-3 p-0">
            {shown.map((group) => <DuplicateGroupCard key={group.key} group={group} onMerge={merge} onDifferent={markDifferent} />)}
          </ul>
        </>
      )}

      {result && result.recentMerges.length > 0 ? (
        <section className="rounded-2xl border border-[var(--line)] bg-[var(--panel)]" aria-labelledby="recent-merges">
          <h3 id="recent-merges" className="m-0 border-b border-[var(--line)] px-4 py-3 text-sm font-semibold text-[var(--ink)]">Recently merged</h3>
          <ul className="m-0 list-none divide-y divide-[var(--line)] p-0">
            {result.recentMerges.map((entry) => <MergeRow key={entry.id} merge={entry} onUndo={undo} />)}
          </ul>
        </section>
      ) : null}

      {result ? <p className="m-0 text-xs text-[var(--muted)]">Checked all {result.checked.contacts.toLocaleString()} contacts and {result.checked.buyers.toLocaleString()} buyers.{counts.all > groups.length ? ` Showing the first ${groups.length} groups, likely ones first; the rest appear as you work through these.` : ''}</p> : null}
    </AppPageLayout>
  );
}

function MergeRow({ merge, onUndo }: { merge: ContactMerge; onUndo: (mergeId: string) => Promise<void> }) {
  const { saving, error, run } = useSave();
  return (
    <li className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
      <span className="min-w-0 flex-1 basis-60">
        <span className="block text-sm text-[var(--ink)] [overflow-wrap:anywhere]">{mergeLabel(merge)}</span>
        <span className="block text-xs text-[var(--muted)] [overflow-wrap:anywhere]">{formatDay(merge.mergedAt)} by {merge.mergedBy}</span>
      </span>
      <button type="button" disabled={saving} onClick={() => void run(() => onUndo(merge.id))} aria-label={`Undo merging ${mergeLabel(merge)}`} className={BUTTON}>{saving ? 'Undoing…' : 'Undo'}</button>
      {error ? <p role="alert" className="m-0 basis-full text-xs text-[var(--chip-danger-ink)]">{error}</p> : null}
    </li>
  );
}
