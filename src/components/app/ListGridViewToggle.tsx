export type ListGridView = 'list' | 'grid';

interface ListGridViewToggleProps {
  value: ListGridView;
  onChange: (value: ListGridView) => void;
  disabled?: boolean;
}

const OPTIONS: Array<{ value: ListGridView; label: string }> = [
  { value: 'list', label: 'List' },
  { value: 'grid', label: 'Grid' },
];

/** List | Grid switch for directory pages (#31). */
export function ListGridViewToggle({ value, onChange, disabled = false }: ListGridViewToggleProps) {
  return (
    <div role="group" aria-label="View" className="inline-flex h-[42px] shrink-0 rounded-xl border border-[var(--line)] bg-[var(--bg)] p-1">
      {OPTIONS.map((option) => (
        <button
          key={option.value}
          type="button"
          aria-pressed={value === option.value}
          disabled={disabled}
          onClick={() => onChange(option.value)}
          className={[
            'rounded-lg px-3 text-sm font-semibold transition focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]/40 disabled:cursor-not-allowed disabled:opacity-50',
            value === option.value ? 'bg-[var(--line)] text-[var(--ink)]' : 'text-[var(--muted)] hover:text-[var(--ink)]',
          ].join(' ')}
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}
