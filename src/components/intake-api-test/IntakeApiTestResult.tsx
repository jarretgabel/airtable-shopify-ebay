import { Link } from 'react-router-dom';
import type { IntakeTestResponse } from '@/services/app-api/intake';
import { buildUsedGearManualIntakePath } from '@/services/usedGearOperationalRouting';

function formatValue(value: unknown): string {
  if (Array.isArray(value)) return value.join(', ');
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  return String(value);
}

export function IntakeApiTestResult({ result }: { result: IntakeTestResponse }) {
  return (
    <div className="space-y-4 rounded-xl border border-[var(--line)] p-4" aria-live="polite">
      <div className="flex flex-wrap items-center gap-2 text-sm text-[var(--ink)]">
        <span className={`rounded-full px-2.5 py-0.5 text-[0.72rem] font-semibold ${result.dryRun ? 'bg-sky-500/15 text-[var(--chip-info-ink)]' : 'bg-emerald-500/15 text-[var(--chip-success-ink)]'}`}>
          {result.dryRun ? 'Preview only, nothing saved' : 'Saved to workflow'}
        </span>
        <span className="font-mono text-[0.78rem]">{result.submissionId}</span>
        {!result.dryRun && result.items[0]?.recordId ? (
          <Link to={buildUsedGearManualIntakePath(result.items[0].recordId)} className="text-[0.82rem] font-semibold text-[var(--chip-info-ink)] underline-offset-2 hover:underline">
            Open in Intake
          </Link>
        ) : null}
      </div>

      {result.ignoredFields.length > 0 ? (
        <p className="text-[0.8rem] text-[var(--chip-warning-ink)]">Ignored (not JotForm fields): {result.ignoredFields.join(', ')}</p>
      ) : null}

      {result.preview.map((item, index) => {
        const saved = result.items.find((entry) => entry.submissionId === item.submissionId);
        return (
          <div key={item.submissionId} className="space-y-2">
            <h3 className="text-sm font-semibold text-[var(--ink)]">
              Item {index + 1} <span className="font-mono text-[0.74rem] font-normal text-[var(--muted)]">{item.submissionId}</span>
              {saved ? <span className="ml-2 text-[0.78rem] font-normal text-[var(--chip-success-ink)]">{saved.action} · {saved.recordId}</span> : null}
            </h3>
            <table className="w-full text-left text-[0.8rem]">
              <caption className="sr-only">Workflow fields for item {index + 1}</caption>
              <thead>
                <tr className="text-[var(--muted)]">
                  <th scope="col" className="py-1 pr-4 font-semibold">Workflow field</th>
                  <th scope="col" className="py-1 font-semibold">Value</th>
                </tr>
              </thead>
              <tbody>
                {Object.entries(item.airtableFields).map(([field, value]) => (
                  <tr key={field} className="border-t border-[var(--line)]">
                    <td className="py-1 pr-4 text-[var(--muted)]">{field}</td>
                    <td className="py-1 text-[var(--ink)] break-all">{formatValue(value)}</td>
                  </tr>
                ))}
                {item.imageUrls.length > 0 ? (
                  <tr className="border-t border-[var(--line)]">
                    <td className="py-1 pr-4 text-[var(--muted)]">Intake images</td>
                    <td className="py-1 text-[var(--ink)] break-all">{item.imageUrls.join(', ')}</td>
                  </tr>
                ) : null}
              </tbody>
            </table>
          </div>
        );
      })}
    </div>
  );
}
