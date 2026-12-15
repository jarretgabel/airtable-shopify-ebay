import { INCLUDED_ITEM_KEYS, INCLUDED_ITEM_LABELS, type IncludedItemKey } from '@shared/includedItems';

export interface FeatureSearchBarProps {
  keywords: string;
  onKeywordsChange: (value: string) => void;
  includes: IncludedItemKey[];
  onIncludesChange: (value: IncludedItemKey[]) => void;
  loading?: boolean;
  /** Matching rows, shown once a search is active. */
  resultCount?: number | null;
  error?: string | null;
  className?: string;
}

const chipClass = 'rounded-lg border px-3 py-1.5 text-[0.8rem] font-semibold transition';
const chipActiveClass = 'border-sky-400/35 bg-sky-500/15 text-[var(--chip-info-ink)]';
const chipIdleClass = 'border-[var(--line)] bg-[var(--bg)] text-[var(--muted)] hover:border-sky-400/25 hover:text-[var(--ink)]';
const inputClassName = 'w-full rounded-xl border border-[var(--line)] bg-[var(--bg)] px-3 py-2 text-sm text-[var(--ink)] outline-none transition focus:border-[var(--accent)] focus:ring-2 focus:ring-[var(--accent)]/20';

/** Find items by what they come with and by feature keywords. Searches every row on the server, not just the loaded ones. */
export function FeatureSearchBar({
  keywords,
  onKeywordsChange,
  includes,
  onIncludesChange,
  loading = false,
  resultCount = null,
  error = null,
  className,
}: FeatureSearchBarProps) {
  const active = keywords.trim().length > 0 || includes.length > 0;
  const toggle = (key: IncludedItemKey) => {
    onIncludesChange(includes.includes(key) ? includes.filter((item) => item !== key) : INCLUDED_ITEM_KEYS.filter((item) => item === key || includes.includes(item)));
  };

  return (
    <div className={['space-y-2', className ?? ''].join(' ').trim()}>
      <div className="flex flex-col gap-2 lg:flex-row lg:items-center">
        <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Comes with">
          <span className="text-[0.8rem] font-semibold text-[var(--muted)]">Comes with</span>
          {INCLUDED_ITEM_KEYS.map((key) => {
            const pressed = includes.includes(key);
            return (
              <button
                key={key}
                type="button"
                className={`${chipClass} ${pressed ? chipActiveClass : chipIdleClass}`}
                aria-pressed={pressed}
                onClick={() => toggle(key)}
              >
                {INCLUDED_ITEM_LABELS[key]}
              </button>
            );
          })}
        </div>
        <label className="relative min-w-[220px] flex-1">
          <span className="sr-only">Search features and accessories</span>
          <input
            type="text"
            className={[inputClassName, keywords ? 'pr-9' : ''].join(' ').trim()}
            value={keywords}
            onChange={(event) => onKeywordsChange(event.currentTarget.value)}
            placeholder="Features and accessories: stands, walnut case, phono, spikes…"
          />
          {keywords ? (
            <button
              type="button"
              aria-label="Clear feature search"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded p-0.5 text-[var(--muted)] transition hover:text-[var(--ink)]"
              onClick={() => onKeywordsChange('')}
            >
              <svg aria-hidden="true" viewBox="0 0 20 20" fill="none" className="h-4 w-4">
                <path d="M5 5l10 10M15 5L5 15" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" />
              </svg>
            </button>
          ) : null}
        </label>
        {active ? (
          <button
            type="button"
            className={`${chipClass} ${chipIdleClass}`}
            onClick={() => {
              onKeywordsChange('');
              onIncludesChange([]);
            }}
          >
            Clear
          </button>
        ) : null}
      </div>
      {active ? (
        <p className="m-0 text-xs text-[var(--muted)]" aria-live="polite">
          {error
            ? <span className="text-[var(--chip-warning-ink)]">{error}</span>
            : loading
              ? 'Searching all items…'
              : resultCount !== null
                ? `${resultCount} matching ${resultCount === 1 ? 'item' : 'items'}. A box noted as unusable doesn't count.`
                : null}
        </p>
      ) : null}
    </div>
  );
}
