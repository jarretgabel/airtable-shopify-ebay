import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { PAGE_DEFINITIONS } from '@/auth/pages';
import { hasFullAccessRole } from '@/auth/roleAccess';
import { AppPageLayout } from '@/components/app/AppPageLayout';
import { WorkflowPageHeader } from '@/components/app/WorkflowPageHeader';
import { crmAppApi } from '@/services/app-api';
import type { BuyerRow } from '@/services/app-api/crm';
import { useAuthStore } from '@/stores/auth/authStore';
import type { UserRole } from '@/stores/auth/authTypes';
import { ContactPanel } from './ContactPanel';
import { buildDirectory, initials, type DirectoryEntry } from './contactDirectory';
import { loadOpenFollowUps } from './followUpData';
import { followUpPath } from './followUpDraft';
import { bucketFollowUps, dueLabel, followUpWho, type FollowUpRow } from './followUpList';
import { personName } from './noteDraft';
import { useFollowUpDone, type FollowUpDone } from './useFollowUpDone';

const UPCOMING_DAYS = 14;

interface LoadedData {
  rows: FollowUpRow[];
  directory: DirectoryEntry[];
  upcomingPartial: boolean;
}

/** Signal Path CRM: every open follow-up that is late, due today or coming up in the next two weeks, each with one click to mark it done. */
export function FollowUpsPage({ currentUserRole }: { currentUserRole: UserRole }) {
  const fullAccess = hasFullAccessRole(currentUserRole);
  const navigate = useNavigate();
  const [data, setData] = useState<LoadedData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [openContactId, setOpenContactId] = useState<string | null>(null);
  const [now] = useState(() => new Date());

  useEffect(() => {
    if (!fullAccess) return;
    let cancelled = false;
    setError(null);
    setData(null);
    (async () => {
      const [{ rows, partial }, contacts, buyers] = await Promise.all([
        loadOpenFollowUps(UPCOMING_DAYS),
        crmAppApi.listCrmContacts('', 200),
        crmAppApi.getBuyers({}).then((result) => result.buyers).catch(() => [] as BuyerRow[]),
      ]);
      if (cancelled) return;
      setData({ rows, directory: buildDirectory(contacts, buyers), upcomingPartial: partial });
    })().catch(() => { if (!cancelled) setError('Follow-ups could not load. The database may be busy; try again in a moment.'); });
    return () => { cancelled = true; };
  }, [attempt, fullAccess]);

  const removeRow = useCallback((id: string) => setData((current) => current && { ...current, rows: current.rows.filter((row) => row.id !== id) }), []);
  const done = useFollowUpDone(removeRow);
  const buckets = useMemo(() => bucketFollowUps(data?.rows ?? [], now), [data, now]);
  const openEntry = useMemo<DirectoryEntry | null>(() => {
    if (!openContactId || !data) return null;
    const found = data.directory.find((entry) => entry.contactId === openContactId);
    if (found) return found;
    const row = data.rows.find((item) => item.contactId === openContactId);
    return {
      key: `c:${openContactId}`, contactId: openContactId, name: row?.name ?? null, email: row?.email ?? null, location: null,
      types: ['contact'], soldCount: 0, boughtCount: 0, spent: 0, lastPurchase: null, openFollowUps: 0, buyer: null,
    };
  }, [data, openContactId]);
  // Buyers who aren't saved contacts have a null contactId too, so null must never match.
  const entryFor = useCallback((contactId: string | null) => (contactId ? data?.directory.find((entry) => entry.contactId === contactId) : null) ?? null, [data]);

  /** Shows a changed name in the list, without the page going back to "Loading". */
  const reload = useCallback(async () => {
    const [{ rows, partial }, contacts] = await Promise.all([loadOpenFollowUps(UPCOMING_DAYS), crmAppApi.listCrmContacts('', 200)]);
    setData((current) => current && { rows, directory: buildDirectory(contacts, current.directory.flatMap((entry) => entry.buyer ?? [])), upcomingPartial: partial });
  }, []);
  const openRow = useCallback((row: FollowUpRow) => { if (row.dealId || row.leadKey) navigate(followUpPath(row)); else setOpenContactId(row.contactId); }, [navigate]);
  const closePanel = useCallback(() => setOpenContactId(null), []);
  const openItemSearch = useCallback((term: string) => {
    navigate(`${PAGE_DEFINITIONS.inventory.path}?inventoryDirectorySearch=${encodeURIComponent(term)}`);
  }, [navigate]);

  const contactsButton = (
    <button
      type="button"
      onClick={() => navigate(PAGE_DEFINITIONS.people.path)}
      className="rounded-lg border border-[var(--line)] bg-[var(--panel)] px-3 py-1.5 text-sm font-semibold text-[var(--muted)] transition hover:border-[var(--accent)] hover:text-[var(--ink)]"
    >
      All contacts
    </button>
  );

  if (!fullAccess) {
    return (
      <AppPageLayout>
        <WorkflowPageHeader eyebrow="CRM" title="Follow-ups" />
        <p className="rounded-2xl border border-[var(--line)] bg-[var(--panel)] px-5 py-10 text-center text-sm text-[var(--muted)]">Customer data is limited to admin, owner and developer accounts.</p>
      </AppPageLayout>
    );
  }

  const total = buckets.overdue.length + buckets.today.length + buckets.upcoming.length;
  const detail = data
    ? [`${buckets.overdue.length} late`, `${buckets.today.length} due today`, `${buckets.upcoming.length} coming up`].join(' · ')
    : undefined;

  return (
    <AppPageLayout>
      <WorkflowPageHeader eyebrow="CRM" title="Follow-ups" detail={detail} actions={contactsButton} />

      {done.error ? <p role="alert" className="m-0 text-sm text-[var(--chip-danger-ink)]">{done.error}</p> : null}
      {done.message ? <p role="status" className="m-0 text-sm text-[var(--muted)]">{done.message}</p> : null}

      {error ? (
        <div className="rounded-2xl border border-[var(--line)] bg-[var(--panel)] px-5 py-10 text-center text-sm text-[var(--muted)]">
          <p className="m-0">{error}</p>
          <button type="button" onClick={() => setAttempt((n) => n + 1)} className="mt-4 rounded-lg border border-[var(--line)] px-4 py-2 font-semibold text-[var(--ink)] hover:border-[var(--accent)]">Try again</button>
        </div>
      ) : data === null ? (
        <p className="rounded-2xl border border-[var(--line)] bg-[var(--panel)] px-5 py-10 text-center text-sm text-[var(--muted)]">Loading follow-ups…</p>
      ) : total === 0 ? (
        <div className="rounded-2xl border border-[var(--line)] bg-[var(--panel)] px-5 py-12 text-center">
          <span className="mx-auto inline-flex h-11 w-11 items-center justify-center rounded-full bg-[var(--chip-success-bg)] text-[var(--chip-success-ink)]" aria-hidden="true">
            <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>
          </span>
          <h3 data-own-color className="mb-1 mt-3 font-display text-xl text-[var(--ink)]">All caught up</h3>
          <p className="m-0 text-sm text-[var(--muted)]">No follow-ups are late, due today or due in the next {UPCOMING_DAYS} days.</p>
        </div>
      ) : (
        <div className="space-y-5">
          <FollowUpSection title="Late" tone="late" rows={buckets.overdue} now={now} entryFor={entryFor} onOpen={openRow} done={done} />
          <FollowUpSection title="Due today" tone="today" rows={buckets.today} now={now} entryFor={entryFor} onOpen={openRow} done={done} />
          <FollowUpSection title={`Next ${UPCOMING_DAYS} days`} tone="upcoming" rows={buckets.upcoming} now={now} entryFor={entryFor} onOpen={openRow} done={done} />
        </div>
      )}

      {data ? (
        <p className="m-0 text-xs text-[var(--muted)]">
          Add one from a deal, a lead or a contact.
          {data.upcomingPartial ? ` There are a lot open, so "Next ${UPCOMING_DAYS} days" may be missing some.` : ''}
        </p>
      ) : null}

      {openEntry ? <ContactPanel entry={openEntry} onClose={closePanel} onOpenItem={openItemSearch} onSaved={reload} /> : null}
    </AppPageLayout>
  );
}

