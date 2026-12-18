import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { hasFullAccessRole } from '@/auth/roleAccess';
import { AppPageLayout } from '@/components/app/AppPageLayout';
import { WorkflowPageHeader } from '@/components/app/WorkflowPageHeader';
import { crmAppApi } from '@/services/app-api';
import type { BuyerRow, CrmContactRow } from '@/services/app-api/crm';
import type { UserRole } from '@/stores/auth/authTypes';
import { ContactTypeChips } from './ContactTypeChips';
import { buildDirectory, displayName, formatDay, formatMoney, type DirectoryEntry } from './contactDirectory';
import { CRM_CONTACTS_PATH, formatPhone } from './contactProfile';
import { findDuplicates, MATCH_LABELS, suggestedKeeper, type DuplicateGroup } from './duplicates';

/** Signal Path CRM: people who look like the same person. Finding is read-only; Merge is off until there is a merge route. */
export function DuplicatesPage({ currentUserRole }: { currentUserRole: UserRole }) {
  const fullAccess = hasFullAccessRole(currentUserRole);
  const navigate = useNavigate();
  const [data, setData] = useState<{ contacts: CrmContactRow[]; buyers: BuyerRow[] } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [strength, setStrength] = useState<'all' | 'likely' | 'possible'>('all');

  useEffect(() => {
    if (!fullAccess) return;
    let cancelled = false;
    setError(null);
    setData(null);
    Promise.all([
      crmAppApi.listCrmContacts('', 200),
      crmAppApi.getBuyers({}).then((result) => result.buyers).catch(() => [] as BuyerRow[]),
    ])
      .then(([contacts, buyers]) => { if (!cancelled) setData({ contacts, buyers }); })
      .catch(() => { if (!cancelled) setError('Contacts could not load. The database may be busy; try again in a moment.'); });
    return () => { cancelled = true; };
  }, [attempt, fullAccess]);

  const groups = useMemo(() => (data ? findDuplicates(buildDirectory(data.contacts, data.buyers)) : []), [data]);
  const shown = useMemo(() => groups.filter((group) => strength === 'all' || group.strength === strength), [groups, strength]);
  const likely = groups.filter((group) => group.strength === 'likely').length;

  if (!fullAccess) {
    return (
      <AppPageLayout>
        <WorkflowPageHeader eyebrow="CRM" title="Possible duplicates" />
        <p className="rounded-2xl border border-[var(--line)] bg-[var(--panel)] px-5 py-10 text-center text-sm text-[var(--muted)]">Customer data is limited to admin, owner and developer accounts.</p>
      </AppPageLayout>
    );
  }

  const back = (
    <button type="button" onClick={() => navigate(CRM_CONTACTS_PATH)} className="inline-flex items-center rounded-lg border border-[var(--line)] px-3.5 py-1.5 text-sm font-semibold text-[var(--ink)] hover:border-[var(--accent)]">← Contacts</button>
  );

  return (
    <AppPageLayout>
      <WorkflowPageHeader eyebrow="CRM" title="Possible duplicates" detail={data ? `${groups.length} group${groups.length === 1 ? '' : 's'} · ${likely} likely` : undefined} actions={back} />

      {error ? (
        <div className="rounded-2xl border border-[var(--line)] bg-[var(--panel)] px-5 py-10 text-center text-sm text-[var(--muted)]">
          <p className="m-0">{error}</p>
          <button type="button" onClick={() => setAttempt((n) => n + 1)} className="mt-4 rounded-lg border border-[var(--line)] px-4 py-2 font-semibold text-[var(--ink)] hover:border-[var(--accent)]">Try again</button>
        </div>
      ) : data === null ? (
        <p className="rounded-2xl border border-[var(--line)] bg-[var(--panel)] px-5 py-10 text-center text-sm text-[var(--muted)]">Checking contacts…</p>
      ) : groups.length === 0 ? (
        <p className="rounded-2xl border border-[var(--line)] bg-[var(--panel)] px-5 py-10 text-center text-sm text-[var(--muted)]">No duplicates found.</p>
      ) : (
        <>
          <div role="tablist" aria-label="Match strength" className="flex flex-wrap gap-1.5">
            {([['all', 'All'], ['likely', 'Likely'], ['possible', 'Name only']] as const).map(([key, label]) => (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={strength === key}
                onClick={() => setStrength(key)}
                className={`rounded-full border px-3 py-1 text-sm font-semibold transition ${strength === key ? 'border-[var(--accent)] bg-[var(--accent-soft-bg)] text-[var(--accent)]' : 'border-[var(--line)] text-[var(--muted)] hover:text-[var(--ink)]'}`}
              >
                {label} <span className="font-normal opacity-70">{key === 'all' ? groups.length : groups.filter((group) => group.strength === key).length}</span>
              </button>
            ))}
          </div>
          <ul className="m-0 flex list-none flex-col gap-3 p-0">
            {shown.map((group) => <GroupCard key={group.key} group={group} />)}
          </ul>
        </>
      )}

      <p className="m-0 text-xs text-[var(--muted)]">
        Checks the {data ? `${data.contacts.length} contacts and ${data.buyers.length} buyers` : 'contacts and buyers'} the app loads at once; a full check across everyone needs a server route (Jarret). Merging is off: it needs a merge route that moves notes, follow-ups and emails onto the record you keep.
      </p>
    </AppPageLayout>
  );
}

