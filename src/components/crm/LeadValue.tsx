import { useId, useState } from 'react';
import type { CrmLeadValue, ValueFeedback, ValueRating } from '@/services/app-api/crm';
import { leadName, type CrmLead } from './leads';
import { parsePrice, priceRange, valueLabel } from './leadValues';
import { useSave } from './useSave';

const LEVELS = {
  high: { word: 'High value', classes: 'border-[var(--chip-success-border)] bg-[var(--chip-success-bg)] text-[var(--chip-success-ink)]' },
  medium: { word: 'Medium value', classes: 'border-[var(--chip-warning-border)] bg-[var(--chip-warning-bg)] text-[var(--chip-warning-ink)]' },
  low: { word: 'Low value', classes: 'border-[var(--chip-danger-border)] bg-[var(--chip-danger-bg)] text-[var(--chip-danger-ink)]' },
};
const NO_LEVEL = { word: '', classes: 'border-[var(--chip-neutral-border)] bg-[var(--chip-neutral-bg)] text-[var(--chip-neutral-ink)]' };

const THUMBS: Array<{ value: ValueRating; label: string; turn: string }> = [
  { value: 'up', label: 'Estimate looks right', turn: '' },
  { value: 'down', label: 'Estimate is off', turn: 'rotate-180' },
];

function Thumb({ turn }: { turn: string }) {
  return (
    <svg viewBox="0 0 24 24" className={`h-4 w-4 ${turn}`} fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" aria-hidden="true">
      <path d="M7 10v11H3V10zM7 10l4-8a3 3 0 0 1 3 3v4h5.5a2 2 0 0 1 2 2.3l-1.3 8a2 2 0 0 1-2 1.7H7" />
    </svg>
  );
}

/** What one item in the lead was put at, and why. */
function ItemLine({ item }: { item: CrmLeadValue['items'][number] }) {
  return (
    <li className="[overflow-wrap:anywhere]">
      <span className="font-semibold text-[var(--ink)]">{item.title}: {item.low !== null && item.high !== null ? priceRange(item.low, item.high) : 'no estimate'}</span>
      {item.explanation ? ` ${item.explanation}` : null}
    </li>
  );
}

/** The estimate beside a lead: its range and color, a thumbs up or down, and on request why and a better figure. */
export function LeadValue({ lead, value, onAnswer }: { lead: CrmLead; value: CrmLeadValue | undefined; onAnswer: (feedback: ValueFeedback | null) => Promise<void> }) {
  const { saving, error, run } = useSave();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState('');
  const detailsId = useId();
  if (!value) return <p className="m-0 px-4 pb-3.5 text-xs text-[var(--muted)] sm:px-5 xl:w-52 xl:shrink-0 xl:py-3.5 xl:pl-0">No estimate yet</p>;

  const label = valueLabel(value);
  const level = value.level ? LEVELS[value.level] : NO_LEVEL;
  const answer = value.feedback;
  const price = parsePrice(draft);
  const rate = (rating: ValueRating) => {
    const takeBack = answer?.rating === rating;
    if (rating === 'down') setOpen(!takeBack);
    void run(() => onAnswer(takeBack ? null : { rating, value: null }));
  };
  const extra = answer?.value ? 'Your team’s figure' : label && value.unpriced ? `+ ${value.unpriced} not priced` : null;

  return (
    <>
      <div className="flex flex-wrap items-center gap-1.5 px-4 pb-3.5 sm:px-5 xl:w-52 xl:shrink-0 xl:py-3.5 xl:pl-0">
        <button type="button" aria-label={`${[label ?? 'No estimate', level.word].filter(Boolean).join(', ')}. Why?`} aria-expanded={open} aria-controls={detailsId} onClick={() => setOpen((current) => !current)} className={`rounded-full border px-2.5 py-0.5 text-xs font-semibold hover:brightness-110 ${level.classes}`}>
          {label ?? 'No estimate'}
        </button>
        {label ? (
          <span role="group" aria-label={`Is the estimate for ${leadName(lead)} right?`} className="inline-flex gap-0.5">
            {THUMBS.map((thumb) => {
              const on = answer?.rating === thumb.value;
              return (
                <button key={thumb.value} type="button" aria-label={thumb.label} title={thumb.label} aria-pressed={on} disabled={saving} onClick={() => rate(thumb.value)} className={`rounded-md border p-1 disabled:opacity-60 ${on ? 'border-[var(--accent)] bg-[var(--accent-soft-bg)] text-[var(--accent)]' : 'border-transparent text-[var(--muted)] hover:text-[var(--ink)]'}`}>
                  <Thumb turn={thumb.turn} />
                </button>
              );
            })}
          </span>
        ) : null}
        {extra ? <span className="basis-full text-xs text-[var(--muted)]">{extra}</span> : null}
        {error ? <p role="alert" className="m-0 basis-full text-xs text-[var(--chip-danger-ink)]">{error}</p> : null}
      </div>
      <div id={detailsId} hidden={!open} className="basis-full px-4 pb-4 text-sm text-[var(--muted)] sm:px-5">
        <ul className="m-0 list-none space-y-1 p-0">{value.items.map((item, index) => <ItemLine key={`${index}-${item.title}`} item={item} />)}</ul>
        {answer?.rating === 'down' ? (
          <form className="mt-3 flex flex-wrap items-center gap-2" onSubmit={(event) => { event.preventDefault(); if (price) void run(async () => { await onAnswer({ rating: 'down', value: price }); setDraft(''); }); }}>
            <label className="flex items-center gap-2 text-[var(--ink)]">
              What would it all sell for? $
              <input type="text" inputMode="numeric" value={draft} onChange={(event) => setDraft(event.target.value)} className="w-28 rounded-lg border border-[var(--line)] bg-[var(--bg)] px-2.5 py-1 text-sm text-[var(--ink)]" />
            </label>
            <button type="submit" disabled={saving || !price} className="rounded-lg border border-[var(--line)] px-3 py-1 font-semibold text-[var(--ink)] hover:border-[var(--accent)] disabled:opacity-60">Save price</button>
          </form>
        ) : null}
      </div>
    </>
  );
}
