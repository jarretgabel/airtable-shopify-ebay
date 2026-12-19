const PAGER_BUTTON_CLASS = 'rounded-lg border border-[var(--line)] bg-[var(--bg)] px-3 py-1.5 text-sm text-[var(--ink)] transition hover:border-[var(--accent)]/45 hover:bg-[var(--line)] disabled:cursor-not-allowed disabled:opacity-40';

interface ListPagerProps {
  page: number;
  pageSize: number;
  totalItems: number;
  onPageChange: (page: number) => void;
}

/** Prev / Next pager for client-side paged lists; renders nothing when everything fits on one page. */
export function ListPager({ page, pageSize, totalItems, onPageChange }: ListPagerProps) {
  const totalPages = Math.ceil(totalItems / pageSize);
  if (totalPages <= 1) return null;

  return (
    <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
      <p className="text-sm text-[var(--muted)]">
        Showing {(page - 1) * pageSize + 1}–{Math.min(page * pageSize, totalItems)} of {totalItems}
      </p>
      <div className="flex items-center gap-2">
        <button type="button" disabled={page <= 1} onClick={() => onPageChange(page - 1)} className={PAGER_BUTTON_CLASS}>
          ← Prev
        </button>
        <span className="min-w-[6rem] text-center text-sm text-[var(--muted)]">
          Page {page} of {totalPages}
        </span>
        <button type="button" disabled={page >= totalPages} onClick={() => onPageChange(page + 1)} className={PAGER_BUTTON_CLASS}>
          Next →
        </button>
      </div>
    </div>
  );
}
