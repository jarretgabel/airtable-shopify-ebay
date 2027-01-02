import type { OlderQuote } from '@/services/app-api/crmOlderRequests';
import { formatDay, formatMoney } from './contactDirectory';

function details(quote: OlderQuote): string {
  return [
    formatDay(quote.createdAt), quote.pickupAt ? `Pickup ${formatDay(quote.pickupAt)}` : quote.method, quote.paidBy ? `Payment by ${quote.paidBy}` : null,
  ].filter(Boolean).join(' · ');
}

/** Quotes and receipts made for this person in Airtable, before the app. */
export function OlderQuotesCard({ quotes }: { quotes: OlderQuote[] }) {
  return (
    <section className="rounded-2xl border border-[var(--line)] bg-[var(--panel)]">
      <h3 data-own-color className="m-0 border-b border-[var(--line)] px-5 py-3.5 text-[0.72rem] font-bold uppercase tracking-[0.16em] text-[var(--heading-ink)]">Older quotes and receipts ({quotes.length})</h3>
      <ul className="m-0 list-none divide-y divide-[var(--line)] p-0">
        {quotes.map((quote) => (
          <li key={quote.id} className="grid gap-2 px-5 py-4">
            <div className="flex items-baseline justify-between gap-3">
              <p className="m-0 text-sm font-medium text-[var(--ink)]">{quote.number ? `No. ${quote.number}` : 'No number'}</p>
              {quote.total === null ? null : <p className="m-0 text-sm font-semibold text-[var(--ink)]">{formatMoney(quote.total)} offered</p>}
            </div>
            <p className="m-0 text-xs text-[var(--muted)]">{details(quote)}</p>
            {quote.items.length > 0 ? (
              <ul className="m-0 grid list-none gap-1 p-0">
                {quote.items.map((item, index) => (
                  <li key={`${item.name}-${index}`} className="flex items-baseline justify-between gap-3 text-sm text-[var(--ink)]">
                    <span className="min-w-0 [overflow-wrap:anywhere]">{item.name}</span>
                    <span className="shrink-0 text-[var(--muted)]">{item.amount === null ? 'No amount' : formatMoney(item.amount)}</span>
                  </li>
                ))}
              </ul>
            ) : null}
            {quote.files.map((file) => (
              <a key={file.url} href={file.url} target="_blank" rel="noreferrer" className="block text-sm font-semibold text-[var(--accent)] underline-offset-2 [overflow-wrap:anywhere] hover:underline">{file.filename}</a>
            ))}
          </li>
        ))}
      </ul>
    </section>
  );
}
