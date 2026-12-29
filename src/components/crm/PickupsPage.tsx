import { useCallback, useEffect, useMemo, useState } from 'react';
import { hasFullAccessRole } from '@/auth/roleAccess';
import { AppPageLayout } from '@/components/app/AppPageLayout';
import { WorkflowPageHeader } from '@/components/app/WorkflowPageHeader';
import { crmAppApi } from '@/services/app-api';
import type { CrmPickup, CrmPickupInput } from '@/services/app-api/crm';
import type { UserRole } from '@/stores/auth/authTypes';
import { CrmDrawer } from './CrmDrawer';
import { formatDay } from './contactDirectory';
import { PickupForm } from './PickupForm';
import { DetailList, FilterChips, LoadError, NotReadyNote, PanelHeading, PanelMessage, PrimaryButton } from './pageParts';
import { dayLabel, finishedPickups, mapsHref, PICKUP_STATUS_LABELS, pickupSchedule, routeHref, todayIso, type PickupDay } from './pickups';
import { useSave } from './useSave';
import { withSaved } from './withSaved';

type Drawer = { mode: 'view' | 'edit'; pickup: CrmPickup } | { mode: 'new' } | null;

/** Signal Path CRM: gear pickups at sellers' homes, by day, with one-tap directions. */
export function PickupsPage({ currentUserRole }: { currentUserRole: UserRole }) {
  const fullAccess = hasFullAccessRole(currentUserRole);
  const [state, setState] = useState<{ ready: boolean; rows: CrmPickup[] } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [view, setView] = useState<'upcoming' | 'finished'>('upcoming');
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
  const finished = useMemo(() => finishedPickups(state?.rows ?? []), [state]);
  const groups: PickupDay[] = view === 'upcoming' ? schedule : finished.length ? [{ day: 'finished', label: 'Picked up or cancelled', pickups: finished }] : [];
  const today = todayIso(now);
  const todayCount = schedule.find((group) => group.day === today)?.pickups.length ?? 0;
  const close = useCallback(() => setDrawer(null), []);
  const saved = (pickup: CrmPickup) => { setState((current) => ({ ready: true, rows: withSaved(current?.rows ?? [], pickup) })); setDrawer(null); };
  const save = async (input: CrmPickupInput, id?: string) => saved(id ? await crmAppApi.updateCrmPickup(id, { details: input }) : await crmAppApi.addCrmPickup(input));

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
        <NotReadyNote>Not set up yet: pickups need the latest database update (Jarret), so saving won't work yet.</NotReadyNote>
      ) : null}

      {finished.length ? (
        <FilterChips
          label="Show"
          value={view}
          onChange={setView}
          options={[
            { value: 'upcoming', label: 'Upcoming', count: (state?.rows.length ?? 0) - finished.length },
            { value: 'finished', label: 'Finished', count: finished.length },
          ]}
        />
      ) : null}

      {error ? <LoadError message={error} onRetry={() => setAttempt((n) => n + 1)} /> : state === null ? (
        <PanelMessage>Loading pickups…</PanelMessage>
      ) : groups.length === 0 ? (
        <PanelMessage>{state.ready ? 'No pickups booked.' : 'Nothing saved yet.'}</PanelMessage>
      ) : (
        <div className="flex flex-col gap-4">
          {groups.map((group) => {
            const route = group.day && group.day !== 'overdue' && group.day !== 'finished' ? routeHref(group.pickups) : null;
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
                        <span className="w-28 shrink-0 text-xs font-semibold text-[var(--ink)]">{group.day === 'finished' ? (pickup.day ? formatDay(pickup.day) : 'No day') : pickup.window ?? (group.day === 'overdue' && pickup.day ? dayLabel(pickup.day, now) : pickup.day ? 'Any time' : 'Day not set')}</span>
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-semibold text-[var(--ink)]">{pickup.contactName ?? 'Unknown seller'}</span>
                          <span className="block truncate text-xs text-[var(--muted)]">{pickup.items} · {pickup.address}</span>
                        </span>
                        {group.day === 'finished' ? <span className="shrink-0 text-xs text-[var(--muted)]">{PICKUP_STATUS_LABELS[pickup.status]}</span>
                          : pickup.crew ? <span className="shrink-0 text-xs text-[var(--muted)]">{pickup.crew}</span> : null}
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

      {drawer?.mode === 'view' ? <PickupPanel pickup={drawer.pickup} now={now} onSaved={saved} onEdit={() => setDrawer({ mode: 'edit', pickup: drawer.pickup })} onClose={close} /> : null}
      {drawer?.mode === 'edit' ? (
        <CrmDrawer title={drawer.pickup.contactName ?? 'Pickup'} subtitle="Editing pickup" onClose={close}>
          <PickupForm now={now} editing={drawer.pickup} onSave={(input) => save(input, drawer.pickup.id)} onCancel={close} />
        </CrmDrawer>
      ) : null}
      {drawer?.mode === 'new' ? (
        <CrmDrawer title="New pickup" subtitle="Gear to collect from a seller." onClose={close}>
          <PickupForm now={now} onSave={(input) => save(input)} onCancel={close} />
        </CrmDrawer>
      ) : null}
    </AppPageLayout>
  );
}

function PickupPanel({ pickup, now, onSaved, onEdit, onClose }: { pickup: CrmPickup; now: Date; onSaved: (pickup: CrmPickup) => void; onEdit: () => void; onClose: () => void }) {
  const { saving, error, run } = useSave();
  const live = pickup.status === 'requested' || pickup.status === 'scheduled';
  const setStatus = (status: 'open' | 'done' | 'cancelled') => void run(async () => onSaved(await crmAppApi.updateCrmPickup(pickup.id, { status })));
  const button = 'disabled:cursor-not-allowed disabled:opacity-45 inline-flex items-center justify-center whitespace-nowrap rounded-lg border border-[var(--line)] px-4 py-2.5 text-sm font-semibold text-[var(--ink)] no-underline hover:border-[var(--accent)]';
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
      {error ? <p role="alert" className="m-0 px-5 pb-3 text-xs text-[var(--chip-danger-ink)] sm:px-6">{error}</p> : null}
      <div className="grid grid-cols-2 gap-2 border-t border-[var(--line)] px-5 py-4 sm:px-6">
        <a href={mapsHref(pickup.address)} target="_blank" rel="noreferrer noopener" className={`${button} !border-transparent bg-[var(--accent)] !text-[var(--accent-ink)] hover:brightness-110`}>Directions</a>
        {pickup.contactPhone ? <a href={`tel:${pickup.contactPhone.replace(/[^\d+]/g, '')}`} className={button}>Call</a> : null}
        <button type="button" onClick={onEdit} disabled={saving} className={button}>Edit pickup</button>
        {live ? (
          <>
            <button type="button" onClick={() => setStatus('done')} disabled={saving} className={button}>Mark picked up</button>
            <button type="button" onClick={() => setStatus('cancelled')} disabled={saving} className={button}>Cancel pickup</button>
          </>
        ) : <button type="button" onClick={() => setStatus('open')} disabled={saving} className={button}>Put back on the schedule</button>}
      </div>
    </CrmDrawer>
  );
}
