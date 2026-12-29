import { useCallback, useEffect, useMemo, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { PAGE_DEFINITIONS } from '@/auth/pages';
import { hasFullAccessRole } from '@/auth/roleAccess';
import { AppPageLayout } from '@/components/app/AppPageLayout';
import { WorkflowPageHeader } from '@/components/app/WorkflowPageHeader';
import { PeopleTab } from '@/components/PeopleTab';
import { crmAppApi } from '@/services/app-api';
import type { BuyerRow, CrmContactRow } from '@/services/app-api/crm';
import type { UserRole } from '@/stores/auth/authTypes';
import { ContactPanel } from './ContactPanel';
import { ProfileDrawer } from './ContactProfileForm';
import { contactInput, CRM_CONTACTS_PATH } from './contactProfile';
import { ContactTypeChips } from './ContactTypeChips';
import { countTags, CUSTOMER_TAGS, customerTags, TAG_HINTS, TAG_LABELS, type CustomerTag } from './customerTags';
import { CRM_DUPLICATES_PATH, findDuplicates } from './duplicates';
import { buildDirectory, displayName, filterDirectory, formatDay, formatMoney, initials, type DirectoryEntry, type DirectoryFilter } from './contactDirectory';

export const CONTACT_SEARCH_PARAM = 'contactSearch';
const VIEW_KEY = 'signalPath.contactsView';

const FILTERS: Array<{ value: DirectoryFilter; label: string }> = [
  { value: 'all', label: 'All' },
  { value: 'seller', label: 'Sellers' },
  { value: 'buyer', label: 'Buyers' },
  { value: 'follow-ups', label: 'Follow-ups' },
];

function useDebounced<T>(value: T, delay = 250): T {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const id = window.setTimeout(() => setDebounced(value), delay);
    return () => window.clearTimeout(id);
  }, [value, delay]);
  return debounced;
}