type Tone = 'late' | 'today' | 'upcoming';

const TONE_CHIP: Record<Tone, string> = {
  late: 'border-[var(--chip-danger-border)] bg-[var(--chip-danger-bg)] text-[var(--chip-danger-ink)]',
  today: 'border-[var(--accent)] bg-[var(--accent-soft-bg)] text-[var(--accent)]',
  upcoming: 'border-[var(--chip-neutral-border)] bg-[var(--chip-neutral-bg)] text-[var(--chip-neutral-ink)]',
};

const TONE_BAR: Record<Tone, string> = {
  late: 'before:bg-[var(--chip-danger-ink)]',
  today: 'before:bg-[var(--accent)]',
  upcoming: 'before:bg-transparent',
};

function FollowUpSection({ title, tone, rows, now, entryFor, onOpen, done }: {
  title: string;
  tone: Tone;
  rows: FollowUpRow[];
  now: Date;
  entryFor: (contactId: string | null) => DirectoryEntry | null;
  onOpen: (row: FollowUpRow) => void;
  done: FollowUpDone;
}) {
  const users = useAuthStore((state) => state.users);
  if (rows.length === 0) return null;
  return (
    <section aria-label={title}>
      <h3 data-own-color className="mb-2 flex items-center gap-2 text-[0.72rem] font-bold uppercase tracking-[0.12em] text-[var(--heading-ink)]">
        {title}
        <span className={`rounded-full border px-1.5 text-[0.68rem] ${TONE_CHIP[tone]}`}>{rows.length}</span>
      </h3>
      <ul className="m-0 list-none divide-y divide-[var(--line)] overflow-hidden rounded-2xl border border-[var(--line)] bg-[var(--panel)] p-0">
        {rows.map((row) => {
          const entry = entryFor(row.contactId);
          const name = entry?.name ?? row.name ?? null;
          const who = followUpWho({ ...row, name });
          const about = row.title && row.title !== who ? `${row.dealId ? 'Deal' : 'Lead'}: ${row.title}` : null;
          const extra = [about, name ? row.email : null, row.owner ? `For ${personName(users, row.owner)}` : null].filter(Boolean).join(' · ');
          const due = new Date(row.dueAt);
          return (
            <li key={row.id} className="flex items-center gap-3 pr-4">
              <button
                type="button"
                onClick={() => onOpen(row)}
                aria-label={`Open ${who}`}
                className={`relative grid min-w-0 flex-1 grid-cols-[minmax(0,1fr)] items-center gap-2 px-5 sm:grid-cols-[minmax(0,1fr)_auto] sm:gap-4 py-3.5 text-left transition before:absolute before:inset-y-2 before:left-0 before:w-[3px] before:rounded-full hover:bg-[var(--panel-soft)] ${TONE_BAR[tone]}`}
              >
                <span className="flex min-w-0 items-start gap-3">
                  <span className="mt-0.5 inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[var(--accent-soft-bg)] text-xs font-bold uppercase text-[var(--accent)]">{entry ? initials(entry) : who.slice(0, 2)}</span>
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-semibold text-[var(--ink)]">{who}</span>
                    <span className={`block text-sm ${row.note ? 'text-[var(--ink)] opacity-85' : 'italic text-[var(--muted)]'}`}>{row.note || 'No note'}</span>
                    {extra ? <span className="block truncate text-xs text-[var(--muted)]">{extra}</span> : null}
                  </span>
                </span>
                <span className="flex flex-wrap items-center gap-2 pl-12 sm:flex-col sm:items-end sm:gap-1 sm:pl-0">
                  <span className={`whitespace-nowrap rounded-full border px-2.5 py-0.5 text-xs font-semibold ${TONE_CHIP[tone]}`}>{dueLabel(row.dueAt, now)}</span>
                  <span className="whitespace-nowrap text-xs text-[var(--muted)]">
                    {due.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })} · {due.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}
                  </span>
                </span>
              </button>
              <button
                type="button"
                onClick={() => done.mark(row, who)}
                disabled={done.savingId !== null}
                aria-label={`Mark done: ${who}`}
                className="shrink-0 rounded-lg border border-[var(--accent)] px-3 py-1.5 text-sm font-semibold text-[var(--accent)] hover:bg-[var(--accent-soft-bg)] disabled:cursor-not-allowed disabled:opacity-45"
              >
                {done.savingId === row.id ? 'Saving…' : 'Done'}
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
