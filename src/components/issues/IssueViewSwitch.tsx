export type IssueView = 'list' | 'board';

const OPTIONS: Array<{ value: IssueView; label: string }> = [
  { value: 'list', label: 'List' },
  { value: 'board', label: 'Board' },
];

/** List | Board switch for the Issues page (#51). */
export function IssueViewSwitch({ value, onChange }: { value: IssueView; onChange: (value: IssueView) => void }) {
  return (
    <div role="group" aria-label="View" className="inline-flex h-[42px] shrink-0 rounded-xl border border-[var(--line)] bg-[var(--bg)] p-1">
      {OPTIONS.map((option) => (
        <button
          key={option.value}
          type="button"
          aria-pressed={value === option.value}
          onClick={() => onChange(option.value)}
          className={[
            'rounded-lg px-3 text-sm font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/40',
            value === option.value ? 'bg-[var(--line)] text-[var(--ink)]' : 'text-[var(--muted)] hover:text-[var(--ink)]',
          ].join(' ')}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}
