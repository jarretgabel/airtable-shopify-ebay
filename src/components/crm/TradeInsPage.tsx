import { useCallback, useEffect, useId, useMemo, useState } from 'react';
import { hasFullAccessRole } from '@/auth/roleAccess';
import { AppPageLayout } from '@/components/app/AppPageLayout';
import { WorkflowPageHeader } from '@/components/app/WorkflowPageHeader';
import { crmAppApi } from '@/services/app-api';
import type { CrmTradeIn } from '@/services/app-api/crm';
import type { UserRole } from '@/stores/auth/authTypes';
import { CrmDrawer } from './CrmDrawer';
import { formatDay } from './contactDirectory';
import { ContactPicker, Field, fieldClass, SaveOffFooter, Section } from './formParts';
import { DetailList, FilterChips, LoadError, NotReadyNote, PanelHeading, PanelMessage, PrimaryButton, SearchBox, Toolbar } from './pageParts';
import { formatCents, stageAgeLabel } from './pipeline';
import {
  draftFromTradeIn, emptyTradeIn, filterTradeIns, nextStepFor, summarizeTradeIns, TRADE_IN_STAGE_LABELS, TRADE_IN_STAGES, tradeInRows,
  validateTradeIn, type TradeInDraft, type TradeInRow, type TradeInView,
} from './tradeIns';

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
  const shown = useMemo(() => filterTradeIns(rows, view, search), [rows, view, search]);
  const close = useCallback(() => setDrawer(null), []);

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
        <NotReadyNote>Not set up yet: trade-ins need a table in the database (Jarret). You can try the New trade-in form; saving is off.</NotReadyNote>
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
                  <span className="block truncate text-xs text-[var(--muted)]">{[row.contactName ?? row.contactEmail, row.owner].filter(Boolean).join(' · ')}</span>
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
        <CrmDrawer title={drawer.row.tradingIn} subtitle="Editing trade-in" onClose={close}><TradeInForm initial={draftFromTradeIn(drawer.row)} onCancel={close} /></CrmDrawer>
      ) : null}
      {drawer?.mode === 'new' ? (
        <CrmDrawer title="New trade-in" subtitle="Gear brought in toward something RAV sells." onClose={close}><TradeInForm initial={emptyTradeIn()} onCancel={close} /></CrmDrawer>
      ) : null}
    </AppPageLayout>
  );
}

function TradeInPanel({ row, onClose, onEdit }: { row: TradeInRow; onClose: () => void; onEdit: () => void }) {
  const button = 'inline-flex items-center justify-center whitespace-nowrap rounded-lg border border-[var(--line)] px-4 py-2.5 text-sm font-semibold text-[var(--ink)] no-underline hover:border-[var(--accent)]';
  return (
    <CrmDrawer title={row.tradingIn} subtitle={`${TRADE_IN_STAGE_LABELS[row.stage]} · ${stageAgeLabel(row.days)}`} onClose={onClose}>
      <div className="flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto px-5 py-5 sm:px-6">
        <DetailList rows={[
          ['Customer', row.contactName ?? row.contactEmail ?? '—'],
          ['Toward', row.toward ?? '—'],
          ['Offer', formatCents(row.offerCents)],
          ['Owner', row.owner ?? '—'],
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

function TradeInForm({ initial, onCancel }: { initial: TradeInDraft; onCancel: () => void }) {
  const id = useId();
  const [draft, setDraft] = useState<TradeInDraft>(initial);
  const [touched, setTouched] = useState<Partial<Record<'contact' | 'tradingIn' | 'offer', boolean>>>({});
  const errors = useMemo(() => validateTradeIn(draft), [draft]);
  const set = <K extends keyof TradeInDraft>(key: K, value: TradeInDraft[K]) => setDraft((current) => ({ ...current, [key]: value }));
  const touch = (key: 'contact' | 'tradingIn' | 'offer') => setTouched((current) => ({ ...current, [key]: true }));
  const shown = (key: 'contact' | 'tradingIn' | 'offer') => (touched[key] ? errors[key] : undefined);
  const border = (key: 'contact' | 'tradingIn' | 'offer') => (shown(key) ? 'border-[var(--chip-danger-border)]' : 'border-[var(--line)]');

  return (
    <form className="flex min-h-0 flex-1 flex-col" onSubmit={(event) => event.preventDefault()} noValidate aria-label="Trade-in">
      <div className="flex min-h-0 flex-1 flex-col gap-7 overflow-y-auto px-5 py-5 sm:px-6">
        <Section title="Trade-in">
          <Field id={`${id}-contact`} label="Customer" error={shown('contact')}>
            <ContactPicker
              id={`${id}-contact`}
              draft={draft}
              invalid={Boolean(shown('contact'))}
              onPick={(contact) => setDraft((current) => ({ ...current, contactId: contact.id, contactLabel: contact.name ?? contact.email }))}
              onType={(text) => setDraft((current) => ({ ...current, contactId: null, contactLabel: text }))}
              onBlur={() => touch('contact')}
            />
          </Field>
          <Field id={`${id}-in`} label="Trading in" error={shown('tradingIn')}>
            <input id={`${id}-in`} value={draft.tradingIn} onChange={(event) => set('tradingIn', event.target.value)} onBlur={() => touch('tradingIn')} placeholder="e.g. Krell KSA-250" className={`${fieldClass} ${border('tradingIn')}`} />
          </Field>
          <Field id={`${id}-toward`} label="Toward" hint="Optional">
            <input id={`${id}-toward`} value={draft.toward} onChange={(event) => set('toward', event.target.value)} placeholder="What they're buying" className={`${fieldClass} border-[var(--line)]`} />
          </Field>
        </Section>
        <Section title="Where it stands">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field id={`${id}-stage`} label="Stage">
              <select id={`${id}-stage`} value={draft.stage} onChange={(event) => set('stage', event.target.value as TradeInDraft['stage'])} className={`${fieldClass} border-[var(--line)]`}>
                {TRADE_IN_STAGES.map((stage) => <option key={stage} value={stage}>{TRADE_IN_STAGE_LABELS[stage]}</option>)}
              </select>
            </Field>
            <Field id={`${id}-offer`} label="Offer" hint="Adam's number" error={shown('offer')}>
              <input id={`${id}-offer`} value={draft.offer} onChange={(event) => set('offer', event.target.value)} onBlur={() => touch('offer')} inputMode="decimal" placeholder="$0" className={`${fieldClass} ${border('offer')}`} />
            </Field>
          </div>
          <Field id={`${id}-owner`} label="Owner" hint="Optional">
            <input id={`${id}-owner`} value={draft.owner} onChange={(event) => set('owner', event.target.value)} placeholder="Who's on it" className={`${fieldClass} border-[var(--line)]`} />
          </Field>
        </Section>
        <Section title="Notes">
          <textarea aria-label="Notes" rows={3} maxLength={2000} value={draft.notes} onChange={(event) => set('notes', event.target.value)} placeholder="Condition, box and manuals, what was agreed…" className={`${fieldClass} resize-y border-[var(--line)] leading-relaxed`} />
        </Section>
      </div>
      <SaveOffFooter id={id} problems={Object.keys(errors).length} note="Saving is off in this preview. The database needs a trade-ins table first." saveLabel="Save trade-in" onCancel={onCancel} />
    </form>
  );
}