/** Signal Path CRM, step 1: every seller and buyer in one list, with a side panel per person. */
export function ContactsPage({ currentUserRole }: { currentUserRole: UserRole }) {
  const fullAccess = hasFullAccessRole(currentUserRole);
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const [view, setView] = useState<'directory' | 'reports'>(() => {
    try { return window.localStorage.getItem(VIEW_KEY) === 'reports' ? 'reports' : 'directory'; } catch { return 'directory'; }
  });
  const [search, setSearch] = useState(() => searchParams.get(CONTACT_SEARCH_PARAM) ?? '');
  const debouncedSearch = useDebounced(search.trim());
  const [filter, setFilter] = useState<DirectoryFilter>('all');
  const [contacts, setContacts] = useState<CrmContactRow[] | null>(null);
  const [buyers, setBuyers] = useState<BuyerRow[]>([]);
  const [totalContacts, setTotalContacts] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [openKey, setOpenKey] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [creating, setCreating] = useState(false);
  const [tag, setTag] = useState<CustomerTag | null>(null);
  const now = useMemo(() => new Date(), []);

  // A ⌘K search arrives as ?contactSearch=…
  const urlSearch = searchParams.get(CONTACT_SEARCH_PARAM);
  useEffect(() => {
    if (urlSearch !== null) setSearch(urlSearch);
  }, [urlSearch]);

  useEffect(() => {
    try { window.localStorage.setItem(VIEW_KEY, view); } catch { /* preference is optional */ }
  }, [view]);

  useEffect(() => {
    if (!fullAccess) return;
    crmAppApi.getSellersSummary(1).then((summary) => setTotalContacts(summary.totals.contacts)).catch(() => setTotalContacts(null));
  }, [fullAccess]);

  useEffect(() => {
    if (!fullAccess) return;
    let cancelled = false;
    setError(null);
    setContacts(null);
    Promise.all([
      crmAppApi.listCrmContacts(debouncedSearch),
      crmAppApi.getBuyers({ search: debouncedSearch || undefined }).then((result) => result.buyers).catch(() => [] as BuyerRow[]),
    ])
      .then(([contactRows, buyerRows]) => {
        if (cancelled) return;
        setContacts(contactRows);
        setBuyers(buyerRows);
      })
      .catch(() => { if (!cancelled) setError('Contacts could not load. The database may be busy; try again in a moment.'); });
    return () => { cancelled = true; };
  }, [attempt, debouncedSearch, fullAccess]);

  const directory = useMemo(() => buildDirectory(contacts ?? [], buyers), [contacts, buyers]);
  const counts = useMemo(() => Object.fromEntries(FILTERS.map(({ value }) => [value, filterDirectory(directory, value).length])) as Record<DirectoryFilter, number>, [directory]);
  const tagCounts = useMemo(() => countTags(directory, now), [directory, now]);
  const duplicateCount = useMemo(() => findDuplicates(directory).length, [directory]);
  const shown = useMemo(() => filterDirectory(directory, filter).filter((entry) => !tag || customerTags(entry, now).includes(tag)), [directory, filter, tag, now]);
  const openEntry = useMemo(() => directory.find((entry) => entry.key === openKey) ?? null, [directory, openKey]);

  const closePanel = useCallback(() => setOpenKey(null), []);
  /** Shows the new name in the list without closing the panel; someone who only bought from us now has a contact row. */
  const profileSaved = useCallback(async (contactId: string) => {
    setContacts(await crmAppApi.listCrmContacts(debouncedSearch));
    setOpenKey(`c:${contactId}`);
  }, [debouncedSearch]);
  const closeCreate = useCallback(() => setCreating(false), []);
  const openItemSearch = useCallback((term: string) => {
    navigate(`${PAGE_DEFINITIONS.inventory.path}?inventoryDirectorySearch=${encodeURIComponent(term)}`);
  }, [navigate]);

  function updateSearch(value: string) {
    setSearch(value);
    if (searchParams.has(CONTACT_SEARCH_PARAM)) {
      const next = new URLSearchParams(searchParams);
      next.delete(CONTACT_SEARCH_PARAM);
      setSearchParams(next, { replace: true });
    }
  }

  const viewToggle = (
    <div className="inline-flex rounded-lg border border-[var(--line)] bg-[var(--panel)] p-0.5 text-sm" role="tablist" aria-label="Contacts view">
      {(['directory', 'reports'] as const).map((option) => (
        <button
          key={option}
          type="button"
          role="tab"
          aria-selected={view === option}
          onClick={() => setView(option)}
          className={`rounded-md px-3 py-1.5 font-semibold transition ${view === option ? 'bg-[var(--accent)] text-[var(--accent-ink)]' : 'text-[var(--muted)] hover:text-[var(--ink)]'}`}
        >
          {option === 'directory' ? 'Directory' : 'Reports'}
        </button>
      ))}
    </div>
  );

  if (!fullAccess) {
    return (
      <AppPageLayout>
        <WorkflowPageHeader eyebrow="CRM" title="Contacts" />
        <p className="rounded-2xl border border-[var(--line)] bg-[var(--panel)] px-5 py-10 text-center text-sm text-[var(--muted)]">Customer data is limited to admin, owner and developer accounts.</p>
      </AppPageLayout>
    );
  }

  if (view === 'reports') {
    return (
      <AppPageLayout className="[overflow-anchor:none]">
        <WorkflowPageHeader eyebrow="CRM" title="Contacts" detail="Seller and customer reports" actions={viewToggle} />
        <PeopleTab currentUserRole={currentUserRole} embedded />
      </AppPageLayout>
    );
  }

  const detail = [
    totalContacts !== null ? `${totalContacts.toLocaleString('en-US')} contacts` : null,
    contacts ? `${counts.buyer} buyer${counts.buyer === 1 ? '' : 's'} shown` : null,
  ].filter(Boolean).join(' · ');

  return (
    <AppPageLayout>
      <WorkflowPageHeader
        eyebrow="CRM"
        title="Contacts"
        detail={detail || undefined}
        actions={(
          <div className="flex flex-wrap items-center gap-2">
            {viewToggle}
            <button
              type="button"
              onClick={() => { setOpenKey(null); setCreating(true); }}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--accent)] px-3.5 py-2 text-sm font-semibold text-[var(--accent-ink)] hover:brightness-110"
            >
              <span aria-hidden="true" className="text-base leading-none">+</span> New contact
            </button>
          </div>
        )}
      />

      <div className="flex flex-wrap items-center gap-3 rounded-xl border border-[var(--line)] bg-[var(--panel-soft)] p-3">
        <label className="flex min-w-[16rem] flex-1 items-center gap-2 rounded-lg border border-[var(--line)] bg-[var(--bg)] px-3 py-2 focus-within:border-[var(--accent)]">
          <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0 text-[var(--muted)]" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>
          <input
            type="search"
            value={search}
            onChange={(event) => updateSearch(event.target.value)}
            placeholder="Search name, email or phone"
            aria-label="Search contacts"
            className="w-full bg-transparent text-sm text-[var(--ink)] outline-none placeholder:text-[var(--muted)]"
          />
        </label>
        <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Contact type">
          {FILTERS.map(({ value, label }) => (
            <button
              key={value}
              type="button"
              role="tab"
              aria-selected={filter === value}
              onClick={() => setFilter(value)}
              className={`rounded-full border px-3 py-1.5 text-sm font-semibold transition ${filter === value ? 'border-[var(--accent)] bg-[var(--accent-soft-bg)] text-[var(--accent)]' : 'border-[var(--line)] text-[var(--muted)] hover:text-[var(--ink)]'}`}
            >
              {label}{contacts ? <span className="ml-1.5 font-normal opacity-70">{counts[value]}</span> : null}
            </button>
          ))}
        </div>
        {contacts ? (
          <div className="flex w-full flex-wrap items-center gap-1.5" role="group" aria-label="Customer tags">
            <span className="mr-1 text-xs font-semibold text-[var(--muted)]">Tags</span>
            {CUSTOMER_TAGS.map((key) => (
              <button
                key={key}
                type="button"
                aria-pressed={tag === key}
                title={TAG_HINTS[key]}
                onClick={() => setTag((current) => (current === key ? null : key))}
                className={`rounded-full border px-2.5 py-1 text-xs font-semibold transition ${tag === key ? 'border-[var(--accent)] bg-[var(--accent-soft-bg)] text-[var(--accent)]' : 'border-[var(--line)] text-[var(--muted)] hover:text-[var(--ink)]'}`}
              >
                {TAG_LABELS[key]} <span className="font-normal opacity-70">{tagCounts[key]}</span>
              </button>
            ))}
            {duplicateCount > 0 ? (
              <button type="button" onClick={() => navigate(CRM_DUPLICATES_PATH)} className="ml-auto rounded-full border border-[var(--chip-warning-border)] bg-[var(--chip-warning-bg)] px-2.5 py-1 text-xs font-semibold text-[var(--chip-warning-ink)] hover:brightness-110">
                {duplicateCount} possible duplicate{duplicateCount === 1 ? '' : 's'} →
              </button>
            ) : null}
          </div>
        ) : null}
      </div>

      {error ? (
        <div className="rounded-2xl border border-[var(--line)] bg-[var(--panel)] px-5 py-10 text-center text-sm text-[var(--muted)]">
          <p className="m-0">{error}</p>
          <button type="button" onClick={() => setAttempt((n) => n + 1)} className="mt-4 rounded-lg border border-[var(--line)] px-4 py-2 font-semibold text-[var(--ink)] hover:border-[var(--accent)]">Try again</button>
        </div>
      ) : contacts === null ? (
        <p className="rounded-2xl border border-[var(--line)] bg-[var(--panel)] px-5 py-10 text-center text-sm text-[var(--muted)]">Loading contacts…</p>
      ) : shown.length === 0 ? (
        <p className="rounded-2xl border border-[var(--line)] bg-[var(--panel)] px-5 py-10 text-center text-sm text-[var(--muted)]">
          {debouncedSearch ? `No contacts match “${debouncedSearch}”.` : 'No contacts in this view yet.'}
        </p>
      ) : (
        <div className="overflow-hidden rounded-2xl border border-[var(--line)] bg-[var(--panel)]">
          <div className="hidden grid-cols-[minmax(0,2.2fr)_minmax(0,1fr)_6rem_8rem_8rem] gap-4 border-b border-[var(--line)] px-5 py-2.5 text-[0.72rem] font-bold uppercase tracking-[0.12em] text-[var(--heading-ink)] md:grid" role="row">
            <span role="columnheader">Name</span>
            <span role="columnheader">Type</span>
            <span role="columnheader" className="text-right">Sold to us</span>
            <span role="columnheader" className="text-right">Bought</span>
            <span role="columnheader" className="text-right">Last purchase</span>
          </div>
          <ul className="m-0 list-none divide-y divide-[var(--line)] p-0">
            {shown.map((entry) => (
              <ContactRow key={entry.key} entry={entry} tags={customerTags(entry, now)} active={entry.key === openKey} onOpen={() => setOpenKey(entry.key)} />
            ))}
          </ul>
          {contacts.length >= 200 && (filter === 'all' || filter === 'seller') ? (
            <p className="m-0 border-t border-[var(--line)] px-5 py-3 text-xs text-[var(--muted)]">Showing the first 200 contacts. Search to find anyone else.</p>
          ) : null}
        </div>
      )}

      {openEntry ? <ContactPanel entry={openEntry} onClose={closePanel} onOpenItem={openItemSearch} onSaved={profileSaved} /> : null}
      {creating ? <ProfileDrawer onSave={async (draft) => navigate(`${CRM_CONTACTS_PATH}/${(await crmAppApi.addCrmContact(contactInput(draft))).contactId}`)} onClose={closeCreate} /> : null}
    </AppPageLayout>
  );
}

