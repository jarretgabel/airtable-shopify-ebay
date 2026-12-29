import { useCallback, useEffect, useMemo, useState } from 'react';
import { hasFullAccessRole } from '@/auth/roleAccess';
import { AppPageLayout } from '@/components/app/AppPageLayout';
import { WorkflowPageHeader } from '@/components/app/WorkflowPageHeader';
import { crmAppApi } from '@/services/app-api';
import type { CrmTradeIn, CrmTradeInInput } from '@/services/app-api/crm';
import { useAuthStore } from '@/stores/auth/authStore';
import type { UserRole } from '@/stores/auth/authTypes';
import { CrmDrawer } from './CrmDrawer';
import { formatDay } from './contactDirectory';
import { personName } from './noteDraft';
import { DetailList, FilterChips, LoadError, NotReadyNote, PanelHeading, PanelMessage, PrimaryButton, SearchBox, Toolbar } from './pageParts';
import { formatCents, stageAgeLabel } from './pipeline';
import { TradeInForm } from './TradeInForm';
import {
  draftFromTradeIn, emptyTradeIn, filterTradeIns, nextStepFor, summarizeTradeIns, TRADE_IN_STAGE_LABELS, tradeInRows, type TradeInRow, type TradeInView,
} from './tradeIns';
import { withSaved } from './withSaved';

type Drawer = { mode: 'view'; row: TradeInRow } | { mode: 'edit'; row: TradeInRow } | { mode: 'new' } | null;

