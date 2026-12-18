import { useCallback, useEffect, useMemo, useState } from 'react';
import { hasFullAccessRole } from '@/auth/roleAccess';
import { AppPageLayout } from '@/components/app/AppPageLayout';
import { WorkflowPageHeader } from '@/components/app/WorkflowPageHeader';
import { crmAppApi } from '@/services/app-api';
import type { UserRole } from '@/stores/auth/authTypes';
import { CrmDrawer } from './CrmDrawer';
import { formatDay } from './contactDirectory';
import { DealFormDrawer } from './DealForm';
import {
  CLOSED_STAGES, daysInStage, DEAL_TRACK_HINTS, DEAL_TRACK_LABELS, DEAL_TRACKS, draftFromDeal, emptyDeal, formatCents,
  groupByStage, STAGE_LABELS, stageAgeLabel, summarizeTrack, type CrmDeal, type DealTrack,
} from './pipeline';

type Drawer = { mode: 'view'; deal: CrmDeal } | { mode: 'edit'; deal: CrmDeal } | { mode: 'new' } | null;

const STAGE_DOT: Partial<Record<CrmDeal['stage'], string>> = {
  paid: 'bg-[var(--chip-success-ink)]',
  won: 'bg-[var(--chip-success-ink)]',
  lost: 'bg-[var(--chip-danger-ink)]',
};