function ContactRow({ entry, tags, active, onOpen }: { entry: DirectoryEntry; tags: CustomerTag[]; active: boolean; onOpen: () => void }) {
  const name = displayName(entry);
  return (
    <li>
      <button
        type="button"
        onClick={onOpen}
        aria-label={`Open ${name}`}
        className={`grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-4 px-5 py-3 text-left transition hover:bg-[var(--panel-soft)] md:grid-cols-[minmax(0,2.2fr)_minmax(0,1fr)_6rem_8rem_8rem] ${active ? 'bg-[var(--panel-soft)]' : ''}`}
      >
        <span className="flex min-w-0 items-center gap-3">
          <span className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[var(--accent-soft-bg)] text-xs font-bold text-[var(--accent)]">{initials(entry)}</span>
          <span className="min-w-0">
            <span className="flex items-center gap-2">
              <span className="truncate text-sm font-semibold text-[var(--ink)]">{name}</span>
              {tags.includes('vip') ? <span className="shrink-0 rounded-full border border-[var(--accent)] px-1.5 text-[0.62rem] font-bold uppercase tracking-wide text-[var(--accent)]" title={TAG_HINTS.vip}>VIP</span> : null}
              {entry.openFollowUps > 0 ? <span className="shrink-0 rounded-full bg-[var(--chip-warning-bg)] px-1.5 text-[0.68rem] font-bold text-[var(--chip-warning-ink)]" title="Open follow-ups">{entry.openFollowUps}</span> : null}
            </span>
            <span className="block truncate text-xs text-[var(--muted)]">{[entry.name ? entry.email : null, entry.location, ...tags.filter((key) => key !== 'vip').map((key) => TAG_LABELS[key])].filter(Boolean).join(' · ') || ' '}</span>
          </span>
        </span>
        <span className="md:block"><ContactTypeChips types={entry.types} /></span>
        <span className="hidden text-right text-sm text-[var(--ink)] md:block">{entry.soldCount || '—'}</span>
        <span className="hidden text-right text-sm text-[var(--ink)] md:block">{entry.boughtCount ? formatMoney(entry.spent) : '—'}</span>
        <span className="hidden text-right text-sm text-[var(--muted)] md:block">{formatDay(entry.lastPurchase)}</span>
      </button>
    </li>
  );
}