/** Signal Path CRM: trade-ins from first ask to accepted, with the ones waiting too long flagged. */
export function TradeInsPage({ currentUserRole }: { currentUserRole: UserRole }) {
  const fullAccess = hasFullAccessRole(currentUserRole);
  const [state, setState] = useState<{ ready: boolean; rows: CrmTradeIn[] } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [view, setView] = useState<TradeInView>('open');
  const [search, setSearch] = useState('');
  const [drawer, setDrawer] = useState<Drawer>(null);
  const users = useAuthStore((state) => state.users);
  const now = useMemo(() => new Date(), []);

  useEffect(() => {
    if (!fullAccess) return;
    let cancelled = false;
    setState(null);
    setError(null);
    crmAppApi.listCrmTradeIns()
      .then((result) => { if (!cancelled) setState(result); })
      .catch(() => { if (!cancelled) setError('Trade-ins could not load. Try again in a moment.'); });
    return () => { cancelled = true; };
  }, [attempt, fullAccess]);

  const rows = useMemo(() => tradeInRows(state?.rows ?? [], now), [state, now]);
  const summary = useMemo(() => summarizeTradeIns(rows), [rows]);
  const shown = useMemo(() => filterTradeIns(rows, view, search, (owner) => personName(users, owner)), [rows, view, search, users]);
  const close = useCallback(() => setDrawer(null), []);
  const save = async (input: CrmTradeInInput, id?: string) => {
    const saved = id ? await crmAppApi.updateCrmTradeIn(id, input) : await crmAppApi.addCrmTradeIn(input);
    setState((current) => ({ ready: true, rows: withSaved(current?.rows ?? [], saved) }));
    setDrawer(null);
  };

  if (!fullAccess) {
    return (
      <AppPageLayout>
        <WorkflowPageHeader eyebrow="CRM" title="Trade-ins" />
        <PanelMessage>Customer data is limited to admin, owner and developer accounts.</PanelMessage>
      </AppPageLayout>
    );
  }

  return (
    <AppPageLayout>
      <WorkflowPageHeader
        eyebrow="CRM"
        title="Trade-ins"
        detail={state?.ready ? `${summary.open} open${summary.offeredCents ? ` · ${formatCents(summary.offeredCents)} offered` : ''}` : undefined}
        actions={<PrimaryButton onClick={() => setDrawer({ mode: 'new' })}>+ New trade-in</PrimaryButton>}
      />

      {state && !state.ready ? (
        <NotReadyNote>Not set up yet: trade-ins need the latest database update (Jarret), so saving won't work yet.</NotReadyNote>
      ) : null}

      <Toolbar>
        <FilterChips
          label="Show"
          value={view}
          onChange={setView}
          options={[
            { value: 'open', label: 'Open', count: summary.open },
            { value: 'late', label: 'Waiting too long', count: summary.late },
            { value: 'closed', label: 'Closed', count: rows.length - summary.open },
            { value: 'all', label: 'All', count: rows.length },
          ]}
        />
        <SearchBox label="Search trade-ins" value={search} onChange={setSearch} placeholder="Search gear or customer" />
      </Toolbar>

      {error ? <LoadError message={error} onRetry={() => setAttempt((n) => n + 1)} /> : state === null ? (
        <PanelMessage>Loading trade-ins…</PanelMessage>
      ) : shown.length === 0 ? (
        <PanelMessage>{state.ready ? 'No trade-ins here.' : 'Nothing saved yet.'}</PanelMessage>
      ) : (
        <ul className="m-0 list-none divide-y divide-[var(--line)] overflow-hidden rounded-2xl border border-[var(--line)] bg-[var(--panel)] p-0">
          {shown.map((row) => (
            <li key={row.id}>
              <button type="button" onClick={() => setDrawer({ mode: 'view', row })} className="flex w-full flex-col gap-1.5 px-4 py-3 text-left hover:bg-[var(--accent-soft-bg)] sm:flex-row sm:items-center sm:gap-4">
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-semibold text-[var(--ink)]">{row.tradingIn}{row.toward ? <span className="font-normal text-[var(--muted)]"> toward {row.toward}</span> : null}</span>
                  <span className="block truncate text-xs text-[var(--muted)]">{[row.contactName ?? row.contactEmail, row.owner && personName(users, row.owner)].filter(Boolean).join(' · ')}</span>
                </span>
                <span className="flex shrink-0 items-center gap-3 text-xs">
                  {row.offerCents !== null ? <span className="font-semibold text-[var(--ink)]">{formatCents(row.offerCents)}</span> : null}
                  <span className="rounded-full border border-[var(--line)] px-2.5 py-0.5 font-semibold text-[var(--ink)]">{TRADE_IN_STAGE_LABELS[row.stage]}</span>
                  <span className={row.late ? 'font-semibold text-[var(--chip-warning-ink)]' : 'text-[var(--muted)]'}>{stageAgeLabel(row.days)}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}

      <p className="m-0 text-xs text-[var(--muted)]">Flags: asked 2+ days with no reply, checking 5+ days, offer out 3+ days. Stages and timings are a starting point for Adam to correct. Trade values are Adam's call; the app only records them.</p>

      {drawer?.mode === 'view' ? <TradeInPanel row={drawer.row} onClose={close} onEdit={() => setDrawer({ mode: 'edit', row: drawer.row })} /> : null}
      {drawer?.mode === 'edit' ? (
        <CrmDrawer title={drawer.row.tradingIn} subtitle="Editing trade-in" onClose={close}><TradeInForm initial={draftFromTradeIn(drawer.row)} onSave={(input) => save(input, drawer.row.id)} onCancel={close} /></CrmDrawer>
      ) : null}
      {drawer?.mode === 'new' ? (
        <CrmDrawer title="New trade-in" subtitle="Gear brought in toward something RAV sells." onClose={close}><TradeInForm initial={emptyTradeIn()} onSave={(input) => save(input)} onCancel={close} /></CrmDrawer>
      ) : null}
    </AppPageLayout>
  );
}

function TradeInPanel({ row, onClose, onEdit }: { row: TradeInRow; onClose: () => void; onEdit: () => void }) {
  const users = useAuthStore((state) => state.users);
  const button = 'inline-flex items-center justify-center whitespace-nowrap rounded-lg border border-[var(--line)] px-4 py-2.5 text-sm font-semibold text-[var(--ink)] no-underline hover:border-[var(--accent)]';
  return (
    <CrmDrawer title={row.tradingIn} subtitle={`${TRADE_IN_STAGE_LABELS[row.stage]} · ${stageAgeLabel(row.days)}`} onClose={onClose}>
      <div className="flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto px-5 py-5 sm:px-6">
        <DetailList rows={[
          ['Customer', row.contactName ?? row.contactEmail ?? '—'],
          ['Toward', row.toward ?? '—'],
          ['Offer', formatCents(row.offerCents)],
          ['Owner', row.owner ? personName(users, row.owner) : '—'],
          ['Opened', formatDay(row.createdAt)],
        ]} />
        <section>
          <PanelHeading>Next</PanelHeading>
          <p className={`m-0 text-sm ${row.late ? 'text-[var(--chip-warning-ink)]' : 'text-[var(--ink)]'}`}>{nextStepFor(row.stage)}</p>
        </section>
        {row.notes ? (
          <section>
            <PanelHeading>Notes</PanelHeading>
            <p className="m-0 whitespace-pre-wrap text-sm text-[var(--ink)]">{row.notes}</p>
          </section>
        ) : null}
      </div>
      <div className="grid grid-cols-2 gap-2 border-t border-[var(--line)] px-5 py-4 sm:px-6">
        {row.contactEmail ? <a href={`mailto:${row.contactEmail}`} className={`${button} !border-transparent bg-[var(--accent)] !text-[var(--accent-ink)] hover:brightness-110`}>Email</a> : null}
        <button type="button" onClick={onEdit} className={button}>Edit trade-in</button>
      </div>
    </CrmDrawer>
  );
}