/** Signal Path CRM: the deal pipeline, one board per track. Read-only; Save is off until the deals table exists. */
export function PipelinePage({ currentUserRole }: { currentUserRole: UserRole }) {
  const fullAccess = hasFullAccessRole(currentUserRole);
  const [state, setState] = useState<{ ready: boolean; deals: CrmDeal[] } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [track, setTrack] = useState<DealTrack>('sell');
  const [search, setSearch] = useState('');
  const [drawer, setDrawer] = useState<Drawer>(null);
  const now = useMemo(() => new Date(), []);

  useEffect(() => {
    if (!fullAccess) return;
    let cancelled = false;
    setError(null);
    setState(null);
    crmAppApi.listCrmDeals()
      .then((result) => { if (!cancelled) setState(result); })
      .catch(() => { if (!cancelled) setError('The pipeline could not load. The database may be busy; try again in a moment.'); });
    return () => { cancelled = true; };
  }, [attempt, fullAccess]);

  const deals = useMemo(() => state?.deals ?? [], [state]);
  const columns = useMemo(() => groupByStage(deals, track, search), [deals, track, search]);
  const summaries = useMemo(() => ({ buy: summarizeTrack(deals, 'buy'), sell: summarizeTrack(deals, 'sell') }), [deals]);
  const close = useCallback(() => setDrawer(null), []);

  const newButton = (
    <button type="button" onClick={() => setDrawer({ mode: 'new' })} className="inline-flex items-center rounded-lg bg-[var(--accent)] px-3.5 py-1.5 text-sm font-semibold text-[var(--accent-ink)] hover:brightness-110">
      + New deal
    </button>
  );

  if (!fullAccess) {
    return (
      <AppPageLayout>
        <WorkflowPageHeader eyebrow="CRM" title="Pipeline" />
        <p className="rounded-2xl border border-[var(--line)] bg-[var(--panel)] px-5 py-10 text-center text-sm text-[var(--muted)]">The pipeline is limited to admin, owner and developer accounts.</p>
      </AppPageLayout>
    );
  }

  const summary = summaries[track];
  const detail = state?.ready ? `${summary.open} open · ${formatCents(summary.openValueCents)}` : undefined;

  return (
    <AppPageLayout>
      <WorkflowPageHeader eyebrow="CRM" title="Pipeline" detail={detail} actions={newButton} />

      <div className="flex flex-col gap-3 rounded-2xl border border-[var(--line)] bg-[var(--panel)] p-3 sm:flex-row sm:items-center">
        <div role="tablist" aria-label="Pipeline track" className="grid grid-cols-2 gap-1.5 sm:flex">
          {DEAL_TRACKS.map((key) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={track === key}
              onClick={() => setTrack(key)}
              className={`rounded-full border px-3.5 py-1 text-sm font-semibold transition ${track === key ? 'border-[var(--accent)] bg-[var(--accent-soft-bg)] text-[var(--accent)]' : 'border-[var(--line)] text-[var(--muted)] hover:text-[var(--ink)]'}`}
            >
              {DEAL_TRACK_LABELS[key]} <span className="font-normal opacity-70">{summaries[key].open}</span>
            </button>
          ))}
        </div>
        <label className="flex min-w-0 flex-1 items-center gap-2 rounded-lg border border-[var(--line)] bg-[var(--bg)] px-3 py-2 focus-within:border-[var(--accent)]">
          <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0 text-[var(--muted)]" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="M20 20l-3.5-3.5" /></svg>
          <input type="search" aria-label="Search deals" value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search deals, people or next steps" className="min-w-0 flex-1 bg-transparent text-sm text-[var(--ink)] outline-none placeholder:text-[var(--muted)]" />
        </label>
      </div>

      {error ? (
        <div className="rounded-2xl border border-[var(--line)] bg-[var(--panel)] px-5 py-10 text-center text-sm text-[var(--muted)]">
          <p className="m-0">{error}</p>
          <button type="button" onClick={() => setAttempt((n) => n + 1)} className="mt-4 rounded-lg border border-[var(--line)] px-4 py-2 font-semibold text-[var(--ink)] hover:border-[var(--accent)]">Try again</button>
        </div>
      ) : state === null ? (
        <p className="rounded-2xl border border-[var(--line)] bg-[var(--panel)] px-5 py-10 text-center text-sm text-[var(--muted)]">Loading the pipeline…</p>
      ) : (
        <>
          {!state.ready ? (
            <p className="m-0 rounded-xl border border-[var(--chip-warning-border)] bg-[var(--chip-warning-bg)] px-4 py-3 text-sm text-[var(--chip-warning-ink)]">
              Not set up yet: the pipeline needs a deals table in the database (Jarret). The board shows the stages; you can try the New deal form, but saving is off.
            </p>
          ) : null}
          <div className="-mx-1 overflow-x-auto pb-2" aria-label={`${DEAL_TRACK_LABELS[track]} board`}>
            <ol className="m-0 flex min-w-max list-none gap-3 px-1 py-0">
              {columns.map((column) => (
                <li key={column.stage} className="flex w-[17rem] shrink-0 flex-col rounded-2xl border border-[var(--line)] bg-[var(--panel)]">
                  <div className="flex items-center justify-between gap-2 border-b border-[var(--line)] px-3.5 py-2.5">
                    <h3 data-own-color className="m-0 flex items-center gap-2 text-[0.72rem] font-bold uppercase tracking-[0.14em] text-[var(--heading-ink)]">
                      <span className={`inline-block h-2 w-2 rounded-full ${STAGE_DOT[column.stage] ?? 'bg-[var(--accent)]'}`} aria-hidden="true" />
                      {STAGE_LABELS[column.stage]}
                      <span className="font-normal tracking-normal text-[var(--muted)]">{column.deals.length}</span>
                    </h3>
                    {column.valueCents > 0 ? <span className="text-xs text-[var(--muted)]">{formatCents(column.valueCents)}</span> : null}
                  </div>
                  {column.deals.length === 0 ? (
                    <p className="m-0 px-3.5 py-6 text-center text-xs text-[var(--muted)]">{CLOSED_STAGES.has(column.stage) ? 'Nothing here yet.' : 'No deals.'}</p>
                  ) : (
                    <ul className="m-0 flex list-none flex-col gap-2 p-2.5">
                      {column.deals.map((deal) => {
                        const days = daysInStage(deal, now);
                        const stale = !CLOSED_STAGES.has(deal.stage) && days >= 7;
                        return (
                          <li key={deal.id}>
                            <button
                              type="button"
                              onClick={() => setDrawer({ mode: 'view', deal })}
                              aria-label={`Open ${deal.title}`}
                              className="block w-full rounded-xl border border-[var(--line)] bg-[var(--bg)] p-3 text-left transition hover:border-[var(--accent)]"
                            >
                              <span className="block text-sm font-semibold leading-snug text-[var(--ink)] [overflow-wrap:anywhere]">{deal.title}</span>
                              <span className="mt-1 block truncate text-xs text-[var(--muted)]">{deal.contactName ?? deal.contactEmail ?? 'No contact'}</span>
                              <span className="mt-2 flex items-center justify-between gap-2 text-xs">
                                <span className="font-semibold text-[var(--ink)]">{deal.valueCents === null ? '' : formatCents(deal.valueCents)}</span>
                                <span className={stale ? 'font-semibold text-[var(--chip-warning-ink)]' : 'text-[var(--muted)]'}>{stageAgeLabel(days)}</span>
                              </span>
                              {deal.nextStep ? <span className="mt-1.5 block truncate border-t border-[var(--line)] pt-1.5 text-xs text-[var(--muted)]">Next: {deal.nextStep}</span> : null}
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </li>
              ))}
            </ol>
          </div>
        </>
      )}

      <p className="m-0 text-xs text-[var(--muted)]">Read-only preview. Stages are a starting point for Ed and Adam to correct. {DEAL_TRACK_LABELS[track]}: {DEAL_TRACK_HINTS[track]}.</p>

      {drawer?.mode === 'view' ? <DealPanel deal={drawer.deal} now={now} onClose={close} onEdit={() => setDrawer({ mode: 'edit', deal: drawer.deal })} /> : null}
      {drawer?.mode === 'edit' ? <DealFormDrawer title={drawer.deal.title} subtitle="Editing deal" initial={draftFromDeal(drawer.deal)} onClose={close} /> : null}
      {drawer?.mode === 'new' ? <DealFormDrawer title="New deal" subtitle="Something being bought in or sold." initial={emptyDeal(track)} onClose={close} /> : null}
    </AppPageLayout>
  );
}

function DealPanel({ deal, now, onClose, onEdit }: { deal: CrmDeal; now: Date; onClose: () => void; onEdit: () => void }) {
  const rows: Array<[string, string]> = [
    ['Track', DEAL_TRACK_LABELS[deal.track]],
    ['Stage', `${STAGE_LABELS[deal.stage]} · ${stageAgeLabel(daysInStage(deal, now))}`],
    ['With', deal.contactName ?? deal.contactEmail ?? '—'],
    ['Value', formatCents(deal.valueCents)],
    ['Owner', deal.owner ?? '—'],
    ['Next step', deal.nextStep ?? '—'],
    ['Expected', deal.expectedOn ? formatDay(deal.expectedOn) : '—'],
    ['Opened', formatDay(deal.createdAt)],
  ];
  const buttonClass = 'inline-flex items-center justify-center whitespace-nowrap rounded-lg border border-[var(--line)] px-4 py-2.5 text-sm font-semibold text-[var(--ink)] no-underline hover:border-[var(--accent)]';
  return (
    <CrmDrawer title={deal.title} subtitle={`${DEAL_TRACK_LABELS[deal.track]} · ${STAGE_LABELS[deal.stage]}`} onClose={onClose}>
      <div className="flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto px-5 py-5 sm:px-6">
        <dl className="m-0 grid grid-cols-[6.5rem_minmax(0,1fr)] gap-x-4 gap-y-2.5 text-sm">
          {rows.map(([label, value]) => (
            <div key={label} className="contents">
              <dt className="text-[var(--muted)]">{label}</dt>
              <dd className="m-0 text-[var(--ink)] [overflow-wrap:anywhere]">{value}</dd>
            </div>
          ))}
        </dl>
        <section>
          <h4 data-own-color className="m-0 mb-2 text-[0.72rem] font-bold uppercase tracking-[0.16em] text-[var(--heading-ink)]">Notes</h4>
          <p className="m-0 whitespace-pre-wrap text-sm text-[var(--ink)]">{deal.notes || <span className="text-[var(--muted)]">No notes.</span>}</p>
        </section>
      </div>
      <div className="grid grid-cols-2 gap-2 border-t border-[var(--line)] px-5 py-4 sm:px-6">
        {deal.contactEmail ? <a href={`mailto:${deal.contactEmail}`} className={`${buttonClass} border-transparent bg-[var(--accent)] text-[var(--accent-ink)] hover:brightness-110`}>Email</a> : null}
        <button type="button" onClick={onEdit} className={buttonClass}>Edit deal</button>
      </div>
    </CrmDrawer>
  );
}
