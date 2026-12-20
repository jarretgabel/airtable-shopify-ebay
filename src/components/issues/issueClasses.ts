export const issueButtonClass = 'rounded-xl border border-[var(--line)] bg-[var(--bg)] px-4 py-2 text-sm font-semibold text-[var(--ink)] transition hover:border-[var(--accent)] disabled:opacity-50';
export const issueLabelClass = 'grid gap-1 text-[0.78rem] text-[var(--muted)]';
export const issueDropZoneClass = (active: boolean) =>
  `grid gap-1 rounded-xl border border-dashed p-3 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)] ${active ? 'border-[var(--accent)] bg-[var(--panel-soft)]' : 'border-[var(--line)]'}`;
export const PASTE_HINT = 'Or paste one (Ctrl+V or ⌘V) or drag images here.';
