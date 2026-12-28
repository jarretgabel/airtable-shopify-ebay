import { LeadCard } from './leadParts';
import type { ReportRow } from './reports';

export function StatTile({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <div className="min-w-0 rounded-2xl border border-[var(--line)] bg-[var(--panel)] px-5 py-4">
      <p className="m-0 text-xs text-[var(--muted)]">{label}</p>
      <p className="m-0 mt-1 text-[1.7rem] font-semibold leading-none text-[var(--ink)]">{value}</p>
      {note ? <p className="m-0 mt-1.5 text-xs text-[var(--muted)]">{note}</p> : null}
    </div>
  );
}

/** One measure per row as a bar with its number. It is a real table, so the numbers read out without the bars. */
export function BarReport({ title, note, rows, unit, empty }: { title: string; note?: string; rows: ReportRow[]; /** For screen readers and hover, e.g. "leads". */ unit: string; empty: string }) {
  const most = Math.max(...rows.map((row) => row.value), 0);
  const total = rows.reduce((sum, row) => sum + row.value, 0);
  return (
    <LeadCard title={title}>
      {total === 0 ? <p className="m-0 text-sm text-[var(--muted)]">{empty}</p> : (
        <table className="w-full table-fixed border-collapse text-sm">
          <caption className="sr-only">{title}, in {unit}</caption>
          <tbody>
            {rows.map((row) => (
              <tr key={row.label} title={`${row.label}: ${row.value.toLocaleString('en-US')} ${unit}`} className="group">
                <th scope="row" className="w-[42%] py-1.5 pr-3 text-left font-normal text-[var(--ink)] [overflow-wrap:anywhere]">{row.label}</th>
                <td className="py-1.5">
                  <span className="flex items-center gap-2">
                    {row.value > 0 ? <span className="h-3.5 min-w-[3px] rounded-r bg-[var(--accent)] transition group-hover:brightness-110" style={{ width: `${(row.value / most) * 78}%` }} aria-hidden="true" /> : null}
                    <span className="tabular-nums text-[var(--ink)]">{row.value.toLocaleString('en-US')}</span>
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {note ? <p className="m-0 mt-4 text-xs text-[var(--muted)]">{note}</p> : null}
    </LeadCard>
  );
}
