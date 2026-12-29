import { useState } from 'react';
import { Link } from 'react-router-dom';
import type { DuplicateGroup, DuplicatePerson } from '@contracts/crmDuplicates';
import { ConfirmationModal } from '@/components/app/ConfirmationModal';
import { ContactTypeChips } from './ContactTypeChips';
import { displayName, formatDay, formatMoney } from './contactDirectory';
import { formatPhone, profilePath } from './contactProfile';
import { keepProblem, MATCH_LABELS, savedContacts, suggestedKeeper } from './duplicates';
import { useSave } from './useSave';

interface GroupProps {
  group: DuplicateGroup;
  onMerge: (keepId: string, mergeIds: string[]) => Promise<void>;
  onDifferent: (keys: string[]) => Promise<void>;
}

/** One group of people who look the same: pick who to keep, then merge, or say they are different people. */
export function DuplicateGroupCard({ group, onMerge, onDifferent }: GroupProps) {
  const [keepKey, setKeepKey] = useState(() => suggestedKeeper(group)?.key ?? null);
  const [confirming, setConfirming] = useState(false);
  const { saving, error, run } = useSave();
  const contacts = savedContacts(group);
  const keep = contacts.find((person) => person.key === keepKey) ?? null;
  const others = contacts.filter((person) => person !== keep);
  const problem = contacts.length < 2 ? 'Only saved contacts can be merged. Open the buyer to add them as a contact first.' : keep && keepProblem(group, keep);
  const likely = group.strength === 'likely';

  const merge = () => {
    setConfirming(false);
    if (keep?.contactId) void run(() => onMerge(String(keep.contactId), others.map((person) => String(person.contactId))));
  };

  return (
    <li className="rounded-2xl border border-[var(--line)] bg-[var(--panel)]">
      <div className="flex flex-wrap items-center gap-2 border-b border-[var(--line)] px-4 py-2.5">
        <span className={`rounded-full border px-2 py-0.5 text-[0.7rem] font-semibold ${likely ? 'border-[var(--chip-warning-border)] bg-[var(--chip-warning-bg)] text-[var(--chip-warning-ink)]' : 'border-[var(--chip-neutral-border)] bg-[var(--chip-neutral-bg)] text-[var(--chip-neutral-ink)]'}`}>{likely ? 'Likely the same person' : 'Same name, check it'}</span>
        <span className="text-xs text-[var(--muted)]">{group.reasons.map((reason) => MATCH_LABELS[reason]).join(' · ')}</span>
      </div>
      <fieldset className="m-0 border-0 p-0" disabled={saving}>
        <legend className="sr-only">Contact to keep</legend>
        <ul className="m-0 list-none divide-y divide-[var(--line)] p-0">
          {group.people.map((person) => <PersonRow key={person.key} person={person} checked={person === keep} onPick={() => setKeepKey(person.key)} groupKey={group.key} />)}
        </ul>
      </fieldset>
      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--line)] px-4 py-3">
        <span className="min-w-0 flex-1 basis-60 text-xs text-[var(--muted)]">{problem ?? 'Moves the others’ history onto the contact you keep. You can undo it.'}</span>
        <span className="flex shrink-0 flex-wrap gap-2">
          <button type="button" disabled={saving} onClick={() => void run(() => onDifferent(group.people.map((person) => person.key)))} className="rounded-lg border border-[var(--line)] px-3.5 py-1.5 text-sm font-semibold text-[var(--ink)] hover:border-[var(--accent)] disabled:cursor-not-allowed disabled:opacity-45">Not the same person</button>
          <button type="button" disabled={saving || Boolean(problem) || !keep} onClick={() => setConfirming(true)} className="rounded-lg bg-[var(--accent)] px-3.5 py-1.5 text-sm font-semibold text-[var(--accent-ink)] disabled:cursor-not-allowed disabled:opacity-45">{saving ? 'Saving…' : contacts.length > 1 ? `Merge ${contacts.length}` : 'Merge'}</button>
        </span>
        {error ? <p role="alert" className="m-0 basis-full text-xs text-[var(--chip-danger-ink)]">{error}</p> : null}
      </div>
      <ConfirmationModal
        open={confirming && keep !== null}
        title={`Merge into ${keep ? displayName(keep) : ''}?`}
        message="Their notes, follow-ups, questions, leads, deals, wants, pickups, trade-ins and items move to the contact you keep. Its own details stay, and only blanks are filled in."
        bullets={others.map((person) => [displayName(person), person.name ? person.email : null].filter(Boolean).join(' · '))}
        confirmLabel="Merge"
        onConfirm={merge}
        onCancel={() => setConfirming(false)}
      />
    </li>
  );
}

function PersonRow({ person, checked, onPick, groupKey }: { person: DuplicatePerson; checked: boolean; onPick: () => void; groupKey: string }) {
  const name = displayName(person);
  const history = [
    person.contactId ? 'Saved contact' : 'From orders only', person.soldCount ? `sold us ${person.soldCount}` : null,
    person.boughtCount ? `bought ${person.boughtCount} for ${formatMoney(person.spent)}` : null, person.lastPurchase ? `last ${formatDay(person.lastPurchase)}` : null,
  ];
  const details = (
    <span className="min-w-0 flex-1">
      <span className="flex flex-wrap items-center gap-2">
        <span className="text-sm font-semibold text-[var(--ink)] [overflow-wrap:anywhere]">{name}</span>
        <ContactTypeChips types={person.types} />
        {checked ? <span className="text-[0.7rem] font-semibold text-[var(--accent)]">Keep</span> : null}
      </span>
      <span className="mt-0.5 block text-xs text-[var(--muted)] [overflow-wrap:anywhere]">{[person.email, person.phone ? formatPhone(person.phone) : null, person.location].filter(Boolean).join(' · ') || 'No email or phone'}</span>
      <span className="mt-0.5 block text-xs text-[var(--muted)]">{history.filter(Boolean).join(' · ')}</span>
    </span>
  );
  return (
    <li className={`flex items-start gap-3 px-4 py-3 ${checked ? 'bg-[var(--panel-soft)]' : ''}`}>
      {person.contactId ? (
        <label className="flex min-w-0 flex-1 cursor-pointer items-start gap-3">
          <input type="radio" name={`keep-${groupKey}`} checked={checked} onChange={onPick} className="mt-1 accent-[var(--accent)]" aria-label={`Keep ${[name, person.name ? person.email : null].filter(Boolean).join(', ')}`} />
          {details}
        </label>
      ) : <span className="flex min-w-0 flex-1 pl-7">{details}</span>}
      <Link to={profilePath({ contactId: person.contactId, buyer: { key: person.key.slice(2) } }) ?? ''} aria-label={`Open ${name}`} className="shrink-0 text-xs font-semibold text-[var(--accent)]">Open</Link>
    </li>
  );
}
