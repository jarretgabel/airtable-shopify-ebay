import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { PAGE_DEFINITIONS } from '@/auth/pages';
import { hasFullAccessRole } from '@/auth/roleAccess';
import { AppPageLayout } from '@/components/app/AppPageLayout';
import { getWorkflowStatusChipClasses } from '@/components/app/workflowStatusChips';
import { crmAppApi } from '@/services/app-api';
import type { BuyerRow, CrmContactDetail } from '@/services/app-api/crm';
import type { UserRole } from '@/stores/auth/authTypes';
import { ProfileDrawer } from './ContactProfileForm';
import { OlderRequestsCard } from './OlderRequestsCard';
import { LogActivityDrawer } from './LogActivityForm';
import { ContactTypeChips } from './ContactTypeChips';
import { DeleteContactControl } from './DeleteContactControl';
import { MailingListControl } from './MailingListControl';
import { buildDirectory, buildTimeline, displayName, formatDay, formatMoney, initials, itemLabel, type DirectoryEntry } from './contactDirectory';
import { CRM_CONTACTS_PATH, PROFILE_TYPE_LABELS, contactInput, draftFromContact, emailLock, type ContactProfileDraft, type ProfileRef } from './contactProfile';

interface Loaded {
  entry: DirectoryEntry;
  detail: CrmContactDetail | null;
}

const EVENT_DOT: Record<string, string> = {
  purchase: 'bg-[var(--chip-success-ink)]',
  interaction: 'bg-[var(--accent)]',
  'follow-up': 'bg-[var(--chip-warning-ink)]',
};

const emailKey = (value: string | null | undefined) => (value ?? '').trim().toLowerCase();

async function loadProfile(ref: ProfileRef): Promise<Loaded | null> {
  if (ref.kind === 'buyer') {
    const { buyers } = await crmAppApi.getBuyers({ search: ref.key });
    const buyer = buyers.find((row) => row.key === ref.key);
    return buyer ? { entry: buildDirectory([], [buyer])[0], detail: null } : null;
  }
  const detail = await crmAppApi.getCrmContact(ref.id);
  const { email } = detail.contact;
  const mergedEmails = detail.contact.mergedEmails ?? [];
  const match = (await Promise.all([email, ...mergedEmails].map(async (address) => {
    const buyers = address ? await crmAppApi.getBuyers({ search: address }).then((result) => result.buyers).catch(() => [] as BuyerRow[]) : [];
    return buyers.filter((row) => emailKey(row.email) === emailKey(address));
  }))).flat();
  const row = {
    id: detail.contact.id,
    email,
    mergedEmails,
    name: detail.contact.name,
    location: detail.contact.location,
    types: detail.contact.profile?.types,
    itemCount: detail.items.length,
    openFollowUps: detail.followUps.filter((followUp) => followUp.status === 'open').length,
  };
  return { entry: buildDirectory([row], match)[0], detail };
}

function Card({ title, aside, children }: { title: string; aside?: ReactNode; children: ReactNode }) {
  return (
    <section className="rounded-2xl border border-[var(--line)] bg-[var(--panel)]">
      <div className="flex items-center justify-between gap-3 border-b border-[var(--line)] px-5 py-3.5">
        <h3 data-own-color className="m-0 text-[0.72rem] font-bold uppercase tracking-[0.16em] text-[var(--heading-ink)]">{title}</h3>
        {aside}
      </div>
      <div className="px-5 py-4">{children}</div>
    </section>
  );
}

