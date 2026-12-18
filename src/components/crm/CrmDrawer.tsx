import { useEffect, type ReactNode } from 'react';

/** The right-hand CRM panel shell: title, subtitle, Esc to close, content fills the rest. */
export function CrmDrawer({ title, subtitle, onClose, children }: { title: string; subtitle?: string; onClose: () => void; children: ReactNode }) {
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose(); };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <>
      <button type="button" aria-label={`Close ${title}`} className="fixed inset-0 z-[60] cursor-default bg-black/30 lg:bg-transparent" onClick={onClose} data-export-ignore="true" />
      <aside
        role="dialog"
        aria-label={title}
        data-export-ignore="true"
        className="fixed inset-y-0 right-0 z-[70] flex w-full max-w-[28rem] flex-col border-l border-[var(--line)] bg-[var(--panel)] shadow-[-24px_0_60px_rgba(0,0,0,0.4)]"
      >
        <div className="flex items-start justify-between gap-3 border-b border-[var(--line)] px-5 pb-5 pt-5 sm:px-6 sm:pt-6">
          <div className="min-w-0">
            <h3 className="font-display m-0 text-[1.45rem] font-normal leading-[1.08] text-[var(--heading-ink)] [overflow-wrap:anywhere] sm:text-[1.75rem]">{title}</h3>
            {subtitle ? <p className="m-0 mt-1.5 text-sm text-[var(--muted)]">{subtitle}</p> : null}
          </div>
          <button type="button" onClick={onClose} className="shrink-0 rounded-md border border-[var(--line)] px-2 py-1 text-xs text-[var(--muted)] hover:text-[var(--ink)]">Esc</button>
        </div>
        {children}
      </aside>
    </>
  );
}
