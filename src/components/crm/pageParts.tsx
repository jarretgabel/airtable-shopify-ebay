import type { ReactNode } from 'react';

/** Page pieces shared by the CRM and Marketing pages: filter chips, search, notes and empty states. */

export interface ChipOption<T extends string> {
  value: T;
  label: string;
  count?: number;
}

export function FilterChips<T extends string>({ label, options, value, onChange }: { label: string; options: ChipOption<T>[]; value: T; onChange: (value: T) => void }) {
  return (
    <div role="radiogroup" aria-label={label} className="flex flex-wrap gap-1.5">
      {options.map((option) => {
        const on = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={on}
            onClick={() => onChange(option.value)}
            className={`rounded-full border px-3 py-1 text-sm font-semibold transition ${on ? 'border-[var(--accent)] bg-[var(--accent-soft-bg)] text-[var(--accent)]' : 'border-[var(--line)] text-[var(--muted)] hover:text-[var(--ink)]'}`}
          >
            {option.label}{option.count === undefined ? null : <span className="ml-1 font-normal opacity-70">{option.count}</span>}
          </button>
        );
      })}
    </div>
  );
}

export function SearchBox({ label, value, onChange, placeholder }: { label: string; value: string; onChange: (value: string) => void; placeholder: string }) {
  return (
    <label className="flex min-w-0 flex-1 items-center gap-2 rounded-lg border border-[var(--line)] bg-[var(--bg)] px-3 py-2 focus-within:border-[var(--accent)] lg:min-w-[14rem]">
      <svg viewBox="0 0 24 24" className="h-4 w-4 shrink-0 text-[var(--muted)]" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><circle cx="11" cy="11" r="7" /><path d="M20 20l-3.5-3.5" /></svg>
      <input type="search" aria-label={label} value={value} onChange={(event) => onChange(event.target.value)} placeholder={placeholder} className="min-w-0 flex-1 bg-transparent text-sm text-[var(--ink)] outline-none placeholder:text-[var(--muted)]" />
    </label>
  );
}

export function Toolbar({ children }: { children: ReactNode }) {
  return <div className="flex flex-col gap-3 rounded-2xl border border-[var(--line)] bg-[var(--panel)] p-3 lg:flex-row lg:flex-wrap lg:items-center">{children}</div>;
}

/** Amber note for a feature whose database table doesn't exist yet. */
export function NotReadyNote({ children }: { children: ReactNode }) {
  return <p className="m-0 rounded-xl border border-[var(--chip-warning-border)] bg-[var(--chip-warning-bg)] px-4 py-3 text-sm text-[var(--chip-warning-ink)]">{children}</p>;
}

export function PanelMessage({ children }: { children: ReactNode }) {
  return <div className="rounded-2xl border border-[var(--line)] bg-[var(--panel)] px-5 py-10 text-center text-sm text-[var(--muted)]">{children}</div>;
}

export function LoadError({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <PanelMessage>
      <p className="m-0">{message}</p>
      <button type="button" onClick={onRetry} className="mt-4 rounded-lg border border-[var(--line)] px-4 py-2 font-semibold text-[var(--ink)] hover:border-[var(--accent)]">Try again</button>
    </PanelMessage>
  );
}

/** The full-page message for a feature that has nowhere to read from yet. */
export function NotSetUp({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="rounded-2xl border border-[var(--line)] bg-[var(--panel)] px-5 py-12 text-center">
      <h3 data-own-color className="font-display m-0 mb-1 text-xl font-normal text-[var(--ink)]">{title}</h3>
      <div className="mx-auto max-w-md text-sm leading-relaxed text-[var(--muted)]">{children}</div>
    </div>
  );
}

export function PrimaryButton({ onClick, children }: { onClick: () => void; children: ReactNode }) {
  return (
    <button type="button" onClick={onClick} className="inline-flex items-center rounded-lg bg-[var(--accent)] px-3.5 py-1.5 text-sm font-semibold text-[var(--accent-ink)] hover:brightness-110">
      {children}
    </button>
  );
}

/** Two-column label/value list for the right-hand panels. */
export function DetailList({ rows }: { rows: Array<[string, ReactNode]> }) {
  return (
    <dl className="m-0 grid grid-cols-[6.5rem_minmax(0,1fr)] gap-x-4 gap-y-2.5 text-sm">
      {rows.map(([label, value]) => (
        <div key={label} className="contents">
          <dt className="text-[var(--muted)]">{label}</dt>
          <dd className="m-0 text-[var(--ink)] [overflow-wrap:anywhere]">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

export function PanelHeading({ children }: { children: ReactNode }) {
  return <h4 data-own-color className="m-0 mb-2 text-[0.72rem] font-bold uppercase tracking-[0.16em] text-[var(--heading-ink)]">{children}</h4>;
}