function GroupCard({ group }: { group: DuplicateGroup }) {
  const [keep, setKeep] = useState(() => suggestedKeeper(group).key);
  const likely = group.strength === 'likely';
  return (
    <li className="rounded-2xl border border-[var(--line)] bg-[var(--panel)]">
      <div className="flex flex-wrap items-center gap-2 border-b border-[var(--line)] px-4 py-2.5">
        <span className={`rounded-full border px-2 py-0.5 text-[0.7rem] font-semibold ${likely ? 'border-[var(--chip-warning-border)] bg-[var(--chip-warning-bg)] text-[var(--chip-warning-ink)]' : 'border-[var(--chip-neutral-border)] bg-[var(--chip-neutral-bg)] text-[var(--chip-neutral-ink)]'}`}>{likely ? 'Likely the same person' : 'Same name, check it'}</span>
        <span className="text-xs text-[var(--muted)]">{group.reasons.map((reason) => MATCH_LABELS[reason]).join(' · ')}</span>
      </div>
      <fieldset className="m-0 border-0 p-0">
        <legend className="sr-only">Record to keep</legend>
        <ul className="m-0 list-none divide-y divide-[var(--line)] p-0">
          {group.entries.map((entry) => <RecordRow key={entry.key} entry={entry} checked={keep === entry.key} onPick={() => setKeep(entry.key)} groupKey={group.key} />)}
        </ul>
      </fieldset>
      <div className="flex items-center justify-between gap-3 border-t border-[var(--line)] px-4 py-3">
        <span className="text-xs text-[var(--muted)]">Keeps the picked record and moves the others' history onto it.</span>
        <button type="button" disabled title="Needs a merge route (Jarret)" className="shrink-0 cursor-not-allowed rounded-lg bg-[var(--accent)] px-3.5 py-1.5 text-sm font-semibold text-[var(--accent-ink)] opacity-45">Merge {group.entries.length}</button>
      </div>
    </li>
  );
}

function RecordRow({ entry, checked, onPick, groupKey }: { entry: DirectoryEntry; checked: boolean; onPick: () => void; groupKey: string }) {
  const phone = entry.buyer?.phone ? formatPhone(entry.buyer.phone) : null;
  return (
    <li>
      <label className={`flex cursor-pointer items-start gap-3 px-4 py-3 transition hover:bg-[var(--panel-soft)] ${checked ? 'bg-[var(--panel-soft)]' : ''}`}>
        <input type="radio" name={`keep-${groupKey}`} checked={checked} onChange={onPick} className="mt-1 accent-[var(--accent)]" aria-label={`Keep ${displayName(entry)}`} />
        <span className="min-w-0 flex-1">
          <span className="flex flex-wrap items-center gap-2">
            <span className="text-sm font-semibold text-[var(--ink)]">{displayName(entry)}</span>
            <ContactTypeChips types={entry.types} />
            {checked ? <span className="text-[0.7rem] font-semibold text-[var(--accent)]">Keep</span> : null}
          </span>
          <span className="mt-0.5 block text-xs text-[var(--muted)] [overflow-wrap:anywhere]">{[entry.email, phone, entry.location].filter(Boolean).join(' · ') || 'No email or phone'}</span>
          <span className="mt-0.5 block text-xs text-[var(--muted)]">
            {[entry.contactId ? 'Saved contact' : 'From orders only', entry.soldCount ? `sold us ${entry.soldCount}` : null, entry.boughtCount ? `bought ${formatMoney(entry.spent)}` : null, entry.lastPurchase ? `last ${formatDay(entry.lastPurchase)}` : null].filter(Boolean).join(' · ')}
          </span>
        </span>
      </label>
    </li>
  );
}
