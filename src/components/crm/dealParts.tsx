import type { CrmDeal } from '@/services/app-api/crm';
import { BOARD_COLUMNS, isDealDue, type DealColumn, type StageDays } from './deals';
import { CLOSED_STAGES, daysInStage, FOLLOW_UP_STAGES, formatCents, STAGE_LABELS, stageAgeLabel } from './pipeline';

const TONES = {
  success: 'border-[var(--chip-success-border)] bg-[var(--chip-success-bg)] text-[var(--chip-success-ink)]',
  danger: 'border-[var(--chip-danger-border)] bg-[var(--chip-danger-bg)] text-[var(--chip-danger-ink)]',
  neutral: 'border-[var(--chip-neutral-border)] bg-[var(--chip-neutral-bg)] text-[var(--chip-neutral-ink)]',
};

export function StageChip({ stage }: { stage: CrmDeal['stage'] }) {
  const tone = stage === 'won' ? 'success' : stage === 'lost' ? 'danger' : 'neutral';
  return <span className={`inline-block whitespace-nowrap rounded-full border px-2 py-0.5 text-[0.7rem] font-semibold ${TONES[tone]}`}>{STAGE_LABELS[stage]}</span>;
}

/** Days in the stage, amber once it is time to chase it. */
export function DealAge({ deal, now, days }: { deal: CrmDeal; now: Date; days: StageDays }) {
  const due = isDealDue(deal, now, days);
  return <span className={`whitespace-nowrap text-xs ${due ? 'font-semibold text-[var(--chip-warning-ink)]' : 'text-[var(--muted)]'}`}>{stageAgeLabel(daysInStage(deal, now))}</span>;
}

const dealWith = (deal: CrmDeal): string => deal.contactName ?? deal.contactEmail ?? 'No contact';

function DealCard({ deal, now, days, onOpen }: { deal: CrmDeal; now: Date; days: StageDays; onOpen: () => void }) {
  return (
    <button type="button" onClick={onOpen} aria-label={`Open ${deal.title}`} className="block w-full rounded-xl border border-[var(--line)] bg-[var(--bg)] p-3 text-left transition hover:border-[var(--accent)]">
      <span className="block text-sm font-semibold leading-snug text-[var(--ink)] [overflow-wrap:anywhere]">{deal.title}</span>
      <span className="mt-0.5 block truncate text-xs text-[var(--muted)]">{dealWith(deal)}</span>
      {FOLLOW_UP_STAGES.includes(deal.stage) ? <span className="mt-2 block"><StageChip stage={deal.stage} /></span> : null}
      <span className="mt-2 flex items-center justify-between gap-2 text-xs">
        <span className="font-semibold text-[var(--ink)]">{deal.valueCents === null ? '' : formatCents(deal.valueCents)}</span>
        <DealAge deal={deal} now={now} days={days} />
      </span>
      {deal.nextStep ? <span className="mt-2 block truncate border-t border-[var(--line)] pt-2 text-xs text-[var(--muted)]">Next: {deal.nextStep}</span> : null}
    </button>
  );
}

/** Columns side by side on a computer; stacked on a phone, where empty stages are left out. */
export function DealBoard({ columns, now, days, onOpen }: { columns: DealColumn[]; now: Date; days: StageDays; onOpen: (deal: CrmDeal) => void }) {
  return (
    <div className="md:-mx-1 md:overflow-x-auto md:pb-2">
      <ol aria-label="Deals by stage" className="m-0 flex list-none flex-col gap-3 p-0 md:flex-row md:px-1">
        {columns.map((column) => (
          <li key={column.id} className={`min-w-0 flex-col rounded-2xl border border-[var(--line)] bg-[var(--panel)] md:flex md:min-w-[10rem] md:flex-1 ${column.deals.length ? 'flex' : 'hidden'}`}>
            <div className="flex items-baseline justify-between gap-2 border-b border-[var(--line)] px-3.5 py-3">
              <h3 data-own-color className="m-0 whitespace-nowrap text-sm font-semibold text-[var(--ink)]">{column.label} <span className="ml-0.5 font-normal text-[var(--muted)]">{column.deals.length}</span></h3>
              {column.valueCents > 0 ? <span className="text-xs text-[var(--muted)]">{formatCents(column.valueCents)}</span> : null}
            </div>
            {column.deals.length ? (
              <ul className="m-0 flex list-none flex-col gap-2 p-2.5">
                {column.deals.map((deal) => <li key={deal.id}><DealCard deal={deal} now={now} days={days} onOpen={() => onOpen(deal)} /></li>)}
              </ul>
            ) : <p className="m-0 px-3.5 py-6 text-center text-xs text-[var(--muted)]">No deals</p>}
          </li>
        ))}
      </ol>
    </div>
  );
}

const GRID = 'md:grid md:grid-cols-[minmax(0,1.6fr)_minmax(0,1.6fr)_7rem_6rem_5.5rem] md:items-center md:gap-4';

/** The Follow-up due and Closed views: one row per deal. */
export function DealList({ deals, now, days, onOpen }: { deals: CrmDeal[]; now: Date; days: StageDays; onOpen: (deal: CrmDeal) => void }) {
  return (
    <ul className="m-0 list-none divide-y divide-[var(--line)] overflow-hidden rounded-2xl border border-[var(--line)] bg-[var(--panel)] p-0">
      {deals.map((deal) => (
        <li key={deal.id}>
          <button type="button" onClick={() => onOpen(deal)} aria-label={`Open ${deal.title}`} className={`flex w-full flex-wrap items-center gap-x-3 gap-y-1.5 px-4 py-3.5 text-left transition hover:bg-[var(--accent-soft-bg)] sm:px-5 ${GRID}`}>
            <span className="w-full min-w-0">
              <span className="block truncate text-sm font-semibold text-[var(--ink)]">{deal.title}</span>
              <span className="block truncate text-xs text-[var(--muted)]">{dealWith(deal)}</span>
            </span>
            <span className="w-full min-w-0 truncate text-sm text-[var(--muted)]">{(CLOSED_STAGES.has(deal.stage) ? deal.closeReason : deal.nextStep) ?? ''}</span>
            <span><StageChip stage={deal.stage} /></span>
            <span className="text-sm font-semibold text-[var(--ink)] md:text-right">{deal.valueCents === null ? '' : formatCents(deal.valueCents)}</span>
            <span className="ml-auto md:text-right"><DealAge deal={deal} now={now} days={days} /></span>
          </button>
        </li>
      ))}
    </ul>
  );
}

/** Where the deal is, as a row of steps. On a phone only the bars show; the page header names the stage. */
export function StageSteps({ deal }: { deal: CrmDeal }) {
  const columns = BOARD_COLUMNS[deal.track];
  const current = columns.findIndex((column) => column.stages.includes(deal.stage));
  if (current < 0) return null;
  return (
    <ol aria-label="Stage" className="m-0 grid list-none gap-1.5 p-0" style={{ gridTemplateColumns: `repeat(${columns.length}, minmax(0, 1fr))` }}>
      {columns.map((column, index) => (
        <li key={column.id} aria-current={index === current ? 'step' : undefined} className="min-w-0">
          <span className={`block h-1.5 rounded-full ${index <= current ? 'bg-[var(--accent)]' : 'bg-[var(--line)]'}`} aria-hidden="true" />
          <span className={`mt-1.5 hidden truncate text-xs md:block ${index === current ? 'font-semibold text-[var(--ink)]' : 'text-[var(--muted)]'}`}>{index === current ? STAGE_LABELS[deal.stage] : column.label}</span>
        </li>
      ))}
    </ol>
  );
}
