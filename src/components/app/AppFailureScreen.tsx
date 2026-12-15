interface AppFailureScreenProps {
  title: string;
  message: string;
  details?: string | null;
  actionLabel?: string;
  onAction?: () => void;
  diagnostics?: Array<{ label: string; status: 'ok' | 'warning' | 'missing'; detail: string }>;
}

export function AppFailureScreen({
  title,
  message,
  details,
  actionLabel,
  onAction,
  diagnostics = [],
}: AppFailureScreenProps) {
  const diagnosticToneClasses = {
    ok: 'border-emerald-400/35 bg-emerald-500/10 text-[var(--chip-success-ink)]',
    warning: 'border-amber-400/35 bg-amber-500/10 text-[var(--chip-warning-ink)]',
    missing: 'border-rose-400/35 bg-rose-500/10 text-[var(--chip-danger-ink)]',
  } as const;

  return (
    <main className="min-h-screen px-5 py-8 text-[var(--ink)]">
      <section className="mx-auto w-full max-w-xl rounded-[1.4rem] border border-rose-400/30 bg-[var(--panel)] p-6 shadow-[0_24px_48px_rgba(6,13,23,0.45)] backdrop-blur">
        <p className="m-0 text-[0.72rem] font-bold uppercase tracking-[0.16em] text-[var(--chip-danger-ink)]">Listing Control Center</p>
        <h1 className="mt-2 text-3xl font-semibold tracking-tight text-[var(--ink)]">{title}</h1>
        <p className="mt-3 text-sm leading-6 text-[var(--muted)]">{message}</p>

        {details ? (
          <pre className="mt-4 overflow-x-auto rounded-2xl border border-[var(--line)] bg-[var(--panel-soft)] px-4 py-3 text-xs leading-6 text-[var(--chip-danger-ink)]">
            {details}
          </pre>
        ) : null}

        {diagnostics.length > 0 ? (
          <div className="mt-4 space-y-3 rounded-2xl border border-[var(--line)] bg-[var(--panel-soft)] px-4 py-4">
            <p className="m-0 text-[0.72rem] font-bold uppercase tracking-[0.14em] text-[var(--muted)]">Runtime diagnostics</p>
            {diagnostics.map((diagnostic) => (
              <div key={diagnostic.label} className="rounded-xl border border-[var(--line)] bg-white/5 px-3 py-3">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-semibold text-[var(--ink)]">{diagnostic.label}</span>
                  <span className={`rounded-full border px-2 py-0.5 text-[0.68rem] font-semibold uppercase tracking-[0.08em] ${diagnosticToneClasses[diagnostic.status]}`}>
                    {diagnostic.status}
                  </span>
                </div>
                <p className="mt-2 text-xs leading-6 text-[var(--muted)]">{diagnostic.detail}</p>
              </div>
            ))}
          </div>
        ) : null}

        {actionLabel && onAction ? (
          <button
            type="button"
            className="mt-5 rounded-xl bg-gradient-to-r from-cyan-700 to-blue-600 px-4 py-2.5 text-sm font-semibold text-white transition hover:from-cyan-600 hover:to-blue-500"
            onClick={onAction}
          >
            {actionLabel}
          </button>
        ) : null}
      </section>
    </main>
  );
}