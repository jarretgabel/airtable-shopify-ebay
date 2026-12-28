import { useCallback, useEffect, useId, useMemo, useState } from 'react';
import { hasFullAccessRole } from '@/auth/roleAccess';
import { AppPageLayout } from '@/components/app/AppPageLayout';
import { WorkflowPageHeader } from '@/components/app/WorkflowPageHeader';
import { crmAppApi } from '@/services/app-api';
import type { CrmPickup } from '@/services/app-api/crm';
import type { UserRole } from '@/stores/auth/authTypes';
import { CrmDrawer } from './CrmDrawer';
import { formatDay } from './contactDirectory';
import { ContactPicker, Field, fieldClass, SaveOffFooter, Section } from './formParts';
import { DetailList, LoadError, NotReadyNote, PanelHeading, PanelMessage, PrimaryButton } from './pageParts';
import { dayLabel, emptyPickup, mapsHref, PICKUP_STATUS_LABELS, pickupSchedule, routeHref, todayIso, validatePickup, type PickupDraft } from './pickups';

type Drawer = { mode: 'view'; pickup: CrmPickup } | { mode: 'new' } | null;

/** Signal Path CRM: gear pickups at sellers' homes, by day, with one-tap directions. */
export function PickupsPage({ currentUserRole }: { currentUserRole: UserRole }) {
  const fullAccess = hasFullAccessRole(currentUserRole);
  const [state, setState] = useState<{ ready: boolean; rows: CrmPickup[] } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [drawer, setDrawer] = useState<Drawer>(null);
  const now = useMemo(() => new Date(), []);

  useEffect(() => {
    if (!fullAccess) return;
    let cancelled = false;
    setState(null);
    setError(null);
    crmAppApi.listCrmPickups()
      .then((result) => { if (!cancelled) setState(result); })
      .catch(() => { if (!cancelled) setError('Pickups could not load. Try again in a moment.'); });
    return () => { cancelled = true; };
  }, [attempt, fullAccess]);

  const schedule = useMemo(() => pickupSchedule(state?.rows ?? [], now), [state, now]);
  const today = todayIso(now);
  const todayCount = schedule.find((group) => group.day === today)?.pickups.length ?? 0;
  const close = useCallback(() => setDrawer(null), []);

  if (!fullAccess) {
    return (
      <AppPageLayout>
        <WorkflowPageHeader eyebrow="CRM" title="Pickups" />
        <PanelMessage>Customer data is limited to admin, owner and developer accounts.</PanelMessage>
      </AppPageLayout>
    );
  }

  return (
    <AppPageLayout>
      <WorkflowPageHeader
        eyebrow="CRM"
        title="Pickups"
        detail={state?.ready ? `${todayCount} today` : undefined}
        actions={<PrimaryButton onClick={() => setDrawer({ mode: 'new' })}>+ New pickup</PrimaryButton>}
      />

      {state && !state.ready ? (
        <NotReadyNote>Not set up yet: pickups need a table in the database (Jarret). You can try the New pickup form; saving is off.</NotReadyNote>
      ) : null}

      {error ? <LoadError message={error} onRetry={() => setAttempt((n) => n + 1)} /> : state === null ? (
        <PanelMessage>Loading pickups…</PanelMessage>
      ) : schedule.length === 0 ? (
        <PanelMessage>{state.ready ? 'No pickups booked.' : 'Nothing saved yet.'}</PanelMessage>
      ) : (
        <div className="flex flex-col gap-4">
          {schedule.map((group) => {
            const route = group.day && group.day !== 'overdue' ? routeHref(group.pickups) : null;
            const warn = group.day === null || group.day === 'overdue';
            return (
              <section key={group.day ?? 'needs-day'} aria-label={group.label} className="overflow-hidden rounded-2xl border border-[var(--line)] bg-[var(--panel)]">
                <div className="flex items-center justify-between gap-2 border-b border-[var(--line)] px-4 py-2.5">
                  <h3 data-own-color className={`m-0 text-[0.72rem] font-bold uppercase tracking-[0.14em] ${warn ? 'text-[var(--chip-warning-ink)]' : 'text-[var(--heading-ink)]'}`}>
                    {group.label} <span className="font-normal tracking-normal text-[var(--muted)]">{group.pickups.length}</span>
                  </h3>
                  {route ? <a href={route} target="_blank" rel="noreferrer noopener" className="text-xs font-semibold text-[var(--accent)] hover:underline">Route for the day →</a> : null}
                </div>
                <ul className="m-0 list-none divide-y divide-[var(--line)] p-0">
                  {group.pickups.map((pickup) => (
                    <li key={pickup.id}>
                      <button type="button" onClick={() => setDrawer({ mode: 'view', pickup })} className="flex w-full flex-col gap-1 px-4 py-3 text-left hover:bg-[var(--accent-soft-bg)] sm:flex-row sm:items-center sm:gap-4">
                        <span className="w-28 shrink-0 text-xs font-semibold text-[var(--ink)]">{pickup.window ?? (group.day === 'overdue' && pickup.day ? dayLabel(pickup.day, now) : pickup.day ? 'Any time' : 'Day not set')}</span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-semibold text-[var(--ink)]">{pickup.contactName ?? 'Unknown seller'}</span>
                          <span className="block truncate text-xs text-[var(--muted)]">{pickup.items} · {pickup.address}</span>
                        </span>
                        {pickup.crew ? <span className="shrink-0 text-xs text-[var(--muted)]">{pickup.crew}</span> : null}
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            );
          })}
        </div>
      )}

      <p className="m-0 text-xs text-[var(--muted)]">Directions open Google Maps with the address only. The day's route keeps the order listed here; reorder by time window.</p>

      {drawer?.mode === 'view' ? <PickupPanel pickup={drawer.pickup} now={now} onClose={close} /> : null}
      {drawer?.mode === 'new' ? (
        <CrmDrawer title="New pickup" subtitle="Gear to collect from a seller." onClose={close}>
          <PickupForm now={now} onCancel={close} />
        </CrmDrawer>
      ) : null}
    </AppPageLayout>
  );
}

function PickupPanel({ pickup, now, onClose }: { pickup: CrmPickup; now: Date; onClose: () => void }) {
  const button = 'inline-flex items-center justify-center whitespace-nowrap rounded-lg border border-[var(--line)] px-4 py-2.5 text-sm font-semibold text-[var(--ink)] no-underline hover:border-[var(--accent)]';
  return (
    <CrmDrawer title={pickup.contactName ?? 'Pickup'} subtitle={`${PICKUP_STATUS_LABELS[pickup.status]}${pickup.day ? ` · ${dayLabel(pickup.day, now)}` : ''}`} onClose={onClose}>
      <div className="flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto px-5 py-5 sm:px-6">
        <DetailList rows={[
          ['Day', pickup.day ? formatDay(pickup.day) : 'Not set'],
          ['Time', pickup.window ?? '—'],
          ['Address', pickup.address],
          ['Picking up', pickup.items],
          ['Crew', pickup.crew ?? '—'],
          ['Phone', pickup.contactPhone ?? '—'],
        ]} />
        {pickup.notes ? (
          <section>
            <PanelHeading>Notes</PanelHeading>
            <p className="m-0 whitespace-pre-wrap text-sm text-[var(--ink)]">{pickup.notes}</p>
          </section>
        ) : null}
      </div>
      <div className="flex gap-2 border-t border-[var(--line)] px-5 py-4 sm:px-6 [&>*]:flex-1">
        <a href={mapsHref(pickup.address)} target="_blank" rel="noreferrer noopener" className={`${button} !border-transparent bg-[var(--accent)] !text-[var(--accent-ink)] hover:brightness-110`}>Directions</a>
        {pickup.contactPhone ? <a href={`tel:${pickup.contactPhone.replace(/[^\d+]/g, '')}`} className={button}>Call</a> : null}
      </div>
    </CrmDrawer>
  );
}

function PickupForm({ now, onCancel }: { now: Date; onCancel: () => void }) {
  const id = useId();
  const [draft, setDraft] = useState<PickupDraft>(emptyPickup());
  const [touched, setTouched] = useState<Partial<Record<'contact' | 'address' | 'items' | 'day', boolean>>>({});
  const errors = useMemo(() => validatePickup(draft, now), [draft, now]);
  const set = <K extends keyof PickupDraft>(key: K, value: PickupDraft[K]) => setDraft((current) => ({ ...current, [key]: value }));
  const touch = (key: 'contact' | 'address' | 'items' | 'day') => setTouched((current) => ({ ...current, [key]: true }));
  const shown = (key: 'contact' | 'address' | 'items' | 'day') => (touched[key] ? errors[key] : undefined);
  const border = (key: 'contact' | 'address' | 'items' | 'day') => (shown(key) ? 'border-[var(--chip-danger-border)]' : 'border-[var(--line)]');

  return (
    <form className="flex min-h-0 flex-1 flex-col" onSubmit={(event) => event.preventDefault()} noValidate aria-label="Pickup">
      <div className="flex min-h-0 flex-1 flex-col gap-7 overflow-y-auto px-5 py-5 sm:px-6">
        <Section title="Who and where">
          <Field id={`${id}-contact`} label="Seller" error={shown('contact')}>
            <ContactPicker
              id={`${id}-contact`}
              draft={draft}
              invalid={Boolean(shown('contact'))}
              onPick={(contact) => setDraft((current) => ({ ...current, contactId: contact.id, contactLabel: contact.name ?? contact.email }))}
              onType={(text) => setDraft((current) => ({ ...current, contactId: null, contactLabel: text }))}
              onBlur={() => touch('contact')}
            />
          </Field>
          <Field id={`${id}-address`} label="Address" error={shown('address')}>
            <textarea id={`${id}-address`} rows={2} value={draft.address} onChange={(event) => set('address', event.target.value)} onBlur={() => touch('address')} placeholder="Street, apartment, city" className={`${fieldClass} resize-y ${border('address')}`} />
          </Field>
          <Field id={`${id}-items`} label="Picking up" error={shown('items')}>
            <input id={`${id}-items`} value={draft.items} onChange={(event) => set('items', event.target.value)} onBlur={() => touch('items')} placeholder="e.g. 2 speakers, 1 amp" className={`${fieldClass} ${border('items')}`} />
          </Field>
        </Section>
        <Section title="When">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field id={`${id}-day`} label="Day" hint="Blank if not agreed" error={shown('day')}>
              <input id={`${id}-day`} type="date" value={draft.day} min={todayIso(now)} onChange={(event) => set('day', event.target.value)} onBlur={() => touch('day')} className={`${fieldClass} ${border('day')}`} />
            </Field>
            <Field id={`${id}-window`} label="Time" hint="Optional">
              <input id={`${id}-window`} value={draft.window} onChange={(event) => set('window', event.target.value)} placeholder="e.g. 10am-12pm" className={`${fieldClass} border-[var(--line)]`} />
            </Field>
          </div>
          <Field id={`${id}-crew`} label="Crew" hint="Optional">
            <input id={`${id}-crew`} value={draft.crew} onChange={(event) => set('crew', event.target.value)} placeholder="Who's going" className={`${fieldClass} border-[var(--line)]`} />
          </Field>
        </Section>
        <Section title="Notes">
          <textarea aria-label="Notes" rows={3} maxLength={2000} value={draft.notes} onChange={(event) => set('notes', event.target.value)} placeholder="Stairs, parking, doorman, heavy pieces…" className={`${fieldClass} resize-y border-[var(--line)] leading-relaxed`} />
        </Section>
      </div>
      <SaveOffFooter id={id} problems={Object.keys(errors).length} note="Saving is off in this preview. The database needs a pickups table first." saveLabel="Save pickup" onCancel={onCancel} />
    </form>
  );
}