/** Signal Path CRM: one person on one page: who they are, everything they sold us or bought, and every note and follow-up. */
export function ContactProfilePage({ currentUserRole, profileRef }: { currentUserRole: UserRole; profileRef: ProfileRef }) {
  const fullAccess = hasFullAccessRole(currentUserRole);
  const navigate = useNavigate();
  const [data, setData] = useState<Loaded | null>(null);
  const [state, setState] = useState<'loading' | 'ready' | 'missing' | 'error'>('loading');
  const [attempt, setAttempt] = useState(0);
  const [editing, setEditing] = useState(false);
  const [logging, setLogging] = useState(false);

  useEffect(() => {
    if (!fullAccess) return;
    let cancelled = false;
    setState('loading');
    setData(null);
    setEditing(false);
    setLogging(false);
    loadProfile(profileRef)
      .then((result) => {
        if (cancelled) return;
        setData(result);
        setState(result ? 'ready' : 'missing');
      })
      .catch(() => { if (!cancelled) setState('error'); });
    return () => { cancelled = true; };
  }, [profileRef, attempt, fullAccess]);

  const openItem = useCallback((term: string) => {
    navigate(`${PAGE_DEFINITIONS.inventory.path}?inventoryDirectorySearch=${encodeURIComponent(term)}`);
  }, [navigate]);
  const closeEdit = useCallback(() => setEditing(false), []);
  const closeLog = useCallback(() => setLogging(false), []);

  const entry = data?.entry ?? null;
  const detail = data?.detail ?? null;
  const profile = useMemo(() => (entry ? draftFromContact(entry, detail) : null), [entry, detail]);
  const timeline = useMemo(() => (entry ? buildTimeline(detail, entry.buyer) : []), [entry, detail]);

  const backButton = (
    <button
      type="button"
      onClick={() => navigate(CRM_CONTACTS_PATH)}
      className="inline-flex w-fit items-center gap-1.5 text-sm font-semibold text-[var(--muted)] transition hover:text-[var(--ink)]"
    >
      <span aria-hidden="true">←</span> Contacts
    </button>
  );

  if (!fullAccess) {
    return (
      <AppPageLayout>
        {backButton}
        <p className="rounded-2xl border border-[var(--line)] bg-[var(--panel)] px-5 py-10 text-center text-sm text-[var(--muted)]">Customer data is limited to admin, owner and developer accounts.</p>
      </AppPageLayout>
    );
  }

  if (state !== 'ready' || !entry || !profile) {
    const message = state === 'loading' ? 'Loading profile…'
      : state === 'missing' ? 'We couldn’t find this contact. It may have been merged or the link is old.'
        : 'This profile could not load. The database may be busy; try again in a moment.';
    return (
      <AppPageLayout>
        {backButton}
        <div className="rounded-2xl border border-[var(--line)] bg-[var(--panel)] px-5 py-10 text-center text-sm text-[var(--muted)]">
          <p className="m-0">{message}</p>
          {state === 'error' ? (
            <button type="button" onClick={() => setAttempt((n) => n + 1)} className="mt-4 rounded-lg border border-[var(--line)] px-4 py-2 font-semibold text-[var(--ink)] hover:border-[var(--accent)]">Try again</button>
          ) : null}
        </div>
      </AppPageLayout>
    );
  }

  const name = displayName(entry);
  const saveProfile = async (draft: ContactProfileDraft) => {
    const input = contactInput(draft);
    if (detail) {
      await crmAppApi.updateCrmContact(detail.contact.id, input);
      setAttempt((value) => value + 1);
    } else {
      navigate(`${CRM_CONTACTS_PATH}/${(await crmAppApi.addCrmContact(input)).contactId}`, { replace: true });
    }
  };
  const showMailingList = (onList: boolean) => setData((current) => (current?.detail ? {
    ...current,
    detail: { ...current.detail, contact: { ...current.detail.contact, mailingListOptIn: onList, mailingListLeftAt: onList ? null : new Date().toISOString() } },
  } : current));
  const phone = profile.mobilePhone || profile.officePhone || null;
  const openFollowUps = detail?.followUps.filter((followUp) => followUp.status === 'open').length ?? 0;
  const subline = [entry.name ? entry.email : null, detail?.contact.location || entry.location].filter(Boolean).join(' · ');
  const stats: Array<[string, string, string?]> = [
    ['Sold to us', entry.soldCount ? `${entry.soldCount}` : '0', entry.soldCount === 1 ? 'item' : 'items'],
    ['Bought', entry.boughtCount ? formatMoney(entry.spent) : '$0', entry.boughtCount ? `${entry.boughtCount} item${entry.boughtCount === 1 ? '' : 's'}` : undefined],
    ['Last purchase', formatDay(entry.lastPurchase)],
    ['Open follow-ups', `${openFollowUps}`],
  ];
  const notSet = <span className="font-normal text-[var(--muted)]">Not set</span>;
  const phoneLink = (value: string) => (value ? <a href={`tel:${value}`} className="text-[var(--ink)] underline-offset-2 hover:underline">{value}</a> : notSet);
  const profileRows: Array<[string, ReactNode]> = [
    ['First name', profile.firstName || notSet],
    ['Last name', profile.lastName || notSet],
    ['Company', profile.company || notSet],
    ['Email', profile.email ? <a href={`mailto:${profile.email}`} className="text-[var(--ink)] underline-offset-2 hover:underline">{profile.email}</a> : notSet],
    ['Mobile', phoneLink(profile.mobilePhone)],
    ['Office', phoneLink(profile.officePhone)],
    ['Type', profile.types.length ? profile.types.map((type) => PROFILE_TYPE_LABELS[type]).join(', ') : notSet],
    ['Location', detail?.contact.location || entry.location || notSet],
    ['Mailing list', detail ? <MailingListControl contact={detail.contact} name={name} onChange={showMailingList} /> : notSet],
  ];
  const purchases = entry.buyer?.items ?? [];

  return (
    <AppPageLayout>
      {backButton}

      <header className="flex flex-wrap items-center justify-between gap-5 rounded-2xl border border-[var(--line)] bg-[var(--panel)] px-6 py-6">
        <div className="flex min-w-0 items-center gap-4 sm:gap-5">
          <span className="inline-flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-[var(--accent-soft-bg)] text-base font-bold text-[var(--accent)] sm:h-16 sm:w-16 sm:text-lg">{initials(entry)}</span>
          <div className="min-w-0">
            <p className="m-0 text-[0.7rem] font-bold uppercase tracking-[0.18em] text-[var(--accent)]">Contact</p>
            <h2 className="font-display m-0 mt-1 text-[1.8rem] font-normal leading-[1.05] text-[var(--heading-ink)] [overflow-wrap:anywhere] sm:text-[2.4rem] sm:leading-[1.02]">{name}</h2>
            <div className="mt-2 flex flex-wrap items-center gap-3">
              <ContactTypeChips types={entry.types} />
              {subline ? <span className="text-sm text-[var(--muted)]">{subline}</span> : null}
            </div>
          </div>
        </div>
        <div className="grid grid-cols-2 gap-2 sm:flex sm:flex-wrap">
          {profile.email ? <a href={`mailto:${profile.email}`} className="inline-flex items-center justify-center rounded-lg bg-[var(--accent)] px-4 py-2.5 text-sm font-semibold text-[var(--accent-ink)] no-underline hover:brightness-110">Email</a> : null}
          {phone ? <a href={`tel:${phone}`} className="inline-flex items-center justify-center rounded-lg border border-[var(--line)] px-4 py-2.5 text-sm font-semibold text-[var(--ink)] no-underline hover:border-[var(--accent)]">Call</a> : null}
          <button type="button" onClick={() => setLogging(true)} className="inline-flex items-center justify-center rounded-lg border border-[var(--accent)] px-4 py-2.5 text-sm font-semibold text-[var(--accent)] hover:bg-[var(--accent-soft-bg)]">Log activity</button>
          <button type="button" onClick={() => setEditing(true)} className="inline-flex items-center justify-center rounded-lg border border-[var(--line)] px-4 py-2.5 text-sm font-semibold text-[var(--ink)] hover:border-[var(--accent)]">Edit profile</button>
        </div>
      </header>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {stats.map(([label, value, note]) => (
          <div key={label} className="rounded-2xl border border-[var(--line)] bg-[var(--panel)] px-5 py-4">
            <p className="m-0 text-[0.7rem] font-bold uppercase tracking-[0.14em] text-[var(--muted)]">{label}</p>
            <p className="m-0 mt-1.5 font-display text-[1.9rem] leading-none text-[var(--ink)]">
              {value}
              {note ? <span className="ml-1.5 font-sans text-sm text-[var(--muted)]">{note}</span> : null}
            </p>
          </div>
        ))}
      </div>

      <div className="grid grid-cols-[minmax(0,1fr)] gap-5 lg:grid-cols-[minmax(0,1.65fr)_minmax(0,1fr)]">
        <div className="space-y-5">
          <Card title="Timeline" aside={<button type="button" onClick={() => setLogging(true)} className="text-xs font-semibold text-[var(--accent)] hover:underline">+ Log activity</button>}>
            {timeline.length === 0 ? (
              <p className="m-0 text-sm text-[var(--muted)]">No notes, follow-ups or purchases yet.</p>
            ) : (
              <ol className="m-0 list-none space-y-5 border-l border-[var(--line)] p-0 pl-6">
                {timeline.map((event) => (
                  <li key={event.id} className="relative">
                    <span className={`absolute -left-[1.85rem] top-1.5 h-2.5 w-2.5 rounded-full ring-4 ring-[var(--panel)] ${EVENT_DOT[event.kind]}`} aria-hidden="true" />
                    <div className="flex flex-wrap items-baseline gap-x-2">
                      <span className="text-sm font-semibold text-[var(--ink)]">{event.title}</span>
                      <span className="text-xs text-[var(--muted)]">{formatDay(event.at)}</span>
                    </div>
                    {event.detail ? <p className="m-0 mt-0.5 text-sm leading-relaxed text-[var(--muted)]">{event.detail}</p> : null}
                  </li>
                ))}
              </ol>
            )}
          </Card>

          {detail && detail.items.length > 0 ? (
          <Card title={`Gear sold to us (${detail.items.length})`}>
              <ul className="-mx-5 -my-4 list-none divide-y divide-[var(--line)] p-0">
                {detail.items.map((item, index) => {
                  const label = itemLabel(item.make, item.model) || item.sku || 'Item';
                  return (
                    <li key={`${item.recordId ?? 'item'}-${index}`}>
                      <button
                        type="button"
                        onClick={() => openItem(item.sku || label)}
                        className="flex w-full items-center justify-between gap-3 px-5 py-2.5 text-left transition hover:bg-[var(--panel-soft)]"
                        title="Open in the Workflow Hub"
                      >
                        <span className="min-w-0">
                          <span className="block truncate text-sm font-medium text-[var(--ink)]">{label}</span>
                          <span className="block text-xs text-[var(--muted)]">{item.sku ? `SKU ${item.sku}` : 'No SKU yet'}</span>
                        </span>
                        {item.status ? <span className={`shrink-0 ${getWorkflowStatusChipClasses(item.status)}`}>{item.status}</span> : null}
                      </button>
                    </li>
                  );
                })}
              </ul>
          </Card>
          ) : null}

          {detail ? <OlderRequestsCard contactId={detail.contact.id} /> : null}

          {purchases.length > 0 ? (
            <Card title={`Purchases (${purchases.length})`} aside={<span className="text-xs text-[var(--muted)]">{formatMoney(entry.spent)} total</span>}>
              <ul className="-mx-5 -my-4 list-none divide-y divide-[var(--line)] p-0">
                {purchases.map((item, index) => (
                  <li key={`${item.recordId}-${index}`}>
                    <button
                      type="button"
                      onClick={() => openItem(item.sku || item.title || '')}
                      className="grid w-full grid-cols-[minmax(0,1fr)_auto] items-center gap-4 px-5 py-3 text-left transition hover:bg-[var(--panel-soft)]"
                      title="Open in the Workflow Hub"
                    >
                      <span className="min-w-0">
                        <span className="block truncate text-sm font-medium text-[var(--ink)]">{item.title || item.sku || 'Item'}</span>
                        <span className="block text-xs text-[var(--muted)]">{[formatDay(item.soldAt), item.soldVia, item.order].filter(Boolean).join(' · ')}</span>
                      </span>
                      <span className="text-sm font-semibold text-[var(--ink)]">{item.price != null ? formatMoney(item.price) : '—'}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </Card>
          ) : null}
        </div>

        <div className="space-y-5 lg:sticky lg:top-6 lg:self-start">
          <Card title="Profile" aside={<button type="button" onClick={() => setEditing(true)} className="text-xs font-semibold text-[var(--accent)] hover:underline">Edit</button>}>
            <dl className="m-0 grid grid-cols-[6.5rem_1fr] gap-x-3 gap-y-2.5 text-sm">
              {profileRows.map(([label, value]) => (
                <div key={label} className="contents">
                  <dt className="text-[var(--muted)]">{label}</dt>
                  <dd className="m-0 min-w-0 break-words font-medium text-[var(--ink)]">{value}</dd>
                </div>
              ))}
            </dl>
          </Card>

          {detail ? (
            <DeleteContactControl
              contactId={detail.contact.id}
              name={name}
              onMailingList={detail.contact.mailingListOptIn}
              onDeleted={() => navigate(CRM_CONTACTS_PATH, { replace: true })}
            />
          ) : null}
        </div>
      </div>

      {logging ? <LogActivityDrawer name={name} contactId={detail?.contact.id ?? null} onClose={closeLog} onSaved={() => { setLogging(false); setAttempt((value) => value + 1); }} /> : null}
      {editing ? <ProfileDrawer title={name} subtitle="Editing profile" initial={profile} emailLocked={emailLock(entry)} onSave={saveProfile} onClose={closeEdit} /> : null}
    </AppPageLayout>
  );
}
