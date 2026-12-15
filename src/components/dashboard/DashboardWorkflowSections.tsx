import { PAGE_DEFINITIONS } from '@/auth/pages';
import type { WorkflowCard } from './dashboardTabTypes';
import { DashboardSectionPanel } from './dashboardPrimitives';

const innerPanelClass =
  'flex flex-col gap-4 rounded-[14px] border border-[var(--line)] bg-[color:color-mix(in_srgb,var(--panel)_94%,transparent)] p-5 shadow-[0_1px_2px_rgba(17,32,49,0.05),0_3px_12px_rgba(17,32,49,0.04)]';
const subHeadClass =
  'm-0 flex items-baseline gap-2 border-b border-[var(--line)] pb-3 text-[0.92rem] font-bold text-[var(--ink)]';

export function DashboardWorkflowSection({
  sectionId,
  title,
  cards,
  singleCardId,
  onSelect,
}: {
  sectionId: string;
  title: string;
  cards: WorkflowCard[];
  singleCardId?: string;
  onSelect: (tab: WorkflowCard['id']) => void;
}) {
  if (cards.length === 0) return null;

  return (
    <DashboardSectionPanel id={sectionId} title={title}>
      <WorkflowCardGrid cards={cards} cardKeyPrefix={singleCardId ?? sectionId} onSelect={onSelect} />
    </DashboardSectionPanel>
  );
}

/**
 * Reusable card-grid panel for the "Publishing & Queue" style module.
 * When `title` is provided the grid is wrapped in an inner bordered panel;
 * otherwise the grid is rendered unwrapped (suitable inside DashboardSectionPanel directly).
 */
export function DashboardWorkflowCardGrid({
  title,
  cards,
  cardKeyPrefix,
  onSelect,
}: {
  title?: string;
  cards: WorkflowCard[];
  cardKeyPrefix?: string;
  onSelect: (tab: WorkflowCard['id']) => void;
}) {
  const gridClass =
    cards.length >= 3
      ? 'grid grid-cols-1 gap-3 lg:grid-cols-2 xl:grid-cols-3'
      : 'grid grid-cols-1 gap-3 lg:grid-cols-2';

  const grid = (
    <div className={gridClass}>
      {cards.map((card, index) => (
        <WorkflowButton key={`${cardKeyPrefix ?? 'card'}-${card.id}-${index}`} card={card} onSelect={onSelect} />
      ))}
    </div>
  );

  if (!title) return grid;

  return (
    <section className={innerPanelClass}>
      <h3 className={subHeadClass}>{title}</h3>
      {grid}
    </section>
  );
}

function WorkflowCardGrid({
  cards,
  cardKeyPrefix,
  onSelect,
}: {
  cards: WorkflowCard[];
  cardKeyPrefix: string;
  onSelect: (tab: WorkflowCard['id']) => void;
}) {
  const gridClass =
    cards.length >= 3
      ? 'grid grid-cols-1 gap-3 lg:grid-cols-2 xl:grid-cols-3'
      : 'grid grid-cols-1 gap-3 lg:grid-cols-2';
  return (
    <div className={gridClass}>
      {cards.map((card) => (
        <WorkflowButton key={`${cardKeyPrefix}-${card.id}`} card={card} onSelect={onSelect} />
      ))}
    </div>
  );
}

function WorkflowButton({ card, onSelect }: { card: WorkflowCard; onSelect: (tab: WorkflowCard['id']) => void }) {
  return (
    <button
      type="button"
      className={`flex h-full flex-col gap-3 rounded-[16px] border border-[var(--line)] bg-[color:color-mix(in_srgb,var(--panel)_90%,transparent)] p-4 text-left text-[var(--ink)] transition ${card.unavailableReason ? 'cursor-not-allowed opacity-80' : 'hover:border-sky-400/25 hover:bg-[color:color-mix(in_srgb,var(--panel)_94%,white_4%)] hover:shadow-[0_8px_20px_rgba(17,32,49,0.08)]'}`}
      disabled={Boolean(card.unavailableReason)}
      title={card.unavailableReason ?? undefined}
      onClick={() => {
        if (!card.unavailableReason) {
          onSelect(card.id);
        }
      }}
    >
      <div>
        <p className="m-0 flex items-center gap-2 text-[0.68rem] font-bold uppercase tracking-[0.12em] text-[var(--chip-info-ink)]">
          <span>{card.eyebrow}</span>
          {card.unavailableReason ? <span className="rounded-full border border-amber-400/30 bg-amber-500/10 px-2 py-0.5 text-[0.62rem] text-[var(--chip-warning-ink)]">Unavailable</span> : null}
        </p>
        <h3 className="m-0 mt-1 text-[0.98rem] font-bold text-[var(--ink)]">{card.title}</h3>
      </div>
      <p className="m-0 min-h-[3.6rem] text-[0.8rem] leading-[1.55] text-[var(--muted)]">{card.detail}</p>
      <div className="mt-auto flex flex-wrap gap-2">
        {card.stats.map((stat, index) => (
          <span key={`${stat}-${index}`} className="rounded-full border border-sky-400/15 bg-sky-500/10 px-2.5 py-1 text-[0.7rem] font-semibold text-[var(--chip-info-ink)]">
            {stat}
          </span>
        ))}
      </div>
      <span className="text-[0.74rem] font-semibold text-[var(--accent)]">{card.unavailableReason ? `${PAGE_DEFINITIONS[card.id].label} unavailable` : `Open ${PAGE_DEFINITIONS[card.id].label} →`}</span>
    </button>
  );
}
